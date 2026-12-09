import React from 'react';
import { PILOT_START } from './env';

export const css = `
:root{--bg:#0f1419;--card:#171d25;--ink:#e6edf3;--mute:#8b98a5;--line:#263040;--good:#3fb97d;--bad:#e5645b;--acc:#6aa5ff;--warn:#e3b341}
@media (prefers-color-scheme: light){:root{--bg:#f6f8fa;--card:#fff;--ink:#1f2328;--mute:#59636e;--line:#d8dee4;--good:#1a7f4b;--bad:#cf222e;--acc:#0969da;--warn:#9a6700}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:1000px;margin:0 auto;padding:16px}h1{font-size:1.5rem;margin:.2rem 0 .8rem}h2{font-size:1.1rem;margin:1.6rem 0 .5rem}
a{color:var(--acc)}.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:10px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.big{font-size:1.5rem;font-weight:650}.mute{color:var(--mute);font-size:.85rem}
.good{color:var(--good)}.bad{color:var(--bad)}.warn{color:var(--warn)}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.85rem}
th,td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--mute);font-weight:600;white-space:nowrap}
.banner{background:var(--card);border:1px solid var(--warn);border-radius:10px;padding:10px 14px;margin:10px 0}nav a{margin-right:14px}
svg text{fill:var(--mute);font-size:10px}.pill{display:inline-block;padding:1px 8px;border-radius:99px;border:1px solid var(--line);font-size:.75rem}
input,button{font:inherit;padding:8px 10px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink)}button{cursor:pointer;background:var(--acc);color:#fff;border:0}
`;

export function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const started = new Date().toISOString().slice(0, 10) >= PILOT_START;
  return (<main>
    <style dangerouslySetInnerHTML={{ __html: css }} />
    <nav><a href="/">Home</a><a href="/karthik">Karthik</a><a href="/learning">Learning</a><a href="/anand">Anand</a></nav>
    <h1>{title}</h1>
    {!started && <div className="banner"><b>Pilot starts 14 December 2026.</b> Until then this page shows no trades: only live-pilot records are shown. Paper money only. Not investment advice.</div>}
    {children}
    <p className="mute">Anchorline Pilot: a $100,000 Alpaca paper account trading US stock news, 14-18 December 2026. Not investment advice.</p>
  </main>);
}

export const usd = (x: number) => (x < 0 ? '-' : '') + '$' + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? '-' : (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%');
export const cls = (x: number) => (x > 0 ? 'good' : x < 0 ? 'bad' : '');
export const day = (x: any) => (x ? String(x instanceof Date ? x.toISOString() : x).slice(0, 10) : '');
export const dt = (x: any) => (x ? new Date(x).toISOString().replace('T', ' ').slice(0, 16) + 'Z' : '');

/** Inline SVG line chart. No chart library. */
export function Chart({ series, w = 640, h = 220, base }: { series: { name: string; color: string; vals: number[] }[]; w?: number; h?: number; base?: number }) {
  const all = series.flatMap(s => s.vals).filter(Number.isFinite); if (all.length < 2) return <p className="mute">Not enough data points yet.</p>;
  let lo = Math.min(...all, base ?? Infinity), hi = Math.max(...all, base ?? -Infinity); if (hi === lo) { hi += 1; lo -= 1; }
  const pad = 34, len = Math.max(...series.map(s => s.vals.length));
  const X = (i: number) => pad + (i / Math.max(1, len - 1)) * (w - pad - 8), Y = (v: number) => h - 20 - ((v - lo) / (hi - lo)) * (h - 36);
  return (<svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="equity curve">
    {base !== undefined && <line x1={pad} x2={w - 8} y1={Y(base)} y2={Y(base)} stroke="var(--line)" strokeDasharray="4 3" />}
    <text x={2} y={Y(hi) + 8}>{Math.round(hi).toLocaleString()}</text><text x={2} y={Y(lo)}>{Math.round(lo).toLocaleString()}</text>
    {series.map(s => <polyline key={s.name} fill="none" stroke={s.color} strokeWidth="2" points={s.vals.map((v, i) => Number.isFinite(v) ? `${X(i).toFixed(1)},${Y(v).toFixed(1)}` : '').filter(Boolean).join(' ')} />)}
    {series.map((s, i) => <g key={s.name}><rect x={pad + i * 120} y={4} width="10" height="3" fill={s.color} /><text x={pad + 14 + i * 120} y={9}>{s.name}</text></g>)}
  </svg>);
}

export function Bars({ rows }: { rows: { label: string; n: number; rate: number | null; mid: number }[] }) {
  return (<svg viewBox="0 0 640 220" width="100%" role="img" aria-label="reliability chart">
    <line x1="40" y1="190" x2="630" y2="190" stroke="var(--line)" />
    <line x1="40" y1="190" x2="630" y2="20" stroke="var(--mute)" strokeDasharray="4 4" /><text x="560" y="40">perfect</text>
    {rows.map((r, i) => { const x = 60 + i * 115; const hgt = r.rate === null ? 0 : r.rate * 170; return (<g key={r.label}>
      <rect x={x} y={190 - hgt} width="70" height={hgt} fill="var(--acc)" opacity={r.n < 5 ? 0.35 : 0.9} />
      <text x={x} y={206}>{r.label}</text><text x={x} y={186 - hgt}>{r.rate === null ? 'none' : Math.round(r.rate * 100) + '%'} (n={r.n})</text></g>); })}
  </svg>);
}
