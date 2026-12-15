// Evening report: numbers come from the database and Alpaca, written by code templates, never by the model.
import type { Deps } from './deps';
import type { MarketState } from './market';
import type { Config } from './config';
import { q, q1 } from './db';
import { env, PILOT_START, PILOT_END, PROFILE } from './env';
import { AUTHORISED_SENDER } from './mailrules';
import { costOf, JUDGE_MODEL, SCREEN_MODEL } from './gemini';
import { num } from './alpaca';

export const START_EQUITY = 100_000;
export const usd = (n: number) => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (n: number) => (n >= 0 ? '+' : '') + (n * 100).toFixed(2) + '%';

/** Where reports and replies go. A dashboard-set address wins, then REPORT_TO_OVERRIDE; before the pilot only GMAIL_ADDRESS. */
export async function recipient(today: string): Promise<string> {
  const e = env();
  try { const s = await q1(`SELECT value FROM settings WHERE key='report_to'`); if (s && typeof s.value === 'string' && s.value.includes('@')) return s.value; } catch {}
  if (e.reportToOverride) return e.reportToOverride;
  return PROFILE === 'test' || today < PILOT_START ? e.gmailAddress : AUTHORISED_SENDER;
}

export function describeConditions(c: Config): string {
  const parts = [`position ${c.max_position_pct}% (cap ${c.position_cap_pct}%)`, `cash floor ${c.min_cash_pct}%`, `max hold ${c.max_hold_days} trading days`, `stop ${c.stop_loss_pct}% / target ${c.take_profit_pct}%`, `min confidence ${c.min_confidence}`, `max ${c.max_open_positions} open, ${c.max_new_buys_per_day} new buys/day`];
  if (c.halt_buys) parts.push('NEW BUYS HALTED');
  for (const [k, v] of Object.entries({ banned_symbols: c.banned_symbols, only_symbols: c.only_symbols, banned_sectors: c.banned_sectors, only_sectors: c.only_sectors, banned_sources: c.banned_sources, only_sources: c.only_sources })) if ((v as string[]).length) parts.push(`${k.replace(/_/g, ' ')}: ${(v as string[]).join(', ')}`);
  if (c.free_text_rules.length) parts.push(`free-text rules: ${c.free_text_rules.join(' | ')}`);
  return parts.join('; ');
}

export async function modelCost(sinceIso: string) {
  const rows = await q(`SELECT model, sum(tokens_in)::int tin, sum(tokens_out)::int tout, count(*)::int n FROM model_calls WHERE ok AND ts >= $1 GROUP BY model`, [sinceIso]);
  let list = 0; const lines: string[] = [];
  for (const r of rows) { const c = costOf(r.model, r.tin, r.tout); list += c; lines.push(`${r.model}: ${r.n} calls, ${r.tin} in / ${r.tout} out tokens, list-price equivalent ${usd(c)}`); }
  return { list, lines };
}

