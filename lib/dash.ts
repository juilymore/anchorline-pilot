import { q, q1 } from './db';
import { PILOT_START, PROFILE } from './env';
import { loadConfig, type Config } from './config';
import { START_EQUITY } from './report';
import { costOf } from './gemini';

const n = (x: any) => (x === null || x === undefined ? 0 : Number(x));
export { n };

export const pilotStarted = () => new Date().toISOString().slice(0, 10) >= PILOT_START;
const FROM = PROFILE === 'test' ? '2000-01-01' : PILOT_START;

export async function liveTrades() {
  return q(`SELECT * FROM trades WHERE dry=false AND status<>'cancelled' AND created_at >= $1::date ORDER BY id DESC`, [FROM]);
}

export interface Pt { t: number; equity: number; spy: number | null }
export async function curve(): Promise<{ pts: Pt[]; eq: number[]; spy: number[] }> {
  const rows = await q(`SELECT ts, equity, spy FROM equity_snaps WHERE ts >= $1::date ORDER BY ts`, [FROM]);
  const firstSpy = rows.find(r => r.spy !== null)?.spy;
  const pts: Pt[] = rows.map(r => ({ t: new Date(r.ts).getTime(), equity: n(r.equity), spy: r.spy !== null && firstSpy ? START_EQUITY * (n(r.spy) / n(firstSpy)) : null }));
  return { pts, eq: pts.map(p => p.equity), spy: pts.map(p => p.spy ?? NaN) };
}

export function maxDrawdown(vals: number[]): number { let peak = -Infinity, dd = 0; for (const v of vals) { peak = Math.max(peak, v); if (peak > 0) dd = Math.min(dd, v / peak - 1); } return dd; }

export async function conditions(today: string) {
  const cfg: Config = await loadConfig(today);
  const mails = await q(`SELECT subject, authorised, verdict, received_at, applied, replied FROM emails WHERE direction='in' ORDER BY id DESC LIMIT 25`);
  return { cfg, mails };
}

export async function runHealth() {
  const runs = await q(`SELECT id, started_at, finished_at, trigger, ok, summary FROM runs ORDER BY id DESC LIMIT 15`);
  const errs = await q(`SELECT ts, where_, message FROM errors ORDER BY id DESC LIMIT 8`);
  const last = runs[0]; const lastOk = await q1(`SELECT started_at FROM runs WHERE ok ORDER BY id DESC LIMIT 1`);
  return { runs, errs, last, lastOk };
}

export async function costByDay() {
  const rows = await q(`SELECT day, model, count(*)::int calls, sum(tokens_in)::int tin, sum(tokens_out)::int tout FROM model_calls WHERE ok GROUP BY day, model ORDER BY day DESC, model`);
  const by: Record<string, { calls: number; tin: number; tout: number; usd: number }> = {};
  for (const r of rows) { const d = String(r.day).slice(0, 10); const e = (by[d] ??= { calls: 0, tin: 0, tout: 0, usd: 0 }); e.calls += r.calls; e.tin += n(r.tin); e.tout += n(r.tout); e.usd += costOf(r.model, n(r.tin), n(r.tout)); }
  return Object.entries(by).map(([day, v]) => ({ day, ...v }));
}

export async function trustTable() {
  const trades = await q(`SELECT source, event_type, win FROM trades WHERE win IS NOT NULL`);
  const log = await q(`SELECT l.*, t.symbol FROM trust_log l LEFT JOIN trades t ON t.id=l.trade_id ORDER BY l.id DESC LIMIT 60`);
  return { trades, log };
}

