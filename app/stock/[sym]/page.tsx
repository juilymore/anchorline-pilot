import { notFound } from 'next/navigation';
import { Shell, Ico, Chart, usd, pct, cls, dt, day } from '@/lib/ui';
import { q } from '@/lib/db';
import { alpaca } from '@/lib/alpaca';
import { fetchContext, candCtx, contextDecision } from '@/lib/context';
import { DEFAULTS } from '@/lib/config';
export const dynamic = 'force-dynamic';
const num = (x: any) => (x === null || x === undefined || x === '' ? NaN : Number(x));
const weekdays = (from: string, to: string) => { let n = 0; const d = new Date(from + 'T12:00:00Z'); const e = new Date(to + 'T12:00:00Z'); while (d <= e) { const w = d.getUTCDay(); if (w !== 0 && w !== 6) n++; d.setUTCDate(d.getUTCDate() + 1); } return n; };
const Stat = ({ label, value, sub, c }: { label: string; value: any; sub?: any; c?: string }) => (<div className="card" style={{ margin: 0 }}><div className="mute">{label}</div><div className={'big ' + (c ?? '')} style={{ fontSize: '1.35rem' }}>{value}</div>{sub ? <div className="mute">{sub}</div> : null}</div>);
const LIVE = ['held', 'new', 'accepted', 'pending_new', 'partially_filled'];

