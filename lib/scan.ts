// Step 5: fetch -> clean -> store -> dedupe -> screen -> judge -> code gates -> order.
import type { Deps } from './deps';
import type { MarketState } from './market';
import { prevTradingDay } from './market';
import type { Config } from './config';
import { q, q1, logError } from './db';
import { newsKey, clientOrderId, bracketPayload, evaluateGates, rankScore, type Judge, type GateCtx, type GateCand } from './rules';
import { trustFor } from './reconcile';
import { cleanText, type NewsItem } from './news';
import { sanitizeUntrusted, injectionSignals } from './sanitize';
import { trackRecordText } from './learn';
import { fetchContext, candCtx } from './context';
import { num } from './alpaca';
import { LIMITS, QuotaError } from './gemini';

export interface ScanResult { fetched: number; deduped: number; screened: number; judged: number; passed: number; ordered: number; sourceFailures: string[]; blocked?: string; degraded: boolean; judgeDown: boolean }

const bump = (day: string, stage: string, n = 1) => q(`INSERT INTO funnel(day,stage,n) VALUES($1,$2,$3) ON CONFLICT (day,stage) DO UPDATE SET n = funnel.n + $3`, [day, stage, n]);
const rej = (day: string, stage: string, reason: string) => q(`INSERT INTO rejections(day,stage,reason,n) VALUES($1,$2,$3,1) ON CONFLICT (day,stage,reason) DO UPDATE SET n = rejections.n + 1`, [day, stage, reason.slice(0, 120)]);

export const SCAN_LIMITS = { perDay: 10, minGapMin: 25 };

