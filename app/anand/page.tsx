import { Shell, Chart, usd, pct, cls } from '@/lib/ui';
import { liveTrades, curve, maxDrawdown, n } from '@/lib/dash';
import { alpaca } from '@/lib/alpaca';
export const dynamic = 'force-dynamic';
export default async function Anand() {
  try {
    const [trades, c] = await Promise.all([liveTrades(), curve()]);
    let equity = c.eq.length ? c.eq[c.eq.length - 1] : 100000; if (c.eq.length) { try { equity = (await alpaca.account()).equity; } catch {} }
    const ret = equity / 100000 - 1; const spyLast = [...c.spy].reverse().find(Number.isFinite); const spyRet = spyLast ? spyLast / 100000 - 1 : null;
    const closed = trades.filter(t => t.status === 'closed'); const wins = closed.filter(t => t.win).length; const dd = maxDrawdown(c.eq);
    const lines = [c.eq.length ? `The portfolio is worth ${usd(equity)}, ${ret >= 0 ? 'up' : 'down'} ${pct(Math.abs(ret))} since 14 December.` : 'The pilot has not produced results yet.',
      spyRet === null ? 'There is no SPY comparison yet.' : `The S&P 500 fund (SPY) moved ${pct(spyRet)} over the same time, so the system is ${ret > spyRet ? 'ahead of' : 'behind'} it.`,
      closed.length ? `${closed.length} trades are complete and ${wins} of them (${Math.round((wins / closed.length) * 100)}%) beat SPY; the worst fall from a peak was ${pct(dd)}.` : 'No trade has finished yet, so there is no win rate.'];
    return (<Shell title="Anand: the plain summary">
      <div className="card">{lines.map((l, i) => <p key={i}>{l}</p>)}</div>
      <div className="grid"><div className="card"><div className="mute">Value</div><div className="big">{usd(equity)}</div></div><div className="card"><div className="mute">Total return</div><div className={`big ${cls(ret)}`}>{pct(ret)}</div></div><div className="card"><div className="mute">vs SPY</div><div className="big">{spyRet === null ? '-' : pct(ret - spyRet)}</div></div>
        <div className="card"><div className="mute">Completed trades</div><div className="big">{closed.length}</div></div><div className="card"><div className="mute">Win rate (beat SPY)</div><div className="big">{closed.length ? Math.round((wins / closed.length) * 100) + '%' : '-'}</div></div><div className="card"><div className="mute">Worst drop</div><div className="big bad">{c.eq.length ? pct(dd) : '-'}</div></div></div>
      <h2>Curve</h2><div className="card"><Chart series={[{ name: 'Portfolio', color: 'var(--acc)', vals: c.eq }, { name: 'SPY', color: 'var(--warn)', vals: c.spy }]} base={100000} /></div>
    </Shell>);
  } catch { return <Shell title="Anand"><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}