export async function buildReport(d: Deps, m: MarketState, cfg: Config, kind: 'daily' | 'final' | 'sample', late: boolean): Promise<{ subject: string; text: string }> {
  const lastRep = await q1(`SELECT sent_at FROM reports WHERE kind IN ('daily','final') ORDER BY id DESC LIMIT 1`);
  const since = lastRep ? new Date(lastRep.sent_at).toISOString() : new Date(m.now.getTime() - 24 * 3600_000).toISOString();
  const account = await d.alpaca.account().catch(() => null);
  const L: string[] = [];
  const label = kind === 'final' ? 'FINAL SUMMARY' : kind === 'sample' ? 'SAMPLE (dry run)' : 'Evening report';
  L.push(`Anchorline Pilot - ${label} - ${m.today}${late ? ' (late)' : ''}`, 'Paper account only. Not investment advice.', '');

  const bought = await q(`SELECT * FROM trades WHERE created_at >= $1 AND status<>'cancelled' AND dry=false ORDER BY id`, [since]);
  L.push(`BOUGHT since last report: ${bought.length}`);
  for (const t of bought) L.push(`- ${t.symbol} x${t.qty} @ ~${usd(num(t.entry_price))} | ${t.source} / ${t.event_type} | confidence ${num(t.confidence).toFixed(2)}\n  Why: ${t.reason}\n  Link: ${t.link}`);
  const sold = await q(`SELECT * FROM trades WHERE status='closed' AND exit_time >= $1 ORDER BY exit_time`, [since]);
  L.push('', `SOLD since last report: ${sold.length}`);
  for (const t of sold) L.push(`- ${t.symbol} x${t.qty}: ${usd(num(t.entry_price))} -> ${usd(num(t.exit_price))}, P&L ${usd(num(t.pnl))} (${pct(num(t.ret))} vs SPY ${pct(num(t.spy_ret))}) - ${t.exit_reason}`);
  const open = await q(`SELECT * FROM trades WHERE status IN ('open','pending','closing') AND dry=false ORDER BY id`);
  const closedAll = await q(`SELECT * FROM trades WHERE status='closed'`);
  L.push('', `EARLIER TRADES: ${open.length} open, ${closedAll.length} closed`);
  for (const t of open) L.push(`- open: ${t.symbol} x${t.qty} entry ${usd(num(t.entry_price))} (${t.status}), day entered ${t.entry_day ? String(t.entry_day).slice(0, 10) : 'pending'}`);
  const totalPnl = closedAll.reduce((a: number, t: any) => a + num(t.pnl), 0);
  L.push(`- closed total P&L ${usd(totalPnl)}; wins ${closedAll.filter((t: any) => t.win).length} / ${closedAll.length} (win = beat SPY)`);

  if (account) {
    const first = await q1(`SELECT spy FROM equity_snaps WHERE spy IS NOT NULL AND ts >= $1::date ORDER BY ts LIMIT 1`, [PROFILE === 'test' ? '2000-01-01' : PILOT_START]);
    const last = await q1(`SELECT spy FROM equity_snaps WHERE spy IS NOT NULL ORDER BY ts DESC LIMIT 1`);
    const spyRet = first && last && num(first.spy) > 0 ? num(last.spy) / num(first.spy) - 1 : null;
    L.push('', `PORTFOLIO: ${usd(account.equity)} (${pct(account.equity / START_EQUITY - 1)} vs ${usd(START_EQUITY)} start). SPY since pilot start: ${spyRet === null ? 'not available yet' : pct(spyRet)}. Cash ${usd(account.cash)}.`);
  } else L.push('', 'PORTFOLIO: Alpaca unavailable when this report was built.');

  L.push('', `CONDITIONS IN FORCE: ${describeConditions(cfg)}`);
  const mails = await q(`SELECT subject, authorised, verdict, received_at FROM emails WHERE direction='in' AND received_at >= $1 ORDER BY id`, [since]);
  L.push(`EMAILS RECEIVED since last report: ${mails.length}`); for (const e of mails) L.push(`- "${String(e.subject).slice(0, 80)}" - ${e.authorised ? 'authorised' : 'ignored'}${e.verdict ? ' (' + e.verdict + ')' : ''}`);

  if (!bought.length && !sold.length) {
    const rs = await q(`SELECT stage, reason, sum(n)::int n FROM rejections WHERE day >= (CURRENT_DATE - 1) GROUP BY stage, reason ORDER BY n DESC LIMIT 8`);
    L.push('', 'QUIET PERIOD: nothing was bought or sold. Main reasons candidates were rejected:'); if (!rs.length) L.push('- no news candidates reached a gate (nothing new, or the market was closed)'); for (const r of rs) L.push(`- ${r.stage}: ${r.reason} (${r.n})`);
  }
  const errs = await q(`SELECT where_, message FROM errors WHERE ts >= $1 ORDER BY id DESC LIMIT 8`, [since]);
  const fails = plainErrors(errs);
  L.push('', `PROBLEMS since last report: ${fails.length ? fails.reduce((a, f) => a + f.n, 0) : 'none'}`); for (const f of fails) L.push(`- ${f.text}${f.n > 1 ? ` (x${f.n})` : ''}`);
  const cost = await modelCost(since);
  L.push('', 'COST:', ...cost.lines.map(x => '- ' + x), `- list-price equivalent total ${usd(cost.list)}; actually paid $0.00 (free tier)`);
  for (const x of cfg.extra_report_content) L.push('', `EXTRA (requested): ${x}`);
  if (kind === 'final') {
    const wins = closedAll.filter((t: any) => t.win).length;
    L.push('', `FINAL: ${closedAll.length} completed trades, ${wins} beat SPY, total P&L ${usd(totalPnl)}. Rejected-candidate pricing continues after 18 December until all are priced.`);
  }
  return { subject: `Anchorline Pilot ${kind === 'final' ? 'final summary' : 'report'} ${m.today}${late ? ' (late)' : ''}`, text: L.join('\n') };
}

