import fs from 'node:fs';
import path from 'node:path';

const FEEDS = [
  { name: 'ET Markets', url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms' },
  { name: 'ET Stocks', url: 'https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms' },
  { name: 'Mint Markets', url: 'https://www.livemint.com/rss/markets' }
];

function stripCdata(str) {
  return str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? stripCdata(m[1]) : '';
}

function classifyNews(title, desc) {
  const text = `${title} ${desc}`.toLowerCase();
  if (text.includes('fii') || text.includes('fpi') || text.includes('foreign')) return 'FII Flows';
  if (text.includes('mutual fund') || text.includes('sip') || text.includes('amc')) return 'Mutual Funds';
  if (text.includes('bank') || text.includes('rbi') || text.includes('treasury')) return 'Banks';
  if (text.includes('block deal') || text.includes('bulk deal') || text.includes('stake')) return 'Bulk & Block Deals';
  return 'FII Flows';
}

async function fetchFeed(feed) {
  try {
    const res = await fetch(feed.url, {
      headers: { 'User-Agent': 'Gaurav25T-NewsBot/1.0' },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [];
    const matches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
    for (const raw of matches.slice(0, 8)) {
      const title = extractTag(raw, 'title');
      const link = extractTag(raw, 'link');
      const pubDate = extractTag(raw, 'pubDate');
      const description = extractTag(raw, 'description');
      if (!title) continue;
      items.push({
        id: 'live-' + Buffer.from(title).toString('base64').slice(0, 12),
        category: classifyNews(title, description),
        date: pubDate ? new Date(pubDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' IST' : 'Live RSS',
        investor: feed.name + ' Wire',
        action: 'LIVE',
        amount: 'Live Market News',
        titleEn: title,
        titleHi: title,
        summaryEn: description.slice(0, 220) + (description.length > 220 ? '...' : ''),
        summaryHi: description.slice(0, 220) + (description.length > 220 ? '...' : ''),
        where: 'Indian Equities & Institutional Markets',
        when: pubDate || 'Latest',
        whyEn: `Live syndicated headline from ${feed.name}.`,
        whyHi: `${feed.name} से प्राप्त ताज़ा मार्केट न्यूज़।`,
        stocksMentioned: [],
        url: link
      });
    }
    return items;
  } catch (err) {
    console.warn(`Failed feed ${feed.name}:`, err.message);
    return [];
  }
}

async function main() {
  const results = await Promise.all(FEEDS.map(fetchFeed));
  const combined = results.flat();
  const seen = new Set();
  const deduped = [];
  for (const item of combined) {
    const key = item.titleEn.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(item);
    }
  }

  const outPath = path.resolve(process.cwd(), 'data/live-news.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    source: 'Gaurav25T Auto-Updater (ET Markets & Mint RSS)',
    items: deduped.slice(0, 15)
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${payload.items.length} live news items to ${outPath}`);
}

main();
