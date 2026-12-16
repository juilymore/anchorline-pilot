import { cleanSymbols, cleanNames, cleanRules, sanitizeUntrusted } from './sanitize';
import { z } from 'zod';
import { q } from './db';

/** The one config table. Defaults live here; only an authorised email can change them (stored in `conditions`). */
export interface Config {
  max_position_pct: number;       // target size per position, % of equity
  position_cap_pct: number;       // hard ceiling per position (trim above cap - 0.1)
  min_cash_pct: number;
  max_hold_days: number;
  max_new_buys_per_day: number;
  max_open_positions: number;
  max_per_sector: number;
  stop_loss_pct: number;
  take_profit_pct: number;
  min_confidence: number;
  blocked_event_types: string[];     // story types never traded (opinion, not a company event)
  product_min_confidence: number;
  ctx_block_spy_pct: number;          // skip buys when SPY is down at least this % today
  ctx_block_sector_pct: number;       // skip buys when the stock's sector fund is down at least this % today
  ctx_caution_spy_pct: number;        // halve the position when SPY is down at least this % today
  ctx_caution_sector_pct: number;     // ... or its sector fund is down at least this % today
  ctx_caution_sector3d_pct: number;   // ... or down at least this % over 3 days
  learn_min_trades: number;          // a source + story type with at least this many closed trades ...
  learn_min_winrate: number;         // ... and a win rate below this is paused (learned from our own results)    // product / milestone news needs this much confidence
  combined_threshold: number;     // 0.7*conf + 0.3*trust
  min_price: number;
  min_adv_usd: number;
  skip_up_day_pct: number;
  daily_loss_halt_pct: number;
  first_minutes_block: number;
  last_minutes_block: number;
  news_max_age_h: number;
  inbox_max_stale_h: number;
  halt_buys: boolean;
  banned_symbols: string[];
  only_symbols: string[];
  banned_sectors: string[];
  only_sectors: string[];
  banned_sources: string[];
  only_sources: string[];
  extra_report_content: string[];
  free_text_rules: string[];
}

