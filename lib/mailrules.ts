// Pure email rules: who may change conditions, and what text counts.
export const AUTHORISED_SENDER = 'squad_1@pg27.mesaschool.co';
/** The authorised sender. Only the rehearsal profile (PROFILE=test) may substitute another address via TEST_AUTHORISED_SENDER, so a mailbox test can be run from a normal account; the pilot always uses the fixed address. */
export const authorisedSender = (): string => (process.env.PROFILE === 'test' && process.env.TEST_AUTHORISED_SENDER) || AUTHORISED_SENDER;
export const OWN_HEADER = 'x-anchorline';

export interface InMail {
  messageId: string; fromAddr: string; fromDisplay?: string; subject: string; text: string;
  headers: Record<string, string>; // lower-cased header names -> value (first occurrence)
  strictAuth?: boolean; // mail from an inbox we do not own the provider of: the sender must PROVE itself (DMARC pass for the authorised domain)
}
export type Verdict = { kind: 'authorised' } | { kind: 'ignored'; reason: string };

export function classifyEmail(m: InMail, ownMessageIds: Set<string>, authorised = authorisedSender()): Verdict {
  if (m.headers[OWN_HEADER] || ownMessageIds.has(m.messageId)) return { kind: 'ignored', reason: 'echo of our own mail' };
  // automatic replies, bounces and bulk mail are never instructions
  const h0 = m.headers; const autoSub = (h0['auto-submitted'] ?? '').toLowerCase(); const prec = (h0['precedence'] ?? '').toLowerCase();
  if ((autoSub && autoSub !== 'no') || /^(auto_reply|auto-reply|bulk|junk|list)$/.test(prec) || h0['x-autoreply'] || h0['x-autorespond'] || h0['x-auto-response-suppress'] || /^(automatic reply|auto(matic)?[- ]?reply|out of office|undeliverable|delivery status notification|mail delivery (failed|subsystem))/i.test((m.subject ?? '').trim())) return { kind: 'ignored', reason: 'automatic reply or bounce' };
  if (m.fromAddr.trim().toLowerCase() !== authorised.toLowerCase()) return { kind: 'ignored', reason: `From is ${m.fromAddr}, not ${authorised}` };
  const h = m.headers;
  if (h['x-original-from'] || h['x-original-sender'] || h['x-original-author']) {
    const orig = (h['x-original-from'] || h['x-original-sender'] || h['x-original-author'] || '').toLowerCase();
    if (!orig.includes(authorised.toLowerCase())) return { kind: 'ignored', reason: 'group post by a different original author' };
  }
  if (m.fromDisplay && /\bvia\b/i.test(m.fromDisplay)) return { kind: 'ignored', reason: 'group relay ("via" sender name)' };
  const auth = h['authentication-results'];
  if (m.strictAuth) { // positive proof, not just absence of failure
    const dom = authorised.split('@')[1]?.toLowerCase() ?? ''; const hf = (auth ?? '').match(/dmarc=pass[^;]*?header\.from=([^\s;]+)/i)?.[1]?.toLowerCase();
    if (!auth || !hf || (hf !== dom && !hf.endsWith('.' + dom))) return { kind: 'ignored', reason: 'sender not authenticated (no DMARC pass for ' + dom + ')' };
  }
  if (auth && /\b(spf|dkim|dmarc)=(fail|softfail|permerror|temperror)\b/i.test(auth)) return { kind: 'ignored', reason: 'authentication failed' };
  // No Authentication-Results header at all = in-domain delivery: accepted.
  return { kind: 'authorised' };
}

/** Parse only new text: drop quoted replies and signatures. */
export function newTextOnly(body: string): string {
  const lines = body.replace(/\r/g, '').split('\n'); const out: string[] = [];
  for (const ln of lines) {
    if (/^\s*>/.test(ln)) continue;
    if (/^On .{5,200}wrote:\s*$/i.test(ln.trim()) || /^-{2,}\s*(Original Message|Forwarded message)/i.test(ln.trim()) || /^From:\s.+@/.test(ln.trim()) && out.length > 0 && /^(Sent|Date):/i.test(lines[lines.indexOf(ln) + 1] ?? '')) break;
    if (/^--\s*$/.test(ln)) break;
    out.push(ln);
  }
  return out.join('\n').trim();
}

// ---- the short reply to Karthik: what changed, in plain words
const LABELS: Record<string, string> = { max_position_pct: 'Position size', min_cash_pct: 'Minimum cash', max_hold_days: 'Maximum holding period (trading days)', max_new_buys_per_day: 'New buys per day', max_open_positions: 'Open positions', stop_loss_pct: 'Stop-loss', take_profit_pct: 'Take-profit', min_confidence: 'Minimum confidence', halt_buys: 'Buying halted', banned_symbols: 'Banned stocks', only_symbols: 'Only these stocks', banned_sectors: 'Banned sectors', only_sectors: 'Only these sectors', banned_sources: 'Banned news sources', only_sources: 'Only these news sources', expiry_date: 'Valid until' };
const PCT = new Set(['max_position_pct', 'min_cash_pct', 'stop_loss_pct', 'take_profit_pct']);
/** One applied change ("max_position_pct = 5", "banned_sectors = [HEALTHCARE]", ...) as a plain line. */
export function plainRule(line: string, positionCap?: number): string {
  const m = line.match(/^(\w+) = (.*)$/); if (!m) return line.charAt(0).toUpperCase() + line.slice(1);
  const [, key, raw] = m; const label = LABELS[key] ?? key.replace(/_/g, ' '); const v = raw.replace(/^\[|\]$/g, '');
  if (key === 'max_position_pct') return `${label}: ${v}% of the portfolio per stock${positionCap ? ` (never above ${positionCap}%)` : ''}`;
  if (PCT.has(key)) return `${label}: ${v}%`;
  if (key === 'halt_buys') return `${label}: ${v === 'true' ? 'yes, no new buys' : 'no, buying allowed again'}`;
  if (/^(banned|only)_/.test(key)) return `${label}: ${v || 'none (list cleared)'}`;
  return `${label}: ${v}`;
}
