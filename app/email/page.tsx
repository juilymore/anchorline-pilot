import { Shell, dt } from '@/lib/ui';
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
      <SenderCard lastRead={ev.lastRead} to={to} />
      <div className="grid" style={{ marginTop: 12 }}>
        <div className="card"><div className="mute">Received from the authorised sender</div><div className="big">{ev.received.length}</div></div>
        <div className="card"><div className="mute">Sent by the system</div><div className="big">{ev.sent.length}</div></div>
        <div className="card"><div className="mute">Condition changes made by email</div><div className="big">{real.length}</div></div></div>
      <h2>Emails received and what they did</h2><ReceivedTable rows={ev.received} />
      <h2>Conditions in force now</h2><div className="card"><p>{describeConditions(cfg)}</p><p className="mute">Defaults plus every non-expired condition below, replayed in order (a later email overrides an earlier one).</p></div>
      <h2>Change history: approach changes made by email</h2>
      {real.length ? <div className="card scroll"><table><thead><tr><th>When</th><th>Request</th><th>Applied values</th><th>Expires</th></tr></thead><tbody>{real.map((c: any) => <tr key={c.id}><td>{dt(c.set_at)}</td><td>{c.note ?? ''}</td><td><code style={{ fontSize: '.78rem' }}>{JSON.stringify(Object.fromEntries(Object.entries(c.value ?? {}).filter(([k, v]) => v !== undefined && v !== null && k !== 'is_change' && !(Array.isArray(v) && !v.length)))).slice(0, 220)}</code></td><td>{c.expires_on ? String(c.expires_on).slice(0, 10) : 'no expiry'}</td></tr>)}</tbody></table></div>
        : <div className="card"><b>No condition has been changed by email.</b><p className="mute">The system is running on its default approach (see the Approach page).</p></div>}
      <h2>Reports and replies sent</h2><SentTable rows={ev.sent} />
      <p className="mute">Every send is recorded with its time, recipient and result. Earlier sends, including the [SAMPLE] reports, were recovered from the Gmail Sent folder.</p>
    </Shell>);
  } catch { return <Shell title="Email log"><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}
