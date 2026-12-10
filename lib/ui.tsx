import React from 'react';
import { PILOT_START } from './env';

// Dark dashboard theme: lavender + lime accents on near-black cards, icon rail on the left.
export const css = `
:root{--bg:#0b0b0f;--shell:#101015;--card:#16161c;--card2:#1c1c24;--ink:#f3f3f7;--mute:#8d8d9a;--line:#24242d;--good:#d4f26a;--bad:#ff8a7a;--acc:#bcaeff;--warn:#d4f26a;--lime:#d4f26a;--lav:#bcaeff}
*{box-sizing:border-box}html{background:var(--bg)}
body{margin:0;color:var(--ink);font:15px/1.5 'Inter',system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:radial-gradient(1100px 500px at 20% -10%,#1d1b3a 0%,transparent 60%),var(--bg);min-height:100vh}
.frame{max-width:1280px;margin:18px auto;background:var(--shell);border:1px solid var(--line);border-radius:36px;display:grid;grid-template-columns:88px 1fr;overflow:hidden;min-height:calc(100vh - 36px)}
.rail{border-right:1px solid var(--line);display:flex;flex-direction:column;align-items:center;gap:6px;padding:22px 0}
.logo{width:44px;height:44px;border-radius:50%;background:conic-gradient(var(--lime) 0 28%,var(--lav) 0 72%,#fff 0);margin-bottom:22px}
.rail a{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;color:#5b5b69;text-decoration:none;transition:.15s}
.rail a:hover,.rail a.on{color:#fff;background:var(--card2)}.rail svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.rail .sp{flex:1}
.top{display:flex;align-items:center;gap:16px;padding:18px 30px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.chip{background:var(--card2);border-radius:99px;padding:10px 20px;font-size:.9rem}.top .mute b{color:var(--ink)}.top .grow{flex:1}
main{padding:0 30px 30px}h1{font-size:1.7rem;font-weight:500;margin:26px 0 14px;letter-spacing:-.01em}h2{font-size:1.25rem;font-weight:500;margin:34px 0 10px}
a{color:var(--acc)}
.card{display:block;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:18px 22px;margin:12px 0;color:var(--ink);text-decoration:none}
a.card:hover{border-color:#3a3750;background:var(--card2)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}.grid .card{margin:0}
.big{font-size:2rem;font-weight:500;letter-spacing:-.02em}.mute{color:var(--mute);font-size:.85rem}
.good{color:var(--lime)}.bad{color:var(--bad)}.warn{color:var(--lime)}.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.85rem}
th,td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--mute);font-weight:500;white-space:nowrap}
tr:last-child td{border-bottom:0}
.banner{background:#1a1830;border:1px solid #3a3470;border-radius:20px;padding:12px 18px;margin:16px 0}
svg text{fill:var(--mute);font-size:10px}
.pill{display:inline-block;padding:4px 14px;border-radius:99px;background:var(--card2);color:var(--ink);font-size:.8rem;text-decoration:none;margin:0 6px 6px 0}.pill:hover{background:var(--lav);color:#15131f}
input,button{font:inherit;padding:10px 14px;border-radius:14px;border:1px solid var(--line);background:var(--card2);color:var(--ink)}
button{cursor:pointer;background:var(--lav);color:#15131f;border:0;font-weight:600}
.foot{color:var(--mute);font-size:.8rem;margin-top:30px}
@media(max-width:760px){
 .frame{grid-template-columns:1fr;border-radius:22px;margin:8px}
 .rail{flex-direction:row;border-right:0;border-bottom:1px solid var(--line);padding:10px;overflow-x:auto;justify-content:flex-start}.logo{margin:0 8px 0 0;flex:none}.rail .sp{display:none}
 .top,main{padding-left:16px;padding-right:16px}h1{font-size:1.4rem}
}
`;

const I = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  learn: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v9h9',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1-2-1-1-2H9L8 7 6 8 4 7l-2 4 2 1v2l-2 1 2 4 2-1 2 1 1 2h4l1-2 2-1 2 1 2-4-2-1z',
};
const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

export function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const started = new Date().toISOString().slice(0, 10) >= PILOT_START;
  return (<div className="frame">
    <style dangerouslySetInnerHTML={{ __html: css }} />
    <nav className="rail" aria-label="main">
      <div className="logo" />
      <a href="/" title="Home"><Ico d={I.home} /></a>
      <a href="/karthik" title="Karthik: trades and health"><Ico d={I.eye} /></a>
      <a href="/learning" title="Learning"><Ico d={I.learn} /></a>
      <a href="/anand" title="Anand: plain summary"><Ico d={I.user} /></a>
      <span className="sp" />
      <a href="/settings" title="Report settings"><Ico d={I.gear} /></a>
    </nav>
    <div>
      <div className="top"><span className="chip">Anchorline Pilot</span><span className="mute">Paper account <b>$100,000</b></span><span className="grow" /><span className="mute">14 Dec - 18 Dec 2026</span></div>
      <main>
        <h1>{title}</h1>
        {!started && <div className="banner"><b>Pilot starts 14 December 2026.</b> Until then this page shows no trades: only live-pilot records are shown. Paper money only. Not investment advice.</div>}
        {children}
        <p className="foot">Anchorline Pilot: a $100,000 Alpaca paper account trading US stock news, 14-18 December 2026. Not investment advice.</p>
      </main>
    </div>
  </div>);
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

const COL: Record<string, string> = { 'var(--acc)': '#bcaeff', 'var(--warn)': '#d4f26a' };

/** Inline SVG smooth line chart with soft area fill. No chart library. */
export function Chart({ series, w = 640, h = 220, base }: { series: { name: string; color: string; vals: number[] }[]; w?: number; h?: number; base?: number }) {
  const all = series.flatMap(s => s.vals).filter(Number.isFinite); if (all.length < 2) return <p className="mute">Not enough data points yet.</p>;
  let lo = Math.min(...all, base ?? Infinity), hi = Math.max(...all, base ?? -Infinity); if (hi === lo) { hi += 1; lo -= 1; }
  const pad = 40, len = Math.max(...series.map(s => s.vals.length));
  const X = (i: number) => pad + (i / Math.max(1, len - 1)) * (w - pad - 10), Y = (v: number) => h - 22 - ((v - lo) / (hi - lo)) * (h - 44);
  return (<svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="equity curve">
    <defs>{series.map((s, i) => <linearGradient key={i} id={`g${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={COL[s.color] ?? s.color} stopOpacity=".28" /><stop offset="1" stopColor={COL[s.color] ?? s.color} stopOpacity="0" /></linearGradient>)}</defs>
    {[0, 1, 2, 3].map(i => <line key={i} x1={pad} x2={w - 10} y1={24 + i * ((h - 46) / 3)} y2={24 + i * ((h - 46) / 3)} stroke="#24242d" />)}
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
      <rect x={x} y={30} width="46" height={H} rx="23" fill="#1c1c24" />
      <rect x={x} y={30 + H - hgt} width="46" height={hgt} rx="23" fill={i % 2 ? '#d4f26a' : '#bcaeff'} opacity={r.n < 5 ? 0.4 : 1} />
      <line x1={x - 4} x2={x + 50} y1={30 + H - mark} y2={30 + H - mark} stroke="#8d8d9a" strokeDasharray="3 3" />
      <text x={x} y={202}>{r.label}</text><text x={x} y={218}>{r.rate === null ? 'none' : Math.round(r.rate * 100) + '%'} (n={r.n})</text></g>); })}
    <text x="40" y="14">dashed = perfect calibration</text>
  </svg>);
}
