// One idempotent endpoint does whatever is due. Order: 1 exits, 2 reconcile+learn, 3 email, 4 report, 5 scan+buy. Each step has its own try/catch.
import { randomUUID } from 'crypto';
import type { Deps } from './deps';
import { marketState, type MarketState } from './market';
import { loadConfig, DEFAULTS, type Config } from './config';
import { q, q1, logError } from './db';
import { runExits } from './exits';
import { reconcile } from './reconcile';
import { runInbox, inboxFreshHours, unparsedAuthorisedCount } from './inbox';
import { runReport } from './report';
import { runScan, scanAllowed } from './scan';
import { enforceAccountSafety } from './alpaca';

export const LEASE_SECONDS = 280;

export async function acquireLease(holder: string, seconds = LEASE_SECONDS): Promise<boolean> {
  const r = await q(`INSERT INTO lease(name,holder,expires_at) VALUES('tick',$1, now() + ($2 || ' seconds')::interval)
    ON CONFLICT (name) DO UPDATE SET holder=$1, expires_at = now() + ($2 || ' seconds')::interval WHERE lease.expires_at < now() RETURNING holder`, [holder, String(seconds)]);
  return r.length === 1 && r[0].holder === holder;
}
export async function releaseLease(holder: string) { await q(`UPDATE lease SET expires_at = now() WHERE name='tick' AND holder=$1`, [holder]); }

export interface TickSummary { ok: boolean; skipped?: string; steps: Record<string, any>; runId?: number }

async function step<T>(runId: number | null, name: string, steps: Record<string, any>, fn: () => Promise<T>): Promise<T | null> {
  const t0 = Date.now();
  try {
    const out = await fn(); steps[name] = { ok: true, ms: Date.now() - t0, ...(out && typeof out === 'object' ? { detail: out } : {}) };
    if (runId) { try { await q('INSERT INTO run_steps(run_id,step,ok,ms,detail) VALUES($1,$2,true,$3,$4)', [runId, name, Date.now() - t0, JSON.stringify(out ?? null)]); } catch {} }
    return out;
  } catch (e) {
    const msg = String((e as Error).message).slice(0, 300); steps[name] = { ok: false, error: msg, ms: Date.now() - t0 };
    if (runId) { try { await q('INSERT INTO run_steps(run_id,step,ok,error,ms) VALUES($1,$2,false,$3,$4)', [runId, name, msg, Date.now() - t0]); } catch {} }
    await logError(`step.${name}`, e);
    return null;
  }
}

export async function tick(d: Deps, trigger: string): Promise<TickSummary> {
  const holder = randomUUID(); const steps: Record<string, any> = {};
  let dbOk = true; let runId: number | null = null;
  try { if (!(await acquireLease(holder))) return { ok: true, skipped: 'another run holds the lease', steps }; }
  catch (e) { dbOk = false; steps.lease = { ok: false, error: String((e as Error).message).slice(0, 200) }; }
  try {
    if (dbOk) { try { runId = (await q1('INSERT INTO runs(trigger) VALUES($1) RETURNING id', [trigger]))!.id; } catch { dbOk = false; } }
    const m = await step<MarketState>(runId, 'market', steps, () => marketState(d));
    if (!m) { return { ok: false, steps, runId: runId ?? undefined }; } // without Alpaca nothing else is safe to do
    steps.market.detail = { today: m.today, open: m.isOpen };

    await step(runId, '0_safety', steps, async () => { await ensureSafety(d); return { no_shorting: true, max_margin_multiplier: 1 }; });
    let cfg: Config = DEFAULTS;
    if (dbOk) { const c = await step(runId, 'config', steps, () => loadConfig(m.today)); if (c) cfg = c; else dbOk = false; }
    let pending: { sellAll?: boolean; sellSymbols?: string[] } = {};
    if (dbOk) { try { pending = (await q1(`SELECT value FROM settings WHERE key='pending_actions'`))?.value ?? {}; } catch { dbOk = false; } }

    // 1) forced and time-based sells and limit trims: needs only Alpaca (DB optional)
    const ex = await step(runId, '1_exits', steps, () => runExits(d, m, cfg, pending));
    if (ex && dbOk && (pending.sellAll || pending.sellSymbols?.length) && ex.checked === 0) { try { await q(`DELETE FROM settings WHERE key='pending_actions'`); } catch {} }

    if (!dbOk) { steps.note = 'database unavailable: sells only'; return finish(runId, dbOk, steps, false); }

    // 2) reconcile and learn
    await step(runId, '2_reconcile', steps, () => reconcile(d, m));
    // 3) email
    let parsePending = 0;
    const inbox = await step(runId, '3_email', steps, () => runInbox(d, m)); if (inbox) parsePending = inbox.parsePending; else parsePending = await unparsedAuthorisedCount();
    if (inbox) cfg = (await loadConfig(m.today).catch(() => cfg));
    // 4) report
    await step(runId, '4_report', steps, () => runReport(d, m, cfg));
    // 5) scan and buy
    const fresh = await inboxFreshHours(m.now);
    const canScan = m.isOpen && m.minutesSinceOpen >= cfg.first_minutes_block && m.minutesToClose >= cfg.last_minutes_block && Date.now() < d.deadlineMs;
    if (canScan) {
      const allowed = await scanAllowed(d, m);
      if (allowed.ok) await step(runId, '5_scan', steps, () => runScan(d, m, cfg, { inboxFreshHours: fresh, parsePending: parsePending > 0 || (await_unparsed(parsePending)) }));
      else steps['5_scan'] = { ok: true, skipped: allowed.why };
    } else if (!m.isOpen && m.tradingDayOk && m.openAt && m.now < m.openAt && m.openAt.getTime() - m.now.getTime() <= 100 * 60_000 && Date.now() < d.deadlineMs) {
      // Pre-market scan: read and judge overnight and early news now; orders wait for the open.
      const allowed = await scanAllowed(d, m);
      if (allowed.ok) await step(runId, '5_prescan', steps, () => runScan(d, m, cfg, { inboxFreshHours: fresh, parsePending: false, pre: true }));
      else steps['5_prescan'] = { ok: true, skipped: allowed.why };
    } else steps['5_scan'] = { ok: true, skipped: 'market not open for new buys right now' };
    return finish(runId, dbOk, steps, true);
  } finally {
    try { if (dbOk) await releaseLease(holder); } catch {}
  }
}
const await_unparsed = (n: number) => n > 0;

async function finish(runId: number | null, dbOk: boolean, steps: Record<string, any>, full: boolean): Promise<TickSummary> {
  const ok = Object.values(steps).every((s: any) => typeof s !== 'object' || s.ok !== false);
  if (runId && dbOk) { try { await q('UPDATE runs SET finished_at=now(), ok=$2, summary=$3 WHERE id=$1', [runId, ok, JSON.stringify(steps)]); } catch {} }
  return { ok, steps, runId: runId ?? undefined };
}

/** One-time account safety setup: no shorting, no margin. Done in every run's first step if not yet confirmed. */
export async function ensureSafety(d: Deps) { return enforceAccountSafety(d.alpaca); }