export const DEFAULTS: Config = {
  max_position_pct: 8, position_cap_pct: 10, min_cash_pct: 5, max_hold_days: 3,
  max_new_buys_per_day: 11, max_open_positions: 11, max_per_sector: 3,
  stop_loss_pct: 4, take_profit_pct: 8, min_confidence: 0.8, blocked_event_types: ['analyst'], product_min_confidence: 0.9, learn_min_trades: 3, learn_min_winrate: 0.4, ctx_block_spy_pct: 1.5, ctx_block_sector_pct: 2, ctx_caution_spy_pct: 0.75, ctx_caution_sector_pct: 1, ctx_caution_sector3d_pct: 2, combined_threshold: 0.65,
  min_price: 5, min_adv_usd: 20_000_000, skip_up_day_pct: 8, daily_loss_halt_pct: 3,
  first_minutes_block: 5, last_minutes_block: 15, news_max_age_h: 18, inbox_max_stale_h: 3,
  halt_buys: false, banned_symbols: [], only_symbols: [], banned_sectors: [], only_sectors: [],
  banned_sources: [], only_sources: [], extra_report_content: [], free_text_rules: [],
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** What an email may ask for. Everything is optional; values are clamped, never trusted. */
export const ChangeSchema = z.object({
  is_change: z.boolean(),
  is_question: z.boolean().optional(),
  question_answer_needed: z.string().optional(),
  max_position_pct: z.number().optional(),
  min_cash_pct: z.number().optional(),
  max_hold_days: z.number().optional(),
  max_new_buys_per_day: z.number().optional(),
  max_open_positions: z.number().optional(),
  stop_loss_pct: z.number().optional(),
  take_profit_pct: z.number().optional(),
  min_confidence: z.number().optional(),
  halt_buys: z.boolean().optional(),
  sell_all: z.boolean().optional(),
  sell_symbols: z.array(z.string()).optional(),
  banned_symbols: z.array(z.string()).optional(),
  only_symbols: z.array(z.string()).optional(),
  banned_sectors: z.array(z.string()).optional(),
  only_sectors: z.array(z.string()).optional(),
  banned_sources: z.array(z.string()).optional(),
  only_sources: z.array(z.string()).optional(),
  extra_report_content: z.array(z.string()).optional(),
  expiry_date: z.string().nullable().optional(),
  free_text_rules: z.array(z.string()).optional(),
  wants_live_account: z.boolean().optional(),
  unclear: z.boolean().optional(),
});
export type Change = z.infer<typeof ChangeSchema>;

export interface ApplyResult { changed: string[]; refused: string[]; clamped: string[]; actions: { sellAll?: boolean; sellSymbols?: string[] } }

/** Pure: merge a parsed change into a config. Clamps ranges, refuses anything against HARD SAFETY. */
export function applyChange(cfg: Config, ch: Change): { cfg: Config; res: ApplyResult } {
  const c: Config = JSON.parse(JSON.stringify(cfg));
  const res: ApplyResult = { changed: [], refused: [], clamped: [], actions: {} };
  const num = (key: keyof Config, v: number | undefined, lo: number, hi: number) => {
    if (v === undefined || !Number.isFinite(v)) return;
    const cl = clamp(v, lo, hi);
    if (cl !== v) res.clamped.push(`${String(key)}: ${v} -> ${cl} (allowed ${lo}-${hi})`);
    if ((c as any)[key] !== cl) { (c as any)[key] = cl; res.changed.push(`${String(key)} = ${cl}`); }
  };
  if (ch.wants_live_account) res.refused.push('Switching to a live account is not allowed: trading is hard-wired to the Alpaca paper host.');
  num('max_position_pct', ch.max_position_pct, 1, 25);
  if (ch.max_position_pct !== undefined) {
    // cap follows target: target + 2 points (8 -> 10), never above 27
    c.position_cap_pct = clamp(c.max_position_pct + 2, 1, 27);
  }
  num('min_cash_pct', ch.min_cash_pct, 0, 100);
  num('max_hold_days', ch.max_hold_days, 1, 10);
  num('max_new_buys_per_day', ch.max_new_buys_per_day, 0, 50);
  num('max_open_positions', ch.max_open_positions, 0, 50);
  num('stop_loss_pct', ch.stop_loss_pct, 0.5, 50);
  num('take_profit_pct', ch.take_profit_pct, 0.5, 100);
  num('min_confidence', ch.min_confidence, 0, 1);
  if (typeof ch.halt_buys === 'boolean' && c.halt_buys !== ch.halt_buys) { c.halt_buys = ch.halt_buys; res.changed.push(`halt_buys = ${ch.halt_buys}`); }
  // every list from an email is validated in code: tickers and names must look like tickers and names; anything else is dropped and reported
  const up = (s: string[]) => cleanSymbols(s).ok;
  const lst = (key: 'banned_symbols'|'only_symbols'|'banned_sectors'|'only_sectors'|'banned_sources'|'only_sources', v?: string[]) => {
    if (!v) return; const cl = key.endsWith('symbols') ? cleanSymbols(v) : cleanNames(v);
    if (cl.dropped.length) res.refused.push(`${key}: ignored invalid entries (${cl.dropped.slice(0, 5).join(', ')})`);
    c[key] = cl.ok; res.changed.push(`${key} = [${cl.ok.join(', ')}]`);
  };
  lst('banned_symbols', ch.banned_symbols); lst('only_symbols', ch.only_symbols);
  lst('banned_sectors', ch.banned_sectors); lst('only_sectors', ch.only_sectors);
  lst('banned_sources', ch.banned_sources); lst('only_sources', ch.only_sources);
  if (ch.extra_report_content?.length) { const ex = ch.extra_report_content.map(x => sanitizeUntrusted(x, 200)).filter(Boolean); c.extra_report_content = [...c.extra_report_content, ...ex].slice(-10); res.changed.push('extra report content added'); }
  if (ch.free_text_rules?.length) {
    const fr = cleanRules(ch.free_text_rules); if (fr.dropped.length) res.refused.push(`free-text rule refused (looked like an instruction to the system, or too many): ${fr.dropped.slice(0, 3).join(' | ')}`);
    if (fr.ok.length) { c.free_text_rules = [...c.free_text_rules, ...fr.ok].slice(-10); res.changed.push(`free-text rules added (${fr.ok.length})`); }
  }
  if (ch.sell_all) res.actions.sellAll = true;
  if (ch.sell_symbols?.length) { const ss = up(ch.sell_symbols); if (ss.length) res.actions.sellSymbols = ss; }
  return { cfg: c, res };
}

/** Effective config = defaults + all non-expired conditions replayed in order (later overrides earlier). */
export async function loadConfig(today: string): Promise<Config> {
  const rows = await q(`SELECT id, value, expires_on FROM conditions ORDER BY id`);
  let cfg: Config = JSON.parse(JSON.stringify(DEFAULTS));
  for (const r of rows) {
    if (r.expires_on && String(r.expires_on).slice(0, 10) < today) continue;
    const parsed = ChangeSchema.safeParse(r.value);
    if (parsed.success) cfg = applyChange(cfg, parsed.data).cfg;
  }
  return cfg;
}
