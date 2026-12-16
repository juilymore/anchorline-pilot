// In-memory fakes for evals: a fake Alpaca, fake mailer, and deps builder. No network.
import type { Deps } from '../lib/deps';

export interface FakePos { symbol: string; qty: number; price: number; avg: number }
export class FakeAlpaca {
  calls: { fn: string; args: any }[] = [];
  nowIso = '2026-12-15T15:00:00-05:00'.replace('-05:00', '-05:00');
  isOpen = true; equity = 100000; lastEquity = 100000; cash = 100000;
  positions_: FakePos[] = []; open_: any[] = []; orders_: any[] = []; cal: string[] = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
  prices: Record<string, number> = { SPY: 500 }; failPositions = false; newsRows: any[] = [];
  assets: Record<string, any> = {}; barsBySym: Record<string, any[]> = {};
  log = (fn: string, args: any = {}) => this.calls.push({ fn, args });
  async account() { this.log('account'); return { equity: this.equity, last_equity: this.lastEquity, cash: this.cash, buying_power: this.cash * 2, status: 'ACTIVE', id: 'x', shorting_enabled: false, multiplier: '1' } as any; }
  async clock() { this.log('clock'); return { is_open: this.isOpen, next_open: '', next_close: '', timestamp: this.nowIso }; }
  async calendar() { return this.cal.map(date => ({ date, open: '09:30', close: '16:00' })); }
  async positions() { if (this.failPositions) throw new Error('alpaca positions down'); return this.positions_.map(p => ({ symbol: p.symbol, qty: String(p.qty), qty_available: String(p.qty), current_price: String(p.price), market_value: String(p.qty * p.price), avg_entry_price: String(p.avg) })); }
  async openOrders() { return this.open_; }
  async orders() { return this.orders_; }
  async orderByClientId(cid: string) { return this.orders_.find(o => o.client_order_id === cid) ?? null; }
  async getOrder(id: string) { const o = this.orders_.find(o => o.id === id) ?? this.open_.find(o => o.id === id); return o ? { ...o, status: this.cancelled.has(id) ? 'canceled' : o.status } : { id, status: 'canceled' }; }
  cancelled = new Set<string>();
  async asset(sym: string) { return this.assets[sym] ?? { tradable: true, class: 'us_equity', exchange: 'NASDAQ', name: `${sym} Inc.` }; }
  async patchAccountConfig(b: any) { this.log('patchAccountConfig', b); return {}; }
  async accountConfig() { return { no_shorting: true, max_margin_multiplier: '1' }; }
  async submitBracket(p: any) { this.log('submitBracket', p); const o = { id: 'o' + (this.orders_.length + 1), client_order_id: p.client_order_id, status: 'accepted', ...p }; this.orders_.push(o); return o; }
  async submitOrder(b: any) { this.log('submitOrder', b); const o = { id: 'o' + (this.orders_.length + 1), status: 'accepted', ...b }; this.orders_.push(o); return o; }
  async cancel(id: string) { this.log('cancel', { id }); this.cancelled.add(id); }
  async bars(syms: string[]) { const out: any = {}; for (const s of syms) out[s] = this.barsBySym[s] ?? []; return out; }
  async latestPrice(syms: string[]) { const out: any = {}; for (const s of syms) if (this.prices[s]) out[s] = this.prices[s]; return out; }
  async news() { return this.newsRows; }
  async fills() { return []; }
}

export class FakeMailer { sent: { to: string; subject: string; text: string }[] = []; async send(to: string, subject: string, text: string) { this.sent.push({ to, subject, text }); return `<out-${this.sent.length}@fake>`; } }

export function goodBars(price: number, volume = 1_000_000) {
  return Array.from({ length: 22 }, (_, i) => ({ t: new Date(Date.UTC(2026, 10, 10 + i)).toISOString(), o: price, h: price, l: price, c: price * 0.99, v: volume }));
}

export function makeDeps(base: Deps, over: Partial<Deps> & { fa: FakeAlpaca; fm?: FakeMailer }): Deps {
  const fa = over.fa;
  return { ...base, alpaca: fa as any, mailer: (over.fm ?? new FakeMailer()) as any, now: () => new Date(fa.nowIso), sleep: async () => {}, deadlineMs: Date.now() + 240_000, dryRun: false, forwardTo: null, ...over } as Deps;
}
