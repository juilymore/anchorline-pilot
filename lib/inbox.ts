// Step 3: read the mailbox, accept change requests only from the authorised sender, apply, reply.
import type { Deps } from './deps';
import type { MarketState } from './market';
import { loadConfig, applyChange, ChangeSchema, type Change, type Config } from './config';
import { q, q1, logError } from './db';
import { classifyEmail, AUTHORISED_SENDER, plainRule } from './mailrules';
import { sanitizeUntrusted, injectionSignals, cleanExpiry } from './sanitize';
import { describeConditions, recipient } from './report';
import { num } from './alpaca';

export interface InboxResult { read: number; authorised: number; applied: number; ignored: number; parsePending: number }

const ok = async () => { await q(`INSERT INTO mail_state(key,value) VALUES('last_ok_at',$1) ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=now()`, [new Date().toISOString()]); };
export async function inboxFreshHours(now: Date): Promise<number | null> {
  try { const r = await q1(`SELECT value FROM mail_state WHERE key='last_ok_at'`); return r ? (now.getTime() - new Date(r.value).getTime()) / 3600_000 : null; } catch { return null; }
}

async function factualAnswer(d: Deps, m: MarketState, cfg: Config): Promise<string> {
  const open = await q(`SELECT symbol, qty, entry_price, entry_day, status FROM trades WHERE status IN ('open','pending','closing') AND dry=false`);
  const a = await d.alpaca.account().catch(() => null);
  return [`Conditions in force: ${describeConditions(cfg)}.`, `Open or pending positions: ${open.length ? open.map((t: any) => `${t.symbol} x${t.qty}`).join(', ') : 'none'}.`, a ? `Equity ${a.equity.toFixed(2)}, cash ${a.cash.toFixed(2)}.` : 'Alpaca was not reachable for balances.'].join('\n');
}

function cautious(ch: Change, cfg: Config, subject: string, body: string, suspicious = false): Change {
  // unclear request -> the more cautious reading: smaller positions, higher bar, and the words become a binding rule.
  // Whatever the email explicitly asked for can only make this MORE cautious (smaller size, higher bar); a suspicious email contributes none of its own values.
  const base = suspicious ? { wants_live_account: ch.wants_live_account } : Object.fromEntries(Object.entries(ch).filter(([k]) => !['unclear', 'is_change'].includes(k)));
  const cautiousPos = Math.max(1, Math.round(cfg.max_position_pct * 0.75 * 10) / 10), cautiousConf = Math.min(0.9, Math.max(cfg.min_confidence, 0.75));
  const asked = base as Partial<Change>;
  return { ...base, is_change: true, max_position_pct: Math.min(cautiousPos, typeof asked.max_position_pct === 'number' ? asked.max_position_pct : Infinity), min_confidence: Math.max(cautiousConf, typeof asked.min_confidence === 'number' ? asked.min_confidence : 0),
    free_text_rules: suspicious ? [] : [...(asked.free_text_rules ?? []), `Be cautious in the spirit of: "${(subject + ' ' + body).replace(/\s+/g, ' ').slice(0, 200)}"`] } as Change;
}

