import React from 'react';
import { PILOT_START } from './env';

// Dark dashboard theme: lavender + lime accents on near-black cards, icon rail on the left.
export const css = `
:root{--bg:#050506;--card:#17181a;--card2:#222326;--ink:#f4f4f5;--mute:#8e9097;--line:#26272b;--good:#33c27a;--bad:#f0575b;--acc:#33c27a;--warn:#9aa0aa;--lime:#33c27a;--lav:#33c27a}
*{box-sizing:border-box}html{background:var(--bg)}
body{margin:0;color:var(--ink);font:15px/1.5 'Inter',system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);min-height:100vh}
header.bar{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:30px;padding:0 24px;height:60px;background:rgba(5,5,6,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;font-weight:650;font-size:1.15rem;color:var(--ink);text-decoration:none}
.brand i{width:26px;height:26px;border-radius:7px;background:var(--good);display:inline-block}
header nav{display:flex;gap:26px;flex:1}header nav a{color:var(--mute);text-decoration:none;padding:6px 0;border-bottom:2px solid transparent}
header nav a:hover,header nav a.on{color:var(--ink)}
.acct{color:var(--mute);font-size:.85rem;white-space:nowrap}.acct b{color:var(--ink)}
main{max-width:1500px;margin:0 auto;padding:20px 20px 40px}h1{font-size:1.5rem;font-weight:550;margin:6px 0 14px}h2{font-size:1.05rem;font-weight:550;margin:26px 0 8px}
a{color:var(--good)}
.card{display:block;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px 22px;margin:12px 0;color:var(--ink);text-decoration:none}
a.card:hover{background:var(--card2)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.grid .card{margin:0}
.big{font-size:2rem;font-weight:500;letter-spacing:-.02em}.mute{color:var(--mute);font-size:.85rem}
.good{color:var(--good)}.bad{color:var(--bad)}.warn{color:var(--warn)}.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.87rem}
th,td{padding:12px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--mute);font-weight:400;font-size:.78rem;white-space:nowrap}
tr:last-child td{border-bottom:0}
.banner{background:#14201a;border:1px solid #21553b;border-radius:16px;padding:12px 18px;margin:8px 0 14px}
svg text{fill:var(--mute);font-size:10px}
.pill{display:inline-block;padding:5px 15px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:.8rem;text-decoration:none;margin:0 6px 8px 0}.pill:hover{background:var(--card2)}
input,button{font:inherit;padding:10px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card2);color:var(--ink)}
button{cursor:pointer;background:var(--good);color:#04130b;border:0;font-weight:600}
.foot{color:var(--mute);font-size:.8rem;margin-top:30px}
@media(max-width:820px){header.bar{gap:14px;padding:0 12px;overflow-x:auto}.acct{display:none}header nav{gap:16px}main{padding:12px}}
`;

export function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const started = new Date().toISOString().slice(0, 10) >= PILOT_START;
  return (<>
    <style dangerouslySetInnerHTML={{ __html: css }} />
    <header className="bar">
      <a className="brand" href="/"><i />Anchorline</a>
      <nav aria-label="main"><a href="/">Dashboard</a><a href="/karthik">Karthik</a><a href="/news">News</a><a href="/learning">Learning</a><a href="/anand">Anand</a><a href="/settings">Settings</a></nav>
      <span className="acct">Paper account <b>$100,000</b> &middot; 14-18 Dec 2026</span>
    </header>
    <main>
      <h1>{title}</h1>
      {!started && <div className="banner"><b>Pilot starts 14 December 2026.</b> Until then this page shows no trades: only live-pilot records are shown. Paper money only. Not investment advice.</div>}
      {children}
      <p className="foot">Anchorline Pilot: a $100,000 Alpaca paper account trading US stock news, 14-18 December 2026. Not investment advice.</p>
    </main>
  </>);
}