/** May a scan run now? (<=10 per day, spaced out.) */
export async function scanAllowed(d: Deps, m: MarketState): Promise<{ ok: boolean; why?: string }> {
  const r = await q1(`SELECT n FROM funnel WHERE day=$1 AND stage='scan_runs'`, [m.today]);
  if ((r?.n ?? 0) >= SCAN_LIMITS.perDay) return { ok: false, why: 'daily scan limit (10) reached' };
  const last = await q1(`SELECT value FROM settings WHERE key='last_scan_at'`);
  if (last && (m.now.getTime() - new Date(last.value).getTime()) / 60000 < SCAN_LIMITS.minGapMin) return { ok: false, why: 'scans are spaced out; last one was less than 25 minutes ago' };
  return { ok: true };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function runScan(d: Deps, m: MarketState, cfg: Config, opts: { inboxFreshHours: number | null; parsePending: boolean; pre?: boolean }): Promise<ScanResult> {
  const res: ScanResult = { fetched: 0, deduped: 0, screened: 0, judged: 0, passed: 0, ordered: 0, sourceFailures: [], degraded: false, judgeDown: false };
  const day = m.today;
  await q(`INSERT INTO funnel(day,stage,n) VALUES($1,'scan_runs',1) ON CONFLICT (day,stage) DO UPDATE SET n = funnel.n + 1`, [day]);
  await q(`INSERT INTO settings(key,value) VALUES('last_scan_at',$1) ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=now()`, [JSON.stringify(m.now.toISOString())]);

  // behind pace? read MORE news (never lower the bar)
  const done = (await q1(`SELECT count(*)::int n FROM trades WHERE status='closed'`))?.n ?? 0;
  const opened = (await q1(`SELECT count(*)::int n FROM trades WHERE status<>'cancelled' AND dry=false`))?.n ?? 0;
  const dayIdx = Math.max(0, m.tradingDays.filter(x => x >= d.window.start && x <= m.today).length);
  const behind = d.window.start <= m.today && opened < (20 * dayIdx) / 5 - 1;
  const itemCap = behind ? 120 : 60;

  // 1) fetch (each source fails alone)
  const since = new Date(m.now.getTime() - cfg.news_max_age_h * 3600_000).toISOString();
  const all: NewsItem[] = [];
  for (const s of d.sources) {
    try { const items = await s.run(since); all.push(...items); } catch (e) { res.sourceFailures.push(`${s.name}: ${String((e as Error).message).slice(0, 80)}`); await logError(`source.${s.name}`, e); }
  }
  res.fetched = all.length; await bump(day, 'fetched', all.length);

  // 2) clean + store + dedupe (in code). Batched: one lookup, one bulk insert (database round trips are the slow part).
  const keys = all.filter(i => i.link && i.headline).map(i => newsKey(i.link));
  const existing = new Set<string>(keys.length ? (await q(`SELECT key FROM news_items WHERE key = ANY($1::text[])`, [keys])).map(r => r.key) : []);
  const seenHeads = new Set<string>(); const counts = new Map<string, number>(); const cnt = (stage: string, reason: string) => counts.set(stage + '|' + reason, (counts.get(stage + '|' + reason) ?? 0) + 1);
  type Pre = { key: string; item: NewsItem; status: string | null; reason: string | null };
  const pending: Pre[] = []; const parked: Pre[] = [];
  for (const it of all) {
    if (!it.link || !it.headline) continue;
    const key = newsKey(it.link); const hk = norm(it.headline).slice(0, 80) + '|' + it.tickers.join(',');
    if (existing.has(key)) { cnt('dedupe', 'already seen'); continue; }
    if (seenHeads.has(hk) || pending.concat(parked).some(p => p.key === key)) { cnt('dedupe', 'same headline from another feed'); continue; }
    seenHeads.add(hk);
    const ageH = it.publishedAt ? (m.now.getTime() - it.publishedAt.getTime()) / 3600_000 : 999;
    if (it.contextOnly) parked.push({ key, item: it, status: 'context', reason: 'market context only, never a buy trigger' });
    else if (!it.tickers.length) { parked.push({ key, item: it, status: 'drop', reason: 'no ticker' }); cnt('prefilter', 'no ticker'); }
    else if (ageH > cfg.news_max_age_h) { parked.push({ key, item: it, status: 'drop', reason: 'older than window' }); cnt('prefilter', 'older than 18 hours'); }
    else pending.push({ key, item: it, status: null, reason: null });
  }
  pending.sort((a, b) => (b.item.publishedAt?.getTime() ?? 0) - (a.item.publishedAt?.getTime() ?? 0));
  const workPre = pending.slice(0, itemCap); // the rest are left unseen so a later scan picks them up
  const toStore = [...parked, ...workPre];
  const idByKey = new Map<string, number>();
  if (toStore.length) {
    const rows = await q(`INSERT INTO news_items(key,source,headline,link,published_at,tickers,cik,body,screened,screen_reason)
      SELECT k,s,h,l,p,string_to_array(t,','),NULLIF(c,''),b,NULLIF(st,''),NULLIF(sr,'') FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::timestamptz[],$6::text[],$7::text[],$8::text[],$9::text[],$10::text[]) AS u(k,s,h,l,p,t,c,b,st,sr)
      ON CONFLICT (key) DO NOTHING RETURNING key, id`,
      [toStore.map(x => x.key), toStore.map(x => x.item.source), toStore.map(x => x.item.headline), toStore.map(x => x.item.link), toStore.map(x => x.item.publishedAt ? x.item.publishedAt.toISOString() : null), toStore.map(x => x.item.tickers.join(',')), toStore.map(x => x.item.cik ?? ''), toStore.map(x => x.item.body ? cleanText(x.item.body) : ''), toStore.map(x => x.status ?? ''), toStore.map(x => x.reason ?? '')]);
    for (const r of rows) idByKey.set(r.key, r.id);
  }
  for (const [k, n] of counts) { const [stage, reason] = k.split('|'); await q(`INSERT INTO rejections(day,stage,reason,n) VALUES($1,$2,$3,$4) ON CONFLICT (day,stage,reason) DO UPDATE SET n = rejections.n + $4`, [day, stage, reason, n]); }
  const work = workPre.filter(p => idByKey.has(p.key)).map(p => ({ key: p.key, item: p.item, id: idByKey.get(p.key)! }));
  res.deduped = work.length; await bump(day, 'deduped', work.length);
  // 3) cheap screen
  const kept: typeof work = [];
  const screenCalls = await d.model.callsToday(d.model.SCREEN_MODEL);
  let calls = screenCalls;
  for (let i = 0; i < work.length; i += 20) {
    if (Date.now() > d.deadlineMs - 70_000 || calls >= LIMITS.screenPerDay) { if (calls >= LIMITS.screenPerDay) await rej(day, 'screen', 'daily screen-call budget used'); break; }
    const chunk = work.slice(i, i + 20);
    try {
      const out = await d.model.screen(chunk.map((c, k) => ({ id: k, source: c.item.source, headline: c.item.headline, tickers: c.item.tickers }))); calls++;
      for (const c of chunk) res.screened++;
      const ids: number[] = [], sts: string[] = [], rs: string[] = []; const dropReasons = new Map<string, number>();
      for (let k = 0; k < chunk.length; k++) {
        const r = out.find(x => x.id === k); const c = chunk[k]; const keep = !!r?.keep; const why = (r?.reason ?? 'no verdict').slice(0, 200);
        ids.push(c.id); sts.push(keep ? 'keep' : 'drop'); rs.push(why);
        if (keep) kept.push(c); else dropReasons.set(why.slice(0, 100), (dropReasons.get(why.slice(0, 100)) ?? 0) + 1);
      }
      await q(`UPDATE news_items n SET screened=u.s, screen_reason=u.r FROM unnest($1::int[],$2::text[],$3::text[]) AS u(i,s,r) WHERE n.id=u.i`, [ids, sts, rs]);
      for (const [why, n] of dropReasons) await q(`INSERT INTO rejections(day,stage,reason,n) VALUES($1,'screen',$2,$3) ON CONFLICT (day,stage,reason) DO UPDATE SET n = rejections.n + $3`, [day, why, n]);
    } catch (e) { await logError('screen', e); res.blocked = 'screen model unavailable'; break; }
  }
  await bump(day, 'screened', res.screened);
  // Stories judged earlier by the pre-market scan wait here; the first in-session scan runs them through the gates against live prices.
  const queued: { p: any; j: Judge }[] = [];
  if (!opts.pre) {
    const rows = await q(`UPDATE premarket_queue SET used=true WHERE used=false AND created_at > now() - interval '30 hours' RETURNING news_key, news_id, item, text, link, judge`);
    for (const r of rows) { const it = r.item as any; queued.push({ p: { c: { key: r.news_key, id: r.news_id, item: { ...it, publishedAt: it.publishedAt ? new Date(it.publishedAt) : null } }, text: r.text ?? '', link: r.link ?? 'unverified' }, j: r.judge as Judge }); }
    if (queued.length) await bump(day, 'premarket_used', queued.length);
  }
  if (!kept.length && !queued.length) return res;

  // 4) link check + article text
  const prepared: { c: (typeof kept)[number]; text: string; link: 'ok' | 'unverified' }[] = [];
  for (const c of kept) {
    if (Date.now() > d.deadlineMs) break;
    const lk = await d.checkLink(c.item.link);
    await q('UPDATE news_items SET link_status=$2 WHERE id=$1', [c.id, lk.status]);
    if (lk.status === 'dead') { await rej(day, 'link', 'dead link (404/410/unreachable)'); await recordRejected(d, m, c.key, c.item, null, 'dead_link', 'link returned 404/410 or was unreachable', null); continue; }
    const fromPage = lk.html ? cleanText(sanitizeUntrusted(lk.html, 600000), 8000) : '';
    const rawText = [c.item.headline, c.item.body ?? '', lk.html ?? ''].filter(Boolean).join('\n');
    const sig = injectionSignals(rawText);
    if (sig.length) { await rej(day, 'safety', 'text tries to instruct the system'); await recordRejected(d, m, c.key, c.item, null, 'suspicious_text', `article text contains manipulation patterns (${sig.join(', ')}): never traded on`, null); continue; }
    const text = sanitizeUntrusted([c.item.headline, c.item.body ?? '', fromPage].filter(Boolean).join('\n'), 9000);
    prepared.push({ c, text, link: lk.status });
  }

  // 5) judge (<=15 calls/day; fallback to flash-lite with a higher bar; both fail -> no new buys)
  const judged: { p: (typeof prepared)[number]; j: Judge }[] = [];
  let judgeCalls = await d.model.callsToday(d.model.JUDGE_MODEL); let degraded = false;
  const run = async (batch: typeof prepared, extra: Map<number, string>) => {
    const ins = await Promise.all(batch.map(async (p, k) => ({ id: k, source: p.c.item.source, headline: p.c.item.headline, tickers: p.c.item.tickers, text: p.text, extraText: extra.get(k), history: await trackRecordText(p.c.item.source) })));
    const tryModel = async (model: string) => d.model.judge(ins, cfg.free_text_rules, model);
    if (!degraded && judgeCalls < LIMITS.judgePerDay) {
      try { const r = await tryModel(d.model.JUDGE_MODEL); judgeCalls++; return r; } catch (e) { if (!(e instanceof QuotaError)) await logError('judge', e); }
    }
    try { degraded = true; return await tryModel(d.model.SCREEN_MODEL); } catch (e) { await logError('judge.fallback', e); res.judgeDown = true; return null; }
  };
  for (let i = 0; i < prepared.length && !res.judgeDown && i < 12; i += 4) {
    if (Date.now() > d.deadlineMs - 100_000) break; // a judge call can take ~90s
    let batch = prepared.slice(i, i + 4); const extra = new Map<number, string>();
    let pass = 0; let outs = await run(batch, extra);
    while (outs && pass < 2) {
      const redo: number[] = outs.filter(o => o.needs_more_info || !o.symbol || !o.evidence_quote || !o.fact).map(o => o.id);
      if (!redo.length) break;
      pass++; const nb: typeof batch = []; const keepOuts = outs.filter(o => !redo.includes(o.id));
      for (const id of redo) {
        const p = batch[id]; if (!p) continue;
        try { const o = outs.find(x => x.id === id)!; extra.set(nb.length, await d.fetchExtra({ source: p.c.item.source, link: p.c.item.link }, (o as any).extra_doc_url)); nb.push(p); } catch { /* cannot fetch -> stays rejected */ }
      }
      if (!nb.length || pass >= 2) { for (const id of redo) { const p = batch[id]; if (p) await recordRejected(d, m, p.c.key, p.c.item, null, 'needs_more_info', 'required field empty after evidence loop', null); } outs = keepOuts.length ? keepOuts : []; break; }
      const re = await run(nb, extra); if (!re) { outs = null; break; }
      // map re-judged items back to original batch ids
      outs = [...keepOuts, ...re.map(o => ({ ...o, id: batch.indexOf(nb[o.id]) }))]; batch = batch;
    }
    if (!outs) continue;
    for (const o of outs) { const p = batch[o.id]; if (!p) continue; if (o.needs_more_info) { await recordRejected(d, m, p.c.key, p.c.item, o, 'needs_more_info', 'still needs more info after 2 passes', null); continue; } judged.push({ p, j: o }); }
  }
  res.degraded = degraded; res.judged = judged.length; await bump(day, 'judged', judged.length);
  if (res.judgeDown && !queued.length) { res.blocked = 'judge unavailable: no new buys'; return res; }
  if (opts.pre) {
    // Pre-market: judge only. Nothing is ordered. Keep the judgments for the first scan after the open.
    for (const { p, j } of judged) {
      const { body, ...item } = p.c.item as any;
      await q(`INSERT INTO premarket_queue(news_key,news_id,item,text,link,judge,day) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (news_key) DO NOTHING`, [p.c.key, p.c.id, JSON.stringify(item), p.text, p.link, JSON.stringify(j), day]);
    }
    await bump(day, 'premarket_queued', judged.length); res.blocked = 'pre-market: judged and queued, no orders until the market is open'; return res;
  }
  judged.push(...queued);

  // 6) code gates + order
  const [account, positions, openOrders] = await Promise.all([d.alpaca.account(), d.alpaca.positions(), d.alpaca.openOrders()]);
  const openBuyNotional = openOrders.filter((o: any) => o.side === 'buy').reduce((a: number, o: any) => a + (num(o.notional) || num(o.qty) * num(o.limit_price || o.filled_avg_price || 0) || 0), 0);
  const heldSyms = positions.map((p: any) => p.symbol);
  const posSectors: { symbol: string; sector: string | null; valuePct: number }[] = [];
  for (const p of positions) { let sector: string | null = null; try { sector = (await d.sectorFor(p.symbol)).sector; } catch {} posSectors.push({ symbol: p.symbol, sector, valuePct: (num(p.market_value) / account.equity) * 100 }); }
  const boughtKeys = new Set<string>((await q(`SELECT news_key FROM trades WHERE status<>'cancelled'`)).map(r => r.news_key));
  const buysToday = (await q1(`SELECT count(*)::int n FROM trades WHERE entry_day=$1 OR (created_at::date=$1::date AND dry=false)`, [day]))?.n ?? 0;
  const ctx: GateCtx = {
    now: m.now, cfg, profileWindow: d.window, today: day, tradingDayOk: m.tradingDayOk, dryRun: d.dryRun,
    minutesSinceOpen: m.minutesSinceOpen, minutesToClose: m.minutesToClose, marketOpen: m.isOpen,
    equity: account.equity, cash: account.cash, openBuyNotional, dayChangePctAccount: account.last_equity > 0 ? ((account.equity - account.last_equity) / account.last_equity) * 100 : 0,
    positions: posSectors, buysToday, boughtNewsKeys: boughtKeys, inboxFreshHours: opts.parsePending ? null : opts.inboxFreshHours, degraded,
  };
  const mctx = await fetchContext(d.alpaca, m.now); // market and sector strength, one fetch for the whole scan
  const spyPx = (await d.alpaca.latestPrice(['SPY']).catch(() => ({} as Record<string, number>)))['SPY'] ?? null;

  const cands: { cand: GateCand; judged: (typeof judged)[number]; score: number }[] = [];
  for (const { p, j } of judged) {
    const sym = (j.symbol || '').toUpperCase(); const item = p.c.item;
    const trust = await trustFor(item.source, j.event_type);
    let price = NaN, adv = 0, dayChange = 0, tradable = false, sector: string | null = null;
    try {
      const asset = await d.alpaca.asset(sym);
      tradable = !!asset.tradable && asset.class === 'us_equity' && !/OTC/i.test(String(asset.exchange)) && !/\b(ETF|ETN|2X|3X|ULTRA|INVERSE|BEAR|BULL|LEVERAGED|FUND|TRUST)\b/i.test(String(asset.name ?? ''));
      const px = await d.alpaca.latestPrice([sym]); price = px[sym];
      const bars = (await d.alpaca.bars([sym], new Date(m.now.getTime() - 45 * 86400_000).toISOString(), m.now.toISOString()))[sym] ?? [];
      const hist = bars.filter(b => b.t.slice(0, 10) < day).slice(-20);
      adv = hist.length >= 15 ? hist.reduce((a, b) => a + b.c * b.v, 0) / hist.length : 0;
      const prev = hist[hist.length - 1]; dayChange = prev && price ? ((price - prev.c) / prev.c) * 100 : 0;
      sector = (await d.sectorFor(sym, item.cik)).sector;
    } catch (e) { if (!/404/.test(String((e as any)?.message ?? e))) await logError(`scan.market.${sym}`, e); /* 404 = not an Alpaca asset: simply not tradable, not a failure */ }
    const cand: GateCand = { newsKey: p.c.key, source: item.source, publishedAt: item.publishedAt, link: item.link, linkStatus: p.link, articleText: p.text, sourceTickers: item.tickers, judge: { ...j, symbol: sym }, pairTrust: trust.pair, pairWins: trust.pw, pairLosses: trust.pl, mkt: candCtx(mctx, sector), price, adv, tradable, dayChangePct: dayChange, sector };
    cands.push({ cand, judged: { p, j }, score: rankScore(p.link, j.confidence, trust.pair) });
  }
  cands.sort((a, b) => b.score - a.score);

  for (const { cand, judged: jd } of cands) {
    const j = cand.judge; const item = jd.p.c.item;
    // free-text veto is a separate yes/no check, evaluated only for candidates that otherwise pass
    let g = evaluateGates(ctx, cand);
    if (g.pass && cfg.free_text_rules.length) {
      try { const v = await d.model.veto(cfg.free_text_rules, { symbol: j.symbol, sector: cand.sector, headline: item.headline, fact: j.fact, source: item.source }); if (v.violates) g = { pass: false, gate: 'free_text_veto', reason: `blocked by a free-text rule: ${v.why.slice(0, 120)}` }; }
      catch { g = { pass: false, gate: 'free_text_veto', reason: 'rule check unavailable, cautious reading' }; }
    }
    if (!g.pass) { await rej(day, 'gate', g.gate); await recordRejected(d, m, cand.newsKey, item, j, g.gate, g.reason, cand.price, spyPx); continue; }
    res.passed++; await bump(day, 'passed_gates');
    const cid = clientOrderId(item.link, j.symbol);
    const noOrder = d.dryRun || !m.tradingDayOk || day < d.window.start || day > d.window.end;
    if (noOrder) { await q(`INSERT INTO candidates(news_key,symbol,source,event_type,stage,status,gate,reason,price_at,confidence,judge,day) VALUES($1,$2,$3,$4,'gates','would_buy','dry_run_or_outside_window',$5,$6,$7,$8,$9)`, [cand.newsKey, j.symbol, item.source, j.event_type, j.reason, cand.price, j.confidence, JSON.stringify(j), day]); continue; }
    try {
      const prior = await d.alpaca.orderByClientId(cid);
      const order = prior ?? await d.alpaca.submitBracket(bracketPayload(j.symbol, g.qty, cand.price, cfg, cid));
      const lat = item.publishedAt ? Math.round((Date.now() - item.publishedAt.getTime()) / 1000) : null;
      const tIns = await q1(`INSERT INTO trades(news_key,symbol,sector,source,event_type,qty,entry_price,client_order_id,order_id,status,confidence,trust_used,reason,link,headline,quote,published_at,dry) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10,$11,$12,$13,$14,$15,$16,false) ON CONFLICT (client_order_id) DO NOTHING RETURNING id`, [cand.newsKey, j.symbol, cand.sector, item.source, j.event_type, g.qty, cand.price, cid, order.id, j.confidence, g.trustUsed, j.reason + (g.ctxNote ? ` Market context: ${g.ctxNote}.` : ''), item.link, item.headline, j.evidence_quote, item.publishedAt]);
      if (tIns && lat !== null) await q('INSERT INTO latency(trade_id,seconds) VALUES($1,$2)', [tIns.id, lat]);
      await q(`INSERT INTO candidates(news_key,symbol,source,event_type,stage,status,reason,price_at,confidence,judge,day) VALUES($1,$2,$3,$4,'ordered','ordered',$5,$6,$7,$8,$9)`, [cand.newsKey, j.symbol, item.source, j.event_type, j.reason, cand.price, j.confidence, JSON.stringify(j), day]);
      res.ordered++; await bump(day, 'ordered');
      ctx.positions.push({ symbol: j.symbol, sector: cand.sector, valuePct: (g.notional / ctx.equity) * 100 }); ctx.boughtNewsKeys.add(cand.newsKey); ctx.buysToday++; ctx.openBuyNotional += g.notional;
    } catch (e) { await logError(`order.${j.symbol}`, e); await rej(day, 'order', 'order rejected or failed'); await recordRejected(d, m, cand.newsKey, item, j, 'order_failed', String((e as Error).message).slice(0, 150), cand.price, spyPx); }
  }
  return res;
}

async function recordRejected(d: Deps, m: MarketState, key: string, item: NewsItem, j: Judge | null, gate: string, reason: string, price: number | null, spy: number | null = null) {
  try {
    await q(`INSERT INTO candidates(news_key,symbol,source,event_type,stage,status,gate,reason,price_at,confidence,judge,day,spy_at) VALUES($1,$2,$3,$4,'gate','rejected',$5,$6,$7,$8,$9,$10,$11)`,
      [key, (j?.symbol ?? item.tickers[0] ?? '').toUpperCase(), item.source, j?.event_type ?? null, gate, reason.slice(0, 300), Number.isFinite(price as number) ? price : null, j?.confidence ?? null, j ? JSON.stringify(j) : null, m.today, spy]);
  } catch (e) { await logError('recordRejected', e); }
}
