import { Shell, Chart, usd, pct, cls, day, dt } from '@/lib/ui';
import { liveTrades, curve, conditions, runHealth, costByDay, reportTo, n } from '@/lib/dash';
import { describeConditions } from '@/lib/report';
export const dynamic = 'force-dynamic';
export default async function Karthik() {
  try {
    const [trades, c, cond, health, cost, to] = await Promise.all([liveTrades(), curve(), conditions(new Date().toISOString().slice(0, 10)), runHealth(), costByDay(), reportTo()]);
    const open = trades.filter(t => ['open', 'pending', 'closing'].includes(t.status));
    const today = new Date().toISOString().slice(0, 10);
    return (<Shell title="Karthik: trades, conditions, health">
      <h2>Equity curve vs SPY</h2><div className="card"><Chart series={[{ name: 'Portfolio', color: 'var(--acc)', vals: c.eq }, { name: 'SPY (same start)', color: 'var(--warn)', vals: c.spy }]} base={100000} /></div>
      <h2>Open positions</h2><div className="card scroll"><table><thead><tr><th>Symbol</th><th>Qty</th><th>Entry</th><th>Days held</th><th>Status</th></tr></thead><tbody>
        {open.length ? open.map(t => <tr key={t.id}><td>{t.symbol}</td><td>{t.qty}</td><td>{usd(n(t.entry_price))}</td><td>{t.entry_day ? Math.max(1, Math.round((Date.parse(today) - Date.parse(day(t.entry_day))) / 86400000) + 1) : '-'}</td><td>{t.status}</td></tr>) : <tr><td colSpan={5} className="mute">No open positions.</td></tr>}</tbody></table></div>
      <h2>Every trade</h2><div className="card scroll"><table><thead><tr><th>Symbol</th><th>Source / event</th><th>Conf.</th><th>Status</th><th>P&L</th><th>Why</th><th>Link</th></tr></thead><tbody>
        {trades.length ? trades.map(t => <tr key={t.id}><td>{t.symbol} x{t.qty}<div className="mute">{dt(t.created_at)}</div></td><td>{t.source}<br />{t.event_type}</td><td>{n(t.confidence).toFixed(2)}</td><td>{t.status}{t.exit_reason ? <div className="mute">{t.exit_reason}</div> : null}</td>
          <td className={cls(n(t.pnl))}>{t.pnl !== null ? usd(n(t.pnl)) : '-'}<div className="mute">{t.ret !== null ? pct(n(t.ret)) : ''}</div></td><td>{t.reason}<div className="mute">&ldquo;{t.quote}&rdquo;</div></td><td><a href={t.link} target="_blank" rel="noopener noreferrer">news</a></td></tr>) : <tr><td colSpan={7} className="mute">No trades yet.</td></tr>}</tbody></table></div>
      <h2>Conditions in force</h2><div className="card"><p>{describeConditions(cond.cfg)}</p></div>
      <h2>Email log</h2><div className="card scroll"><table><thead><tr><th>When</th><th>Subject</th><th>Result</th></tr></thead><tbody>{cond.mails.length ? cond.mails.map((m, i) => <tr key={i}><td>{dt(m.received_at)}</td><td>{String(m.subject).slice(0, 80)}</td><td>{m.authorised ? 'authorised' : 'ignored'}{m.verdict && !m.authorised ? ` (${m.verdict})` : ''}{m.replied ? ', replied' : ''}</td></tr>) : <tr><td colSpan={3} className="mute">No emails yet.</td></tr>}</tbody></table></div>
      <h2>Run health</h2><div className="card"><p>Last run: {health.last ? `${dt(health.last.started_at)} - ${health.last.ok ? 'ok' : 'failed step'}` : 'none'}. Last fully ok: {health.lastOk ? dt(health.lastOk.started_at) : 'none'}.</p>
        <div className="scroll"><table><thead><tr><th>Started</th><th>Trigger</th><th>Result</th></tr></thead><tbody>{health.runs.map(r => <tr key={r.id}><td>{dt(r.started_at)}</td><td>{r.trigger}</td><td className={r.ok ? 'good' : 'bad'}>{r.ok ? 'ok' : 'check'}</td></tr>)}</tbody></table></div>
        {health.errs.length ? <><p className="mute">Recent errors</p><ul>{health.errs.map((e, i) => <li key={i} className="mute">{dt(e.ts)} {e.where_}: {String(e.message).slice(0, 120)}</li>)}</ul></> : null}</div>
      <h2>Model cost per day</h2><div className="card scroll"><table><thead><tr><th>Day</th><th>Calls</th><th>Tokens in/out</th><th>List-price equivalent</th><th>Actually paid</th></tr></thead><tbody>{cost.length ? cost.map(x => <tr key={x.day}><td>{x.day}</td><td>{x.calls}</td><td>{x.tin} / {x.tout}</td><td>{usd(x.usd)}</td><td>$0.00</td></tr>) : <tr><td colSpan={5} className="mute">No model calls yet.</td></tr>}</tbody></table>
        <p className="mute">List price: 3.8 Flash $0.75 in / $3.75 out per million tokens; Flash-Lite $0.30 / $2.50. Free tier: nothing is billed.</p></div>
      <h2>Reports</h2><div className="card">Reports go to: <b>{to}</b> &middot; <a href="/settings">change</a></div>
      <p><a href="/learning">Learning view &rarr;</a></p>
    </Shell>);
  } catch (e) { return <Shell title="Karthik"><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}