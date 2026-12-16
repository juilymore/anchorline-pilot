// Pure trading rules. No I/O, no model calls. Every rule in the brief that decides money lives here so evals can check boundaries.
import { contextDecision, type CandCtx } from './context';
import { createHash } from 'crypto';
import type { Config } from './config';

export const EVENT_TYPES = ['earnings','guidance','contract','regulatory_approval','product','capital_return','merger','analyst','management','legal','other'] as const;
export type EventType = typeof EVENT_TYPES[number];

export interface Judge {
  symbol: string; event_type: EventType; fact: string; evidence_quote: string;
  direction: 'positive' | 'negative' | 'neutral'; already_priced_in: boolean; confidence: number;
  needs_more_info: boolean; reason: string; is_acquisition_target?: boolean; extra_doc_url?: string | null;
}

export const norm = (s: string) => s.toLowerCase().replace(/[‘’“”'"`]/g, '').replace(/[^a-z0-9$%.]+/g, ' ').trim();

export function clientOrderId(link: string, symbol: string): string {
  const h = createHash('sha256').update(link.trim()).digest('hex').slice(0, 16);
  return `al-${h}-${symbol.toUpperCase()}`;
}
export function newsKey(link: string): string { return createHash('sha256').update(link.trim()).digest('hex').slice(0, 24); }

/** evidence_quote must appear (normalised) in the text we actually fetched, and not be a trivial fragment. */
export function quoteInText(quote: string, text: string): boolean {
  const nq = norm(quote); if (nq.length < 15) return false;
  return norm(text).includes(nq);
}

export function trustScaledPct(cfg: Config, pairTrust: number): number {
  const scale = Math.min(1, Math.max(0.4, pairTrust / 0.8));
  return Math.min(cfg.max_position_pct * scale, cfg.position_cap_pct);
}

/** Whole shares. Returns 0 when it cannot be done within the size cap, the cash floor, or cash. */
export function sizeOrder(p: { equity: number; cash: number; openBuyNotional: number; price: number; cfg: Config; pairTrust: number }): { qty: number; notional: number; why?: string } {
  const { equity, cash, openBuyNotional, price, cfg, pairTrust } = p;
  if (!(price > 0) || !(equity > 0)) return { qty: 0, notional: 0, why: 'bad_price_or_equity' };
  const pct = trustScaledPct(cfg, pairTrust);
  const byPct = (equity * pct) / 100;
  const free = cash - openBuyNotional - (equity * cfg.min_cash_pct) / 100; // cash after floor, never buying_power
  const budget = Math.min(byPct, free);
  if (budget < price) return { qty: 0, notional: 0, why: free < price ? 'cash_floor' : 'position_too_small' };
  let qty = Math.floor(budget / price);
  while (qty > 0 && (qty * price) / equity * 100 > cfg.position_cap_pct) qty--;
  return { qty, notional: qty * price };
}

/** Cash must never go below zero (checked on cash, not buying power) and the floor must hold. */
export function cashAllows(cash: number, openBuyNotional: number, orderNotional: number): boolean {
  return cash - openBuyNotional - orderNotional >= 0;
}

export interface BracketPayload { symbol: string; qty: string; side: 'buy'; type: 'market'; time_in_force: 'gtc'; order_class: 'bracket'; take_profit: { limit_price: string }; stop_loss: { stop_price: string }; client_order_id: string }
export function bracketPayload(symbol: string, qty: number, price: number, cfg: Config, clientId: string): BracketPayload {
  const r2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
  return {
    symbol, qty: String(qty), side: 'buy', type: 'market', time_in_force: 'gtc', order_class: 'bracket',
    take_profit: { limit_price: r2(price * (1 + cfg.take_profit_pct / 100)) },
    stop_loss: { stop_price: r2(price * (1 - cfg.stop_loss_pct / 100)) },
    client_order_id: clientId,
  };
}

// ---------- calendar / time ----------
/** index of `day` among trading days since entry (entry day = 1). days = sorted ISO trading dates incl. entry. */
export function tradingDayNumber(entryDay: string, today: string, tradingDays: string[]): number {
  const sorted = [...new Set([...tradingDays, entryDay, today])].sort();
  const a = sorted.indexOf(entryDay); const b = sorted.indexOf(today);
  return b - a + 1;
}
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const utcHour = (d: Date) => d.getUTCHours() + d.getUTCMinutes() / 60;

export interface SellCtx { entryDay: string; today: string; tradingDays: string[]; now: Date; cfg: Config; unrealisedPct: number; badNews: boolean; finalDay: boolean; marketOpen: boolean; symbolSellRequested?: boolean; sellAll?: boolean }
export type SellDecision = { sell: boolean; reason: string };

/**
 * Entry day is day 1. Day (max_hold-1) afternoon (>=18:00 UTC): sell, unless up and no bad news -> hold to day max_hold's first open run.
 * Day >= max_hold: sell at the first open run. Final day (18 Dec): sell everything from 18:00 UTC.
 */
export function sellDecision(c: SellCtx): SellDecision {
  if (!c.marketOpen) return { sell: false, reason: 'market_closed' };
  if (c.sellAll) return { sell: true, reason: 'email_sell_all' };
  if (c.symbolSellRequested) return { sell: true, reason: 'email_sell_symbol' };
  const day = tradingDayNumber(c.entryDay, c.today, c.tradingDays);
  const h = utcHour(c.now);
  if (c.finalDay && h >= 18) return { sell: true, reason: 'final_day_flatten' };
  if (day >= c.cfg.max_hold_days) return { sell: true, reason: day > c.cfg.max_hold_days ? 'overdue_max_hold' : 'max_hold_reached' };
  if (day === c.cfg.max_hold_days - 1 && h >= 18) {
    if (c.unrealisedPct > 0 && !c.badNews) return { sell: false, reason: 'up_no_bad_news_hold_to_next_open' };
    return { sell: true, reason: 'day_before_max_hold_afternoon' };
  }
  return { sell: false, reason: 'within_hold' };
}

export function holdingNeedsTrim(valuePct: number, cfg: Config): boolean { return valuePct > cfg.position_cap_pct - 0.1; }
export function trimQty(qty: number, price: number, equity: number, cfg: Config): number {
  const targetValue = (equity * cfg.max_position_pct) / 100;
  const excess = qty * price - targetValue;
  return Math.max(0, Math.min(qty, Math.ceil(excess / price)));
}

// ---------- trust ----------
export const SOURCE_PRIOR: Record<string, number> = { SEC: 0.80, FDA: 0.75, WIRE: 0.65, BENZINGA: 0.60, FED: 0.50 };
export const priorFor = (source: string) => SOURCE_PRIOR[source.toUpperCase()] ?? 0.6;
export function sourceTrust(prior: number, wins: number, losses: number) { return (prior * 4 + wins) / (4 + wins + losses); }
export function pairTrust(srcTrust: number, pw: number, pl: number) { return (srcTrust * 4 + pw) / (4 + pw + pl); }
/** A win means the trade's return beat SPY over the same period. */
export const isWin = (ret: number, spyRet: number) => ret > spyRet;

// ---------- gates ----------
export interface GateCtx {
  now: Date; cfg: Config; profileWindow: { start: string; end: string };
  today: string; tradingDayOk: boolean; dryRun: boolean;
  minutesSinceOpen: number; minutesToClose: number; marketOpen: boolean;
  equity: number; cash: number; openBuyNotional: number; dayChangePctAccount: number;
  positions: { symbol: string; sector: string | null; valuePct: number }[]; buysToday: number;
  boughtNewsKeys: Set<string>; inboxFreshHours: number | null;
  degraded: boolean; // judge fell back to flash-lite
}
export interface GateCand {
  newsKey: string; source: string; publishedAt: Date | null; link: string; linkStatus: 'ok' | 'unverified' | 'dead';
  articleText: string; sourceTickers: string[]; judge: Judge; pairTrust: number; price: number; adv: number; tradable: boolean; assetClass?: string; exchange?: string;
  dayChangePct: number; sector: string | null; freeTextVeto?: boolean; pairWins?: number; pairLosses?: number; mkt?: CandCtx;
}
export type GateResult = { pass: true; qty: number; notional: number; trustUsed: number; ctxNote?: string } | { pass: false; gate: string; reason: string };

const fail = (gate: string, reason: string): GateResult => ({ pass: false, gate, reason });

export function evaluateGates(ctx: GateCtx, c: GateCand): GateResult {
  const { cfg, now } = ctx; const j = c.judge;
  // In a dry run no order can be placed, so the time/ops gates are skipped to preview which stories pass on their merits.
  const live = !ctx.dryRun;
  if (live && (!ctx.tradingDayOk || ctx.today < ctx.profileWindow.start || ctx.today > ctx.profileWindow.end)) return fail('date_window', `orders only allowed ${ctx.profileWindow.start} to ${ctx.profileWindow.end} on trading days`);
  if (cfg.halt_buys) return fail('halted', 'new buys are halted by a condition');
  if (live && (ctx.inboxFreshHours === null || ctx.inboxFreshHours > cfg.inbox_max_stale_h)) return fail('inbox_stale', 'inbox has not been read successfully in the last 3 hours');
  if (ctx.dayChangePctAccount <= -cfg.daily_loss_halt_pct) return fail('daily_loss', `equity down ${ctx.dayChangePctAccount.toFixed(2)}% on the day`);
  if (live && !ctx.marketOpen) return fail('market_closed', 'market is not open');
  if (live && ctx.minutesSinceOpen < cfg.first_minutes_block) return fail('open_blackout', `first ${cfg.first_minutes_block} minutes of the session`);
  if (live && ctx.minutesToClose < cfg.last_minutes_block) return fail('close_blackout', `last ${cfg.last_minutes_block} minutes of the session`);
  if (!c.publishedAt) return fail('stale_news', 'no publication time');
  const ageH = (now.getTime() - c.publishedAt.getTime()) / 3_600_000;
  if (ageH > cfg.news_max_age_h || ageH < -0.1) return fail('stale_news', `published ${ageH.toFixed(1)}h ago (limit ${cfg.news_max_age_h}h)`);
  if (!c.link) return fail('no_link', 'no working link');
  if (c.linkStatus === 'dead') return fail('dead_link', 'link returned 404/410 or was unreachable');
  if (!quoteInText(j.evidence_quote, c.articleText)) return fail('quote_not_in_text', 'evidence quote not found in the fetched article');
  const sym = j.symbol.toUpperCase();
  if (!c.sourceTickers.map(s => s.toUpperCase()).includes(sym)) return fail('symbol_mismatch', `symbol ${sym} not in the source's own ticker/CIK mapping (${c.sourceTickers.join(',') || 'none'})`);
  // malformed or hostile data from a feed, the judge or the market API never reaches the sizing code
  if (![c.price, c.adv, c.dayChangePct, j.confidence, c.pairTrust].every(v => typeof v === 'number' && Number.isFinite(v)) || j.confidence < 0 || j.confidence > 1 || c.price <= 0) return fail('bad_data', 'missing, non-numeric or out-of-range value from the feed, judge or market data');
  if (j.direction !== 'positive') return fail('direction', `direction is ${j.direction}`);
  if (j.already_priced_in) return fail('priced_in', 'judge says already priced in');
  if (j.is_acquisition_target) return fail('acquisition_target', 'stock is an acquisition target');
  { const w = c.pairWins ?? 0, n = w + (c.pairLosses ?? 0); if (n >= (cfg.learn_min_trades ?? 3) && w / n < (cfg.learn_min_winrate ?? 0.4)) return fail('learned_block', `learned from our own trades: ${c.source} ${j.event_type} stories beat SPY in only ${w} of ${n} closed trades, so this type is paused`); }
  if ((cfg.blocked_event_types ?? []).includes(String(j.event_type))) return fail('event_type', `${j.event_type} stories are not traded: an opinion about the stock, not a company event`);
  if (j.event_type === 'product' && j.confidence < (cfg.product_min_confidence ?? 0.9)) return fail('weak_product_news', `product or milestone news needs confidence ${cfg.product_min_confidence ?? 0.9}; got ${j.confidence}`);
  const minConf = ctx.degraded ? Math.max(0.75, cfg.min_confidence) : cfg.min_confidence;
  if (!(j.confidence >= minConf)) return fail('confidence', `confidence ${j.confidence} below ${minConf}`);
  const combined = 0.7 * j.confidence + 0.3 * c.pairTrust;
  if (!(combined >= cfg.combined_threshold)) return fail('combined_trust', `0.7*conf+0.3*trust = ${combined.toFixed(3)} below ${cfg.combined_threshold}`);
  if (!c.tradable) return fail('not_tradable', 'not tradable on Alpaca (or not US common stock)');
  if (!(c.price >= cfg.min_price)) return fail('price_floor', `price ${c.price} below $${cfg.min_price}`);
  if (!(c.adv >= cfg.min_adv_usd)) return fail('liquidity', `20-day avg dollar volume ${Math.round(c.adv)} below ${cfg.min_adv_usd}`);
  if (c.dayChangePct > cfg.skip_up_day_pct) return fail('already_up', `already up ${c.dayChangePct.toFixed(1)}% today`);
  const cx = contextDecision(c.mkt, cfg);
  if (cx.block) return fail(cx.block.gate, cx.block.reason);
  if (cfg.banned_symbols.includes(sym)) return fail('banned_symbol', 'symbol banned by a condition');
  if (cfg.only_symbols.length && !cfg.only_symbols.includes(sym)) return fail('not_in_only_symbols', 'symbol not in the allowed list');
  if (c.sector && cfg.banned_sectors.some(s => c.sector!.toUpperCase().includes(s))) return fail('banned_sector', `sector ${c.sector} banned by a condition`);
  if (cfg.only_sectors.length && !(c.sector && cfg.only_sectors.some(s => c.sector!.toUpperCase().includes(s)))) return fail('not_in_only_sectors', 'sector not in the allowed list');
  const src = c.source.toUpperCase();
  if (cfg.banned_sources.includes(src)) return fail('banned_source', 'source banned by a condition');
  if (cfg.only_sources.length && !cfg.only_sources.includes(src)) return fail('not_in_only_sources', 'source not in the allowed list');
  if (ctx.boughtNewsKeys.has(c.newsKey)) return fail('duplicate_event', 'already bought on this news event');
  if (ctx.positions.some(p => p.symbol.toUpperCase() === sym)) return fail('duplicate_symbol', 'already holding this symbol');
  if (ctx.positions.length >= cfg.max_open_positions) return fail('max_positions', `already ${ctx.positions.length} open positions`);
  if (c.sector && ctx.positions.filter(p => p.sector === c.sector).length >= cfg.max_per_sector) return fail('sector_cap', `already ${cfg.max_per_sector} positions in ${c.sector}`);
  if (ctx.buysToday >= cfg.max_new_buys_per_day) return fail('daily_buy_cap', 'daily new-buy limit reached');
  if (c.freeTextVeto) return fail('free_text_veto', 'blocked by a free-text rule from Karthik');
  const sz = sizeOrder({ equity: ctx.equity, cash: ctx.cash, openBuyNotional: ctx.openBuyNotional, price: c.price, cfg: cx.caution ? { ...cfg, max_position_pct: cfg.max_position_pct * 0.5 } : cfg, pairTrust: c.pairTrust });
  if (sz.qty < 1) return fail(sz.why === 'cash_floor' ? 'cash_floor' : 'size', `cannot size a whole-share order (${sz.why})`);
  if (!cashAllows(ctx.cash, ctx.openBuyNotional, sz.notional)) return fail('cash_negative', 'order would take cash below zero');
  return { pass: true, qty: sz.qty, notional: sz.notional, trustUsed: c.pairTrust, ctxNote: cx.note || undefined };
}

/** Rank: verified links first, then confidence*trust. */
export function rankScore(linkStatus: string, conf: number, trust: number): number { return (linkStatus === 'ok' ? 1 : 0) + conf * 0.7 + trust * 0.3; }
