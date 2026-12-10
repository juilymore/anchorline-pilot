import { AUTHORISED_SENDER } from './mailrules';
import { dt } from './ui';
import { maskAddr } from './dash';

const FIELD: Record<string, string> = { max_position_pct: 'position size %', min_cash_pct: 'cash floor %', max_hold_days: 'max hold days', max_new_buys_per_day: 'buys per day', max_open_positions: 'open positions', stop_loss_pct: 'stop loss %', take_profit_pct: 'take profit %', min_confidence: 'min confidence', halt_buys: 'halt buys', sell_all: 'sell all', sell_symbols: 'sell symbols', banned_symbols: 'banned symbols', only_symbols: 'only symbols', banned_sectors: 'banned sectors', only_sectors: 'only sectors', banned_sources: 'banned sources', only_sources: 'only sources', free_text_rules: 'free-text rule', extra_report_content: 'extra report content', expiry_date: 'expires' };
function parsedLine(p: any): string {
  if (!p) return 'not parsed yet';
  const kind = p.is_question && !p.is_change ? 'question' : p.is_change ? (p.unclear ? 'change (unclear, cautious reading)' : 'change request') : 'information only';
  const fields = Object.entries(p).filter(([k, v]) => FIELD[k] && v !== undefined && v !== null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${FIELD[k]} = ${Array.isArray(v) ? v.join(', ') : String(v)}`);
  return fields.length ? `${kind}: ${fields.join('; ')}` : kind;
}
export function authLine(r: any): { ok: boolean; text: string } {
  return r.authorised ? { ok: true, text: `Yes: From is exactly ${AUTHORISED_SENDER}, no SPF/DKIM/DMARC failure, not a group relay or echo` } : { ok: false, text: `No: ${r.verdict ?? 'rejected'}` };
}
const kindOf = (subject: string) => (/^\[SAMPLE\]/i.test(subject) ? 'sample report' : /^re:/i.test(subject) ? 'reply to an email' : /report/i.test(subject) ? 'daily report' : 'other');

export function SenderCard({ lastRead, to }: { lastRead: string | null; to: string }) {
  return (<div className="card glow"><div className="mute">Authorised sender (the only address that can change conditions)</div>
    <div className="big" style={{ fontSize: '1.4rem', wordBreak: 'break-all' }}>{AUTHORISED_SENDER}</div>
    <p className="mute" style={{ marginTop: 10 }}>Mail from any other address is never read for instructions. Mail from this address is accepted only if the From header matches exactly, there is no SPF/DKIM/DMARC failure, and it is not a group relay or an echo of our own mail. Reports and replies go to <b>{to}</b>. Mailbox last read successfully: <b>{lastRead ? dt(lastRead) : 'never'}</b>.</p></div>);
}

export function ReceivedTable({ rows }: { rows: any[] }) {
  if (!rows.length) return (<div className="card"><b>No email has arrived from the authorised sender yet.</b><p className="mute">So nothing has been parsed, no conditions have been changed by email, and no reply has been needed. The mailbox is checked on every run; the moment a message from {AUTHORISED_SENDER} arrives it appears here with its time, whether it authenticated, what was parsed, what changed or was refused, and the reply.</p></div>);
  return (<div className="card scroll"><table><thead><tr><th>Received</th><th>From / subject</th><th>Authenticated</th><th>Parsed</th><th>Changed</th><th>Refused / adjusted</th><th>Reply</th></tr></thead><tbody>
    {rows.map(r => { const a = authLine(r); const ap = r.applied ?? {}; return (<tr key={r.id}><td>{dt(r.received_at)}</td><td>{r.from_addr}<div className="mute">{String(r.subject).slice(0, 100)}</div></td>
      <td className={a.ok ? 'good' : 'bad'}>{a.ok ? 'Yes' : 'No'}<div className="mute">{a.text}</div></td><td>{parsedLine(r.parsed)}</td>
      <td>{ap.question ? 'nothing (question)' : (ap.changed ?? []).length ? (ap.changed as string[]).map((x, i) => <div key={i}>{x}</div>) : r.authorised ? 'nothing' : '-'}</td>
      <td>{[...(ap.refused ?? []), ...(ap.clamped ?? []).map((x: string) => 'adjusted: ' + x)].map((x: string, i: number) => <div key={i} className="bad">{x}</div>)}{!(ap.refused ?? []).length && !(ap.clamped ?? []).length ? '-' : null}</td>
      <td className={r.replied ? 'good' : 'mute'}>{r.replied ? 'sent (see sent mail below)' : r.authorised ? 'not sent yet' : 'none (not authorised)'}</td></tr>); })}</tbody></table></div>);
}

export function SentTable({ rows }: { rows: any[] }) {
  if (!rows.length) return <div className="card"><b>The system has not sent any email yet.</b></div>;
  return (<div className="card scroll"><table><thead><tr><th>Sent</th><th>Kind</th><th>To</th><th>Subject</th><th>Result</th></tr></thead><tbody>
    {rows.map(r => (<tr key={r.id}><td>{dt(r.sent_at)}</td><td>{kindOf(String(r.subject))}</td><td>{maskAddr(r.to_addr)}</td>
      <td>{String(r.subject).slice(0, 110)}{r.body ? <details className="edit" style={{ marginTop: 6 }}><summary style={{ padding: '3px 12px', fontSize: '.78rem' }}>Show text</summary><pre style={{ whiteSpace: 'pre-wrap', fontSize: '.78rem', color: 'var(--mute)', maxWidth: 560 }}>{String(r.body)}</pre></details> : null}</td>
      <td className={r.result === 'failed' ? 'bad' : 'good'}>{r.result ?? 'sent'}{r.error ? <div className="mute">{String(r.error).slice(0, 100)}</div> : null}</td></tr>))}</tbody></table></div>);
}

const ago = (x: any) => { if (!x) return ''; const m = Math.round((Date.now() - new Date(x).getTime()) / 60000); return m < 1 ? 'just now' : m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
export function RunPanel({ health, detail }: { health: { runs: any[]; errs: any[]; last: any; lastOk: any }; detail: { last: any; today: any; total: number } }) {
  const last = detail.last; const steps = last?.summary ? Object.entries(last.summary as Record<string, any>).filter(([, v]) => v && typeof v === 'object' && 'ok' in v) : [];
  return (<div className="card"><p><b>Latest run:</b> {last ? <>{dt(last.started_at)} ({ago(last.started_at)}), trigger <code>{last.trigger}</code>, <span className={last.ok ? 'good' : 'bad'}>{last.ok === null ? 'still running' : last.ok ? 'every step ok' : 'a step failed'}</span></> : 'no run recorded yet'}.</p>
    <p className="mute">Runs today (UTC): {detail.today?.n ?? 0} ({detail.today?.ok ?? 0} fully ok) &middot; all runs so far: {detail.total} &middot; last fully ok: {health.lastOk ? dt(health.lastOk.started_at) : 'none'}. Schedule: Vercel cron hourly 12:00-22:00 UTC Mon-Fri, plus a GitHub Actions backup every 15 minutes. Nothing runs from the cron outside those hours, so "today" has no run until 12:00 UTC.</p>
    {steps.length ? <p className="mute">Steps of the latest run: {steps.map(([k, v]: any) => <span key={k} className={v.ok === false ? 'bad' : ''} style={{ marginRight: 10 }}>{k} {v.ok === false ? 'FAILED' : v.skipped ? 'skipped' : 'ok'}</span>)}</p> : null}
    <div className="scroll"><table><thead><tr><th>Started</th><th>Trigger</th><th>Result</th></tr></thead><tbody>{health.runs.map((r: any) => <tr key={r.id}><td>{dt(r.started_at)}</td><td>{r.trigger}</td><td className={r.ok ? 'good' : 'bad'}>{r.ok ? 'ok' : 'check'}</td></tr>)}</tbody></table></div>
    {health.errs.length ? <><p className="mute">Recent errors</p><ul>{health.errs.map((e: any, i: number) => <li key={i} className="mute">{dt(e.ts)} {e.where_}: {String(e.message).slice(0, 120)}</li>)}</ul></> : null}</div>);
}
