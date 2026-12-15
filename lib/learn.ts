// The feedback loop in plain words. Every closed trade updates trust (reconcile.ts). From that record we now also:
//  1. pause a source + story type that keeps losing (a gate in rules.ts, thresholds in the config table),
//  2. show the judge our own track record for the source it is reading,
//  3. explain each closed trade as a one-line lesson on the Learning page.
import { q } from './db';
import { DEFAULTS } from './config';

export interface PairRecord { source: string; event_type: string; n: number; wins: number; avgRet: number; pnl: number; paused: boolean }

/** Win rate below the threshold after enough trades = paused. Pure, so it can be tested. */
export function isPaused(wins: number, n: number, minTrades = DEFAULTS.learn_min_trades, minWinRate = DEFAULTS.learn_min_winrate): boolean {
  return n >= minTrades && wins / n < minWinRate;
}

export async function pairRecords(): Promise<PairRecord[]> {
  const rows = await q(`SELECT source, event_type, count(*)::int n, count(*) FILTER (WHERE win)::int wins, coalesce(avg(ret),0)::float avg_ret, coalesce(sum(pnl),0)::float pnl FROM trades WHERE status='closed' AND win IS NOT NULL AND dry=false GROUP BY 1,2 ORDER BY 1,2`);
  return rows.map((r: any) => ({ source: r.source, event_type: r.event_type, n: r.n, wins: r.wins, avgRet: r.avg_ret, pnl: r.pnl, paused: isPaused(r.wins, r.n) }));
}

/** One short block for the judge: how this source's story types have actually done for us. Never longer than 400 characters. */
export async function trackRecordText(source: string): Promise<string> {
  try {
    const rec = (await pairRecords()).filter(r => r.source === source);
    if (!rec.length) return 'No closed trades from this source yet.';
    return ('Our own closed-trade record for this source (story type: wins of trades, average return): ' + rec.map(r => `${r.event_type} ${r.wins}/${r.n} (${(r.avgRet * 100).toFixed(1)}%)${r.paused ? ' PAUSED' : ''}`).join('; ') + '.').slice(0, 400);
  } catch { return ''; }
}

export interface Lesson { trade_id: number; symbol: string; source: string; event_type: string; closed: any; pnl: number; ret: number; win: boolean; exit_reason: string; sourceTrust: number | null; pairTrust: number | null; text: string }

export async function lessons(limit = 30): Promise<Lesson[]> {
  const recs = await pairRecords(); const key = (s: string, e: string) => s + '|' + e;
  const rows = await q(`SELECT t.id, t.symbol, t.source, t.event_type, t.exit_time, t.pnl, t.ret, t.win, t.exit_reason, t.confidence, l.source_trust, l.pair_trust FROM trades t LEFT JOIN trust_log l ON l.trade_id = t.id WHERE t.status='closed' AND t.win IS NOT NULL AND t.dry=false ORDER BY t.exit_time DESC NULLS LAST, t.id DESC LIMIT ${Math.max(1, Math.min(100, limit))}`);
  return rows.map((r: any) => {
    const pr = recs.find(x => key(x.source, x.event_type) === key(r.source, r.event_type)); const ret = Number(r.ret) * 100; const why = String(r.exit_reason ?? '').replace(/_/g, ' ');
    const how = r.win ? `beat SPY (${ret >= 0 ? '+' : ''}${ret.toFixed(1)}%)` : `did not beat SPY (${ret >= 0 ? '+' : ''}${ret.toFixed(1)}%)`;
    const effect = pr ? (pr.paused ? `${r.source} ${r.event_type} stories are now PAUSED (won ${pr.wins} of ${pr.n}).` : `${r.source} ${r.event_type} record is now ${pr.wins} of ${pr.n}; ${r.win ? 'trust rises a little' : 'trust falls a little'}.`) : '';
    return { trade_id: r.id, symbol: r.symbol, source: r.source, event_type: r.event_type, closed: r.exit_time, pnl: Number(r.pnl), ret: Number(r.ret), win: !!r.win, exit_reason: r.exit_reason, sourceTrust: r.source_trust === null ? null : Number(r.source_trust), pairTrust: r.pair_trust === null ? null : Number(r.pair_trust), text: `${r.symbol} ${how}, ended by ${why || 'exit'}. ${effect}` };
  });
}
