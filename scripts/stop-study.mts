// How different stop / target distances behave on the kind of stocks this system actually trades.
// Random entries (no news edge) isolate the effect of the exit geometry alone. Daily bars; if a day touches both levels the stop is assumed first (pessimistic).
import { neon } from '@neondatabase/serverless';
const sql = neon(process.env.TEST_DATABASE_URL!);
const H = { 'APCA-API-KEY-ID': process.env.TEST_ALPACA_API_KEY!, 'APCA-API-SECRET-KEY': process.env.TEST_ALPACA_SECRET_KEY! };
const syms = (await sql`SELECT DISTINCT upper(symbol) s FROM candidates WHERE symbol ~ '^[A-Z]{1,5}$' AND status IN ('ordered','rejected') LIMIT 80`).map((r: any) => r.s as string);
const bars: Record<string, any[]> = {}; const start = '2026-06-01', end = '2026-12-14';
for (let i = 0; i < syms.length; i += 20) { const chunk = syms.slice(i, i + 20); let tok = ''; do { const r: any = await (await fetch(`https://data.alpaca.markets/v2/stocks/bars?symbols=${chunk.join(',')}&timeframe=1Day&start=${start}&end=${end}&limit=10000&adjustment=split&feed=iex${tok}`, { headers: H })).json(); for (const [k, v] of Object.entries(r.bars ?? {})) (bars[k] ??= []).push(...(v as any[])); tok = r.next_page_token ? '&page_token=' + r.next_page_token : ''; } while (tok); }
const names = Object.keys(bars).filter(k => bars[k].length > 80);
const atrPct: number[] = []; const dayMove: number[] = [];
for (const k of names) { const b = bars[k]; for (let i = 15; i < b.length; i++) { let tr = 0; for (let j = i - 14; j < i; j++) tr += Math.max(b[j].h - b[j].l, Math.abs(b[j].h - b[j - 1].c), Math.abs(b[j].l - b[j - 1].c)); atrPct.push((tr / 14 / b[i - 1].c) * 100); } for (let i = 1; i < b.length; i++) dayMove.push(Math.abs(b[i].c / b[i - 1].c - 1) * 100); }
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
console.log(`universe: ${names.length} stocks, ${dayMove.length} daily bars (Jun-Dec 2026, IEX feed)`);
console.log(`typical daily range (ATR14 as % of price): median ${q(atrPct, 0.5).toFixed(2)}%, 25th ${q(atrPct, 0.25).toFixed(2)}%, 75th ${q(atrPct, 0.75).toFixed(2)}%, 90th ${q(atrPct, 0.9).toFixed(2)}%`);
console.log(`absolute close-to-close daily move: median ${q(dayMove, 0.5).toFixed(2)}%, 75th ${q(dayMove, 0.75).toFixed(2)}%, 90th ${q(dayMove, 0.9).toFixed(2)}%`);
function sim(stop: number, target: number, hold = 3) {
  let n = 0, st = 0, tp = 0, tm = 0, sum = 0; const rets: number[] = [];
  for (const k of names) { const b = bars[k]; for (let i = 1; i + hold < b.length; i++) { const e = b[i].o * 1.001; n++; let done = false;
    for (let d = 0; d < hold && !done; d++) { const x = b[i + d]; const lo = x.l, hi = x.h; if (lo <= e * (1 - stop)) { const fill = Math.min(e * (1 - stop), x.o <= e * (1 - stop) ? x.o : e * (1 - stop)); rets.push(fill / e - 1); st++; done = true; } else if (hi >= e * (1 + target)) { rets.push(target); tp++; done = true; } }
    if (!done) { rets.push(b[i + hold - 1].c / e - 1); tm++; } } }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length * 100; const wins = rets.filter(r => r > 0).length / rets.length * 100; const worst = q(rets.map(r => r * 100), 0.01);
  return { n, stop: (st / n) * 100, target: (tp / n) * 100, time: (tm / n) * 100, mean, wins, worst };
}
console.log('\nRandom-entry results, 3-trading-day hold (the current rule). mean = average return per trade, before costs');
console.log('stop  target | stop hit  target hit  time exit | win rate  mean/trade  worst 1%');
for (const [s, t] of [[0.03, 0.08], [0.04, 0.08], [0.05, 0.08], [0.06, 0.08], [0.03, 0.06], [0.04, 0.06], [0.04, 0.10], [0.04, 0.12], [0.05, 0.10], [0.08, 0.08], [1, 0.08], [0.04, 9]]) {
  const r = sim(s, t); console.log(`${s >= 1 ? ' none' : (s * 100).toFixed(0).padStart(3) + '%'}  ${t >= 9 ? ' none' : (t * 100).toFixed(0).padStart(4) + '%'}  | ${r.stop.toFixed(1).padStart(7)}%  ${r.target.toFixed(1).padStart(9)}%  ${r.time.toFixed(1).padStart(8)}% | ${r.wins.toFixed(1).padStart(7)}%  ${r.mean.toFixed(3).padStart(9)}%  ${r.worst.toFixed(1).padStart(7)}%`);
}
// size of stop in units of daily range for the stocks we actually bought
console.log('\nOur real trades: stop distance relative to that stock\'s own daily range (ATR14)');
for (const t of await sql`SELECT DISTINCT upper(symbol) s FROM trades WHERE source IN ('BENZINGA','WIRE') AND symbol ~ '^[A-Z]{1,5}$'`) { const b = bars[(t as any).s]; if (!b || b.length < 20) continue; let tr = 0; for (let j = b.length - 14; j < b.length; j++) tr += Math.max(b[j].h - b[j].l, Math.abs(b[j].h - b[j - 1].c), Math.abs(b[j].l - b[j - 1].c)); const a = (tr / 14 / b[b.length - 1].c) * 100; console.log(`${(t as any).s.padEnd(5)} daily range ${a.toFixed(2)}%  ->  4% stop = ${(4 / a).toFixed(1)} daily ranges, 8% target = ${(8 / a).toFixed(1)}`); }
