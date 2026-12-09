// Step 1: forced and time-based sells, plus limit trims. Must keep working with only Alpaca up (DB is optional here).
import type { Deps } from './deps';
import type { MarketState } from './market';
import type { Config } from './config';
import { sellDecision, holdingNeedsTrim, trimQty } from './rules';
import { q, logError } from './db';
import { num } from './alpaca';

const NEG = /downgrad|lawsuit|sued|investigation|probe|subpoena|recall|plunge|slump|bankrupt|delist|going concern|fraud|offering|warning|halt|miss(?:es|ed)?\b|cuts?\b guidance|lowers? guidance/i;

export interface Holding { symbol: string; qty: number; price: number; marketValue: number; entryDay: string; entryPrice: number; tradeId?: number; protectedBy?: string }
export interface ExitResult { sold: { symbol: string; reason: string }[]; trimmed: { symbol: string; qty: number }[]; failed: { symbol: string; error: string }[]; checked: number; dbUsed: boolean }

async function loadHoldings(d: Deps, m: MarketState): Promise<{ holdings: Holding[]; dbOk: boolean; equity: number }> {
  const [positions, account] = await Promise.all([d.alpaca.positions(), d.alpaca.account()]);
  let trades: any[] | null = null;
  try { trades = await q(`SELECT id, symbol, entry_day, entry_price FROM trades WHERE status IN ('open','pending','closing')`); } catch (e) { await logError('exits.loadTrades', e); }
  let fills: any[] = [];
  if (!trades || positions.some((p: any) => !trades!.find(t => t.symbol === p.symbol))) {
    try { fills = (await d.alpaca.orders('status=closed&limit=200&nested=false')).filter((o: any) => o.side === 'buy' && o.filled_at && String(o.client_order_id ?? '').startsWith('al-')); } catch {}
  }
  const holdings: Holding[] = positions.map((p: any) => {
    const t = trades?.find(x => x.symbol === p.symbol);
    const f = fills.filter((o: any) => o.symbol === p.symbol).sort((a: any, b: any) => (a.filled_at < b.filled_at ? 1 : -1))[0];
    const entryDay = t?.entry_day ? String(t.entry_day).slice(0, 10) : f ? String(f.filled_at).slice(0, 10) : m.today;
    return { symbol: p.symbol, qty: num(p.qty), price: num(p.current_price), marketValue: num(p.market_value), entryDay, entryPrice: num(t?.entry_price ?? p.avg_entry_price), tradeId: t?.id };
  });
  return { holdings, dbOk: trades !== null, equity: account.equity };
}

async function badNewsFor(d: Deps, symbol: string, since: string, dbOk: boolean): Promise<boolean> {
  try {
    const rows = await d.alpaca.news(since, 30);
    if (rows.some((n: any) => (n.symbols ?? []).includes(symbol) && NEG.test(String(n.headline)))) return true;
    if (dbOk) { const r = await q(`SELECT 1 FROM candidates WHERE symbol=$1 AND judge->>'direction'='negative' AND created_at >= $2::timestamptz LIMIT 1`, [symbol, since]); if (r.length) return true; }
    return false;
  } catch { return true; } // cannot tell -> cautious reading -> treat as bad news
}

async function waitCancelled(d: Deps, ids: string[]): Promise<'ok' | 'filled'> {
  for (let i = 0; i < 8; i++) {
    const os = await Promise.all(ids.map(id => d.alpaca.getOrder(id)));
    if (os.some(o => o.status === 'filled')) return 'filled';
    if (os.every(o => ['canceled', 'expired', 'replaced', 'rejected', 'done_for_day'].includes(o.status) || o.legs?.every?.((l: any) => ['canceled', 'expired'].includes(l.status)))) return 'ok';
    await d.sleep(1000);
  }
  throw new Error('protective orders did not confirm cancelled');
}