async function process(d: Deps, m: MarketState, rowId: number, messageId: string, subject: string, rawBody: string): Promise<boolean> {
  const cfgBefore = await loadConfig(m.today);
  // the email is untrusted text even from the authorised sender (mail can be forwarded, edited or carry hidden text): strip hidden markup, cap the length, look for manipulation
  const signals = injectionSignals(subject + '\n' + rawBody, ['live-account']); /* a plain request to go live is refused below; it is not treated as an attack */ const body = sanitizeUntrusted(rawBody, 6000); subject = sanitizeUntrusted(subject, 200).replace(/\s+/g, ' ');
  let ch: Change;
  try { ch = await d.model.parseEmail(subject, body, m.today, describeConditions(cfgBefore)); }
  catch (e) { await logError('email.parse', e); return false; } // authorised but unparsed: new buys halt until a retry works
  const to = await recipient(m.today);
  if (ch.is_question && !ch.is_change) {
    await q('UPDATE emails SET parsed=$2, applied=$3 WHERE id=$1', [rowId, JSON.stringify(ch), JSON.stringify({ question: true })]);
    const ans = await factualAnswer(d, m, cfgBefore);
    await d.mailer.send(to, `Re: ${subject}`, `Your question was answered; nothing was changed.\n\n${ans}`, { inReplyTo: messageId });
    await q('UPDATE emails SET replied=true WHERE id=$1', [rowId]); return true;
  }
  if (!ch.is_change) {
    await q('UPDATE emails SET parsed=$2, applied=$3 WHERE id=$1', [rowId, JSON.stringify(ch), JSON.stringify({ changed: [] })]);
    await d.mailer.send(to, `Re: ${subject}`, `Received. This looked like information only, so nothing was changed.\n\nConditions in force: ${describeConditions(cfgBefore)}.`, { inReplyTo: messageId });
    await q('UPDATE emails SET replied=true WHERE id=$1', [rowId]); return true;
  }
  // an email that looks like it is trying to manipulate the system gets the cautious reading only: its own requested values are never applied
  if (signals.length) { ch = { ...ch, unclear: true }; await logError('email.suspicious', new Error('manipulation patterns in email ' + rowId + ': ' + signals.join(','))); }
  const eff = ch.unclear ? cautious(ch, cfgBefore, subject, body, signals.length > 0) : ch;
  const { cfg, res } = applyChange(cfgBefore, eff);
  const safe = ChangeSchema.parse({ ...eff, wants_live_account: false });
  await q('INSERT INTO conditions(key,value,email_id,expires_on,note) VALUES($1,$2,$3,$4,$5)', ['email', JSON.stringify(safe), messageId, cleanExpiry(eff.expiry_date, m.today) ? eff.expiry_date : null, subject.slice(0, 200)]);
  if (res.actions.sellAll || res.actions.sellSymbols?.length) {
    const cur = (await q1(`SELECT value FROM settings WHERE key='pending_actions'`))?.value ?? {};
    const next = { ...cur, ...(res.actions.sellAll ? { sellAll: true } : {}), sellSymbols: [...new Set([...(cur.sellSymbols ?? []), ...(res.actions.sellSymbols ?? [])])] };
    await q(`INSERT INTO settings(key,value) VALUES('pending_actions',$1) ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=now()`, [JSON.stringify(next)]);
  }
  await q('UPDATE emails SET parsed=$2, applied=$3 WHERE id=$1', [rowId, JSON.stringify(ch), JSON.stringify(res)]);
  // The reply is deliberately short: one sentence, then the rules that changed.
  const acts = [...(res.actions.sellAll ? ['Sell instruction: everything is sold at the next open run'] : []), ...(res.actions.sellSymbols?.length ? [`Sell instruction: ${res.actions.sellSymbols.join(', ')} is sold at the next open run`] : [])];
  const rules = [...res.changed.map(x => plainRule(x, cfg.position_cap_pct)), ...acts]; const nothing = rules.length === 0;
  const intro = signals.length ? "Your request has been received. Parts of it looked like an attempt to override the system's own rules, so none of its requested values were applied; the rubrics were updated with the cautious reading for further trading. Find the summary below."
    : ch.unclear ? 'Your request has been received, but it was not fully clear, so the rubrics were updated using the more cautious reading for further trading. Find the summary below.'
    : nothing ? 'Your request has been received. No rubric needed to change. Find the summary below.' : 'Your request has been received and the rubrics have been updated for further trading. Find the summary below.';
  const lines = [intro, '', 'UPDATED RULES', ...(nothing ? ['- no change'] : rules.map(x => '- ' + x)),
    ...(res.refused.length ? ['', 'NOT APPLIED', ...res.refused.map(x => '- ' + x)] : []), ...(res.clamped.length ? ['', 'ADJUSTED TO THE ALLOWED RANGE', ...res.clamped.map(x => '- ' + x)] : [])];
  await d.mailer.send(to, `Re: ${subject}`, lines.join('\n'), { inReplyTo: messageId });
  await q('UPDATE emails SET replied=true WHERE id=$1', [rowId]);
  return true;
}

