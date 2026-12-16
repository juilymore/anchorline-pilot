// Evening report: numbers come from the database and Alpaca, written by code templates, never by the model.
import { BUILT_BY_LINE } from './identity';
import type { Deps } from './deps';
import type { MarketState } from './market';
import type { Config } from './config';
import { q, q1 } from './db';
import { env, PILOT_START, PILOT_END, PROFILE } from './env';
import { fetchContext, contextLine } from './context';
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
  return AUTHORISED_SENDER; // the case: reports go to squad_1, always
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
  // The broker's own record, so a report can never claim "nothing happened" when Alpaca says otherwise.
  let brokerFills: any[] = [], brokerPos: any[] | null = null;
  try { const os: any[] = await d.alpaca.orders(`status=all&limit=200&after=${encodeURIComponent(since)}&direction=asc`); brokerFills = os.flatMap((o: any) => [o, ...(o.legs ?? [])]).filter((o: any) => o.status === 'filled' && o.filled_at && new Date(o.filled_at).toISOString() >= since); } catch { /* shown as unavailable */ }
  try { brokerPos = await d.alpaca.positions(); } catch { /* shown as unavailable */ }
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

  {
    const bf = brokerFills.filter((o: any) => o.side === 'buy'), sf = brokerFills.filter((o: any) => o.side === 'sell');
    L.push('', `ALPACA CHECK: the broker's own record shows ${brokerPos ? brokerPos.length + ' open position(s)' + (brokerPos.length ? ' (' + brokerPos.map((p: any) => p.symbol).join(', ') + ')' : '') : 'positions unavailable'}; since the last report ${bf.length} buy fill(s) and ${sf.length} sell fill(s).`);
    const dbOpen = open.map((t: any) => t.symbol).sort().join(','), brOpen = (brokerPos ?? []).map((p: any) => p.symbol).sort().join(',');
    if ((brokerPos && dbOpen !== brOpen) || bf.length > bought.length || sf.length > sold.length) {
      L.push(`MISMATCH: our own records show ${open.length} open, ${bought.length} bought and ${sold.length} sold, but Alpaca shows ${brokerPos?.length ?? '?'} open, ${bf.length} buy fill(s) and ${sf.length} sell fill(s). Alpaca is the truth; our records are being checked.`);
      for (const o of brokerFills) L.push(`- Alpaca ${o.side} fill: ${o.symbol} x${o.filled_qty} @ ${usd(num(o.filled_avg_price))} at ${String(o.filled_at).slice(0, 16).replace('T', ' ')}Z`);
    }
  }
  if (account) {
    const first = await q1(`SELECT spy FROM equity_snaps WHERE spy IS NOT NULL AND ts >= $1::date ORDER BY ts LIMIT 1`, [PROFILE === 'test' ? '2000-01-01' : PILOT_START]);
    const last = await q1(`SELECT spy FROM equity_snaps WHERE spy IS NOT NULL ORDER BY ts DESC LIMIT 1`);
    const spyRet = first && last && num(first.spy) > 0 ? num(last.spy) / num(first.spy) - 1 : null;
    L.push('', `PORTFOLIO: ${usd(account.equity)} (${pct(account.equity / START_EQUITY - 1)} vs ${usd(START_EQUITY)} start). SPY since pilot start: ${spyRet === null ? 'not available yet' : pct(spyRet)}. Cash ${usd(account.cash)}.`);
  } else L.push('', 'PORTFOLIO: Alpaca unavailable when this report was built.');

  L.push('', `MARKET CONTEXT: ${contextLine(await fetchContext(d.alpaca, m.now))}`);
  L.push('', `CONDITIONS IN FORCE: ${describeConditions(cfg)}`);
  const mails = await q(`SELECT subject, authorised, verdict, received_at FROM emails WHERE direction='in' AND received_at >= $1 ORDER BY id`, [since]);
  L.push(`EMAILS RECEIVED since last report: ${mails.length}`); for (const e of mails) L.push(`- "${String(e.subject).slice(0, 80)}" - ${e.authorised ? 'authorised' : 'ignored'}${e.verdict ? ' (' + e.verdict + ')' : ''}`);

  if (!bought.length) {
    L.push('', !sold.length ? 'QUIET PERIOD: nothing was bought or sold. Why:' : 'NO NEW BUYS since the last report. Why:', ...(await whyNothing(since)));
  }
  const errs = await q(`SELECT where_, message FROM errors WHERE ts >= $1 ORDER BY id DESC LIMIT 8`, [since]);
  const fails = plainErrors(errs);
  L.push('', `PROBLEMS since last report: ${fails.length ? fails.reduce((a, f) => a + f.n, 0) : 'none'}`); for (const f of fails) L.push(`- ${f.text}${f.n > 1 ? ` (x${f.n})` : ''}`);
  const cost = await modelCost(since);
  L.push('', 'COST:', ...cost.lines.map(x => '- ' + x), `- list-price equivalent total ${usd(cost.list)}; actually paid $0.00 (free tier)`);
  for (const x of cfg.extra_report_content) L.push('', `EXTRA (requested): ${x}`);
  L.push('', BUILT_BY_LINE);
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

