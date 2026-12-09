import type { Deps } from './deps';

export interface MarketState {
  now: Date; today: string; isOpen: boolean; tradingDays: string[]; tradingDayOk: boolean;
  openAt: Date | null; closeAt: Date | null; minutesSinceOpen: number; minutesToClose: number;
}

const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export { addDays };

/** Alpaca calendar `open`/`close` are local ET "HH:MM"; December is EST (UTC-5) but derive the offset from the clock string to stay correct. */
function etToDate(day: string, hhmm: string, clockTs: string): Date {
  const off = clockTs.match(/([+-]\d{2}:\d{2})$/)?.[1] ?? '-05:00';
  return new Date(`${day}T${hhmm}:00${off}`);
}

export async function marketState(d: Deps): Promise<MarketState> {
  const clock = await d.alpaca.clock();
  const today = clock.timestamp.slice(0, 10);
  const now = new Date(clock.timestamp);
  const cal = await d.alpaca.calendar(addDays(today, -14), addDays(today, 14));
  const tradingDays = cal.map(c => c.date);
  const row = cal.find(c => c.date === today);
  const openAt = row ? etToDate(today, row.open, clock.timestamp) : null;
  const closeAt = row ? etToDate(today, row.close, clock.timestamp) : null;
  return {
    now, today, isOpen: clock.is_open, tradingDays, tradingDayOk: !!row,
    openAt, closeAt,
    minutesSinceOpen: openAt ? (now.getTime() - openAt.getTime()) / 60000 : -1,
    minutesToClose: closeAt ? (closeAt.getTime() - now.getTime()) / 60000 : -1,
  };
}

export function prevTradingDay(m: MarketState, day: string): string | null {
  const before = m.tradingDays.filter(x => x < day); return before.length ? before[before.length - 1] : null;
}
/** The date that is N trading days after `day` (uses the calendar the state holds). */
export function addTradingDays(m: MarketState, day: string, n: number): string | null {
  const list = m.tradingDays.filter(x => x > day); return list.length >= n ? list[n - 1] : null;
}