/** Turn raw error rows into short plain-English lines, merged when the same. */
export function plainErrors(errs: any[]): { text: string; n: number }[] {
  const m = new Map<string, number>();
  for (const e of errs) {
    const w = String(e.where_), msg = String(e.message).replace(/\s+/g, ' ');
    const tk = w.match(/^scan\.market\.([^.]+)/);
    let t: string;
    if (/\b(401|403)\b|unauthori[sz]ed|forbidden|invalid (api )?key|api key not valid|authenticationfailed|invalid credentials|username and password not accepted|permission_denied/i.test(msg)) t = `A service rejected our login (${w.split('.')[0]}). Replace or reconnect its key; it is not retried until fixed, and nothing is traded on a guess.`;
    else if (/\b503\b|high demand|overloaded/i.test(msg)) t = 'Gemini was briefly overloaded (503). Temporary; that article was not judged this run and is picked up on a later run.';
    else if (/\b429\b|quota|rate limit/i.test(msg)) t = 'Gemini rate or daily limit reached. The system falls back or waits; nothing was bought on a guess.';
    else if (tk && /\b404\b|not found/i.test(msg)) t = `Ticker ${tk[1]} is not a tradable US stock on Alpaca, so it was skipped (harmless).`;
    else t = `${w}: ${msg.replace(/https?:\/\/\S+/g, "[link]").slice(0, 140)}`;
    m.set(t, (m.get(t) ?? 0) + 1);
  }
  return [...m].map(([text, n]) => ({ text, n }));
}

export function reportDue(m: MarketState, sentKinds: string[]): { due: boolean; kind: 'daily' | 'final'; late: boolean } {
  const h = m.now.getUTCHours() + m.now.getUTCMinutes() / 60;
  const openH = m.openAt ? m.openAt.getUTCHours() + m.openAt.getUTCMinutes() / 60 : 14.5;
  if (!m.tradingDayOk) return { due: false, kind: 'daily', late: false };
  if (PROFILE !== 'test' && m.today === PILOT_END && m.closeAt && m.now >= m.closeAt && !sentKinds.includes('final')) return { due: true, kind: 'final', late: false };
  if (sentKinds.includes('daily')) return { due: false, kind: 'daily', late: false };
  if (h < 12) return { due: false, kind: 'daily', late: false };
  return { due: true, kind: 'daily', late: h >= openH };
}

export async function runReport(d: Deps, m: MarketState, cfg: Config): Promise<{ sent: boolean; kind?: string; to?: string }> {
  await q(`DELETE FROM reports WHERE day=$1 AND state='sending' AND sent_at < now() - interval '20 minutes'`, [m.today]); // release a claim left behind by a crash
  const today = await q(`SELECT kind FROM reports WHERE day=$1`, [m.today]);
  const rd = reportDue(m, today.map(r => r.kind));
  if (!rd.due) return { sent: false };
  const rep = await buildReport(d, m, cfg, rd.kind, rd.late);
  const to = await recipient(m.today);
  // Claim the slot BEFORE sending (one report per day and kind, enforced by a unique index), mark it sent only after the mail went out.
  // A crash after the claim leaves a 'sending' row: it blocks a second send for 20 minutes, then is released so the report is retried rather than lost.
  const claim = await q1(`INSERT INTO reports(day,kind,to_addr,late,subject,state) VALUES($1,$2,$3,$4,$5,'sending') ON CONFLICT (day,kind) DO NOTHING RETURNING id`, [m.today, rd.kind, to, rd.late, rep.subject]);
  if (!claim) return { sent: false };
  try { await d.mailer.send(to, rep.subject, rep.text); }
  catch (e) { await q('DELETE FROM reports WHERE id=$1', [claim.id]); throw e; } // failed send: release the claim so the next run retries
  await q(`UPDATE reports SET state='sent', sent_at=now() WHERE id=$1`, [claim.id]);
  return { sent: true, kind: rd.kind, to };
}