const GATE_WORDS: Record<string, string> = {
  date_window: 'orders are only allowed on trading days inside the pilot window', market_closed: 'the market was closed', open_blackout: 'inside the first minutes after the open', close_blackout: 'inside the last minutes before the close', inbox_stale: 'the mailbox had not been read recently',
  stale_news: 'the story was too old or had no publish time', dead_link: 'the article link did not open', quote_not_in_text: 'the AI quote was not found in the article', symbol_mismatch: 'the AI named a different company than the story is about', bad_data: 'a price or score from a data source was missing or invalid',
  direction: 'the news was not positive', priced_in: 'the AI judged the move already priced in', acquisition_target: 'the company is being acquired', confidence: 'the AI confidence was below the bar', combined_trust: 'confidence combined with the source trust score was too low', not_tradable: 'not a tradable US stock on Alpaca',
  price_floor: 'price under $5', liquidity: 'too thinly traded', already_up: 'already up too much today', banned_symbol: 'blocked by an instruction from Karthik', banned_sector: 'blocked by an instruction from Karthik', not_in_only_symbols: 'blocked by an instruction from Karthik', banned_source: 'blocked by an instruction from Karthik', free_text_veto: 'blocked by one of Karthik\'s written rules',
  duplicate_event: 'already bought on this story', duplicate_symbol: 'already holding this stock', max_positions: 'already at the maximum number of positions', sector_cap: 'already at the limit for this sector', daily_buy_cap: 'daily buy limit reached', daily_loss: 'the account was down too much today', halted: 'buying is halted by an instruction from Karthik',
  market_weak: 'the whole market was falling sharply', sector_weak: 'its sector was falling sharply',
  event_type: 'analyst opinions are not traded', weak_product_news: 'product or milestone news needs very high confidence', learned_block: 'this source and story type has been losing for us, so it is paused', suspicious_text: 'the article text tried to give the system instructions', no_size: 'no whole share fits inside the size and cash limits',
};
/** Plain-English reasons nothing was bought, from what the scans actually saw since the last report. */
export async function whyNothing(since: string): Promise<string[]> {
  const out: string[] = [];
  try {
    const d0 = since.slice(0, 10);
    const f = await q(`SELECT stage, sum(n)::int n FROM funnel WHERE day >= $1::date GROUP BY stage`, [d0]); const g = (s: string) => Number(f.find((x: any) => x.stage === s)?.n ?? 0);
    const rj = await q(`SELECT stage, reason, sum(n)::int n FROM rejections WHERE day >= $1::date GROUP BY stage, reason ORDER BY 3 DESC`, [d0]);
    const sum = (pred: (r: any) => boolean) => rj.filter(pred).reduce((a: number, r: any) => a + Number(r.n), 0);
    const cands = await q(`SELECT symbol, source, event_type, gate, reason, confidence FROM candidates WHERE status='rejected' AND created_at >= $1 AND gate IS NOT NULL ORDER BY confidence DESC NULLS LAST LIMIT 6`, [since]);
    const scans = g('scan_runs');
    if (!scans) out.push('- No news scan ran in this period (the market was closed, or it is outside the trading window), so there was nothing to trade on.');
    else out.push(`- ${scans} scan(s) read ${g('fetched')} stories: ${sum(r => r.stage === 'dedupe')} were repeats, ${sum(r => r.stage === 'prefilter')} had no company ticker or were too old, ${sum(r => r.stage === 'screen')} were not a specific company event; ${g('judged')} were judged by the AI and ${g('passed_gates')} passed every rule.`);
    if (cands.length) { for (const c of cands) out.push(`- Turned down: ${c.symbol} (${c.source}, ${String(c.event_type ?? 'n/a').replace(/_/g, ' ')}${c.confidence !== null ? ', confidence ' + num(c.confidence).toFixed(2) : ''}): ${GATE_WORDS[c.gate] ?? c.gate}${c.reason ? ' - ' + String(c.reason).slice(0, 90) : ''}`); }
    else if (scans) out.push('- No story reached the AI judge with a clear company event, so none got as far as the trading rules.');
    const top = rj.filter((r: any) => r.stage === 'screen').slice(0, 3); if (top.length) out.push('- Most common reasons stories were dropped before judging: ' + top.map((r: any) => String(r.reason).replace(/\.$/, '') + ' (' + r.n + ')').join('; ') + '.');
  } catch { out.push('- The reason details could not be read from the database just now.'); }
  return out;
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
