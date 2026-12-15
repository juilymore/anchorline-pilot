import { Shell, Ico, Chart, usd, pct, cls, day } from '@/lib/ui';
import { q1 } from '@/lib/db';
import { liveTrades, curve, n } from '@/lib/dash';
import { alpaca } from '@/lib/alpaca';
export const dynamic = 'force-dynamic';
export default async function Home() {
  let health = 'unknown'; try { const r = await q1(`SELECT ok, started_at FROM runs ORDER BY id DESC LIMIT 1`); health = r ? `${r.ok ? 'ok' : 'had a failed step'} at ${new Date(r.started_at).toISOString().slice(0, 16)}Z` : 'no runs yet'; } catch { health = 'database unreachable'; }
  let trades: any[] = [], c: { eq: number[]; spy: number[] } = { eq: [], spy: [] }, equity = 100000;
  try { [trades, c] = await Promise.all([liveTrades(), curve()]); if (c.eq.length) { equity = c.eq[c.eq.length - 1]; try { equity = (await alpaca.account()).equity; } catch {} } } catch {}
  const open = trades.filter(t => ['open', 'pending', 'closing'].includes(t.status)); const closed = trades.filter(t => t.status === 'closed'); const wins = closed.filter(t => t.win).length;
  const ret = equity / 100000 - 1; const pnl = equity - 100000;
  return (<Shell title="Dashboard">
    <div className="hero3">
      <div className="card glow"><Ico n="trend" /><div className="mute">Current value</div><div className="big" style={{ fontSize: '2.6rem', margin: '12px 0 4px' }}>{usd(equity)}</div><div className={cls(pnl)}>{usd(pnl)} ({pct(ret)})</div><p className="mute" style={{ marginTop: 18 }}>Started with $100,000 paper money. Last run: {health}</p></div>
      <div className="card"><div className="mute" style={{ marginBottom: 8 }}>Portfolio vs SPY</div><Chart series={[{ name: 'Portfolio', color: 'var(--acc)', vals: c.eq }, { name: 'SPY', color: 'var(--warn)', vals: c.spy }]} base={100000} h={200} /></div>
      <div className="stack">
        <div className="card" style={{ margin: 0 }}><div className="mute"><Ico n="bolt" /> Trades</div><div className="big">{trades.length}<span className="mute"> / 20 target</span></div></div>
        <div className="card" style={{ margin: 0 }}><div className="mute">Win rate (beat SPY)</div><div className="big">{closed.length ? Math.round((wins / closed.length) * 100) + '%' : '-'}</div></div>
      </div>
    </div>
    <div className="card"><b>How to use this site.</b><ul className="mute" style={{ marginBottom: 0 }}><li>The numbers bar above shows the whole portfolio. Everything here is a paper-money rehearsal on a separate Alpaca test account.</li><li><b>Karthik</b>: every trade with its reason, the conditions in force, run health and anything that needs attention. <b>News</b>: every article read, with its score and why it was or was not traded. <b>Email</b>: instructions received and reports sent.</li><li><b>Anand</b>: a plain summary. <b>Family</b>: pick a family tab to see its 1/14 share. <b>More</b>: approach and rules, learning, test results and settings.</li></ul></div>
    <h2>Open positions</h2>
    <div className="card scroll"><table><thead><tr><th>Symbol</th><th>Qty</th><th>Entry</th><th>Entered</th><th>Status</th><th>Why</th></tr></thead><tbody>
      {open.length ? open.map(t => <tr key={t.id}><td><b><a href={`/stock/${t.symbol}`}>{t.symbol}</a></b><div className="mute">{t.source}</div></td><td>{t.qty}</td><td>{usd(n(t.entry_price))}</td><td>{day(t.entry_day)}</td><td>{t.status}</td><td>{t.reason}</td></tr>) : <tr><td colSpan={6} className="mute">No open positions.</td></tr>}</tbody></table></div>
    <div className="grid" style={{ marginTop: 14 }}>
      <a className="card" href="/karthik"><Ico n="eye" /><br /><b>Karthik</b><br /><span className="mute">Every trade, curve, conditions, run health, cost</span></a>
      <a className="card" href="/learning"><Ico n="brain" /><br /><b>Learning</b><br /><span className="mute">Source trust, rejected ledger, calibration, funnel</span></a>
      <a className="card" href="/news"><Ico n="news" /><br /><b>News</b><br /><span className="mute">Every article read, screened and judged, with scores</span></a>
      <a className="card" href="/email"><Ico n="mail" /><br /><b>Email log</b><br /><span className="mute">Instructions received, changes made, reports and replies sent</span></a>
      <a className="card" href="/approach"><Ico n="rules" /><br /><b>Approach</b><br /><span className="mute">The rules, gates and values in force</span></a>
      <a className="card" href="/anand"><Ico n="user" /><br /><b>Anand</b><br /><span className="mute">Plain summary: return, vs SPY, win rate</span></a>
      <a className="card" href="/settings"><Ico n="mail" /><br /><b>Report settings</b><br /><span className="mute">Change where reports are sent</span></a>
    </div>
    <h2>Families</h2>
    <p>{Array.from({ length: 14 }, (_, i) => <a key={i} className="pill" href={`/family/${i + 1}`}>Family {i + 1}</a>)}</p>
  </Shell>);
}