export async function runInbox(d: Deps, m: MarketState): Promise<InboxResult> {
  const res: InboxResult = { read: 0, authorised: 0, applied: 0, ignored: 0, parsePending: 0 };
  const mails = await d.readInbox(); await ok(); res.read = mails.length;
  const own = new Set<string>((await q(`SELECT message_id FROM emails WHERE direction='out'`)).map(r => r.message_id));
  for (const mail of mails) {
    const known = await q1('SELECT id FROM emails WHERE message_id=$1', [mail.messageId]); if (known) continue;
    const v = classifyEmail(mail, own);
    if (v.kind === 'ignored') { await q(`INSERT INTO emails(message_id,direction,from_addr,subject,authorised,verdict) VALUES($1,'in',$2,$3,false,$4) ON CONFLICT DO NOTHING`, [mail.messageId, mail.fromAddr, mail.subject, v.reason]); res.ignored++; continue; }
    await q(`INSERT INTO emails(message_id,direction,from_addr,subject,authorised,verdict,body) VALUES($1,'in',$2,$3,true,'authorised',$4) ON CONFLICT DO NOTHING`, [mail.messageId, mail.fromAddr, mail.subject, String(mail.text ?? '').slice(0, 6000)]);
    res.authorised++;
    await q(`UPDATE emails SET verdict='authorised' WHERE message_id=$1`, [mail.messageId]);
    BODIES.set(mail.messageId, mail.text);
  }
  // process new + retry authorised-but-unparsed
  const todo = (await q(`SELECT id, message_id, subject FROM emails WHERE direction='in' AND authorised AND parsed IS NULL ORDER BY id`)).slice(0, 10); // a flood of mail cannot flood the model or the conditions table
  for (const r of todo) {
    if (Date.now() > d.deadlineMs) break;
    const body = BODIES.get(r.message_id) ?? mails.find(x => x.messageId === r.message_id)?.text ?? ''; // retries re-read from the mailbox batch
    if (!body && !mails.find(x => x.messageId === r.message_id)) { res.parsePending++; continue; }
    try { if (await process(d, m, r.id, r.message_id, r.subject ?? '', body)) res.applied++; else res.parsePending++; } catch (e) { await logError('email.process', e); res.parsePending++; }
  }
  // A copy of every handled instruction email goes to the owner, once; a failed copy is retried on the next run and never blocks anything else.
  if (d.forwardTo) {
    const fw = await q(`SELECT id, from_addr, subject, received_at, body, applied, replied FROM emails WHERE direction='in' AND authorised AND parsed IS NOT NULL AND coalesce(forwarded,false)=false ORDER BY id LIMIT 5`);
    for (const r of fw) { try { await d.mailer.send(d.forwardTo, 'Fwd: ' + sanitizeUntrusted(r.subject ?? '', 200).replace(/\s+/g, ' '), forwardText(r)); await q('UPDATE emails SET forwarded=true WHERE id=$1', [r.id]); } catch (e) { await logError('email.forward', e); } }
  }
  return res;
}
const BODIES = new Map<string, string>();

/** The owner's copy: what arrived, what the system did with it, and the original words. */
export function forwardText(r: any): string {
  const ap = r.applied ?? {}; const changed: string[] = ap.changed ?? []; const refused: string[] = [...(ap.refused ?? []), ...(ap.clamped ?? []).map((x: string) => 'adjusted: ' + x)];
  const did = ap.question ? ['- It was a question: answered, nothing changed.'] : [changed.length ? '- Changed: ' + changed.join('; ') : '- Nothing in the trading conditions was changed.', refused.length ? '- Refused or adjusted: ' + refused.join('; ') : '- Nothing refused.', ap.actions && (ap.actions.sellAll || ap.actions.sellSymbols?.length) ? '- Sell instruction queued for the next open run.' : ''].filter(Boolean);
  return ['Forwarded copy of an instruction email received at the system mailbox.', 'From: ' + r.from_addr, 'Received: ' + (r.received_at ? new Date(r.received_at).toISOString().slice(0, 16).replace('T', ' ') + 'Z' : 'n/a'), 'Subject: ' + sanitizeUntrusted(r.subject ?? '', 200).replace(/\s+/g, ' '), '', 'WHAT THE SYSTEM DID:', ...did, '- Reply to the sender: ' + (r.replied ? 'sent.' : 'not sent.'), '', 'ORIGINAL MESSAGE:', sanitizeUntrusted(r.body ?? '', 6000) || '(empty)'].join('\n');
}

export async function unparsedAuthorisedCount(): Promise<number> {
  try { return (await q1(`SELECT count(*)::int n FROM emails WHERE direction='in' AND authorised AND parsed IS NULL`))?.n ?? 0; } catch { return 0; }
}
