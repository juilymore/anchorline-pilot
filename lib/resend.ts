// Resend: the system's mailbox is system@anchorline.joules.co.in. Sending uses POST /emails (with an idempotency key, so a retry can never
// double-send); receiving uses GET /emails/receiving, which holds everything sent to that address even while our site is down.
import { createHash } from 'crypto';
import { request, HttpError } from './http';
import { env } from './env';
import { SYSTEM_MAILBOX } from './identity';
import { newTextOnly, type InMail } from './mailrules';
import { cleanText } from './news';
import { q } from './db';

const API = 'https://api.resend.com';
const auth = () => { const k = env().resendKey; if (!k) throw new Error('resend not configured'); return { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' }; };

export interface SendArgs { from: string; to: string[]; cc?: string[]; subject: string; text: string; html: string; headers?: Record<string, string> }
export const idempotencyKey = (a: SendArgs) => 'anchorline-' + createHash('sha256').update(JSON.stringify([a.from, a.to, a.cc ?? [], a.subject, a.text, a.headers?.['In-Reply-To'] ?? ''])).digest('hex').slice(0, 48);

export async function resendSend(a: SendArgs): Promise<string> {
  const res = await request(`${API}/emails`, { method: 'POST', headers: { ...auth(), 'Idempotency-Key': idempotencyKey(a) }, body: JSON.stringify({ from: a.from, to: a.to, ...(a.cc?.length ? { cc: a.cc } : {}), subject: a.subject, text: a.text, html: a.html, headers: a.headers }), timeoutMs: 20_000 });
  const body = await res.text(); if (!res.ok) throw new HttpError(res.status, body, `${API}/emails`);
  let j: any; try { j = JSON.parse(body); } catch { throw new Error('resend returned a body we cannot read'); }
  if (!j?.id || typeof j.id !== 'string') throw new Error('resend answered without an email id'); return j.id;
}

const addr = (v: any): { address: string; name?: string } => { const s = String(v ?? '').trim(); const m = s.match(/^(?:"?([^"<]*?)"?\s*)?<([^<>\s]+@[^<>\s]+)>$/); return m ? { address: m[2].toLowerCase(), name: m[1]?.trim() || undefined } : { address: s.toLowerCase() }; };
const headerMap = (h: any): Record<string, string> => { const out: Record<string, string> = {}; if (Array.isArray(h)) { for (const x of h) if (x?.name) out[String(x.name).toLowerCase()] ??= String(x.value ?? ''); } else if (h && typeof h === 'object') { for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] ??= Array.isArray(v) ? String(v[0] ?? '') : String(v ?? ''); } return out; };

/** Map one received email (the retrieve endpoint's shape) to our InMail. Pure, so it can be tested. */
export function toInMail(g: any, listItem?: any): InMail {
  const headers = headerMap(g?.headers); const from = addr(g?.from ?? listItem?.from);
  const html = typeof g?.html === 'string' ? g.html : ''; const text = typeof g?.text === 'string' && g.text.trim() ? g.text : html ? cleanText(html, 20000) : '';
  return { messageId: String(g?.message_id ?? listItem?.message_id ?? headers['message-id'] ?? 'resend:' + (g?.id ?? listItem?.id)), fromAddr: from.address, fromDisplay: from.name, subject: String(g?.subject ?? listItem?.subject ?? ''), text: newTextOnly(text), headers: { ...headers, 'x-resend-id': String(g?.id ?? listItem?.id ?? '') }, strictAuth: true };
}

/** Everything sent to the system address in the last `days` days that we have not stored yet (newest 50 at most). Other senders are returned too: they are classified and logged as ignored. */
export async function readInboxResend(days = 10): Promise<InMail[]> {
  const res = await request(`${API}/emails/receiving?limit=100`, { headers: auth(), timeoutMs: 20_000 });
  const body = await res.text(); if (!res.ok) throw new HttpError(res.status, body, `${API}/emails/receiving`);
  const list: any[] = JSON.parse(body)?.data ?? []; const since = Date.now() - days * 86400_000;
  const toSystem = (m: any) => !Array.isArray(m?.to) || m.to.some((t: any) => String(t).toLowerCase().includes(SYSTEM_MAILBOX)); // only mail addressed to the system mailbox
  const recent = list.filter(m => m?.id && toSystem(m) && (!m.created_at || new Date(m.created_at).getTime() >= since));
  const ids = recent.map(m => String(m.message_id ?? 'resend:' + m.id)); const known = new Set<string>(ids.length ? (await q(`SELECT message_id FROM emails WHERE direction='in' AND message_id = ANY($1::text[])`, [ids])).map((r: any) => r.message_id) : []);
  const out: InMail[] = [];
  for (const m of recent) {
    if (out.length >= 50) break; const mid = String(m.message_id ?? 'resend:' + m.id); if (known.has(mid)) continue;
    const r = await request(`${API}/emails/receiving/${encodeURIComponent(m.id)}`, { headers: auth(), timeoutMs: 20_000 }); const t = await r.text();
    if (!r.ok) throw new HttpError(r.status, t, `${API}/emails/receiving/{id}`);
    out.push(toInMail(JSON.parse(t), m));
  }
  return out;
}

/** Proves the inbox can be read (used for the 3-hour freshness rule). */
export async function resendPing(): Promise<void> {
  const res = await request(`${API}/emails/receiving?limit=1`, { headers: auth(), timeoutMs: 15_000 }); if (!res.ok) throw new HttpError(res.status, await res.text(), `${API}/emails/receiving`);
}
