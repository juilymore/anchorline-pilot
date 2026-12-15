import React from 'react';
import { PILOT_START, PROFILE } from './env';
import { topNumbers } from './dash';

// Dark dashboard theme: lavender + lime accents on near-black cards, icon rail on the left.
export const css = `
:root{--bg:#050506;--card:#17181a;--card2:#222326;--ink:#f4f4f5;--mute:#8e9097;--line:#26272b;--good:#33c27a;--bad:#f0575b;--acc:#33c27a;--warn:#9aa0aa;--lime:#33c27a;--lav:#33c27a}
*{box-sizing:border-box}html{background:var(--bg)}
body{margin:0;color:var(--ink);font:15px/1.5 'Inter',system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);min-height:100vh}
.stickytop{position:sticky;top:0;z-index:50}
header.bar{position:relative;top:0;z-index:50;display:flex;align-items:center;gap:30px;padding:0 24px;height:60px;background:rgba(5,5,6,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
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
.big{font-size:clamp(1.5rem,6.2vw,2rem);font-weight:500;letter-spacing:-.01em;white-space:nowrap;overflow-wrap:normal}.mute{color:var(--mute);font-size:.85rem}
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

body::before,body::after{content:"";position:fixed;z-index:-1;width:520px;height:520px;border-radius:50%;filter:blur(110px);opacity:.28;pointer-events:none;animation:drift 18s ease-in-out infinite alternate}
body::before{background:#1fbf7a;top:-180px;left:-120px}body::after{background:#5b5bff;bottom:-200px;right:-140px;animation-delay:-9s;opacity:.2}
@keyframes drift{to{transform:translate(120px,90px) scale(1.15)}}
@keyframes rise{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
@keyframes spin3d{to{transform:rotateY(360deg)}}@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(51,194,122,.6)}100%{box-shadow:0 0 0 12px rgba(51,194,122,0)}}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes shine{to{background-position:200% 0}}
main>*{animation:rise .6s cubic-bezier(.2,.8,.2,1) both}main>*:nth-child(2){animation-delay:.05s}main>*:nth-child(3){animation-delay:.1s}main>*:nth-child(4){animation-delay:.16s}main>*:nth-child(5){animation-delay:.22s}main>*:nth-child(6){animation-delay:.28s}main>*:nth-child(n+7){animation-delay:.34s}
.grid>*{animation:rise .6s cubic-bezier(.2,.8,.2,1) both}.grid>*:nth-child(2){animation-delay:.08s}.grid>*:nth-child(3){animation-delay:.16s}.grid>*:nth-child(4){animation-delay:.24s}
.brand i{display:grid;place-items:center;background:linear-gradient(135deg,#43e08f,#1a9a5c);box-shadow:0 4px 16px rgba(51,194,122,.5);animation:spin3d 7s linear infinite;transform-style:preserve-3d;color:#04130b}
.brand i svg{width:16px;height:16px}
header nav a{display:inline-flex;align-items:center;gap:7px;transition:.2s}header nav a svg{width:16px;height:16px;transition:.25s}header nav a:hover svg{transform:translateY(-2px) scale(1.2);color:var(--good)}
header nav a.on{color:var(--ink);border-bottom-color:var(--good)}
.card{position:relative;transition:transform .3s cubic-bezier(.2,.8,.2,1),box-shadow .3s,border-color .3s;background:linear-gradient(160deg,#1c1d20,#141517);box-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 12px 30px -12px rgba(0,0,0,.7)}
.grid .card,a.card,.hero .card{transform-style:preserve-3d}
.card:hover{border-color:rgba(51,194,122,.35)}a.card:hover{transform:translateY(-3px);box-shadow:0 18px 40px -16px rgba(51,194,122,.3)}
.card.glow::before{content:"";position:absolute;inset:-1px;border-radius:19px;padding:1px;background:linear-gradient(120deg,transparent 30%,rgba(51,194,122,.7),transparent 70%) 0 0/300% 100%;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:shine 4s linear infinite;pointer-events:none}
.ico{display:inline-grid;place-items:center;width:38px;height:38px;border-radius:12px;background:rgba(51,194,122,.12);color:var(--good);margin-bottom:10px;transition:.3s}
.ico svg{width:20px;height:20px}.card:hover .ico{transform:translateZ(30px) rotate(-8deg) scale(1.12);background:rgba(51,194,122,.25)}
.live{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--good);margin-right:8px;animation:pulse 1.6s infinite}
.big:not(.good):not(.bad){color:#fff}
tbody tr{transition:background .2s}tbody tr:hover{background:rgba(51,194,122,.07)}
.pill{transition:.2s}.pill:hover{transform:translateY(-2px) scale(1.05);box-shadow:0 8px 18px -6px rgba(51,194,122,.4)}
button{transition:.2s}button:hover{transform:translateY(-2px);box-shadow:0 10px 24px -8px rgba(51,194,122,.6)}
svg path[data-line]{stroke-dasharray:1;stroke-dashoffset:1;animation:draw 1.6s .3s ease-out forwards}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}svg path[data-line]{stroke-dasharray:none}}
details.edit summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:8px;padding:8px 16px;border-radius:99px;background:var(--card2);border:1px solid var(--line);transition:.2s}
details.edit summary::-webkit-details-marker{display:none}details.edit summary svg{width:16px;height:16px;color:var(--good)}details.edit summary:hover{border-color:var(--good);transform:translateY(-2px)}
details.edit[open] summary{border-color:var(--good)}details.edit form{margin-top:14px;animation:rise .35s both}
.dest{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.dest .big{font-size:1.5rem}
.burger,.navt{display:none}
.hero3{display:grid;grid-template-columns:minmax(240px,1fr) minmax(280px,2fr) minmax(200px,1fr);gap:14px}.hero3>*{margin:0}
.stack{display:grid;gap:14px}
html,body{max-width:100%;overflow-x:clip}
.scroll{max-width:100%;-webkit-overflow-scrolling:touch}
header nav a{white-space:nowrap}
.more{position:relative}.more summary{list-style:none;cursor:pointer;color:var(--mute);display:inline-flex;align-items:center;gap:6px;padding:6px 0;border-bottom:2px solid transparent;transition:.2s}.more summary::-webkit-details-marker{display:none}.more summary:hover,.more[open] summary{color:var(--ink)}.more summary svg{width:14px;height:14px;transition:.2s}.more[open] summary svg{transform:rotate(180deg)}
.more .menu{position:absolute;top:42px;left:-12px;min-width:210px;background:#0d0d0f;border:1px solid var(--line);border-radius:16px;padding:6px;display:flex;flex-direction:column;gap:2px;z-index:70;box-shadow:0 24px 50px -16px rgba(0,0,0,.8);animation:rise .25s both}.more .menu a{padding:10px 12px;border-radius:10px}.more .menu a:hover{background:var(--card2)}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:99px;font-size:.74rem;line-height:1.5;border:1px solid var(--line);background:var(--card2);color:var(--mute);white-space:nowrap}
.chip.good{color:var(--good);background:rgba(51,194,122,.1);border-color:rgba(51,194,122,.35)}.chip.bad{color:var(--bad);background:rgba(240,87,91,.1);border-color:rgba(240,87,91,.35)}
.h2i{display:flex;align-items:center;gap:10px}.h2i .ico{margin:0;width:30px;height:30px;border-radius:10px}.h2i .ico svg{width:16px;height:16px}
.mlist{display:grid;gap:10px;margin:10px 0}.mrow{display:grid;grid-template-columns:40px minmax(0,1fr);gap:14px;padding:14px 18px;margin:0}.mrow .ico{margin:0}
.mrow .top{display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;justify-content:space-between}.mrow .chips{display:flex;gap:6px;flex-wrap:wrap}.mrow .subj{font-weight:550;word-break:break-word}
.kv{display:grid;grid-template-columns:116px minmax(0,1fr);gap:4px 14px;font-size:.84rem;margin-top:10px}.kv>span:nth-child(odd){color:var(--mute)}.kv>span{word-break:break-word}
.mrow details.edit summary{padding:3px 12px;font-size:.78rem;margin-top:8px}.mrow pre{white-space:pre-wrap;font-size:.78rem;color:var(--mute);max-width:640px;overflow-wrap:anywhere}
.topbar{display:flex;align-items:stretch;gap:0;background:linear-gradient(180deg,#0f1012,#0a0a0c);border-bottom:1px solid var(--line);overflow-x:auto;scrollbar-width:none}.topbar::-webkit-scrollbar{display:none}
.tb{flex:1 0 auto;display:flex;flex-direction:column;justify-content:center;gap:1px;padding:8px 24px;border-right:1px solid var(--line);min-width:130px}.tb:last-child{border-right:0}
.tb span{font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}.tb b{font-size:1.25rem;font-weight:600;color:#fff;white-space:nowrap;display:flex;align-items:baseline;gap:8px}.tb b.good{color:var(--good)}.tb b.bad{color:var(--bad)}.tb b i{font-style:normal;font-size:.8rem;font-weight:500;opacity:.85}.tb.main b{font-size:1.4rem}
.tabs{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:thin;-webkit-overflow-scrolling:touch}.tabs a{flex:none;padding:7px 16px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--mute);text-decoration:none;font-size:.85rem;transition:.2s}.tabs a:hover{color:var(--ink);border-color:rgba(51,194,122,.4)}.tabs a.on{background:rgba(51,194,122,.14);border-color:var(--good);color:var(--good);font-weight:600}
.empty{display:flex;gap:16px;align-items:flex-start}.empty .ico{margin:0;flex:none}
@media(max-width:1000px){header.bar{gap:16px}.acct{display:none}header nav{gap:16px}}
@media(max-width:700px){
 header.bar{position:sticky;gap:10px;padding:0 14px;height:56px;flex-wrap:nowrap}
 .burger{display:inline-grid;place-items:center;width:40px;height:40px;margin-left:auto;border-radius:12px;background:var(--card2);cursor:pointer}
 .burger svg{width:22px;height:22px}
 header nav{display:none;position:absolute;left:0;right:0;top:56px;flex-direction:column;gap:0;background:#0a0a0c;border-bottom:1px solid var(--line);padding:6px 14px 12px;overflow:visible;z-index:60}
 .navt:checked~nav{display:flex}
 header nav a,.more summary{padding:12px 4px;border-bottom:1px solid var(--line);font-size:1rem}
 .stickytop{display:contents}
 .tb{padding:10px 16px;min-width:118px}.tb b{font-size:1.05rem}.tb.main b{font-size:1.2rem}
 .more{width:100%}.more summary{display:flex;justify-content:space-between}.more .menu{position:static;border:0;box-shadow:none;background:none;padding:0 0 0 14px;min-width:0;animation:none}.more .menu a{border-radius:0;padding:12px 4px}
 main{padding:12px 12px 32px}h1{font-size:1.3rem}
 .hero3,.grid{grid-template-columns:1fr!important}
 .card{padding:14px 16px;border-radius:16px}
 .card:hover{transform:none}
 .mrow{grid-template-columns:34px minmax(0,1fr);gap:10px;padding:12px 14px}.mrow .ico{width:34px;height:34px}.kv{grid-template-columns:1fr;gap:0}.kv>span:nth-child(odd){margin-top:6px}
 th,td{padding:9px 8px}
 table{font-size:.8rem}
 .dest .big{font-size:1.1rem;white-space:normal;word-break:break-all}
}
`;

