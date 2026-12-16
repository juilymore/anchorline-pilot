import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { env } from './env';
import { textToHtml } from './emailhtml';
import { q } from './db';
import { authorisedSender, OWN_HEADER, newTextOnly, type InMail } from './mailrules';
import { resendSend, readInboxResend, resendPing } from './resend';

// The system mailbox lives on Resend only. There is no silent fallback to another account: without the key, mail fails loudly instead of leaving from somewhere else.
export function mailConfigured() { return !!env().resendKey; }

export interface Mailer { send(to: string, subject: string, text: string, opts?: { inReplyTo?: string }): Promise<string> }

export const smtpMailer: Mailer = {
  async send(to, subject, text, opts) {
    const e = env(); if (!mailConfigured()) throw new Error('mail not configured: the Resend key is missing, so nothing was sent');
    if (e.resendKey) { // the system mailbox on Resend; everything we send is copied to REPORT_CC (the owner's own address)
      const cc = e.reportCc.filter(x => x !== to.toLowerCase()); const from = `${e.mailFromName} <${e.mailFrom}>`;
      let id: string; try { id = await resendSend({ from, to: [to], cc, subject, text, html: textToHtml(subject, text), headers: { 'X-Anchorline': '1', ...(opts?.inReplyTo ? { 'In-Reply-To': opts.inReplyTo, References: opts.inReplyTo } : {}) } }); }
      catch (err) { try { await q(`INSERT INTO emails(message_id,direction,from_addr,subject,authorised,to_addr,body,result,error) VALUES($1,'out',$2,$3,false,$4,$5,'failed',$6)`, ['failed-' + Date.now(), e.mailFrom, subject, [to, ...cc].join(', '), text.slice(0, 6000), String((err as Error).message).slice(0, 300)]); } catch {} throw err; }
      const mid = 'resend:' + id; await q(`INSERT INTO emails(message_id,direction,from_addr,subject,authorised,to_addr,body,result) VALUES($1,'out',$2,$3,false,$4,$5,'sent') ON CONFLICT (message_id) DO UPDATE SET to_addr=$4, body=$5, result='sent'`, [mid, e.mailFrom, subject, [to, ...cc].join(', '), text.slice(0, 6000)]); return mid;
    }
    const tr = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: e.gmailAddress, pass: e.gmailPassword }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 25_000 });
    const hdr = { from: `Anchorline Pilot <${e.gmailAddress}>`, to, subject, text, html: textToHtml(subject, text), headers: { 'X-Anchorline': '1' }, ...(opts?.inReplyTo ? { inReplyTo: opts.inReplyTo, references: opts.inReplyTo } : {}) };
    let info: any;
    try { info = await tr.sendMail(hdr); }
    catch (err) { try { await q(`INSERT INTO emails(message_id,direction,from_addr,subject,authorised,to_addr,body,result,error) VALUES($1,'out',$2,$3,false,$4,$5,'failed',$6)`, ['failed-' + Date.now(), e.gmailAddress, subject, to, text.slice(0, 6000), String((err as Error).message).slice(0, 300)]); } catch {} throw err; }
    const id = String(info.messageId);
    await q(`INSERT INTO emails(message_id,direction,from_addr,subject,authorised,to_addr,body,result) VALUES($1,'out',$2,$3,false,$4,$5,'sent') ON CONFLICT (message_id) DO UPDATE SET to_addr=$4, body=$5, result='sent'`, [id, e.gmailAddress, subject, to, text.slice(0, 6000)]);
    return id;
  },
};

/** Fetch only mail FROM the authorised sender (inbox + spam) plus our own tagged reports; nothing else is read. */
export async function readInbox(days = 10): Promise<InMail[]> {
  const e = env(); if (!mailConfigured()) throw new Error('mail not configured');
  if (e.resendKey) return readInboxResend(days);
  const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user: e.gmailAddress, pass: e.gmailPassword }, logger: false, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000 });
  const out: InMail[] = []; const seen = new Set<string>();
  await c.connect();
  try {
    const since = new Date(Date.now() - days * 86400_000);
    for (const box of ['INBOX', '[Gmail]/Spam']) {
      let lock; try { lock = await c.getMailboxLock(box, { readOnly: true }); } catch { continue; }
      try {
        const sets = [await c.search({ from: authorisedSender(), since }, { uid: true }), await c.search({ header: { 'X-Anchorline': '1' }, since }, { uid: true })];
        for (const uid of new Set(sets.flat() as number[])) {
          const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const p = await simpleParser(msg.source);
          const id = p.messageId ?? `${box}:${uid}`; if (seen.has(id)) continue; seen.add(id);
          if (p.from?.value?.[0]?.address?.toLowerCase() !== authorisedSender().toLowerCase() && !p.headers.get('x-anchorline')) continue; // search can over-match; never keep other people's mail
          const headers: Record<string, string> = {};
          for (const [k, v] of p.headers) headers[k.toLowerCase()] = typeof v === 'string' ? v : (v as any)?.text ?? (Array.isArray(v) ? String(v[0]) : JSON.stringify(v));
          const f = p.from?.value?.[0];
          out.push({ messageId: id, fromAddr: f?.address ?? '', fromDisplay: f?.name, subject: p.subject ?? '', text: newTextOnly(p.text ?? ''), headers });
        }
      } finally { lock.release(); }
    }
  } finally { await c.logout().catch(() => {}); }
  return out;
}

/** Proves the mailbox can be read (used for the 3-hour freshness rule). */
export async function inboxPing(): Promise<void> {
  const e = env(); if (e.resendKey) return resendPing(); const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user: e.gmailAddress, pass: e.gmailPassword }, logger: false, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000 });
  await c.connect(); try { const l = await c.getMailboxLock('INBOX', { readOnly: true }); l.release(); } finally { await c.logout().catch(() => {}); }
}
