import { Shell, Chart, usd, pct, cls, day, dt } from '@/lib/ui';
import { liveTrades, curve, conditions, runHealth, costByDay, reportTo, emailEvidence, latestRunDetail, attention, n } from '@/lib/dash';
import { SenderCard, ReceivedTable, SentTable, RunPanel } from '@/lib/emailview';
import { describeConditions, plainErrors } from '@/lib/report';
export const dynamic = 'force-dynamic';
export default async function Karthik() {
  try {
    const [trades, c, cond, health, cost, to, ev, rd, att] = await Promise.all([liveTrades(), curve(), conditions(new Date().toISOString().slice(0, 10)), runHealth(), costByDay(), reportTo(), emailEvidence(15), latestRunDetail(), attention()]);
    const open = trades.filter(t => ['open', 'pending', 'closing'].includes(t.status));
    const today = new Date().toISOString().slice(0, 10);
    return (<Shell title="Karthik: trades, conditions, health">
      <h2>Equity curve vs SPY</h2><div className="card"><Chart series={[{ name: 'Portfolio', color: 'var(--acc)', vals: c.eq }, { name: 'SPY (same start)', color: 'var(--warn)', vals: c.spy }]} base={100000} /></div>
      <h2>Open positions</h2><div className="card scroll"><table><thead><tr><th>Symbol</th><th>Qty</th><th>Entry</th><th>Days held</th><th>Status</th></tr></thead><tbody>
        {open.length ? open.map(t => <tr key={t.id}><td>{t.symbol}</td><td>{t.qty}</td><td>{usd(n(t.entry_price))}</td><td>{t.entry_day ? Math.max(1, Math.round((Date.parse(today) - Date.parse(day(t.entry_day))) / 86400000) + 1) : '-'}</td><td>{t.status}</td></tr>) : <tr><td colSpan={5} className="mute">No open positions.</td></tr>}</tbody></table></div>
      <h2>Every trade</h2><div className="card scroll"><table><thead><tr><th>Symbol</th><th>Source / event</th><th>Conf.</th><th>Status</th><th>P&L</th><th>Why</th><th>Link</th></tr></thead><tbody>
        {trades.length ? trades.map(t => <tr key={t.id}><td><a href={`/stock/${t.symbol}`}>{t.symbol}</a> x{t.qty}<div className="mute">{dt(t.created_at)}</div></td><td>{t.source}<br />{t.event_type}</td><td>{n(t.confidence).toFixed(2)}</td><td>{t.status}{t.exit_reason ? <div className="mute">{t.exit_reason}</div> : null}</td>
          <td className={cls(n(t.pnl))}>{t.pnl !== null ? usd(n(t.pnl)) : '-'}<div className="mute">{t.ret !== null ? pct(n(t.ret)) : ''}</div></td><td>{t.reason}<div className="mute">&ldquo;{t.quote}&rdquo;</div></td><td><a href={t.link} target="_blank" rel="noopener noreferrer">news</a></td></tr>) : <tr><td colSpan={7} className="mute">No trades yet.</td></tr>}</tbody></table></div>
      <h2>Conditions in force</h2><div className="card"><p>{describeConditions(cond.cfg)}</p></div>
      <h2>Email path: instructions in, replies out</h2><SenderCard lastRead={ev.lastRead} to={to} />
      <h3 style={{ margin: '16px 0 6px' }}>Emails received</h3><ReceivedTable rows={ev.received} />
      <h3 style={{ margin: '16px 0 6px' }}>Reports and replies sent</h3><SentTable rows={ev.sent} />
      <p><a href="/email">Full email log &rarr;</a></p>
      <h2>Needs attention</h2>
      {!att.failedSends.length && !att.unparsed && !att.errors.length
        ? <div className="card"><b>Nothing needs attention.</b><p className="mute">No failed sends, no instruction waiting to be understood, and no errors in the last 24 hours.</p></div>
        : <div className="card">
            {att.failedSends.length ? <><b className="bad">{att.failedSends.length} email(s) could not be sent</b><ul>{att.failedSends.map((f: any, i: number) => <li key={i} className="mute">{dt(f.received_at)}: {String(f.subject).slice(0, 80)} ({plainErrors([{ where_: 'mail', message: String(f.error ?? '') }])[0]?.text ?? 'failed'}) &middot; retried on the next run</li>)}</ul></> : null}
            {att.unparsed ? <p><b className="bad">{att.unparsed} instruction email(s) waiting to be understood.</b> <span className="mute">New buys stay paused until they are parsed; each run retries.</span></p> : null}
            {att.errors.length ? <><b>Errors in the last 24 hours</b><ul>{att.errors.map((e: any, i: number) => <li key={i} className="mute">{dt(e.last)} &middot; {plainErrors([{ where_: e.where_, message: e.sample }])[0]?.text}{e.n > 1 ? ` (x${e.n})` : ''}</li>)}</ul></> : null}
          </div>}
      <h2>Run health</h2><RunPanel health={health} detail={rd} />
      <h2>Model cost per day</h2><div className="card scroll"><table><thead><tr><th>Day</th><th>Calls</th><th>Tokens in/out</th><th>List-price equivalent</th><th>Actually paid</th></tr></thead><tbody>{cost.length ? cost.map(x => <tr key={x.day}><td>{x.day}</td><td>{x.calls}</td><td>{x.tin} / {x.tout}</td><td>{usd(x.usd)}</td><td>$0.00</td></tr>) : <tr><td colSpan={5} className="mute">No model calls yet.</td></tr>}</tbody></table>
        <p className="mute">List price: 3.8 Flash $0.75 in / $3.75 out per million tokens; Flash-Lite $0.30 / $2.50. Free tier: nothing is billed.</p></div>
      <h2>Reports</h2><div className="card">Reports go to: <b>{to}</b> &middot; <a href="/settings">change</a></div>
      <p><a href="/learning">Learning view &rarr;</a></p>
    </Shell>);
  } catch (e) { return <Shell title="Karthik"><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}