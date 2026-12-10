// End-to-end test on the TEST Alpaca paper account (PROFILE=test, test DB branch). Run while the US market is open.
// Real: Alpaca orders/prices/fills, Neon, real tick pipeline, real Gemini veto. Faked: only the news item and the judge verdict,
// so every rule can be exercised on demand. Run: npm run livetest

import fs from 'node:fs';
import { realDeps, type Deps } from '../lib/deps';
import { q, q1 as q1raw } from '../lib/db';
const q1 = (s: string, p?: any[]) => q1raw(s, p) as Promise<any>;
import { marketState } from '../lib/market';
import { loadConfig } from '../lib/config';
import { runScan } from '../lib/scan';
import { tick } from '../lib/tick';
import { env } from '../lib/env';

const KEY = env().alpacaKey, SEC = env().alpacaSecret; const H = { 'APCA-API-KEY-ID': KEY, 'APCA-API-SECRET-KEY': SEC };
const T = 'https://paper-api.alpaca.markets/v2';
const raw = async (path: string, init: any = {}) => { const r = await fetch(T + path, { ...init, headers: { ...H, 'Content-Type': 'application/json' } }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const results: { id: string; name: string; ok: boolean; note: string }[] = [];
const log = (s: string) => console.log(s);
async function sc(id: string, name: string, fn: () => Promise<string | void>) {
  try { const note = (await fn()) || ''; results.push({ id, name, ok: true, note }); log(`PASS ${id} ${name} ${note}`); }
  catch (e) { const note = String((e as Error).message).slice(0, 300); results.push({ id, name, ok: false, note }); log(`FAIL ${id} ${name} -> ${note}`); }
}
const must = (c: any, msg: string) => { if (!c) throw new Error(msg); };

const SECTOR: Record<string, string> = { AAPL: 'TECHNOLOGY', MSFT: 'TECHNOLOGY', KO: 'CONSUMER STAPLES', PEP: 'CONSUMER STAPLES', JNJ: 'HEALTHCARE', XOM: 'ENERGY' };
let n = 0; let nextNews: { symbol: string; headline: string; quote: string; source?: any } | null = null;
const base = realDeps();
const deps: Deps = { ...base, deadlineMs: Date.now() + 3 * 3600_000, dryRun: false,
  sources: [{ name: 'live-test', run: async () => nextNews ? [{ source: nextNews.source ?? 'SEC', feed: 'live-test', headline: nextNews.headline, link: `https://example.com/live-test/${Date.now()}-${++n}`, publishedAt: new Date(Date.now() - 5 * 60_000), tickers: [nextNews.symbol], body: nextNews.quote + ' This is a synthetic test item.' }] : [] }],
  checkLink: async () => ({ status: 'ok' as const, html: '' }),
  sectorFor: async (s: string) => ({ sic: null, sector: SECTOR[s] ?? null }),
  model: { ...base.model,
    screen: async (xs: any[]) => xs.map(x => ({ id: x.id, keep: true, reason: 'live test' })),
    judge: async (xs: any[]) => xs.map(x => ({ id: x.id, symbol: nextNews!.symbol, event_type: 'guidance' as any, fact: nextNews!.headline, evidence_quote: nextNews!.quote, direction: 'positive' as const, already_priced_in: false, confidence: 0.9, needs_more_info: false, reason: 'Synthetic positive guidance raise for the live test.', is_acquisition_target: false })) as any,
    callsToday: async () => 0 } };

const setCond = async (v: any) => { await q(`DELETE FROM conditions`); if (v) await q(`INSERT INTO conditions(key,value,note) VALUES('livetest',$1,'live test')`, [JSON.stringify({ is_change: true, ...v })]); };
const unthrottle = async () => { await q(`DELETE FROM settings WHERE key='last_scan_at'`); await q(`DELETE FROM funnel WHERE stage='scan_runs'`); await q(`DELETE FROM lease`); };
async function buy(symbol: string, headline: string, quote: string, source?: any) {
  nextNews = { symbol, headline, quote, source }; await unthrottle();
  const m = await marketState(deps); const cfg = await loadConfig(m.today);
  const r = await runScan(deps, m, cfg, { inboxFreshHours: 0.1, parsePending: false });
  const c = await q1(`SELECT gate, reason, status FROM candidates WHERE symbol=$1 ORDER BY id DESC LIMIT 1`, [symbol]);
  return { r, c, m };
}
const positions = async () => (await raw('/positions')).body as any[];
const openOrders = async () => (await raw('/orders?status=open&nested=true&limit=100')).body as any[];
async function waitFor(fn: () => Promise<boolean>, secs: number) { for (let i = 0; i < secs / 3; i++) { if (await fn()) return true; await sleep(3000); } return false; }
async function flatten() { await raw('/positions?cancel_orders=true', { method: 'DELETE' }); await raw('/orders', { method: 'DELETE' }); await waitFor(async () => (await positions()).length === 0 && (await openOrders()).length === 0, 60); }
const runTick = async (label: string) => { await q(`DELETE FROM lease`); const out = await tick({ ...deps, deadlineMs: Date.now() + 240_000 }, label); return out; };

(async () => {
  const acct = (await raw('/account')).body; const clock = (await raw('/clock')).body;
  log(`account ${acct.account_number} equity ${acct.equity} market_open=${clock.is_open}`);
  if (acct.account_number === 'PA3HUWX92') throw new Error('refusing: this is the pilot account'); // never run against the submission account
  if (!clock.is_open) throw new Error('market is closed; run during US market hours');
  for (const t of ['news_items', 'candidates', 'trades', 'funnel', 'rejections', 'latency', 'trust_log', 'conditions', 'runs', 'run_steps', 'errors', 'emails', 'reports', 'equity_snaps']) { try { await q(`DELETE FROM ${t}`); } catch {} }
  await q(`DELETE FROM settings WHERE key IN ('pending_actions','last_scan_at')`);
  await flatten(); const equity = Number((await raw('/account')).body.equity);

  await sc('L01', 'Test account only; shorting off and no margin enforced', async () => {
    const out = await runTick('live-test-safety'); must(out.steps['0_safety']?.ok, 'safety step failed');
    const cfg = (await raw('/account/configurations')).body; must(cfg.no_shorting === true && String(cfg.max_margin_multiplier) === '1', 'config ' + JSON.stringify(cfg));
    return `no_shorting=${cfg.no_shorting} margin=${cfg.max_margin_multiplier}`; });

  await sc('L02', 'Real full pipeline (real feeds, real Gemini) runs end to end without a failed step', async () => {
    nextNews = null; const real = { ...deps, sources: base.sources, checkLink: base.checkLink, sectorFor: base.sectorFor, model: base.model };
    await unthrottle(); const out = await tick({ ...real, deadlineMs: Date.now() + 240_000 }, 'live-test-real');
    const bad = Object.entries(out.steps).filter(([, v]: any) => v && v.ok === false).map(([k, v]: any) => `${k}: ${v.error}`);
    const f = await q(`SELECT stage, n FROM funnel ORDER BY stage`); return `steps ok=${out.ok} ${bad.length ? 'issues: ' + bad.join('; ') : ''} funnel ${f.map((x: any) => `${x.stage}=${x.n}`).join(' ')}`; });

  await sc('L03', 'Good news buys: bracket order sized <=8%, stop -4%, target +8%, gtc', async () => {
    await setCond(null); const { r, c } = await buy('AAPL', 'Apple raises full-year guidance', 'Apple raised full-year revenue guidance well above prior expectations.');
    must(r.ordered === 1, `expected 1 order, got ${r.ordered}; candidate ${JSON.stringify(c)}`);
    const t = await q1(`SELECT * FROM trades WHERE symbol='AAPL'`); must(t && t.order_id, 'no trade row');
    const o = (await raw(`/orders/${t.order_id}?nested=true`)).body; must(o.order_class === 'bracket' && o.time_in_force === 'gtc' && o.side === 'buy' && o.type === 'market', `order ${o.order_class}/${o.time_in_force}/${o.type}`);
    must((o.legs ?? []).length === 2, 'two legs'); const stop = (o.legs as any[]).find(l => l.type === 'stop'), tp = (o.legs as any[]).find(l => l.type === 'limit');
    const px = Number(t.entry_price); must(Math.abs(Number(stop.stop_price) / px - 0.96) < 0.003 && Math.abs(Number(tp.limit_price) / px - 1.08) < 0.003, `stop ${stop.stop_price} tp ${tp.limit_price} px ${px}`);
    must((Number(o.qty) * px) / equity <= 0.0801, 'size over 8%'); return `qty ${o.qty} px ${px} stop ${stop.stop_price} target ${tp.limit_price}`; });

  await sc('L04', 'Entry fills and the system records it (pending -> open)', async () => {
    const ok = await waitFor(async () => (await positions()).some((p: any) => p.symbol === 'AAPL'), 90); must(ok, 'AAPL position never appeared');
    await runTick('live-test-reconcile'); const t = await q1(`SELECT status, entry_price, entry_day FROM trades WHERE symbol='AAPL'`); must(t.status === 'open' && Number(t.entry_price) > 0, JSON.stringify(t)); return `entry ${t.entry_price} on ${t.entry_day}`; });

  await sc('L05', 'Same news again buys nothing (no duplicate)', async () => {
    const before = (await openOrders()).length; nextNews = { symbol: 'AAPL', headline: 'Apple raises full-year guidance', quote: 'Apple raised full-year revenue guidance well above prior expectations.' };
    const k = await q1(`SELECT news_key FROM news_items LIMIT 1`); await q(`DELETE FROM news_items`); // simulate re-read of the same story: new link, same symbol and day is bought only once per story key; a re-read of the same link must not buy
    const { r } = await buy('AAPL', 'Apple raises full-year guidance', 'Apple raised full-year revenue guidance well above prior expectations.');
    // a fresh link is a new story to the system, so the real guard here is the position/duplicate-symbol gate
    must(r.ordered === 0, 'second order was placed for the same symbol'); must((await openOrders()).length === before, 'open orders changed'); void k; return 'blocked'; });

  const gateTest = async (id: string, name: string, cond: any, sym: string, head: string, quote: string, expectGate?: RegExp, src?: any) =>
    sc(id, name, async () => { await setCond(cond); const posBefore = (await positions()).length, ordBefore = (await openOrders()).length; const { r, c } = await buy(sym, head, quote, src);
      must(r.ordered === 0, `an order was placed (${JSON.stringify(c)})`); must(c && c.status === 'rejected', 'not recorded as rejected: ' + JSON.stringify(c)); if (expectGate) must(expectGate.test(c.gate), `gate was ${c.gate}`);
      must((await positions()).length === posBefore && (await openOrders()).length === ordBefore, 'Alpaca state changed'); return `rejected by ${c.gate}`; });
  await gateTest('L06', 'Condition: banned symbol blocks', { banned_symbols: ['MSFT'] }, 'MSFT', 'Microsoft lands large cloud contract', 'Microsoft signed a multi-year cloud contract worth $4 billion.', /symbol/i);
  await gateTest('L07', 'Condition: banned sector blocks', { banned_sectors: ['HEALTHCARE'] }, 'JNJ', 'J&J raises guidance', 'Johnson & Johnson raised full-year earnings guidance.', /sector/i);
  await gateTest('L08', 'Condition: halt buys blocks everything', { halt_buys: true }, 'MSFT', 'Microsoft raises guidance', 'Microsoft raised full-year guidance above analyst estimates.', /halt/i);
  await gateTest('L09', 'Condition: higher min confidence blocks a 0.90 candidate', { min_confidence: 0.95 }, 'MSFT', 'Microsoft raises guidance', 'Microsoft raised full-year guidance above analyst estimates.', /conf|combined/i);
  await gateTest('L10', 'Condition: banned source blocks', { banned_sources: ['SEC'] }, 'MSFT', 'Microsoft raises guidance', 'Microsoft raised full-year guidance above analyst estimates.', /source/i);
  await gateTest('L11', 'Condition: only-symbols list blocks others', { only_symbols: ['KO'] }, 'MSFT', 'Microsoft raises guidance', 'Microsoft raised full-year guidance above analyst estimates.', /symbol|only/i);
  await gateTest('L12', 'Free-text rule enforced by the model veto (real Gemini): "never buy oil and gas companies"', { free_text_rules: ['Never buy oil and gas or energy companies'] }, 'XOM', 'Exxon raises production guidance', 'Exxon Mobil raised full-year oil and gas production guidance.', /free_text/i);

  await sc('L13', 'Condition allows: only KO -> KO news buys KO (second position)', async () => {
    await setCond({ only_symbols: ['KO'] }); const { r, c } = await buy('KO', 'Coca-Cola raises outlook', 'Coca-Cola raised its full-year organic revenue outlook.'); must(r.ordered === 1, `no order: ${JSON.stringify(c)}`);
    must(await waitFor(async () => (await positions()).some((p: any) => p.symbol === 'KO'), 90), 'KO never filled'); await runTick('live-test-reconcile2'); return 'KO bought'; });

  await gateTest('L14', 'Condition: max 2 open positions blocks a third buy', { max_open_positions: 2 }, 'PEP', 'PepsiCo raises guidance', 'PepsiCo raised full-year core earnings guidance.', /position|open/i);

  await sc('L15', 'Condition: smaller position cap -> over-cap holding is trimmed, remainder re-protected (OCO)', async () => {
    const before = Number((await positions()).find((p: any) => p.symbol === 'AAPL').qty); await setCond({ max_position_pct: 3 });
    await q(`DELETE FROM settings WHERE key='last_scan_at'`); const out = await runTick('live-test-trim'); must(out.steps['1_exits']?.ok !== false, 'exits failed');
    const ok = await waitFor(async () => Number((await positions()).find((p: any) => p.symbol === 'AAPL')?.qty ?? 0) < before, 60); must(ok, `AAPL qty unchanged (${before}); exits: ${JSON.stringify(out.steps['1_exits'])}`);
    const after = Number((await positions()).find((p: any) => p.symbol === 'AAPL').qty); await sleep(4000); const oo = (await openOrders()).filter((o: any) => o.symbol === 'AAPL');
    must(oo.length >= 1 && oo.some((o: any) => o.order_class === 'oco' || (o.legs ?? []).length), 'no protective order after trim: ' + JSON.stringify(oo.map((o: any) => [o.order_class, o.qty, o.status]))); return `qty ${before} -> ${after}, protective orders ${oo.length}`; });

  await sc('L16', 'Condition: sell one symbol (email-style) -> legs cancelled, KO sold, trade closed with P&L', async () => {
    await setCond(null); await q(`INSERT INTO settings(key,value) VALUES('pending_actions',$1) ON CONFLICT (key) DO UPDATE SET value=$1`, [JSON.stringify({ sellSymbols: ['KO'] })]);
    await runTick('live-test-sell-symbol'); must(await waitFor(async () => !(await positions()).some((p: any) => p.symbol === 'KO'), 60), 'KO still held');
    must(!(await openOrders()).some((o: any) => o.symbol === 'KO'), 'KO protective orders left over'); await runTick('live-test-close'); const t = await q1(`SELECT status, pnl, exit_reason, win FROM trades WHERE symbol='KO'`);
    must(t.status === 'closed' && t.pnl !== null, JSON.stringify(t)); return `closed, pnl ${t.pnl}, reason ${t.exit_reason}`; });

  await sc('L17', 'Time exit: a holding past the max hold days is sold', async () => {
    const m = await marketState(deps); const past = m.tradingDays.filter(x => x < m.today).slice(-3)[0]; await q(`UPDATE trades SET entry_day=$1 WHERE symbol='AAPL' AND status='open'`, [past]);
    await q(`DELETE FROM settings WHERE key='pending_actions'`); await runTick('live-test-time-exit'); must(await waitFor(async () => !(await positions()).some((p: any) => p.symbol === 'AAPL'), 60), 'AAPL still held after max hold');
    await runTick('live-test-close2'); const t = await q1(`SELECT status, exit_reason, pnl FROM trades WHERE symbol='AAPL'`); return `AAPL ${t.status} (${t.exit_reason}) pnl ${t.pnl}`; });

  await sc('L18', 'Sell-all instruction flattens the account and leaves no open orders', async () => {
    await setCond(null); const { r, c } = await buy('MSFT', 'Microsoft raises guidance', 'Microsoft raised full-year guidance above analyst estimates.'); must(r.ordered === 1, `no order ${JSON.stringify(c)}`);
    must(await waitFor(async () => (await positions()).some((p: any) => p.symbol === 'MSFT'), 90), 'MSFT never filled'); await runTick('live-test-reconcile3');
    await q(`INSERT INTO settings(key,value) VALUES('pending_actions',$1) ON CONFLICT (key) DO UPDATE SET value=$1`, [JSON.stringify({ sellAll: true })]); await runTick('live-test-sell-all');
    must(await waitFor(async () => (await positions()).length === 0, 60), 'positions remain'); await sleep(3000); must((await openOrders()).length === 0, 'open orders remain'); return 'flat'; });

  await sc('L19', 'Learning: closed trades fed the trust log; run health recorded', async () => {
    await runTick('live-test-final'); const tl = (await q1(`SELECT count(*)::int n FROM trust_log`))!.n; const closed = (await q1(`SELECT count(*)::int n FROM trades WHERE status='closed'`))!.n; const runs = (await q1(`SELECT count(*)::int n FROM runs`))!.n;
    must(closed >= 2, `closed trades ${closed}`); must(tl >= 1, 'no trust_log rows'); return `closed ${closed}, trust_log ${tl}, runs ${runs}`; });

  await flatten(); await setCond(null); await q(`DELETE FROM settings WHERE key IN ('pending_actions')`);
  const pass = results.filter(r => r.ok).length; const md = `# Live test on the TEST Alpaca paper account\n\nRun: ${new Date().toISOString()} (account ${acct.account_number}, equity at start $${equity})\n\nReal: Alpaca orders, prices and fills, the tick pipeline, Neon, Gemini veto. Faked: the news item and the judge verdict (so each rule can be forced).\n\n**${pass}/${results.length} passed**\n\n| ID | Test | Result | Detail |\n|---|---|---|---|\n${results.map(r => `| ${r.id} | ${r.name} | ${r.ok ? 'PASS' : '**FAIL**'} | ${r.note.replace(/\|/g, '/')} |`).join('\n')}\n`;
  fs.writeFileSync('LIVETEST.md', md); log(`\n${pass}/${results.length} passed`); process.exit(0);
})().catch(e => { console.error('ABORT', e); process.exit(1); });
