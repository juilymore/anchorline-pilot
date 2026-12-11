import { Shell, Ico, usd, dt } from '@/lib/ui';
import data from '@/data/livetest.json';
export const dynamic = 'force-static';
type O = { t: string; side: string; symbol: string; qty: number; px: number; type: string };
const clock = (t: string) => new Date(t).toISOString().slice(11, 19) + 'Z';
// pair buys and sells per symbol (first in, first out) into round trips with profit or loss
function trips(orders: O[]) {
  const lots: Record<string, { qty: number; px: number; t: string }[]> = {}; const out: any[] = [];
  for (const o of orders) { const L = (lots[o.symbol] ??= []);
    if (o.side === 'buy') L.push({ qty: o.qty, px: o.px, t: o.t });
    else { let left = o.qty; while (left > 0 && L.length) { const b = L[0]; const q = Math.min(b.qty, left); out.push({ symbol: o.symbol, qty: q, buy: b.px, sell: o.px, bt: b.t, st: o.t, pnl: (o.px - b.px) * q }); b.qty -= q; left -= q; if (b.qty <= 0) L.shift(); } } }
  return out;
}
export default function TestPage() {
  const d: any = data; const orders: O[] = d.orders; const rt = trips(orders); const net = rt.reduce((a, r) => a + r.pnl, 0);
  const bought = orders.filter(o => o.side === 'buy').length, sold = orders.length - bought;
  return (<Shell title="Test account">
    <div className="banner"><b>Test account only (paper {d.account.number}).</b> This is the rehearsal on a separate Alpaca paper account. The pilot account is never touched by these tests. Only the news item and the judge verdict are faked, so every rule can be forced; orders, prices, fills and the Gemini veto are real.</div>
    <div className="hero3" style={{ gridTemplateColumns: 'minmax(240px,1fr) minmax(240px,1fr) minmax(240px,1fr)' }}>
      <div className="card glow"><Ico n="rules" /><div className="mute">Checks passed</div><div className={'big ' + (d.passed === d.total ? 'good' : 'bad')}>{d.passed} / {d.total}</div><p className="mute" style={{ marginTop: 10 }}>Run {d.run ? dt(d.run.at) : ''}, during US market hours.</p></div>
      <div className="stack">
        <div className="card" style={{ margin: 0 }}><Ico n="bolt" /><div className="mute">Real paper orders filled</div><div className="big">{orders.length}<span className="mute"> ({bought} buys, {sold} sells)</span></div></div>
        <div className="card" style={{ margin: 0 }}><Ico n="trend" /><div className="mute">Net result of the round trips</div><div className={'big ' + (net >= 0 ? 'good' : 'bad')}>{usd(net)}</div></div></div>
      <div className="card"><Ico n="home" /><div className="mute">Account now</div><div className="big">{usd(d.account.equity)}</div><p className="mute" style={{ marginTop: 10 }}>{d.account.positions} open positions. The test ends flat on purpose (it includes a sell-all check). Started at {d.run ? usd(d.run.startEquity) : ''}.</p></div>
    </div>
    <h2 className="h2i"><Ico n="news" />Real end-to-end run: real news, nothing faked</h2>
    <div className="card"><p style={{ marginTop: 0 }}>Run on the test account with real feeds, real Gemini screening and judging, the real rules and real orders. Rule-forcing scenarios below fake the news; this run does not. It judged real Benzinga stories and applied the same gates the pilot uses.</p></div>
    <div className="mlist">{d.trades.filter((t: any) => !String(t.headline ?? '').match(/raises (full-year )?(guidance|outlook)/i)).map((t: any, i: number) => (<div key={i} className="card mrow"><Ico n="trend" /><div>
      <div className="top"><span className="subj">Bought {t.symbol}: {String(t.headline).slice(0, 110)}</span><span className="chips"><span className="chip good">{t.qty} shares</span><span className="chip">{t.status}</span></span></div>
      <div className="mute">{String(t.reason ?? '').slice(0, 220)}</div></div></div>))}</div>
    <div className="card scroll"><div className="mute" style={{ marginBottom: 8 }}>Real candidates the gates turned down, and why</div><table><thead><tr><th>Symbol</th><th>Gate</th><th>Reason</th><th>Confidence</th></tr></thead><tbody>
      {d.rejections.filter((r: any) => ['not_tradable', 'acquisition_target', 'price_floor'].includes(r.gate)).map((r: any, i: number) => <tr key={i}><td><b>{r.symbol}</b></td><td>{r.gate}</td><td>{r.reason}</td><td>{r.confidence}</td></tr>)}</tbody></table></div>
    <h2 className="h2i"><Ico n="rules" />What was checked</h2>
    <div className="mlist">{d.scenarios.map((s: any) => (<div key={s.id} className="card mrow"><Ico n={s.pass ? 'bolt' : 'eye'} /><div>
      <div className="top"><span className="subj">{s.name}</span><span className="chips"><span className={'chip ' + (s.pass ? 'good' : 'bad')}>{s.pass ? 'PASS' : 'FAIL'}</span><span className="chip">{s.id}</span></span></div>
      <div className="mute">{String(s.detail).replace(/\s+/g, ' ').slice(0, 200)}</div></div></div>))}</div>
    <h2 className="h2i"><Ico n="trend" />Round trips (bought, then sold)</h2>
    <div className="card scroll"><table><thead><tr><th>Symbol</th><th>Qty</th><th>Bought</th><th>Sold</th><th>Held</th><th>Profit / loss</th></tr></thead><tbody>
      {rt.map((r, i) => <tr key={i}><td><b>{r.symbol}</b></td><td>{r.qty}</td><td>{usd(r.buy)}<div className="mute">{clock(r.bt)}</div></td><td>{usd(r.sell)}<div className="mute">{clock(r.st)}</div></td><td>{Math.max(1, Math.round((+new Date(r.st) - +new Date(r.bt)) / 60000))} min</td><td className={r.pnl >= 0 ? 'good' : 'bad'}>{usd(r.pnl)}</td></tr>)}</tbody></table></div>
    <h2 className="h2i"><Ico n="news" />Every order, in time order</h2>
    <div className="card scroll"><table><thead><tr><th>Time (UTC)</th><th>Side</th><th>Symbol</th><th>Qty</th><th>Price</th></tr></thead><tbody>
      {orders.map((o, i) => <tr key={i}><td>{clock(o.t)}</td><td className={o.side === 'buy' ? 'good' : 'bad'}>{o.side}</td><td><b>{o.symbol}</b></td><td>{o.qty}</td><td>{usd(o.px)}</td></tr>)}</tbody></table></div>
    <p className="mute">Why many orders: each scenario buys, then the condition under test blocks, trims or sells it (position cap, banned symbol, max positions, time exit, sell-all). Tiny profit or loss is spread and timing between a fill and the next. Results come from <code>npm run livetest</code>; this page is refreshed by <code>npm run snapshot</code>.</p>
  </Shell>);
}