export async function ledger() {
  return q(`SELECT gate, count(*)::int total, count(*) FILTER (WHERE outcome='would_have_won')::int won, count(*) FILTER (WHERE outcome='would_have_lost')::int lost, count(*) FILTER (WHERE outcome='not_priceable')::int np, count(*) FILTER (WHERE outcome IS NULL)::int pending FROM candidates WHERE status='rejected' AND day >= '${FROM}' GROUP BY gate ORDER BY total DESC`);
}
export async function ledgerRecent() { return q(`SELECT symbol, source, gate, reason, confidence, price_at, price_later, ret, spy_ret, outcome, day FROM candidates WHERE status='rejected' AND day >= '${FROM}' ORDER BY id DESC LIMIT 30`); }

export function buckets(rows: { conf: number; win: boolean }[]) {
  const edges = [0, 0.5, 0.65, 0.75, 0.85, 1.01];
  return edges.slice(0, -1).map((lo, i) => { const hi = edges[i + 1]; const r = rows.filter(x => x.conf >= lo && x.conf < hi); return { label: `${lo.toFixed(2)}-${Math.min(hi, 1).toFixed(2)}`, mid: (lo + Math.min(hi, 1)) / 2, n: r.length, rate: r.length ? r.filter(x => x.win).length / r.length : null }; });
}
export async function calibration() {
  const t = await q(`SELECT confidence, win FROM trades WHERE win IS NOT NULL AND confidence IS NOT NULL`);
  const r = await q(`SELECT confidence, outcome FROM candidates WHERE status='rejected' AND day >= '${FROM}' AND outcome IN ('would_have_won','would_have_lost') AND confidence IS NOT NULL`);
  return { trades: buckets(t.map(x => ({ conf: n(x.confidence), win: !!x.win }))), rejections: buckets(r.map(x => ({ conf: n(x.confidence), win: x.outcome === 'would_have_won' }))) };
}

export async function funnel() {
  const f = await q(`SELECT day, stage, n FROM funnel ORDER BY day DESC`);
  const r = await q(`SELECT day, stage, reason, n FROM rejections ORDER BY day DESC, n DESC`);
  const closed = (await q1(`SELECT count(*)::int n FROM trades WHERE status='closed'`))?.n ?? 0;
  const filled = (await q1(`SELECT count(*)::int n FROM trades WHERE entry_time IS NOT NULL`))?.n ?? 0;
  const lat = await q(`SELECT t.created_at::date AS day, avg(l.seconds)::int s FROM latency l JOIN trades t ON t.id=l.trade_id GROUP BY 1 ORDER BY 1 DESC`);
  const cost = await costByDay(); const accepted = await q(`SELECT created_at::date AS day, count(*)::int n FROM trades WHERE status<>'cancelled' AND dry=false GROUP BY 1`);
  return { f, r, closed, filled, lat, cost, accepted };
}

export async function reportTo(): Promise<string> {
  const s = await q1(`SELECT value FROM settings WHERE key='report_to'`);
  const v = typeof s?.value === 'string' ? s.value : process.env.REPORT_TO_OVERRIDE || 'squad_1@pg27.mesaschool.co';
  return maskAddr(v);
}