/** To sell early: cancel the legs, confirm cancelled, then sell. */
export async function sellPosition(d: Deps, h: Holding, reason: string, qty?: number): Promise<'sold' | 'gone'> {
  const open = (await d.alpaca.openOrders()).filter((o: any) => o.symbol === h.symbol);
  const ids = open.flatMap((o: any) => [o.id, ...(o.legs ?? []).map((l: any) => l.id)]);
  for (const id of ids) await d.alpaca.cancel(id);
  if (open.length && (await waitCancelled(d, open.map((o: any) => o.id))) === 'filled') return 'gone'; // a stop/target fired first
  const pos = (await d.alpaca.positions()).find((p: any) => p.symbol === h.symbol);
  const avail = pos ? num(pos.qty_available ?? pos.qty) : 0; if (avail <= 0) return 'gone';
  const sellQty = Math.min(qty ?? avail, avail);
  const cid = `sx-${h.tradeId ?? h.symbol}-${d.now().toISOString().slice(0, 13).replace(/\D/g, '')}-${qty ? 'trim' : 'all'}`;
  const prior = await d.alpaca.orderByClientId(cid);
  if (!prior) await d.alpaca.submitOrder({ symbol: h.symbol, qty: String(sellQty), side: 'sell', type: 'market', time_in_force: 'day', client_order_id: cid });
  if (h.tradeId && !qty) { try { await q(`UPDATE trades SET status='closing', exit_reason=$2 WHERE id=$1 AND status IN ('open','pending')`, [h.tradeId, reason]); } catch {} }
  return 'sold';
}

async function replaceProtection(d: Deps, h: Holding, remaining: number, cfg: Config) {
  if (remaining < 1) return;
  const base = h.entryPrice > 0 ? h.entryPrice : h.price; const r2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
  const stop = Math.min(base * (1 - cfg.stop_loss_pct / 100), h.price * 0.995); const tp = Math.max(base * (1 + cfg.take_profit_pct / 100), h.price * 1.005);
  await d.alpaca.submitOrder({ symbol: h.symbol, qty: String(remaining), side: 'sell', type: 'limit', time_in_force: 'gtc', order_class: 'oco', take_profit: { limit_price: r2(tp) }, stop_loss: { stop_price: r2(stop) } });
}

export async function runExits(d: Deps, m: MarketState, cfg: Config, actions: { sellAll?: boolean; sellSymbols?: string[] }): Promise<ExitResult> {
  const res: ExitResult = { sold: [], trimmed: [], failed: [], checked: 0, dbUsed: true };
  const { holdings, dbOk, equity } = await loadHoldings(d, m); res.dbUsed = dbOk; res.checked = holdings.length;
  const finalDay = m.today >= d.window.final;
  for (const h of holdings) {
    if (Date.now() > d.deadlineMs) break;
    try {
      const entryIso = new Date(h.entryDay + 'T00:00:00Z').toISOString();
      const unrealisedPct = h.entryPrice > 0 ? ((h.price - h.entryPrice) / h.entryPrice) * 100 : 0;
      const dayNum = m.tradingDays; void dayNum;
      const needsNews = unrealisedPct > 0; // only matters for the hold-over decision
      const bad = needsNews ? await badNewsFor(d, h.symbol, entryIso, dbOk) : false;
      const dec = sellDecision({ entryDay: h.entryDay, today: m.today, tradingDays: m.tradingDays, now: m.now, cfg, unrealisedPct, badNews: bad, finalDay, marketOpen: m.isOpen, sellAll: actions.sellAll, symbolSellRequested: actions.sellSymbols?.includes(h.symbol) });
      if (dec.sell) {
        const r = await sellPosition(d, h, dec.reason);
        if (r === 'sold') res.sold.push({ symbol: h.symbol, reason: dec.reason });
        continue;
      }
      // limit trim: a holding that drifted past 9.9% of equity is trimmed back to target
      const pct = (h.marketValue / equity) * 100;
      if (m.isOpen && holdingNeedsTrim(pct, cfg)) {
        const tq = trimQty(h.qty, h.price, equity, cfg);
        if (tq >= 1 && tq < h.qty) {
          const r = await sellPosition(d, h, 'trim_over_cap', tq);
          if (r === 'sold') {
            await d.sleep(1500); await replaceProtection(d, h, h.qty - tq, cfg);
            res.trimmed.push({ symbol: h.symbol, qty: tq });
          }
        }
      }
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 200); res.failed.push({ symbol: h.symbol, error: msg });
      await logError(`exits.${h.symbol}`, e);
      if (h.tradeId) { try { await q('UPDATE trades SET sell_fail = sell_fail + 1 WHERE id=$1', [h.tradeId]); } catch {} }
    }
  }
  return res;
}
