// News sources: official APIs and feeds only. Each fetcher fails alone (callers wrap in try/catch).
import { alpaca } from './alpaca';
import { request, text as httpText, json as httpJson, sleep } from './http';
import { env } from './env';
import { q, q1 } from './db';

export type Source = 'SEC' | 'FDA' | 'WIRE' | 'BENZINGA' | 'FED';
export interface NewsItem {
  source: Source; feed: string; headline: string; link: string; publishedAt: Date | null;
  tickers: string[]; cik?: string; body?: string; contextOnly?: boolean;
}

const ua = () => { const g = env().gmailAddress; return g ? `AnchorlinePilot/1.0 (${g})` : 'AnchorlinePilot/1.0 (college project)'; };
const H = () => ({ 'User-Agent': ua(), Accept: '*/*' });

// ---------- cleaning ----------
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: '-', mdash: '-', '#39': "'", '#x27': "'" };
export function decodeEntities(s: string) { return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => { if (ENT[e]) return ENT[e]; if (e[0] === '#') { const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; } return m; }); }
const BOILER = /(forward-looking statements?|safe harbor|about [A-Z][\w&.,' -]{2,40}(?:\n|:)|media contact|investor (?:relations )?contact|for more information,? (?:please )?contact|source: |view source version|SOURCE\b)/i;
/** Strip HTML and boilerplate, cap about 2,000 tokens (8,000 chars). */
export function cleanText(html: string, maxChars = 8000): string {
  let t = html.replace(/<(script|style|noscript|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>|<\/tr>/gi, '\n').replace(/<[^>]+>/g, ' ');
  t = decodeEntities(t).replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  const lines = t.split('\n'); const keep: string[] = [];
  for (const ln of lines) { if (BOILER.test(ln) && keep.join(' ').length > 400) break; keep.push(ln.trim()); }
  return keep.join('\n').slice(0, maxChars);
}

// ---------- tiny RSS/Atom parser ----------
function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return ''; return decodeEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim();
}
function tagsAll(block: string, name: string): string[] {
  return [...block.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi'))].map(m => decodeEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim());
}
export interface FeedEntry { title: string; link: string; date: Date | null; summary: string; categories: string[] }
export function parseFeed(xml: string): FeedEntry[] {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => m[2]);
  return blocks.map(b => {
    let link = tag(b, 'link'); if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/i); link = m ? decodeEntities(m[1]) : ''; }
    const ds = tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published') || tag(b, 'dc:date');
    const d = ds ? new Date(ds) : null;
    return { title: cleanText(tag(b, 'title'), 400), link, date: d && !isNaN(d.getTime()) ? d : null, summary: cleanText(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded'), 4000), categories: tagsAll(b, 'category') };
  });
}

// ---------- ticker extraction from the source's own text ----------
const EXCH = /\b(?:NYSE(?: American| MKT| Arca)?|NASDAQ(?: (?:Global (?:Select )?Market|Capital Market|GS|GM|CM))?|Nasdaq|AMEX|NYSE)\s*:\s*([A-Z]{1,5}(?:\.[A-Z])?)\b/g;
export function tickersFromText(s: string): string[] { const out = new Set<string>(); for (const m of s.matchAll(EXCH)) out.add(m[1]); return [...out]; }

// ---------- SEC CIK map / SIC sector ----------
let cikMap: Map<string, string> | null = null; let cikAt = 0;
export async function cikToTicker(cik: string): Promise<string | null> {
  if (!cikMap || Date.now() - cikAt > 6 * 3600_000) {
    const j = await httpJson<Record<string, { cik_str: number; ticker: string }>>('https://www.sec.gov/files/company_tickers.json', { headers: H() });
    cikMap = new Map(); for (const v of Object.values(j)) { if (!cikMap.has(String(v.cik_str))) cikMap.set(String(v.cik_str), v.ticker); }
    cikAt = Date.now();
  }
  return cikMap.get(String(Number(cik))) ?? null;
}
export function sicToSector(sic: string | number | null | undefined): string | null {
  const n = Number(sic); if (!n) return null;
  if ((n >= 2830 && n <= 2836) || (n >= 3840 && n <= 3851) || (n >= 8000 && n <= 8099) || n === 5122) return 'HEALTHCARE';
  if ((n >= 3570 && n <= 3579) || (n >= 3660 && n <= 3679) || (n >= 7370 && n <= 7379) || n === 3674 || (n >= 3600 && n <= 3699)) return 'TECHNOLOGY';
  if (n >= 6000 && n <= 6799) return 'FINANCIALS';
  if ((n >= 1300 && n <= 1399) || (n >= 2900 && n <= 2999) || n === 4922 || n === 4923) return 'ENERGY';
  if (n >= 4900 && n <= 4999) return 'UTILITIES';
  if (n >= 4800 && n <= 4899) return 'COMMUNICATIONS';
  if ((n >= 5200 && n <= 5999) || (n >= 2300 && n <= 2399) || (n >= 3700 && n <= 3716)) return 'CONSUMER';
  if (n >= 2000 && n <= 2199) return 'CONSUMER STAPLES';
  if ((n >= 1000 && n <= 1299) || (n >= 2400 && n <= 2899) || (n >= 3200 && n <= 3569)) return 'INDUSTRIALS & MATERIALS';
  if (n >= 4000 && n <= 4799) return 'TRANSPORTATION';
  if (n >= 7000 && n <= 8999) return 'SERVICES';
  return 'OTHER';
}
export async function sectorForCik(cik: string): Promise<{ sic: string | null; sector: string | null }> {
  const c = String(Number(cik)).padStart(10, '0');
  const hit = await q1('SELECT value FROM settings WHERE key=$1', [`sic:${c}`]);
  if (hit) return hit.value;
  const j = await httpJson<any>(`https://data.sec.gov/submissions/CIK${c}.json`, { headers: H() });
  const v = { sic: j.sic ? String(j.sic) : null, sector: sicToSector(j.sic) };
  await q('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [`sic:${c}`, JSON.stringify(v)]);
  await sleep(120); // stay well under 10 req/s
  return v;
}
export async function cikForTicker(sym: string): Promise<string | null> {
  if (!cikMap) await cikToTicker('0');
  for (const [cik, t] of cikMap!) if (t.toUpperCase() === sym.toUpperCase()) return cik; return null;
}

// ---------- fetchers ----------
export async function fetchAlpacaNews(sinceIso: string): Promise<NewsItem[]> {
  const rows = await alpaca.news(sinceIso, 50);
  return rows.map((n: any) => ({
    source: 'BENZINGA' as Source, feed: 'alpaca-news', headline: cleanText(n.headline ?? '', 400), link: n.url ?? '',
    publishedAt: n.created_at ? new Date(n.created_at) : null, tickers: (n.symbols ?? []).filter((s: string) => /^[A-Z.]{1,6}$/.test(s)),
    body: cleanText(`${n.summary ?? ''}\n${n.content ?? ''}`),
  })).filter((i: NewsItem) => i.link && i.headline);
}

export async function fetchSec8k(): Promise<NewsItem[]> {
  const xml = await httpText('https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&start=0&count=40&output=atom', { headers: H() });
  const out: NewsItem[] = [];
  for (const e of parseFeed(xml)) {
    const m = e.title.match(/^8-K\/?A?\s*-\s*(.+?)\s*\((\d{6,10})\)/); if (!m) continue;
    if (/^8-K\/A/.test(e.title)) continue;
    const cik = m[2]; const t = await cikToTicker(cik).catch(() => null); if (!t) continue; // company with no listed ticker
    out.push({ source: 'SEC', feed: 'edgar-8k', headline: `8-K: ${m[1]} - ${e.summary.replace(/\s+/g, ' ').slice(0, 160)}`, link: e.link, publishedAt: e.date, tickers: [t], cik, body: e.summary });
  }
  return out;
}

export async function fetchWires(): Promise<NewsItem[]> {
  const feeds = [
    ['globenewswire', 'https://www.globenewswire.com/RssFeed/orgclass/1/feedTitle/GlobeNewswire%20-%20News%20about%20Public%20Companies'],
    ['prnewswire', 'https://www.prnewswire.com/rss/news-releases-list.rss'],
  ];
  const out: NewsItem[] = [];
  for (const [name, url] of feeds) {
    try {
      const xml = await httpText(url, { headers: H() });
      for (const e of parseFeed(xml)) {
        const tk = new Set<string>([...tickersFromText(`${e.title}\n${e.summary}`), ...e.categories.flatMap(tickersFromText)]);
        if (!e.link || !tk.size) continue;
        out.push({ source: 'WIRE', feed: name, headline: e.title, link: e.link, publishedAt: e.date, tickers: [...tk], body: e.summary });
      }
    } catch (err) { feedErrors.push(`${name}: ${(err as Error).message}`); }
  }
  return out;
}
export const feedErrors: string[] = [];

export async function fetchFda(): Promise<NewsItem[]> {
  const xml = await httpText('https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/press-releases/rss.xml', { headers: H() });
  return parseFeed(xml).filter(e => e.link).map(e => ({ source: 'FDA' as Source, feed: 'fda-press', headline: e.title, link: e.link, publishedAt: e.date, tickers: tickersFromText(`${e.title}\n${e.summary}`), body: e.summary }));
}
export async function fetchFed(): Promise<NewsItem[]> {
  const xml = await httpText('https://www.federalreserve.gov/feeds/press_all.xml', { headers: H() });
  return parseFeed(xml).filter(e => e.link).map(e => ({ source: 'FED' as Source, feed: 'fed-press', headline: e.title, link: e.link, publishedAt: e.date, tickers: [], body: e.summary, contextOnly: true }));
}

export const SOURCES: { name: string; run: (sinceIso: string) => Promise<NewsItem[]> }[] = [
  { name: 'alpaca-news', run: fetchAlpacaNews },
  { name: 'sec-8k', run: () => fetchSec8k() },
  { name: 'wires', run: () => fetchWires() },
  { name: 'fda', run: () => fetchFda() },
  { name: 'fed', run: () => fetchFed() },
];

// ---------- link verification & article text ----------
export type LinkStatus = 'ok' | 'unverified' | 'dead';
export async function checkLink(url: string): Promise<{ status: LinkStatus; html?: string }> {
  try {
    const r = await request(url, { headers: H(), timeoutMs: 12000, retries: 1 });
    if (r.status === 404 || r.status === 410) return { status: 'dead' };
    if (r.status === 403 || r.status === 429) return { status: 'unverified' };
    if (!r.ok) return { status: r.status >= 500 ? 'unverified' : 'dead' };
    return { status: 'ok', html: await r.text() };
  } catch { return { status: 'dead' }; } // unreachable
}

/** The filing exhibit or company release named as the "one extra document". */
export async function fetchExtraDocument(item: { source: Source; link: string }, explicitUrl?: string | null): Promise<string> {
  let url = explicitUrl || item.link;
  if (item.source === 'SEC' && !explicitUrl) {
    const idx = await httpText(item.link, { headers: H() });
    const links = [...idx.matchAll(/href="(\/Archives\/edgar\/data\/[^"]+\.(?:htm|html|txt))"/gi)].map(m => m[1]).filter(l => !/-index\.htm/i.test(l));
    const ex = links.find(l => /ex-?99|ex99/i.test(l)) ?? links[0]; if (!ex) throw new Error('no exhibit found');
    url = 'https://www.sec.gov' + ex; await sleep(120);
  }
  if (!/^https?:\/\//.test(url)) throw new Error('bad extra url');
  return cleanText(await httpText(url, { headers: H(), timeoutMs: 15000 }));
}
