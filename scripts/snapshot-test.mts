// Builds data/livetest.json (shown on /test) from LIVETEST.md, the TEST Alpaca account and the TEST database. Read-only.
import fs from 'fs';
import { neon } from '@neondatabase/serverless';
const h = { 'APCA-API-KEY-ID': process.env.TEST_ALPACA_API_KEY!, 'APCA-API-SECRET-KEY': process.env.TEST_ALPACA_SECRET_KEY! };
const base = 'https://paper-api.alpaca.markets/v2';
const get = async (p: string) => (await fetch(base + p, { headers: h })).json() as Promise<any>;
const md = fs.readFileSync('LIVETEST.md', 'utf8');
const run = md.match(/Run: (\S+) \(account (\w+), equity at start \$([\d.]+)\)/);
const scenarios = [...md.matchAll(/^\| (L\d+) \| (.*?) \| (PASS|FAIL) \| (.*?) \|$/gm)].map(m => ({ id: m[1], name: m[2], pass: m[3] === 'PASS', detail: m[4] }));
const acct = await get('/account'); const pos = await get('/positions');
const since = run ? new Date(new Date(run[1]).getTime() - 3 * 3600e3).toISOString() : new Date(Date.now() - 864e5).toISOString();
const ord = await get(`/orders?status=all&limit=200&direction=asc&after=${since}&nested=false`);
const orders = ord.filter((x: any) => x.filled_at).map((x: any) => ({ t: x.filled_at, side: x.side, symbol: x.symbol, qty: Number(x.filled_qty), px: Number(x.filled_avg_price), type: x.order_class || x.type }));
const sql = neon(process.env.TEST_DATABASE_URL!);
const trades = (await sql`SELECT symbol, qty, entry_price, entry_time, exit_price, exit_time, exit_reason, pnl, status, reason, headline FROM trades ORDER BY id`).map((t: any) => ({ ...t, entry_price: t.entry_price && Number(t.entry_price), exit_price: t.exit_price && Number(t.exit_price), pnl: t.pnl && Number(t.pnl) }));
const rej = await sql`SELECT symbol, gate, reason, confidence, created_at FROM candidates WHERE status='rejected' ORDER BY id DESC LIMIT 40`;
const out = { run: run ? { at: run[1], account: run[2], startEquity: Number(run[3]) } : null, passed: scenarios.filter(s => s.pass).length, total: scenarios.length, scenarios,
  account: { number: acct.account_number, equity: Number(acct.equity), cash: Number(acct.cash), positions: pos.length }, orders, trades, rejections: rej.map((r: any) => ({ ...r, confidence: r.confidence && Number(r.confidence) })) };
fs.writeFileSync('data/livetest.json', JSON.stringify(out, null, 1)); console.log(out.passed + '/' + out.total, 'orders', orders.length, 'trades', trades.length, 'rej', rej.length);
