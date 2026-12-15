import { notFound } from 'next/navigation';
import { Shell, Chart, usd, pct, cls, dt } from '@/lib/ui';
import { liveTrades, curve, n } from '@/lib/dash';
import { alpaca } from '@/lib/alpaca';
export const dynamic = 'force-dynamic';
const SHARE = 14;
export default async function Family({ params }: { params: Promise<{ n: string }> }) {
  const { n: id } = await params; const k = Number(id); if (!Number.isInteger(k) || k < 1 || k > SHARE) notFound();
  try {
    const [trades, c] = await Promise.all([liveTrades(), curve()]);
    let positions: any[] = []; let equity = 100000; try { positions = await alpaca.positions(); equity = (await alpaca.account()).equity; } catch {}
    const value = equity / SHARE, start = 100000 / SHARE;
    return (<Shell title={`Family ${k}`}>
      <nav className="tabs" aria-label="Families">{Array.from({ length: SHARE }, (_, i) => <a key={i} href={`/family/${i + 1}`} className={i + 1 === k ? 'on' : ''} aria-current={i + 1 === k ? 'page' : undefined}>Family {i + 1}</a>)}</nav>
      <div className="card"><b>Every family holds an equal 1/{SHARE} share of the portfolio.</b> All figures below are the portfolio divided by {SHARE}.</div>
      <div className="grid"><div className="card"><div className="mute">Value</div><div className="big">{usd(value)}</div></div><div className="card"><div className="mute">Gain</div><div className={`big ${cls(value - start)}`}>{usd(value - start)}</div><div className="mute">{pct(value / start - 1)} on {usd(start)}</div></div></div>
      <h2>Holdings at your share</h2><div className="card scroll"><table><thead><tr><th>Stock</th><th>Shares</th><th>Value</th></tr></thead><tbody>{positions.length ? positions.map((p: any) => <tr key={p.symbol}><td>{p.symbol}</td><td>{(n(p.qty) / SHARE).toFixed(2)}</td><td>{usd(n(p.market_value) / SHARE)}</td></tr>) : <tr><td colSpan={3} className="mute">No holdings right now.</td></tr>}</tbody></table></div>
      <h2>Trades at your share</h2><div className="card scroll"><table><thead><tr><th>Stock</th><th>Shares</th><th>Status</th><th>Result</th></tr></thead><tbody>{trades.length ? trades.map(t => <tr key={t.id}><td>{t.symbol}<div className="mute">{dt(t.created_at)}</div></td><td>{(n(t.qty) / SHARE).toFixed(2)}</td><td>{t.status}</td><td className={cls(n(t.pnl))}>{t.pnl !== null ? usd(n(t.pnl) / SHARE) : '-'}</td></tr>) : <tr><td colSpan={4} className="mute">No trades yet.</td></tr>}</tbody></table></div>
      <h2>Value over time</h2><div className="card"><Chart series={[{ name: 'Your share', color: 'var(--acc)', vals: c.eq.map(v => v / SHARE) }]} base={start} /></div>
    </Shell>);
  } catch { return <Shell title={`Family ${k}`}><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}