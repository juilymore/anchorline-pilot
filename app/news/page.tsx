import { Shell, dt } from '@/lib/ui';
import { q } from '@/lib/db';
export const dynamic = 'force-dynamic';
const N = (x: any) => (x === null || x === undefined ? null : Number(x));
export default async function News({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const f = (await searchParams).f ?? 'qualified';
  try {
    const bySource = await q(`SELECT source, count(*)::int n, count(*) FILTER (WHERE screened='keep')::int kept, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM candidates c WHERE c.news_key=news_items.key))::int judged, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM candidates c WHERE c.news_key=news_items.key AND c.status IN ('ordered','would_buy')))::int passed FROM news_items GROUP BY source ORDER BY n DESC`);
    const where = f === 'all' ? '' : f === 'passed' ? `WHERE c.status IN ('ordered','would_buy')` : f === 'kept' ? `WHERE n.screened='keep'` : `WHERE c.id IS NOT NULL`;
    const rows = await q(`SELECT n.source, n.headline, n.link, n.published_at, n.tickers, n.link_status, n.screened, n.screen_reason, c.symbol, c.event_type, c.status, c.gate, c.reason, c.confidence, c.judge
      FROM news_items n LEFT JOIN LATERAL (SELECT * FROM candidates c WHERE c.news_key=n.key ORDER BY c.id DESC LIMIT 1) c ON true ${where} ORDER BY n.fetched_at DESC, n.id DESC LIMIT 150`);
    const tab = (k: string, label: string) => <a key={k} className="pill" href={`/news?f=${k}`} style={f === k ? { background: 'var(--good)', color: '#04130b' } : undefined}>{label}</a>;
    return (<Shell title="News and judging">
      <div className="grid">{bySource.map((s: any) => <div className="card" key={s.source}><div className="mute">{s.source}</div><div className="big">{s.n}</div><div className="mute">read &middot; {s.kept} kept by screen &middot; {s.judged} judged &middot; {s.passed} passed gates</div></div>)}</div>
      <h2>Articles</h2><p>{tab('qualified', 'Judged by the model')}{tab('passed', 'Passed all gates')}{tab('kept', 'Kept by screen')}{tab('all', 'Everything read')}</p>
      <div className="card scroll"><table><thead><tr><th>Source / time</th><th>Article</th><th>Screen</th><th>Judge verdict</th><th>Score</th><th>Result</th></tr></thead><tbody>
        {rows.length ? rows.map((r: any, i: number) => { const j = r.judge ?? {}; const conf = N(r.confidence); const ok = r.status === 'ordered' || r.status === 'would_buy';
          return <tr key={i}><td>{r.source}<div className="mute">{dt(r.published_at)}</div></td>
            <td style={{ maxWidth: 380 }}><a href={r.link} target="_blank" rel="noopener noreferrer">{String(r.headline).slice(0, 140)}</a><div className="mute">{(r.tickers ?? []).join(', ') || 'no ticker'} &middot; link {r.link_status ?? '-'}</div></td>
            <td className={r.screened === 'keep' ? 'good' : 'mute'}>{r.screened ?? '-'}<div className="mute">{String(r.screen_reason ?? '').slice(0, 90)}</div></td>
            <td>{r.symbol ? <><b>{r.symbol}</b> {r.event_type}<div className="mute">{j.direction ?? ''}{j.already_priced_in ? ', priced in' : ''}</div><div className="mute">{String(j.fact ?? r.reason ?? '').slice(0, 120)}</div></> : <span className="mute">not judged</span>}</td>
            <td>{conf !== null ? <><div className="big" style={{ fontSize: '1.2rem' }}>{conf.toFixed(2)}</div><div className="mute">confidence</div></> : '-'}</td>
            <td className={ok ? 'good' : r.status === 'rejected' ? 'bad' : 'mute'}>{ok ? (r.status === 'ordered' ? 'bought' : 'would buy') : r.status === 'rejected' ? 'rejected' : '-'}<div className="mute">{r.gate ?? ''} {String(r.status === 'rejected' ? r.reason ?? '' : '').slice(0, 110)}</div></td></tr>; })
          : <tr><td colSpan={6} className="mute">Nothing in this view yet.</td></tr>}</tbody></table></div>
    </Shell>);
  } catch { return <Shell title="News"><div className="card bad">Data temporarily unavailable.</div></Shell>; }
}
