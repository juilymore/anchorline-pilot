// Step 2: reconcile trades from Alpaca fills (including stops that fired without us), learn trust, re-price rejected candidates.
import type { Deps } from './deps';
import type { MarketState } from './market';
import { addTradingDays } from './market';
import { q, q1 } from './db';
import { num } from './alpaca';
import { priorFor, sourceTrust, pairTrust, isWin } from './rules';

export async function trustFor(source: string, eventType: string): Promise<{ source: number; pair: number; sw: number; sl: number; pw: number; pl: number }> {
  const rows = await q(`SELECT source, event_type, win FROM trades WHERE win IS NOT NULL AND source=$1`, [source]);
  const sw = rows.filter(r => r.win).length, sl = rows.length - sw;
  const pr = rows.filter(r => r.event_type === eventType); const pw = pr.filter(r => r.win).length, pl = pr.length - pw;
  const s = sourceTrust(priorFor(source), sw, sl);
  return { source: s, pair: pairTrust(s, pw, pl), sw, sl, pw, pl };
}

async function spyAt(d: Deps, isoDay: string): Promise<number | null> {
  try {
    const b = await d.alpaca.bars(['SPY'], isoDay + 'T00:00:00Z', new Date(new Date(isoDay + 'T00:00:00Z').getTime() + 4 * 86400_000).toISOString());
    const bar = (b['SPY'] ?? []).find(x => x.t.slice(0, 10) >= isoDay); return bar ? bar.c : null;
  } catch { return null; }
}
const spyNow = async (d: Deps): Promise<number | null> => { try { return (await d.alpaca.latestPrice(['SPY']))['SPY'] ?? null; } catch { return null; } };

export async function reconcile(d: Deps, m: MarketState): Promise<{ filled: number; closed: number; cancelled: number; repriced: number }> {
  const out = { filled: 0, closed: 0, cancelled: 0, repriced: 0 };
  const trades = await q(`SELECT * FROM trades WHERE status IN ('pending','open','closing') AND dry=false`);
  if (trades.length) {
    const positions = await d.alpaca.positions(); const orders = await d.alpaca.orders('status=all&limit=300&nested=true&direction=desc');
    for (const t of trades) {
      const buy = orders.find((o: any) => o.client_order_id === t.client_order_id);
      if (t.status === 'pending') {
        if (!buy) continue;
        if (buy.status === 'filled') {
          const fillPx = num(buy.filled_avg_price); const spy = await spyNow(d);
          await q(`UPDATE trades SET status='open', entry_price=$2, entry_time=$3, entry_day=$4, order_id=$5, qty=$6, spy_entry=$7 WHERE id=$1`, [t.id, fillPx, buy.filled_at, String(buy.filled_at).slice(0, 10), buy.id, num(buy.filled_qty), spy]);
          out.filled++;
        } else if (['canceled', 'expired', 'rejected'].includes(buy.status)) {
          await q(`UPDATE trades SET status='cancelled', exit_reason=$2 WHERE id=$1`, [t.id, `entry ${buy.status}`]); out.cancelled++;
        }
        continue;
      }
      // open/closing: closed when no position remains
      const pos = positions.find((p: any) => p.symbol === t.symbol);
      if (pos) continue;
      const entryTime = t.entry_time ? new Date(t.entry_time).toISOString() : null;
      const sells = orders.flatMap((o: any) => [o, ...(o.legs ?? [])]).filter((o: any) => o.symbol === t.symbol && o.side === 'sell' && o.status === 'filled' && (!entryTime || o.filled_at >= entryTime));
      const sQty = sells.reduce((a: number, o: any) => a + num(o.filled_qty), 0);
      if (!sQty) continue; // position gone but no fills visible yet; next run
      const exitPx = sells.reduce((a: number, o: any) => a + num(o.filled_avg_price) * num(o.filled_qty), 0) / sQty;
      const last = sells.sort((a: any, b: any) => (a.filled_at < b.filled_at ? 1 : -1))[0];
      const qty = num(t.qty) || sQty; const pnl = (exitPx - num(t.entry_price)) * qty; const ret = exitPx / num(t.entry_price) - 1;
      const exitDay = String(last.filled_at).slice(0, 10); const spyEntry = num(t.spy_entry); const spyExit = exitDay === m.today ? await spyNow(d) : await spyAt(d, exitDay);
      const spyRet = spyEntry > 0 && spyExit ? spyExit / spyEntry - 1 : 0;
      const win = isWin(ret, spyRet);
      const reason = t.exit_reason ?? (last.type === 'stop' || last.order_type === 'stop' ? 'stop_loss_filled' : last.order_type === 'limit' ? 'take_profit_filled' : 'sold');
      await q(`UPDATE trades SET status='closed', exit_price=$2, exit_time=$3, exit_reason=$4, exit_order_id=$5, pnl=$6, ret=$7, spy_ret=$8, win=$9 WHERE id=$1`, [t.id, exitPx, last.filled_at, reason, last.id, pnl, ret, spyRet, win]);
      const tr = await trustFor(t.source, t.event_type);
      await q(`INSERT INTO trust_log(trade_id,source,event_type,win,source_trust,pair_trust) VALUES($1,$2,$3,$4,$5,$6)`, [t.id, t.source, t.event_type, win, tr.source, tr.pair]);
      out.closed++;
    }
  }
  out.repriced = await repriceLedger(d, m);
  try { const a = await d.alpaca.account(); await q('INSERT INTO equity_snaps(equity,cash,spy) VALUES($1,$2,$3)', [a.equity, a.cash, await spyNow(d)]); } catch {}
  return out;
}

/** Rejected candidates: price again 3 trading days later against SPY; keep going after the pilot until all are priced. */
export async function repriceLedger(d: Deps, m: MarketState): Promise<number> {
  const rows = await q(`SELECT id, symbol, price_at, spy_at, day FROM candidates WHERE status='rejected' AND outcome IS NULL AND day IS NOT NULL ORDER BY id LIMIT 40`);
  let n = 0;
  for (const r of rows) {
    if (Date.now() > d.deadlineMs) break;
    const day = String(r.day).slice(0, 10);
    const due = addTradingDays(m, day, 3);
    if (due === null || due > m.today || (due === m.today && m.isOpen)) continue; // not yet 3 trading days later
    try {
      if (!(num(r.price_at) > 0)) { await q(`UPDATE candidates SET outcome='not_priceable', repriced_at=now() WHERE id=$1`, [r.id]); n++; continue; }
      const bars = await d.alpaca.bars([r.symbol], due + 'T00:00:00Z', new Date(new Date(due + 'T00:00:00Z').getTime() + 4 * 86400_000).toISOString());
      const bar = (bars[r.symbol] ?? []).find(x => x.t.slice(0, 10) >= due);
      const spyLater = await spyAt(d, due);
      if (!bar) { await q(`UPDATE candidates SET outcome='not_priceable', repriced_at=now() WHERE id=$1`, [r.id]); n++; continue; }
      const ret = bar.c / num(r.price_at) - 1; const spyRet = num(r.spy_at) > 0 && spyLater ? spyLater / num(r.spy_at) - 1 : 0;
      await q(`UPDATE candidates SET price_later=$2, ret=$3, spy_ret=$4, outcome=$5, repriced_at=now() WHERE id=$1`, [r.id, bar.c, ret, spyRet, ret > spyRet ? 'would_have_won' : 'would_have_lost']); n++;
    } catch { /* try again next run */ }
  }
  return n;
}
