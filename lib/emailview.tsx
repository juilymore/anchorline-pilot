import { AUTHORISED_SENDER } from './mailrules';
import { dt, Ico } from './ui';
import { maskAddr, maskText } from './dash';
import { plainErrors } from './report';

const FIELD: Record<string, string> = { max_position_pct: 'position size %', min_cash_pct: 'cash floor %', max_hold_days: 'max hold days', max_new_buys_per_day: 'buys per day', max_open_positions: 'open positions', stop_loss_pct: 'stop loss %', take_profit_pct: 'take profit %', min_confidence: 'min confidence', halt_buys: 'halt buys', sell_all: 'sell all', sell_symbols: 'sell symbols', banned_symbols: 'banned symbols', only_symbols: 'only symbols', banned_sectors: 'banned sectors', only_sectors: 'only sectors', banned_sources: 'banned sources', only_sources: 'only sources', free_text_rules: 'free-text rule', extra_report_content: 'extra report content', expiry_date: 'expires' };
function parsedLine(p: any): string {
  if (!p) return 'not parsed yet';
  const kind = p.is_question && !p.is_change ? 'question' : p.is_change ? (p.unclear ? 'change (unclear, cautious reading)' : 'change request') : 'information only';
  const fields = Object.entries(p).filter(([k, v]) => FIELD[k] && v !== undefined && v !== null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${FIELD[k]} = ${Array.isArray(v) ? v.join(', ') : String(v)}`);
  return fields.length ? `${kind}: ${fields.join('; ')}` : kind;
}
export function authLine(r: any): { ok: boolean; text: string } {
  return r.authorised ? { ok: true, text: `Yes: From is exactly ${AUTHORISED_SENDER}, no SPF/DKIM/DMARC failure, not a group relay or echo` } : { ok: false, text: `No: ${maskText(r.verdict ?? 'rejected')}` };
}
const kindOf = (subject: string) => (/^\[SAMPLE\]/i.test(subject) ? 'sample report' : /^fwd:/i.test(subject) ? 'copy of an instruction to the owner' : /^re:/i.test(subject) ? 'reply to an email' : /report/i.test(subject) ? 'daily report' : 'other');

export function SenderCard({ lastRead, to }: { lastRead: string | null; to: string }) {
  return (<div className="card glow"><Ico n="mail" /><div className="mute"><span className="live" />Authorised sender: the only address that can change conditions</div>
    <div className="big" style={{ fontSize: 'clamp(1.05rem,4.6vw,1.5rem)', wordBreak: 'break-all', whiteSpace: 'normal', margin: '8px 0 12px' }}>{AUTHORISED_SENDER}</div>
    <div className="kv"><span>Accepted when</span><span>the From header matches exactly, there is no SPF/DKIM/DMARC failure, and it is not a group relay or an echo of our own mail</span>
      <span>Other senders</span><span>never read for instructions</span>
      <span>System mailbox</span><span><b>system@anchorline.joules.co.in</b>: where the system reads the instructions and sends from</span>
      <span>Reports go to</span><span><b>{to}</b>, with a copy to the owner</span>
      <span>Mailbox last read</span><span><b>{lastRead ? dt(lastRead) : 'never'}</b></span></div></div>);
}

const Chip = ({ ok, children }: { ok?: boolean | null; children: any }) => <span className={'chip' + (ok === true ? ' good' : ok === false ? ' bad' : '')}>{children}</span>;

export function ReceivedTable({ rows: all }: { rows: any[] }) {
  const rows = all.filter(r => r.authorised); const other = all.filter(r => !r.authorised);
  const ignored = other.length ? (<><h3>Other mail that reached the system mailbox and was ignored ({other.length})</h3><div className="mlist">{other.slice(0, 10).map(r => (<div key={r.id} className="card mrow"><Ico n="mail" /><div><div className="top"><span className="subj">{String(r.subject).slice(0, 100)}</span><span className="chips"><Chip ok={false}>Ignored</Chip></span></div><div className="mute">{dt(r.received_at)} &middot; from {maskAddr(r.from_addr)}</div><div className="kv"><span>Why</span><span>{maskText(r.verdict ?? 'not the authorised sender')}</span><span>Effect</span><span>none: no rule was changed and no reply was sent</span></div></div></div>))}</div></>) : null;
  if (!rows.length) return (<><div className="card empty"><Ico n="mail" /><div><b>No email has arrived from the authorised sender yet.</b><p className="mute">So nothing has been parsed, no conditions have been changed by email, and no reply has been needed. The mailbox is checked on every run; the moment a message from {AUTHORISED_SENDER} arrives it appears here with its time, whether it authenticated, what was parsed, what changed or was refused, and the reply.</p></div></div>{ignored}</>);
  return (<><div className="mlist">{rows.map(r => { const a = authLine(r); const ap = r.applied ?? {}; const changed: string[] = ap.question ? [] : (ap.changed ?? []); const refused: string[] = [...(ap.refused ?? []), ...(ap.clamped ?? []).map((x: string) => 'adjusted: ' + x)];
    return (<div key={r.id} className="card mrow"><Ico n="mail" /><div>
      <div className="top"><span className="subj">{String(r.subject).slice(0, 100)}</span><span className="chips"><Chip ok={a.ok}>{a.ok ? 'Authenticated' : 'Not authenticated'}</Chip><Chip ok={r.replied ? true : null}>{r.replied ? 'Reply sent' : r.authorised ? 'Reply pending' : 'No reply'}</Chip></span></div>
      <div className="mute">{dt(r.received_at)} &middot; from {maskAddr(r.from_addr)}</div>
      <div className="kv"><span>Authentication</span><span className={a.ok ? 'good' : 'bad'}>{a.text}</span>
        <span>Parsed</span><span>{parsedLine(r.parsed)}</span>
        <span>Changed</span><span>{ap.question ? 'nothing (question)' : changed.length ? changed.map((x, i) => <div key={i}>{x}</div>) : r.authorised ? 'nothing' : '-'}</span>
        <span>Refused / adjusted</span><span>{refused.length ? refused.map((x, i) => <div key={i} className="bad">{x}</div>) : '-'}</span></div></div></div>); })}</div>{ignored}</>);
}

export function SentTable({ rows }: { rows: any[] }) {
  if (!rows.length) return <div className="card empty"><Ico n="mail" /><div><b>The system has not sent any email yet.</b></div></div>;
  return (<div className="mlist">{rows.map(r => { const failed = r.result === 'failed'; return (<div key={r.id} className="card mrow"><Ico n="mail" /><div>
    <div className="top"><span className="subj">{String(r.subject).slice(0, 110)}</span><span className="chips"><Chip>{kindOf(String(r.subject))}</Chip><Chip ok={!failed}>{r.result ?? 'sent'}</Chip></span></div>
    <div className="mute">{dt(r.sent_at)} &middot; to {maskAddr(r.to_addr)}{r.error ? <> &middot; <span className="bad">{String(r.error).slice(0, 100)}</span></> : null}</div>
    {r.body ? <details className="edit"><summary>Show text</summary><pre>{String(r.body)}</pre></details> : null}</div></div>); })}</div>);
}

/** The slot a cron run was meant for (tick/1..11 = 12:00..22:00 UTC hourly, tick/12 = 14:35 UTC), so planned versus actual start can be shown. */
const plannedFor = (r: any): Date | null => { const m = String(r.trigger ?? '').match(/^tick\/(\d+)$/); if (!m) return null; const n = Number(m[1]); const d = new Date(r.started_at); const [h, mi] = n === 12 ? [14, 35] : n >= 1 && n <= 11 ? [11 + n, 0] : [NaN, 0]; if (Number.isNaN(h)) return null; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, mi)); };
const ago = (x: any) => { if (!x) return ''; const m = Math.round((Date.now() - new Date(x).getTime()) / 60000); return m < 1 ? 'just now' : m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
export function RunPanel({ health, detail }: { health: { runs: any[]; errs: any[]; last: any; lastOk: any }; detail: { last: any; today: any; total: number } }) {
  const last = detail.last; const steps = last?.summary ? Object.entries(last.summary as Record<string, any>).filter(([, v]) => v && typeof v === 'object' && 'ok' in v) : [];
  return (<div className="card"><p><b>Latest run:</b> {last ? <>{dt(last.started_at)} ({ago(last.started_at)}), trigger <code>{last.trigger}</code>, <span className={last.ok ? 'good' : 'bad'}>{last.ok === null ? 'still running' : last.ok ? 'every step ok' : 'a step failed'}</span></> : 'no run recorded yet'}.</p>
    <p className="mute">Runs today (UTC): {detail.today?.n ?? 0} ({detail.today?.ok ?? 0} fully ok) &middot; all runs so far: {detail.total} &middot; last fully ok: {health.lastOk ? dt(health.lastOk.started_at) : 'none'}. Schedule: Vercel cron hourly 12:00-22:00 UTC Mon-Fri, plus a GitHub Actions backup every 15 minutes. Nothing runs from the cron outside those hours, so "today" has no run until 12:00 UTC.</p>
    {steps.length ? <p className="mute">Steps of the latest run: {steps.map(([k, v]: any) => <span key={k} className={v.ok === false ? 'bad' : ''} style={{ marginRight: 10 }}>{k} {v.ok === false ? 'FAILED' : v.skipped ? 'skipped' : 'ok'}</span>)}</p> : null}
    <div className="scroll"><table><thead><tr><th>Planned</th><th>Started</th><th>Delay</th><th>Trigger</th><th>Result</th></tr></thead><tbody>{health.runs.map((r: any) => { const pl = plannedFor(r); return <tr key={r.id}><td>{pl ? pl.toISOString().slice(0, 16).replace('T', ' ') + 'Z' : '-'}</td><td>{dt(r.started_at)}</td><td>{pl ? Math.round((new Date(r.started_at).getTime() - pl.getTime()) / 60000) + ' min' : '-'}</td><td>{r.trigger}</td><td className={r.ok ? 'good' : 'bad'}>{r.ok ? 'ok' : 'check'}</td></tr>; })}</tbody></table></div>
    {health.errs.length ? <><p className="mute">Recent errors</p><ul>{health.errs.map((e: any, i: number) => <li key={i} className="mute">{dt(e.ts)} {e.where_}: {String(e.message).slice(0, 120)}</li>)}</ul></> : null}</div>);
}
