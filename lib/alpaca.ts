import { TRADING_HOST, DATA_HOST, env } from './env';
import { json, request, HttpError } from './http';
import type { BracketPayload } from './rules';

/** Refuses any host other than the paper trading host. Called before every trading request. */
export function assertPaperHost(url: string) {
  if (!url.startsWith(TRADING_HOST + '/') && !url.startsWith(DATA_HOST + '/')) throw new Error(`Refusing non-paper host: ${url.split('/').slice(0, 3).join('/')}`);
}

function hdr() { const e = env(); return { 'APCA-API-KEY-ID': e.alpacaKey, 'APCA-API-SECRET-KEY': e.alpacaSecret, 'Content-Type': 'application/json' }; }

async function trade<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const url = TRADING_HOST + path; assertPaperHost(url);
  return json<T>(url, { method, headers: hdr(), body: body ? JSON.stringify(body) : undefined });
}
async function data<T = any>(path: string): Promise<T> {
  const url = DATA_HOST + path; assertPaperHost(url);
  return json<T>(url, { headers: hdr() });
}

export interface Account { equity: number; last_equity: number; cash: number; buying_power: number; status: string; id: string; shorting_enabled: boolean; multiplier: string }
export const num = (x: any) => (x === null || x === undefined ? NaN : Number(x));

export const alpaca = {
  async account(): Promise<Account> {
    const a = await trade('/v2/account');
    return { ...a, equity: num(a.equity), last_equity: num(a.last_equity), cash: num(a.cash), buying_power: num(a.buying_power) };
  },
  clock: () => trade<{ is_open: boolean; next_open: string; next_close: string; timestamp: string }>('/v2/clock'),
  calendar: (start: string, end: string) => trade<{ date: string; open: string; close: string }[]>(`/v2/calendar?start=${start}&end=${end}`),
  positions: () => trade<any[]>('/v2/positions'),
  openOrders: () => trade<any[]>('/v2/orders?status=open&nested=true&limit=200'),
  orders: (query = 'status=all&limit=200&nested=true') => trade<any[]>(`/v2/orders?${query}`),
  async orderByClientId(cid: string): Promise<any | null> {
    const url = `${TRADING_HOST}/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(cid)}`; assertPaperHost(url);
    const r = await request(url, { headers: hdr() });
    if (r.status === 404) return null; if (!r.ok) throw new HttpError(r.status, await r.text(), url);
    return r.json();
  },
  getOrder: (id: string) => trade<any>(`/v2/orders/${id}?nested=true`),
  asset: (sym: string) => trade<any>(`/v2/assets/${encodeURIComponent(sym)}`),
  patchAccountConfig: (b: object) => trade('/v2/account/configurations', 'PATCH', b),
  accountConfig: () => trade<any>('/v2/account/configurations'),
  /** One try only: order submission is never blind-retried; the caller looks up by client_order_id first. */
  async submitBracket(p: BracketPayload): Promise<any> {
    const url = TRADING_HOST + '/v2/orders'; assertPaperHost(url);
    const r = await request(url, { method: 'POST', headers: hdr(), body: JSON.stringify(p), retries: 0 });
    const t = await r.text(); if (!r.ok) throw new HttpError(r.status, t, url); return JSON.parse(t);
  },
  async submitOrder(body: object): Promise<any> {
    const url = TRADING_HOST + '/v2/orders'; assertPaperHost(url);
    const r = await request(url, { method: 'POST', headers: hdr(), body: JSON.stringify(body), retries: 0 });
    const t = await r.text(); if (!r.ok) throw new HttpError(r.status, t, url); return JSON.parse(t);
  },
  async cancel(id: string) {
    const url = `${TRADING_HOST}/v2/orders/${id}`; assertPaperHost(url);
    const r = await request(url, { method: 'DELETE', headers: hdr() });
    if (!r.ok && r.status !== 404 && r.status !== 422) throw new HttpError(r.status, await r.text(), url);
  },
  /** Daily bars, feed=sip, ending at least 16 minutes ago (free plan restriction). */
  async bars(symbols: string[], start: string, end: string, timeframe = '1Day'): Promise<Record<string, { t: string; o: number; h: number; l: number; c: number; v: number }[]>> {
    const safeEnd = new Date(Math.min(new Date(end).getTime(), Date.now() - 17 * 60_000)).toISOString();
    const r = await data(`/v2/stocks/bars?symbols=${symbols.join(',')}&timeframe=${timeframe}&start=${start}&end=${safeEnd}&feed=sip&limit=10000&adjustment=raw`);
    return r.bars ?? {};
  },
  /** Latest price from IEX (real-time on free plan). Volume from IEX is never used for liquidity. */
  async latestPrice(symbols: string[]): Promise<Record<string, number>> {
    const r = await data(`/v2/stocks/trades/latest?symbols=${symbols.join(',')}&feed=iex`);
    const out: Record<string, number> = {}; for (const [k, v] of Object.entries<any>(r.trades ?? {})) out[k] = v.p; return out;
  },
  async news(start: string, limit = 50): Promise<any[]> {
    const r = await data(`/v1beta1/news?start=${encodeURIComponent(start)}&limit=${limit}&sort=desc&include_content=true`);
    return r.news ?? [];
  },
  fills: (after: string) => trade<any[]>(`/v2/account/activities/FILL?after=${encodeURIComponent(after)}&page_size=100&direction=asc`),
};
export type Alpaca = typeof alpaca;

/** Setup requirement: no shorting, no margin. */
export async function enforceAccountSafety(a: Alpaca = alpaca) {
  await a.patchAccountConfig({ no_shorting: true, max_margin_multiplier: '1' });
  const c = await a.accountConfig();
  if (!c.no_shorting || String(c.max_margin_multiplier) !== '1') throw new Error('Could not enforce no_shorting / max_margin_multiplier=1');
  return c;
}