export const usd = (x: number) => (x < 0 ? '-' : '') + '$' + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? '-' : (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%');
export const cls = (x: number) => (x > 0 ? 'good' : x < 0 ? 'bad' : '');
export const day = (x: any) => (x ? String(x instanceof Date ? x.toISOString() : x).slice(0, 10) : '');
export const dt = (x: any) => (x ? new Date(x).toISOString().replace('T', ' ').slice(0, 16) + 'Z' : '');

/** Smooth path (Catmull-Rom to Bezier) through points. */
function smooth(p: [number, number][]) {
  if (p.length < 2) return '';
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], e = p[i + 2] ?? c;
    d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)},${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)},${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`;
  }
  return d;
}

const COL: Record<string, string> = { 'var(--acc)': '#33c27a', 'var(--warn)': '#9aa0aa' };

/** Inline SVG smooth line chart with soft area fill. No chart library. */
export function Chart({ series, w = 640, h = 220, base }: { series: { name: string; color: string; vals: number[] }[]; w?: number; h?: number; base?: number }) {
  const all = series.flatMap(s => s.vals).filter(Number.isFinite); if (all.length < 2) return <p className="mute">Not enough data points yet.</p>;
  let lo = Math.min(...all, base ?? Infinity), hi = Math.max(...all, base ?? -Infinity); if (hi === lo) { hi += 1; lo -= 1; }
  const pad = 40, len = Math.max(...series.map(s => s.vals.length));
  const X = (i: number) => pad + (i / Math.max(1, len - 1)) * (w - pad - 10), Y = (v: number) => h - 22 - ((v - lo) / (hi - lo)) * (h - 44);
  return (<svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="equity curve">
    <defs>{series.map((s, i) => <linearGradient key={i} id={`g${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={COL[s.color] ?? s.color} stopOpacity=".28" /><stop offset="1" stopColor={COL[s.color] ?? s.color} stopOpacity="0" /></linearGradient>)}</defs>
    {[0, 1, 2, 3].map(i => <line key={i} x1={pad} x2={w - 10} y1={24 + i * ((h - 46) / 3)} y2={24 + i * ((h - 46) / 3)} stroke="#26272b" />)}
    {base !== undefined && <line x1={pad} x2={w - 10} y1={Y(base)} y2={Y(base)} stroke="#4a4a58" strokeDasharray="4 4" />}
    <text x={2} y={Y(hi) + 8}>{Math.round(hi).toLocaleString()}</text><text x={2} y={Y(lo)}>{Math.round(lo).toLocaleString()}</text>
    {series.map((s, i) => {
      const pts = s.vals.map((v, j) => [X(j), Y(v)] as [number, number]).filter(p => Number.isFinite(p[1]));
      if (pts.length < 2) return null; const d = smooth(pts);
      return <g key={s.name}>{i === 1 && <path d={`${d}L${pts[pts.length - 1][0]},${h - 22}L${pts[0][0]},${h - 22}Z`} fill={`url(#g${i})`} />}
        <path d={d} fill="none" stroke={COL[s.color] ?? s.color} strokeWidth="2.2" strokeLinecap="round" />
        <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="4" fill="#101015" stroke={COL[s.color] ?? s.color} strokeWidth="2" /></g>;
    })}
    {series.map((s, i) => <g key={s.name}><circle cx={pad + 4 + i * 130} cy={8} r="4" fill={COL[s.color] ?? s.color} /><text x={pad + 14 + i * 130} y={12}>{s.name}</text></g>)}
  </svg>);
}

/** Reliability chart as rounded vertical bars on dark tracks. */
export function Bars({ rows }: { rows: { label: string; n: number; rate: number | null; mid: number }[] }) {
  return (<svg viewBox="0 0 640 230" width="100%" role="img" aria-label="reliability chart">
    {rows.map((r, i) => { const x = 40 + i * 115, H = 150, hgt = r.rate === null ? 0 : Math.max(6, r.rate * H); const mark = r.mid * H; return (<g key={r.label}>
      <rect x={x} y={30} width="46" height={H} rx="23" fill="#222326" />
      <rect x={x} y={30 + H - hgt} width="46" height={hgt} rx="23" fill="#33c27a" opacity={r.n < 5 ? 0.4 : 1} />
      <line x1={x - 4} x2={x + 50} y1={30 + H - mark} y2={30 + H - mark} stroke="#8d8d9a" strokeDasharray="3 3" />
      <text x={x} y={202}>{r.label}</text><text x={x} y={218}>{r.rate === null ? 'none' : Math.round(r.rate * 100) + '%'} (n={r.n})</text></g>); })}
    <text x="40" y="14">dashed = perfect calibration</text>
  </svg>);
}
