import { Shell } from '@/lib/ui';
import { reportTo } from '@/lib/dash';
export const dynamic = 'force-dynamic';
export default async function Settings({ searchParams }: { searchParams: Promise<{ done?: string; err?: string }> }) {
  const sp = await searchParams; let to = 'unavailable'; try { to = await reportTo(); } catch {}
  return (<Shell title="Report settings">
    <div className="card"><p>Reports and replies are currently sent to: <b>{to}</b></p>
      {sp.done && <p className="good">Saved.</p>}{sp.err && <p className="bad">Not saved: {sp.err}</p>}
      <form method="POST" action="/api/settings" style={{ display: 'grid', gap: 8, maxWidth: 380 }}>
        <label>New report address <input name="email" type="email" placeholder="leave empty to use the default" style={{ width: '100%' }} /></label>
        <label>Admin code <input name="code" type="password" required style={{ width: '100%' }} /></label>
        <button type="submit">Save</button></form>
      <p className="mute">Empty address = default (squad_1 from 14 December; the owner mailbox before). This only changes who receives reports. It can never change trading rules or trigger trades. Mail that can change conditions is read only from the authorised sender.</p></div>
  </Shell>);
}