// ---------- email evidence ----------
const PUBLIC_ADDR = /^(squad_1@pg27\.mesaschool\.co|system@anchorline\.joules\.co\.in)$/i;
/** Mask every non-public address inside free text (a stored reason such as "From is x@y, not squad_1"). */
export const maskText = (t: string | null | undefined) => String(t ?? '').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, a => (PUBLIC_ADDR.test(a) ? a : a.replace(/^(.).*(@.*)$/, '$1***$2')));
export const maskAddr = (a: string | null | undefined) => (!a ? '-' : String(a).split(',').map(x => x.trim()).filter(Boolean).map(x => (PUBLIC_ADDR.test(x) ? x : x.replace(/^(.).*(@.*)$/, '$1***$2'))).join(', '));
export async function emailEvidence(limit = 100) {
  const received = await q(`SELECT id, message_id, from_addr, subject, received_at, authorised, verdict, parsed, applied, replied FROM emails WHERE direction='in' ORDER BY received_at DESC LIMIT ${limit}`);
  const sent = await q(`SELECT id, received_at AS sent_at, to_addr, subject, result, error, body FROM emails WHERE direction='out' ORDER BY received_at DESC LIMIT ${limit}`);
  const conds = await q(`SELECT id, set_at, expires_on, note, value FROM conditions ORDER BY id DESC LIMIT 30`);
  const ok = await q1(`SELECT value, updated_at FROM mail_state WHERE key='last_ok_at'`);
  const reports = await q(`SELECT day, kind, sent_at, to_addr, late, subject FROM reports ORDER BY id DESC LIMIT 30`);
  return { received, sent, conds, lastRead: ok?.value ?? null, reports };
}
export async function latestRunDetail() {
  const r = await q1(`SELECT id, started_at, finished_at, trigger, ok, summary FROM runs ORDER BY id DESC LIMIT 1`);
  const today = await q1(`SELECT count(*)::int n, count(*) FILTER (WHERE ok)::int ok FROM runs WHERE started_at::date = now()::date`);
  const total = await q1(`SELECT count(*)::int n FROM runs`);
  return { last: r, today, total: total?.n ?? 0 };
}

/** The headline numbers shown in the bar above the header on every page. Never throws; missing pieces come back null. */
export async function topNumbers() {
  const out: { equity: number | null; cash: number | null; dayPnl: number | null; dayPct: number | null; totalPnl: number | null; totalPct: number | null; open: number | null; closed: number | null; wins: number | null; asOf?: string } = { equity: null, cash: null, dayPnl: null, dayPct: null, totalPnl: null, totalPct: null, open: null, closed: null, wins: null };
  try {
    const { alpaca } = await import('./alpaca');
    const a: any = await Promise.race([alpaca.account(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
    out.equity = Number(a.equity); out.cash = Number(a.cash); const last = Number(a.last_equity);
    if (last > 0) { out.dayPnl = out.equity - last; out.dayPct = out.dayPnl / last; }
    out.totalPnl = out.equity - START_EQUITY; out.totalPct = out.totalPnl / START_EQUITY;
  } catch {
    // Alpaca unreachable: show the last equity we stored, clearly marked, instead of nothing
    try { const r = await q1(`SELECT ts, equity FROM equity_snaps WHERE equity IS NOT NULL ORDER BY ts DESC LIMIT 1`); if (r) { out.equity = Number(r.equity); out.totalPnl = out.equity - START_EQUITY; out.totalPct = out.totalPnl / START_EQUITY; out.asOf = new Date(r.ts).toISOString().slice(11, 16) + 'Z'; } } catch {}
  }
  try {
    const t: any[] = await liveTrades();
    out.open = t.filter(x => ['open', 'pending', 'closing'].includes(x.status)).length; const closed = t.filter(x => x.status === 'closed'); out.closed = closed.length; out.wins = closed.filter(x => x.win).length;
  } catch {}
  return out;
}

/** Anything failed or waiting that a human should know about: failed sends, unparsed instructions, and repeating errors with counts. */
export async function attention() {
  const out: { failedSends: any[]; unparsed: number; errors: { where_: string; n: number; last: string; sample: string }[] } = { failedSends: [], unparsed: 0, errors: [] };
  try { out.failedSends = await q(`SELECT received_at, to_addr, subject, error FROM emails WHERE direction='out' AND result='failed' AND received_at > now() - interval '3 days' ORDER BY id DESC LIMIT 10`); } catch {}
  try { out.unparsed = (await q1(`SELECT count(*)::int n FROM emails WHERE direction='in' AND authorised AND parsed IS NULL`))?.n ?? 0; } catch {}
  try { out.errors = await q(`SELECT where_, count(*)::int n, max(ts) last, (array_agg(message ORDER BY id DESC))[1] sample FROM errors WHERE ts > now() - interval '24 hours' GROUP BY where_ ORDER BY max(ts) DESC LIMIT 8`) as any; } catch {}
  return out;
}
