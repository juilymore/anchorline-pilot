import { Shell, dt } from '@/lib/ui';
import { DEFAULTS, loadConfig } from '@/lib/config';
import { SOURCE_PRIOR } from '@/lib/rules';
import { latestRunDetail, funnel } from '@/lib/dash';
export const dynamic = 'force-dynamic';
const GATES: [string, string][] = [
  ['date_window', 'Orders only on trading days from 14 to 18 Dec 2026'],
  ['halted', 'A "halt buys" condition is not active'],
  ['inbox_stale', 'The mailbox was read successfully in the last 3 hours, so an email instruction cannot be missed'],
  ['daily_loss', 'The account is not down 3% or more on the day'],
  ['market_closed / open_blackout / close_blackout', 'Market open, and not in the first 5 or last 15 minutes'],
  ['stale_news', 'Story published within the last 18 hours'],
  ['dead_link / no_link', 'The story link works (404/410 means dead)'],
  ['quote_not_in_text', 'The evidence quote from the model must appear word for word in the article'],
  ['symbol_mismatch', "The ticker must match the source's own ticker/CIK mapping"],
  ['direction / priced_in / acquisition_target', 'Positive news, not already priced in, not an acquisition target'],
  ['confidence / combined_trust', 'Confidence 0.80 or more (raised from 0.65 on 15 Dec after weak catalysts lost money), and 0.7 x confidence + 0.3 x source trust at least 0.65 (backup model: 0.80 as well)'],
  ['market_weak / sector_weak', 'No buy when SPY is down 1.5% or more today, or the stock\'s sector fund (XLK, XLF, XLV and so on) is down 2% or more. Position size is halved when SPY is down 0.75% or more, the sector 1% or more today, or the sector 2% or more over 3 days. Uses free Alpaca prices; missing data never blocks'],
  ['event_type / weak_product_news', 'Analyst upgrades and downgrades are never traded (an opinion, not a company event). Product and milestone news needs confidence 0.90'],
  ['not_tradable / price_floor / liquidity / already_up', 'US common stock tradable on Alpaca, price $5 or more, 20-day average dollar volume $20M or more, not already up 8% today'],
  ['banned and only lists', 'Symbol, sector and source conditions set by email'],
  ['duplicate_event / duplicate_symbol / max_positions / sector_cap / daily_buy_cap', 'One buy per story, one position per symbol, 11 positions, 3 per sector, 11 new buys a day'],
  ['free_text_veto', 'A separate yes/no model check against free-text rules from email'],
  ['size / cash_floor / cash_negative', 'A whole-share order of about 8% of equity that never takes cash below 5% or below zero'],
];
const STEPS = [
  'Read news (Alpaca/Benzinga, SEC 8-K, wires, FDA; Fed as context only) and remove duplicates in code',
  'A cheap model screens headlines: is this one specific, price-moving company event?',
  'Check the link and fetch the article text',
  'The judge model reads the article and returns ticker, event type, fact, evidence quote, direction, priced in or not, and confidence. It only reads and judges',
  'Plain-code gates decide (list below). The model cannot override a gate',
  'Place a bracket order: market buy, stop -4%, target +8%, good-til-cancelled',
  'Each run first handles exits: time exits, bad-news exits, trims over the cap',
  'Closed trades update trust. A win means beating SPY over the same period',
];
export default async function Approach() {
  let cfg = DEFAULTS, rd: any = null, fn: any = null;
  try { cfg = await loadConfig(new Date().toISOString().slice(0, 10)); rd = await latestRunDetail(); fn = await funnel(); } catch {}
  const keys = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]);
  const changed = keys.filter(k => JSON.stringify(DEFAULTS[k]) !== JSON.stringify(cfg[k]));
  return (<Shell title="Approach and rules">
    <div className="card glow"><b>Principle:</b> the model reads and judges; plain code decides and acts. Every rule below is code with tests, not a prompt. Paper money only, paper host hard-coded, no shorting, no margin.</div>
    <div className="grid" style={{ marginTop: 12 }}>
      <div className="card"><div className="mute">Latest run</div><div style={{ fontSize: '1.1rem' }}>{rd?.last ? dt(rd.last.started_at) : 'none yet'}</div><div className="mute">{rd?.last ? `${rd.last.trigger}, ${rd.last.ok ? 'ok' : 'check'}` : ''}</div></div>
      <div className="card"><div className="mute">Changed from defaults by email</div><div style={{ fontSize: '1.1rem' }}>{changed.length ? changed.join(', ') : 'nothing: defaults in force'}</div></div>
    </div>
    <h2>How a story becomes a trade</h2><div className="card"><ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>{STEPS.map((s, i) => <li key={i}>{s}</li>)}</ol></div>
    <h2>The gates, in order (the first failure is recorded)</h2>
    <div className="card scroll"><table><thead><tr><th>Gate</th><th>Rule</th></tr></thead><tbody>{GATES.map(([g, r]) => <tr key={g}><td><code>{g}</code></td><td>{r}</td></tr>)}</tbody></table></div>
    <h2>Values in force right now</h2>
    <div className="card scroll"><table><thead><tr><th>Setting</th><th>Default</th><th>In force</th></tr></thead><tbody>{keys.filter(k => !Array.isArray(DEFAULTS[k])).map(k => <tr key={k}><td>{k.replace(/_/g, ' ')}</td><td>{String(DEFAULTS[k])}</td><td className={String(DEFAULTS[k]) !== String(cfg[k]) ? 'good' : ''}>{String(cfg[k])}</td></tr>)}</tbody></table></div>
    <h2>Selling and risk</h2>
    <div className="card"><ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
      <li>Every position is protected by a stop at -4% and a target at +8%, placed with the buy.</li>
      <li>Held at most 3 trading days. On day 2 in the afternoon it is sold unless it is up with no bad news. Everything is flattened on the last day.</li>
      <li>A holding that drifts over 10% of the account is trimmed back to about 8% and the rest is re-protected.</li>
      <li>Email can only adjust within limits. It can never switch to a live account and can never lift the hard safety rules.</li></ul></div>
    <h2>How the system learns</h2>
    <div className="card"><p>Source trust = (prior x 4 + wins) / (4 + wins + losses), per source and per source-and-event-type. A win means the trade beat SPY over the same period. Starting priors:</p>
      <p>{Object.entries(SOURCE_PRIOR).map(([k, v]) => <span className="pill" key={k}>{k} {v}</span>)}</p>
      <p className="mute">Rejected candidates are re-priced 3 trading days later against SPY, so the system can see whether a gate was too strict. See the Learning page.</p></div>
    <h2>Models and limits</h2>
    <div className="card"><p>Screen: gemini-3.5-flash-lite. Judge: gemini-3.8-flash (free tier, 20 requests a day; falls back to Flash-Lite with a higher confidence bar of 0.75). At most 10 scans a day, 25 minutes apart.{fn ? '' : ''}</p></div>
  </Shell>);
}
