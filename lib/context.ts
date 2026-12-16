// Market and sector context from free Alpaca prices: how the whole market (SPY) and the stock's sector fund are doing today and over three days.
// Plain code, no model. Good company news in a falling market or sector tends to fade, so a buy is skipped in a sharp fall and halved in a mild one.
export const SECTOR_ETF: Record<string, string> = {
  HEALTHCARE: 'XLV', TECHNOLOGY: 'XLK', FINANCIALS: 'XLF', ENERGY: 'XLE', UTILITIES: 'XLU', COMMUNICATIONS: 'XLC', CONSUMER: 'XLY', 'CONSUMER STAPLES': 'XLP', 'INDUSTRIALS & MATERIALS': 'XLI', TRANSPORTATION: 'XLI',
};
export const ALL_ETFS = [...new Set(Object.values(SECTOR_ETF))];
export const etfForSector = (sector: string | null | undefined): string | null => (sector ? SECTOR_ETF[String(sector).toUpperCase()] ?? null : null);

type Bar = { t: string; c: number };
export interface MktCtx { spyDay: number | null; etfs: Record<string, { day: number | null; d3: number | null }> }
export interface CandCtx { spyDay: number | null; etf: string | null; etfDay: number | null; etf3d: number | null }

const finite = (x: any): x is number => typeof x === 'number' && Number.isFinite(x);
/** Day change = latest price against the previous full day's close; three-day change = latest against the close two full days earlier. */
export function changes(bars: Bar[] | undefined, latest: number | undefined, today: string): { day: number | null; d3: number | null } {
  const closes = (bars ?? []).filter(b => b.t.slice(0, 10) < today && finite(b.c) && b.c > 0).map(b => b.c);
  const last = finite(latest) && latest > 0 ? latest : null; if (!closes.length || last === null) return { day: null, d3: null };
  const prev = closes[closes.length - 1]; const ref3 = closes.length >= 3 ? closes[closes.length - 3] : null;
  return { day: last / prev - 1, d3: ref3 ? last / ref3 - 1 : null };
}

export function summarise(bars: Record<string, Bar[]>, latest: Record<string, number>, today: string): MktCtx {
  const out: MktCtx = { spyDay: changes(bars['SPY'], latest['SPY'], today).day, etfs: {} };
  for (const e of ALL_ETFS) out.etfs[e] = changes(bars[e], latest[e], today);
  return out;
}

/** Fetch everything in two calls. Never throws: returns null when the data is unavailable, and the filter then stays neutral. */
export async function fetchContext(alpaca: { bars: Function; latestPrice: Function }, now: Date): Promise<MktCtx | null> {
  try {
    const syms = ['SPY', ...ALL_ETFS]; const start = new Date(now.getTime() - 12 * 86400_000).toISOString();
    const [bars, latest] = await Promise.all([alpaca.bars(syms, start, now.toISOString()), alpaca.latestPrice(syms)]);
    return summarise(bars ?? {}, latest ?? {}, now.toISOString().slice(0, 10));
  } catch { return null; }
}

export function candCtx(mc: MktCtx | null, sector: string | null | undefined): CandCtx | undefined {
  if (!mc) return undefined; const etf = etfForSector(sector); const e = etf ? mc.etfs[etf] : undefined;
  return { spyDay: mc.spyDay, etf, etfDay: e?.day ?? null, etf3d: e?.d3 ?? null };
}

export interface CtxCfg { ctx_block_spy_pct: number; ctx_block_sector_pct: number; ctx_caution_spy_pct: number; ctx_caution_sector_pct: number; ctx_caution_sector3d_pct: number }
const p = (x: number | null) => (x === null ? 'n/a' : (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%');

/** Pure decision. Unknown numbers never block: missing data leaves the buy to the other rules. */
export function contextDecision(c: CandCtx | undefined, cfg: CtxCfg): { block?: { gate: 'market_weak' | 'sector_weak'; reason: string }; caution: boolean; note: string } {
  if (!c) return { caution: false, note: '' };
  const note = `SPY ${p(c.spyDay)} today${c.etf ? `; ${c.etf} ${p(c.etfDay)} today, ${p(c.etf3d)} over 3 days` : ''}`;
  if (c.spyDay !== null && c.spyDay <= -cfg.ctx_block_spy_pct / 100) return { block: { gate: 'market_weak', reason: `the whole market is falling sharply (${note})` }, caution: false, note };
  if (c.etfDay !== null && c.etfDay <= -cfg.ctx_block_sector_pct / 100) return { block: { gate: 'sector_weak', reason: `its sector is falling sharply (${note})` }, caution: false, note };
  const caution = (c.spyDay !== null && c.spyDay <= -cfg.ctx_caution_spy_pct / 100) || (c.etfDay !== null && c.etfDay <= -cfg.ctx_caution_sector_pct / 100) || (c.etf3d !== null && c.etf3d <= -cfg.ctx_caution_sector3d_pct / 100);
  return { caution, note: caution ? note + ' (position size halved)' : note };
}

/** One line for the daily report. */
export function contextLine(mc: MktCtx | null): string {
  if (!mc || mc.spyDay === null) return 'market and sector prices were unavailable when this report was built.';
  const ranked = Object.entries(mc.etfs).filter(([, v]) => v.day !== null).sort((a, b) => (b[1].day as number) - (a[1].day as number));
  const best = ranked[0], worst = ranked[ranked.length - 1];
  return `SPY ${p(mc.spyDay)} today.${best ? ` Strongest sector fund ${best[0]} ${p(best[1].day)}, weakest ${worst[0]} ${p(worst[1].day)}.` : ''} Buys are skipped when SPY is down 1.5% or more, or the stock's sector fund 2% or more, and halved on milder weakness.`;
}
