import { Shell, Ico, dt } from '@/lib/ui';
import { emailEvidence, reportTo } from '@/lib/dash';
import { SenderCard, ReceivedTable, SentTable } from '@/lib/emailview';
import { describeConditions } from '@/lib/report';
import { loadConfig } from '@/lib/config';
export const dynamic = 'force-dynamic';
export default async function EmailPage() {
  try {
    const [ev, to] = await Promise.all([emailEvidence(200), reportTo()]); const cfg = await loadConfig(new Date().toISOString().slice(0, 10));
    const real = ev.conds.filter((c: any) => c.note !== 'live test');
    return (<Shell title="Email log">
      <div className="hero3" style={{ gridTemplateColumns: 'minmax(280px,2fr) minmax(220px,1fr) minmax(220px,1fr)' }}>
        <SenderCard lastRead={ev.lastRead} to={to} />
        <div className="stack">
          <div className="card" style={{ margin: 0 }}><Ico n="mail" /><div className="mute">Received from the authorised sender</div><div className="big">{ev.received.length}</div></div>
          <div className="card" style={{ margin: 0 }}><Ico n="bolt" /><div className="mute">Sent by the system</div><div className="big">{ev.sent.length}</div></div></div>
        <div className="card" style={{ margin: 0 }}><Ico n="rules" /><div className="mute">Condition changes made by email</div><div className="big">{real.length}</div><p className="mute" style={{ marginTop: 10 }}>{real.length ? 'See the change history below.' : 'None yet: running on the default approach.'}</p></div>
      </div>
      <h2 className="h2i"><Ico n="mail" />Emails received and what they did</h2><ReceivedTable rows={ev.received} />
      <h2 className="h2i"><Ico n="rules" />Conditions in force now</h2><div className="card"><p style={{ marginTop: 0 }}>{describeConditions(cfg)}</p><p className="mute">Defaults plus every non-expired condition below, replayed in order (a later email overrides an earlier one).</p></div>
      <h2 className="h2i"><Ico n="pencil" />Change history: approach changes made by email</h2>
      {real.length ? <div className="mlist">{real.map((c: any) => <div key={c.id} className="card mrow"><Ico n="pencil" /><div>
        <div className="top"><span className="subj">{c.note ?? ''}</span><span className="chips"><span className="chip">{c.expires_on ? 'expires ' + String(c.expires_on).slice(0, 10) : 'no expiry'}</span></span></div>
        <div className="mute">{dt(c.set_at)}</div>
        <code style={{ fontSize: '.78rem', display: 'block', marginTop: 8, overflowWrap: 'anywhere', color: 'var(--mute)' }}>{JSON.stringify(Object.fromEntries(Object.entries(c.value ?? {}).filter(([k, v]) => v !== undefined && v !== null && k !== 'is_change' && !(Array.isArray(v) && !v.length)))).slice(0, 220)}</code></div></div>)}</div>
        : <div className="card empty"><Ico n="rules" /><div><b>No condition has been changed by email.</b><p className="mute">The system is running on its default approach (see the Approach page).</p></div></div>}
      <h2 className="h2i"><Ico n="bolt" />Reports and replies sent</h2><SentTable rows={ev.sent} />
      <p className="mute">Every send is recorded with its time, recipient and result. Earlier sends, including the [SAMPLE] reports, were recovered from the Gmail Sent folder.</p>
    </Shell>);
  } catch { return <Shell title="Email log"><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}