const P: Record<string, string> = { home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z', news: 'M4 5h13v14H6a2 2 0 01-2-2V5zM17 8h3v9a2 2 0 01-2 2M8 9h6M8 13h6', brain: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v9h9', user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6', gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4', bolt: 'M13 2L4 14h7l-1 8 9-12h-7l1-8z', trend: 'M3 17l6-6 4 4 8-8M15 7h6v6', mail: 'M3 6h18v12H3zM3 7l9 6 9-6', pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4', menu: 'M4 7h16M4 12h16M4 17h16', rules: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7' };
export const Icon = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n] ?? P.bolt} /></svg>;
export const Ico = ({ n }: { n: string }) => <span className="ico"><Icon n={n} /></span>;

export async function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const tn = await topNumbers();
  const test = PROFILE === 'test'; const started = test || new Date().toISOString().slice(0, 10) >= PILOT_START;
  return (<>
    <style dangerouslySetInnerHTML={{ __html: css }} />
    <div className="stickytop">
    <div className="topbar" role="region" aria-label="Key numbers">
      <div className="tb main"><span>Portfolio{tn.asOf ? ' (last known ' + tn.asOf + ', Alpaca unavailable)' : ''}</span><b>{tn.equity === null ? '-' : usd(tn.equity)}</b></div>
      <div className="tb"><span>Today</span><b className={tn.dayPnl === null ? '' : cls(tn.dayPnl)}>{tn.dayPnl === null ? '-' : usd(tn.dayPnl)}<i>{tn.dayPct === null ? '' : pct(tn.dayPct)}</i></b></div>
      <div className="tb"><span>Since start</span><b className={tn.totalPnl === null ? '' : cls(tn.totalPnl)}>{tn.totalPnl === null ? '-' : usd(tn.totalPnl)}<i>{tn.totalPct === null ? '' : pct(tn.totalPct)}</i></b></div>
      <div className="tb"><span>Cash</span><b>{tn.cash === null ? '-' : usd(tn.cash)}</b></div>
      <div className="tb"><span>Open positions</span><b>{tn.open ?? '-'}</b></div>
      <div className="tb"><span>Closed trades</span><b>{tn.closed ?? '-'}</b></div>
      <div className="tb"><span>Win rate</span><b>{tn.closed ? Math.round(((tn.wins ?? 0) / tn.closed) * 100) + '%' : '-'}</b></div>
    </div>
    <header className="bar">
      <a className="brand" href="/"><i><Icon n="bolt" /></i>Anchorline</a>
      <input id="navt" className="navt" type="checkbox" aria-label="menu" /><label htmlFor="navt" className="burger" aria-label="Open menu"><Icon n="menu" /></label>
      <nav aria-label="main"><a href="/"><Icon n="home" />Dashboard</a><a href="/karthik"><Icon n="eye" />Karthik</a><a href="/news"><Icon n="news" />News</a><a href="/email"><Icon n="mail" />Email</a><a href="/anand"><Icon n="user" />Anand</a><a href="/family"><Icon n="home" />Family</a><details className="more"><summary>More<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></summary><div className="menu"><a href="/approach"><Icon n="rules" />Approach</a><a href="/stock"><Icon n="trend" />Stocks</a><a href="/learning"><Icon n="brain" />Learning</a><a href="/test"><Icon n="bolt" />Test</a><a href="/settings"><Icon n="gear" />Settings</a></div></details></nav>
      <span className="acct"><span className="live" />{test ? <>Test account <b>PA31DT70U</b></> : <>Paper account <b>$100,000</b> &middot; 14-18 Dec 2026</>}</span>
    </header>
    </div>
    <main>
      <h1>{title}</h1>
      {test && <div className="banner"><b>Test mode.</b> Everything on this site is the real system running on the separate test Alpaca paper account (PA31DT70U): real news, real Gemini judging, real rules and real paper orders, on any open market day. Paper money only. Not investment advice.</div>}
      {!started && <div className="banner"><b>Pilot starts 14 December 2026.</b> Until then this page shows no trades: only live-pilot records are shown. Paper money only. Not investment advice.</div>}
      {children}
      <p className="foot">{test ? 'Anchorline Pilot, test mode: the real system on a separate $100,000 Alpaca paper account. Not investment advice.' : 'Anchorline Pilot: a $100,000 Alpaca paper account trading US stock news, 14-18 December 2026. Not investment advice.'}</p>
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
        <path d={d} data-line pathLength={1} fill="none" stroke={COL[s.color] ?? s.color} strokeWidth="2.2" strokeLinecap="round" />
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
