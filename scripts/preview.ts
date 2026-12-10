// Signal preview on TODAY's real news (no orders ever): read, screen, judge, then run the signal/safety gates (time gates skipped).
// PROFILE=pilot writes to the pilot DB so the dashboard News page shows it; set PREVIEW_PROFILE=test to write to the test DB.
process.env.DRY_RUN = 'true'; if (process.env.PREVIEW_PROFILE === 'test') process.env.PROFILE = 'test';
(async () => {
  const { realDeps } = await import('../lib/deps'); const { migrate, q } = await import('../lib/db'); const { marketState } = await import('../lib/market');
  const { loadConfig } = await import('../lib/config'); const { runScan } = await import('../lib/scan');
  await migrate(); const d = realDeps(); d.dryRun = true; d.deadlineMs = Date.now() + 8 * 60_000;
  await q(`DELETE FROM settings WHERE key='last_scan_at'`); await q(`DELETE FROM lease`);
  const m = await marketState(d); const cfg = await loadConfig(m.today);
  const r = await runScan(d, m, cfg, { inboxFreshHours: 0.1, parsePending: false }); console.log(JSON.stringify(r));
  const rows = await q(`SELECT symbol, source, event_type, status, gate, confidence, left(reason,110) reason FROM candidates WHERE created_at > now() - interval '15 minutes' ORDER BY confidence DESC NULLS LAST`);
  for (const x of rows) console.log(`${x.status.padEnd(9)} ${String(x.symbol).padEnd(6)} ${String(x.source).padEnd(9)} conf ${x.confidence ?? '-'}  ${x.gate ?? ''} ${x.reason}`);
})().catch(e => { console.error('PREVIEW FAILED', e); process.exit(1); });
