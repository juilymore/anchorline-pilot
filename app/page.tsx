import { Shell } from '@/lib/ui';
import { q1 } from '@/lib/db';
export const dynamic = 'force-dynamic';
export default async function Home() {
  let health = 'unknown'; try { const r = await q1(`SELECT ok, started_at FROM runs ORDER BY id DESC LIMIT 1`); health = r ? `${r.ok ? 'ok' : 'had a failed step'} at ${new Date(r.started_at).toISOString().slice(0, 16)}Z` : 'no runs yet'; } catch { health = 'database unreachable'; }
  return (<Shell title="Anchorline Pilot">
    <div className="card"><p>A system that trades a $100,000 Alpaca <b>paper</b> account on US stock news, entirely on its own, 14-18 December 2026. The model reads and judges; plain code decides and acts. This site never trades.</p><p className="mute">Last run: {health}</p></div>
    <div className="grid">
      <a className="card" href="/karthik"><b>Karthik</b><br /><span className="mute">Every trade, positions, curve, conditions, run health, cost</span></a>
      <a className="card" href="/learning"><b>Learning</b><br /><span className="mute">Source trust, rejected ledger, calibration, daily funnel</span></a>
      <a className="card" href="/anand"><b>Anand</b><br /><span className="mute">Plain summary: return, vs SPY, win rate</span></a>
      <a className="card" href="/settings"><b>Report settings</b><br /><span className="mute">Change where reports are sent</span></a>
    </div>
    <h2>Families</h2>
    <p>{Array.from({ length: 14 }, (_, i) => <a key={i} className="pill" style={{ marginRight: 6 }} href={`/family/${i + 1}`}>Family {i + 1}</a>)}</p>
  </Shell>);
}