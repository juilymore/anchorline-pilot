// Retries: 1s, 2s, 4s with jitter for timeouts, 429 and 5xx. Never retry other 4xx.
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class HttpError extends Error {
  constructor(public status: number, public body: string, public url: string) { super(`HTTP ${status} ${url.split('?')[0]}: ${body.slice(0, 200)}`); }
}

export const isRetryable = (status: number) => status === 429 || status >= 500;

export interface ReqOpts { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number; retries?: number; sleeper?: (ms: number) => Promise<void> }

export function backoffMs(attempt: number, rnd = Math.random): number { return 1000 * 2 ** attempt + Math.floor(rnd() * 250); }

/** Retry-After (seconds or a date) in ms, capped at 30 s so a hostile header cannot stall a run. */
export function retryAfterMs(res: { headers: { get(n: string): string | null } }): number | null {
  const v = res.headers.get('retry-after'); if (!v) return null; const n = Number(v);
  if (Number.isFinite(n)) return Math.min(30000, Math.max(0, n * 1000)); const d = Date.parse(v); return Number.isNaN(d) ? null : Math.min(30000, Math.max(0, d - Date.now()));
}

export async function request(url: string, o: ReqOpts = {}): Promise<Response> {
  const retries = o.retries ?? 3; const slp = o.sleeper ?? sleep;
  let last: unknown;
  for (let i = 0; i <= retries; i++) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), o.timeoutMs ?? 15000);
    try {
      const res = await fetch(url, { method: o.method ?? 'GET', headers: o.headers, body: o.body, signal: ac.signal, redirect: 'follow' });
      clearTimeout(t);
      if (isRetryable(res.status) && i < retries) { last = new HttpError(res.status, '', url); await slp((res.status === 429 ? retryAfterMs(res) : null) ?? backoffMs(i)); continue; }
      return res;
    } catch (e) {
      clearTimeout(t); last = e;
      if (i < retries) { await slp(backoffMs(i)); continue; }
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

export async function json<T = any>(url: string, o: ReqOpts = {}): Promise<T> {
  const res = await request(url, o);
  const text = await res.text();
  if (!res.ok) throw new HttpError(res.status, text, url);
  return text ? JSON.parse(text) : (null as T);
}

export async function text(url: string, o: ReqOpts = {}): Promise<string> {
  const res = await request(url, o);
  const t = await res.text();
  if (!res.ok) throw new HttpError(res.status, t, url);
  return t;
}
