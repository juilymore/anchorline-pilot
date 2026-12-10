import { Shell, Icon, Ico } from '@/lib/ui';
import { reportTo } from '@/lib/dash';
import { q1 } from '@/lib/db';
export const dynamic = 'force-dynamic';
export default async function Settings({ searchParams }: { searchParams: Promise<{ done?: string; err?: string }> }) {
  const sp = await searchParams; let to = 'unavailable', custom = false; try { to = await reportTo(); custom = typeof (await q1(`SELECT value FROM settings WHERE key='report_to'`))?.value === 'string'; } catch {}
  return (<Shell title="Report settings">
    <div className="card glow"><Ico n="mail" /><div className="mute">Daily reports and replies are sent to</div>
      <div className="dest"><div className="big" style={{ fontSize: '1.6rem' }}>{to}</div><span className="pill" style={{ margin: 0 }}>{custom ? 'set on this page' : 'default setting'}</span></div>
      {sp.done && <p className="good">Saved.</p>}{sp.err && <p className="bad">Not saved: {sp.err}</p>}
      <details className="edit" style={{ marginTop: 14 }}><summary><Icon n="pencil" />Edit</summary>
        <form method="POST" action="/api/settings" style={{ display: 'grid', gap: 8, maxWidth: 380 }}>
          <label>New report address <input name="email" type="email" placeholder="leave empty to use the default" style={{ width: '100%' }} /></label>
          <label>Admin code <input name="code" type="password" required style={{ width: '100%' }} /></label>
          <button type="submit">Save</button></form></details>
      <p className="mute" style={{ marginTop: 16 }}>Empty address = default (squad_1 from 14 December; the owner mailbox before). This only changes who receives reports. It can never change trading rules or trigger trades. Mail that can change conditions is read only from the authorised sender.</p></div>
  </Shell>);
}
