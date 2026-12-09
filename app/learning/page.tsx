import { Shell, Bars, usd, pct, day, dt } from '@/lib/ui';
import { trustTable, ledger, ledgerRecent, calibration, funnel, n } from '@/lib/dash';
import { SOURCE_PRIOR, sourceTrust, pairTrust, EVENT_TYPES } from '@/lib/rules';
export const dynamic = 'force-dynamic';
export default async function Learning() {
  try {
    const [tt, lg, lr, cal, fn] = await Promise.all([trustTable(), ledger(), ledgerRecent(), calibration(), funnel()]);
    const rows: { src: string; ev: string; trust: number; w: number; l: number }[] = [];
    for (const src of Object.keys(SOURCE_PRIOR)) { const sr = tt.trades.filter(t => t.source === src); const sw = sr.filter(t => t.win).length, sl = sr.length - sw; const st = sourceTrust(SOURCE_PRIOR[src], sw, sl);
      rows.push({ src, ev: 'ALL', trust: st, w: sw, l: sl });
      for (const ev of EVENT_TYPES) { const pr = sr.filter(t => t.event_type === ev); if (!pr.length) continue; const pw = pr.filter(t => t.win).length; rows.push({ src, ev, trust: pairTrust(st, pw, pr.length - pw), w: pw, l: pr.length - pw }); } }
    const days = [...new Set(fn.f.map(x => day(x.day)))].slice(0, 7);
    const stages = ['fetched', 'deduped', 'screened', 'judged', 'passed_gates', 'ordered'];
    return (<Shell title="Learning: what the system trusts and why">
      <p className="mute">Only source/event trust changes trading. Everything else here is logging and display. A trade counts as a win when its return beat SPY over the same period.</p>
      <h2>(a) Source trust by source and event type</h2><div className="card scroll"><table><thead><tr><th>Source</th><th>Event type</th><th>Trust</th><th>Wins</th><th>Losses</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{r.src}</td><td>{r.ev}</td><td>{r.trust.toFixed(3)}</td><td>{r.w}</td><td>{r.l}</td></tr>)}</tbody></table>
        <p className="mute">source trust = (prior*4 + wins) / (4 + wins + losses); pair trust = (source trust*4 + pair wins) / (4 + pair wins + pair losses). Priors: SEC 0.80, FDA 0.75, wires 0.65, Benzinga 0.60.</p></div>
      <h3>Every trust change, beside the trade that caused it</h3><div className="card scroll"><table><thead><tr><th>When</th><th>Trade</th><th>Source / event</th><th>Result</th><th>Source trust</th><th>Pair trust</th></tr></thead><tbody>{tt.log.length ? tt.log.map(l => <tr key={l.id}><td>{dt(l.ts)}</td><td>#{l.trade_id} {l.symbol}</td><td>{l.source} / {l.event_type}</td><td className={l.win ? 'good' : 'bad'}>{l.win ? 'win' : 'loss'}</td><td>{n(l.source_trust).toFixed(3)}</td><td>{n(l.pair_trust).toFixed(3)}</td></tr>) : <tr><td colSpan={6} className="mute">No closed trades yet.</td></tr>}</tbody></table></div>
      <h2>(b) Rejected-candidate ledger</h2><div className="card scroll"><table><thead><tr><th>Blocked by gate</th><th>Skipped</th><th>Would have won</th><th>Would have lost</th><th>Not priceable</th><th>Awaiting 3-day price</th></tr></thead><tbody>{lg.length ? lg.map(g => <tr key={g.gate}><td>{g.gate}</td><td>{g.total}</td><td className="good">{g.won}</td><td className="bad">{g.lost}</td><td>{g.np}</td><td>{g.pending}</td></tr>) : <tr><td colSpan={6} className="mute">Nothing rejected yet.</td></tr>}</tbody></table></div>
      <details className="card"><summary>Recent rejected candidates</summary><div className="scroll"><table><thead><tr><th>Day</th><th>Symbol</th><th>Gate</th><th>Reason</th><th>Outcome</th></tr></thead><tbody>{lr.map((r, i) => <tr key={i}><td>{day(r.day)}</td><td>{r.symbol}</td><td>{r.gate}</td><td>{String(r.reason).slice(0, 110)}</td><td>{r.outcome ?? 'pending'}{r.ret !== null ? ` (${pct(n(r.ret))} vs SPY ${pct(n(r.spy_ret))})` : ''}</td></tr>)}</tbody></table></div></details>
      <h2>(c) Reliability: predicted confidence vs realised win rate</h2>
      <h3>Trades</h3><div className="card"><Bars rows={cal.trades} />{cal.trades.reduce((a, b) => a + b.n, 0) < 30 && <p className="warn">Small sample: fewer than 30 closed trades, so these rates are noisy. Faded bars have fewer than 5.</p>}</div>
      <h3>Rejections (would-have-won rate)</h3><div className="card"><Bars rows={cal.rejections} />{cal.rejections.reduce((a, b) => a + b.n, 0) < 30 && <p className="warn">Small sample: fewer than 30 priced rejections. Faded bars have fewer than 5.</p>}</div>
      <h2>(d) Daily funnel</h2><div className="card scroll"><table><thead><tr><th>Day</th>{stages.map(s => <th key={s}>{s.replace('_', ' ')}</th>)}<th>Avg publish-to-order</th><th>Model cost per accepted trade</th></tr></thead><tbody>{days.length ? days.map(dy => { const g = (s: string) => fn.f.find(x => day(x.day) === dy && x.stage === s)?.n ?? 0; const lat = fn.lat.find(x => day(x.day) === dy); const c = fn.cost.find(x => x.day === dy); const a = fn.accepted.find(x => day(x.day) === dy);
        return <tr key={dy}><td>{dy}</td>{stages.map(s => <td key={s}>{g(s)}</td>)}<td>{lat ? Math.round(n(lat.s) / 60) + ' min' : '-'}</td><td>{a && c ? usd(c.usd / a.n) + ' (list price)' : '-'}</td></tr>; }) : <tr><td colSpan={9} className="mute">No scans yet.</td></tr>}</tbody></table>
        <p className="mute">Filled so far: {fn.filled}. Closed: {fn.closed}.</p></div>
      <h3>Why candidates were rejected, by stage</h3><div className="card scroll"><table><thead><tr><th>Day</th><th>Stage</th><th>Reason</th><th>Count</th></tr></thead><tbody>{fn.r.slice(0, 80).map((r, i) => <tr key={i}><td>{day(r.day)}</td><td>{r.stage}</td><td>{r.reason}</td><td>{r.n}</td></tr>)}</tbody></table></div>
    </Shell>);
  } catch { return <Shell title="Learning"><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}