export default async function Stock({ params }: { params: Promise<{ sym: string }> }) {
  const sym = decodeURIComponent((await params).sym).toUpperCase();
  if (!/^[A-Z]{1,6}([.-][A-Z]{1,2})?$/.test(sym)) notFound();
  let trades: any[] = [], symbols: { symbol: string; open: boolean }[] = [];
  try {
    trades = await q(`SELECT * FROM trades WHERE upper(symbol)=$1 AND dry=false AND status<>'cancelled' ORDER BY id DESC`, [sym]);
    symbols = (await q(`SELECT symbol, bool_or(status IN ('open','pending','closing')) AS open FROM trades WHERE dry=false AND status<>'cancelled' GROUP BY symbol ORDER BY bool_or(status IN ('open','pending','closing')) DESC, max(id) DESC`)) as any;
  } catch { return <Shell title={sym}><div className="card bad">Data temporarily unavailable.</div></Shell>; }
  if (!trades.length) { const seen = await q(`SELECT 1 AS x FROM candidates WHERE upper(symbol)=$1 LIMIT 1`, [sym]).catch(() => []); if (!seen.length) notFound(); }
  const t0 = trades[0]; const today = new Date().toISOString().slice(0, 10);

  // live market data: every piece degrades on its own
  let asset: any = null, last = NaN, bars: any[] = [], pos: any = null, legs: any[] = [], equity = NaN; const warn: string[] = [];
  const start = new Date(Date.now() - 75 * 86400_000).toISOString(); const end = new Date().toISOString();
  await Promise.all([
    alpaca.asset(sym).then((a: any) => { asset = a; }).catch(() => warn.push('company details')),
    alpaca.latestPrice([sym]).then(p => { last = p[sym]; }).catch(() => warn.push('latest price')),
    alpaca.bars([sym], start, end).then(b => { bars = b[sym] ?? []; }).catch(() => warn.push('price history')),
    alpaca.positions().then((ps: any[]) => { pos = ps.find(p => String(p.symbol).toUpperCase() === sym) ?? null; }).catch(() => warn.push('position')),
    alpaca.orders('status=all&nested=true&limit=100&symbols=' + encodeURIComponent(sym) + '&after=' + encodeURIComponent(new Date(Date.now() - 14 * 86400_000).toISOString())).then((os: any[]) => { legs = os.flatMap(o => [o, ...(o.legs ?? [])]).filter(o => String(o.symbol).toUpperCase() === sym && o.side === 'sell' && LIVE.includes(o.status)); }).catch(() => warn.push('stop and target orders')),
    alpaca.account().then((a: any) => { equity = Number(a.equity); }).catch(() => { /* optional */ }),
  ]);
  if (!Number.isFinite(last) && bars.length) last = bars[bars.length - 1].c;
  const prevBar = bars.length >= 2 ? bars[bars.length - (bars[bars.length - 1].t.slice(0, 10) === today ? 2 : 1)] : null;
  const chg = Number.isFinite(last) && prevBar ? last / prevBar.c - 1 : NaN;
  const hist = bars.slice(-30);
  const hi5 = bars.slice(-5).reduce((a, b) => Math.max(a, b.h), 0), lo5 = bars.slice(-5).reduce((a, b) => Math.min(a, b.l), Infinity);
  let atr = NaN;
  if (bars.length > 15) { let tr = 0; for (let j = bars.length - 14; j < bars.length; j++) tr += Math.max(bars[j].h - bars[j].l, Math.abs(bars[j].h - bars[j - 1].c), Math.abs(bars[j].l - bars[j - 1].c)); atr = tr / 14 / bars[bars.length - 1].c; }
  const adv = bars.length >= 15 ? bars.slice(-20).reduce((a, b) => a + b.c * b.v, 0) / Math.min(20, bars.length) : NaN;
  const open = trades.find(t => ['open', 'pending', 'closing'].includes(t.status));
  const entry = open ? num(pos?.avg_entry_price ?? open.entry_price) : num(t0?.entry_price);
  const stopLeg = legs.find(o => String(o.type).includes('stop')), tpLeg = legs.find(o => o.type === 'limit');
  const stop = num(stopLeg?.stop_price), target = num(tpLeg?.limit_price);
  const qty = pos ? num(pos.qty) : open ? num(open.qty) : NaN;
  const value = pos ? num(pos.market_value) : (Number.isFinite(qty) && Number.isFinite(last) ? qty * last : NaN);
  const upl = pos ? num(pos.unrealized_pl) : NaN;
  const uplPct = pos ? num(pos.unrealized_plpc) : (Number.isFinite(entry) && Number.isFinite(last) ? last / entry - 1 : NaN);
  const heldDays = open?.entry_day ? weekdays(day(open.entry_day), today) : NaN;
  const closedPnl = trades.filter(t => t.status === 'closed').reduce((a, t) => a + (num(t.pnl) || 0), 0);
  const series = hist.length ? [
    { name: 'Close', color: 'var(--acc)', vals: hist.map(b => b.c) },
    ...(open && Number.isFinite(entry) ? [{ name: 'Entry', color: 'var(--warn)', vals: hist.map(() => entry) }] : []),
    ...(Number.isFinite(stop) ? [{ name: 'Stop', color: 'var(--bad)', vals: hist.map(() => stop) }] : []),
    ...(Number.isFinite(target) ? [{ name: 'Target', color: '#9ad0ff', vals: hist.map(() => target) }] : []),
  ] : [];
  let news: any[] = [];
  try { news = await q(`SELECT headline, source, link, published_at, screened, screen_reason FROM news_items WHERE $1 = ANY(tickers) ORDER BY published_at DESC NULLS LAST LIMIT 8`, [sym]); } catch { /* optional */ }
  const rows10 = bars.slice(-11);
  const mctx = await fetchContext(alpaca, new Date()); const cc = candCtx(mctx, t0?.sector); const cd = contextDecision(cc, DEFAULTS); const pc = (x: number | null | undefined) => (x === null || x === undefined ? 'n/a' : pct(x));

  return (<Shell title={sym + (asset?.name ? ': ' + asset.name : '')}>
    <nav className="tabs" aria-label="Stocks">{symbols.map(s => <a key={s.symbol} href={'/stock/' + encodeURIComponent(s.symbol)} className={s.symbol.toUpperCase() === sym ? 'on' : ''} aria-current={s.symbol.toUpperCase() === sym ? 'page' : undefined}>{s.symbol}{s.open ? ' ●' : ''}</a>)}</nav>
    {warn.length ? <div className="card"><span className="mute">Some live data is unavailable right now ({warn.join(', ')}). What is shown is the last known information.</span></div> : null}
    <div className="grid">
      <Stat label="Last price" value={Number.isFinite(last) ? usd(last) : '-'} sub={Number.isFinite(chg) ? <span className={cls(chg)}>{pct(chg)} today</span> : 'change unavailable'} />
      <Stat label={open ? 'Our position' : 'Position'} value={open ? (Number.isFinite(qty) ? qty : '?') + ' shares' : 'closed'} sub={open && Number.isFinite(value) ? usd(value) + (Number.isFinite(equity) ? ' (' + ((value / equity) * 100).toFixed(1) + '% of the portfolio)' : '') : t0?.exit_reason ? 'exit: ' + String(t0.exit_reason).replace(/_/g, ' ') : ''} />
      <Stat label={open ? 'Open profit or loss' : 'Result'} value={open ? (Number.isFinite(upl) ? usd(upl) : '-') : usd(closedPnl)} c={cls(open ? (Number.isFinite(upl) ? upl : uplPct) : closedPnl)} sub={open && Number.isFinite(uplPct) ? pct(uplPct) + ' since entry' : trades.length > 1 ? trades.length + ' trades in this stock' : ''} />
      <Stat label="Entry price" value={Number.isFinite(entry) ? usd(entry) : '-'} sub={t0?.entry_time ? dt(t0.entry_time) : ''} />
    </div>
    <h2 className="h2i"><Ico n="trend" />Where it is going{open ? ': stop, target and the clock' : ''}</h2>
    <div className="grid">
      <Stat label="Stop (sells if the price falls to here)" value={Number.isFinite(stop) ? usd(stop) : open ? 'not found' : '-'} c={Number.isFinite(stop) ? 'bad' : ''} sub={Number.isFinite(stop) && Number.isFinite(last) && Number.isFinite(entry) ? (((last - stop) / last) * 100).toFixed(1) + '% below the last price (' + ((stop / entry - 1) * 100).toFixed(1) + '% from entry)' : open ? 'no live stop order found at Alpaca' : ''} />
      <Stat label="Target (sells if the price rises to here)" value={Number.isFinite(target) ? usd(target) : open ? 'not found' : '-'} c={Number.isFinite(target) ? 'good' : ''} sub={Number.isFinite(target) && Number.isFinite(last) && Number.isFinite(entry) ? (((target - last) / last) * 100).toFixed(1) + '% above the last price (+' + ((target / entry - 1) * 100).toFixed(1) + '% from entry)' : ''} />
      <Stat label="Time left" value={open && Number.isFinite(heldDays) ? 'day ' + heldDays + ' of 3' : '-'} sub={open ? 'sold by the end of trading day 3 at the latest; on the afternoon of day 2 if it is down' : ''} />
      <Stat label="Typical daily move" value={Number.isFinite(atr) ? (atr * 100).toFixed(1) + '%' : '-'} sub={Number.isFinite(atr) && Number.isFinite(stop) && Number.isFinite(entry) ? 'the stop is ' + (((entry - stop) / entry) / atr).toFixed(1) + ' typical days from entry' : 'average daily range, last 14 days'} />
    </div>
    <div className="card" style={{ marginTop: 12 }}><div className="mute" style={{ marginBottom: 6 }}>Closing price, last 30 trading days{open ? ', with entry, stop and target' : ''}</div><Chart series={series} h={240} /></div>
    <h2 className="h2i"><Ico n="rules" />Market details</h2>
    <div className="grid">
      <Stat label="5-day range" value={Number.isFinite(lo5) && hi5 ? usd(lo5) + ' to ' + usd(hi5) : '-'} />
      <Stat label="Average daily value traded" value={Number.isFinite(adv) ? '$' + (adv / 1e6).toFixed(1) + 'M' : '-'} sub="the rule needs $20M" />
      <Stat label="Exchange" value={asset?.exchange ?? '-'} sub={asset ? (asset.tradable ? 'tradable on Alpaca' : 'not tradable') : ''} />
      <Stat label="Sector" value={t0?.sector ?? '-'} />
    </div>
    <div className="card"><b>Market and sector right now.</b> <span className="mute">Good news in a falling market tends to fade, so a new buy is skipped when SPY is down 1.5% or more or the sector fund 2% or more, and halved on milder weakness.</span>
      <div className="kv"><span>Whole market (SPY)</span><span className={cls(cc?.spyDay ?? 0)}>{pc(cc?.spyDay)} today</span><span>{cc?.etf ? 'Sector fund (' + cc.etf + ')' : 'Sector fund'}</span><span>{cc?.etf ? <span className={cls(cc.etfDay ?? 0)}>{pc(cc.etfDay)} today, {pc(cc.etf3d)} over 3 days</span> : 'no matching fund for this sector; only the market check applies'}</span><span>A new buy of this stock now would be</span><span className={cd.block ? 'bad' : cd.caution ? 'warn' : 'good'}>{cd.block ? 'skipped: ' + cd.block.reason : cd.caution ? 'halved in size' : 'allowed at normal size (market context is fine)'}</span></div></div>
    {trades.length ? <>
      <h2 className="h2i"><Ico n="news" />Why we bought it</h2>
      <div className="mlist">{trades.map(t => (<div key={t.id} className="card mrow"><Ico n="news" /><div>
        <div className="top"><span className="subj">{t.headline ?? '(no headline stored)'}</span><span className="chips"><span className={'chip ' + (t.status === 'closed' ? (num(t.pnl) >= 0 ? 'good' : 'bad') : '')}>{t.status}</span><span className="chip">{t.source}</span><span className="chip">{String(t.event_type ?? '').replace(/_/g, ' ')}</span></span></div>
        <div className="mute">Published {dt(t.published_at)} &middot; bought {dt(t.entry_time ?? t.created_at)}{t.exit_time ? ' · sold ' + dt(t.exit_time) + ' (' + String(t.exit_reason ?? '').replace(/_/g, ' ') + ')' : ''}</div>
        <div className="kv"><span>Reason</span><span>{t.reason}</span><span>Quote from the article</span><span>&ldquo;{t.quote}&rdquo;</span><span>Confidence / trust</span><span>{num(t.confidence).toFixed(2)} / {num(t.trust_used).toFixed(2)}</span><span>Result</span><span className={cls(num(t.pnl))}>{t.status === 'closed' ? usd(num(t.pnl)) + ' (' + pct(num(t.ret)) + '); beat SPY: ' + (t.win ? 'yes' : 'no') : 'still open'}</span><span>News link</span><span>{t.link ? <a href={t.link} target="_blank" rel="noopener noreferrer">open the article</a> : '-'}</span></div></div></div>))}</div></>
      : <div className="card"><b>We have not bought {sym}.</b><p className="mute">It appeared in the news and was judged, but no trade was made. The news below shows what happened to it.</p></div>}
    <h2 className="h2i"><Ico n="news" />Recent news on {sym}</h2>
    <div className="card scroll"><table><thead><tr><th>Published</th><th>Source</th><th>Headline</th><th>Screen</th></tr></thead><tbody>{news.length ? news.map((n, i) => <tr key={i}><td>{dt(n.published_at)}</td><td>{n.source}</td><td>{n.link ? <a href={n.link} target="_blank" rel="noopener noreferrer">{String(n.headline).slice(0, 110)}</a> : String(n.headline).slice(0, 110)}</td><td className="mute">{n.screened}{n.screen_reason ? ': ' + String(n.screen_reason).slice(0, 80) : ''}</td></tr>) : <tr><td colSpan={4} className="mute">No stored news for this stock.</td></tr>}</tbody></table></div>
    <h2 className="h2i"><Ico n="trend" />Last 10 trading days</h2>
    <div className="card scroll"><table><thead><tr><th>Date</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Change</th><th>Volume</th></tr></thead><tbody>{rows10.length > 1 ? rows10.slice(1).reverse().map((b, i, arr) => { const p = rows10[rows10.length - 2 - i]; return <tr key={b.t}><td>{b.t.slice(0, 10)}</td><td>{usd(b.o)}</td><td>{usd(b.h)}</td><td>{usd(b.l)}</td><td>{usd(b.c)}</td><td className={cls(b.c - p.c)}>{pct(b.c / p.c - 1)}</td><td>{Math.round(b.v).toLocaleString('en-US')}</td></tr>; }) : <tr><td colSpan={7} className="mute">Price history unavailable right now.</td></tr>}</tbody></table></div>
  </Shell>);
}
