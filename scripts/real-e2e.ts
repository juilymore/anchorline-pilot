// REAL end-to-end run on the TEST profile: real feeds, real screening and judging (Gemini), real gates, real orders on the TEST Alpaca paper account.
// Nothing is faked. If no story today is good enough, it correctly buys nothing and says why. Refuses to run unless the account is PA31DT70U.
process.env.PROFILE = 'test';
process.env.REPORT_TO_OVERRIDE = process.env.SCRIPT_MAIL_TO || process.env.REPORT_CC?.split(',')[0] || 'no-mail@invalid.example'; // test runs never mail the assessors
(async () => {
  const { realDeps } = await import('../lib/deps'); const { migrate, q } = await import('../lib/db'); const { tick } = await import('../lib/tick');
  const { PROFILE } = await import('../lib/env'); if (PROFILE !== 'test') throw new Error('not the test profile');
  const r = await fetch('https://paper-api.alpaca.markets/v2/account', { headers: { 'APCA-API-KEY-ID': process.env.TEST_ALPACA_API_KEY!, 'APCA-API-SECRET-KEY': process.env.TEST_ALPACA_SECRET_KEY! } }).then(x => x.json()) as any;
  if (r.account_number !== 'PA31DT70U') throw new Error('refusing: account is ' + r.account_number); console.log('account', r.account_number, 'equity', r.equity);
  await migrate(); const d = realDeps(); d.dryRun = false;
  const since = new Date(Date.now() - 60_000).toISOString();
  const out: any = await tick(d, 'real-e2e'); console.log('tick ok:', out.ok, out.skipped ?? '', '\nsteps:', Object.entries(out.steps ?? {}).map(([k, v]: any) => `${k}:${v?.ok === false ? 'FAILED' : v?.skipped ? 'skipped' : 'ok'}`).join(' '));
  console.log('funnel', JSON.stringify(out.steps?.scan ?? out.steps?.funnel ?? {}).slice(0, 600));
  const c = await q(`SELECT symbol, status, gate, reason, confidence, source, event_type FROM candidates WHERE created_at >= $1 ORDER BY id`, [since]);
  console.log('candidates judged this run:', c.length); for (const x of c) console.log(' -', x.symbol, x.status, x.gate ?? '', '|', String(x.reason ?? '').slice(0, 110), '| conf', x.confidence, '|', x.source);
  const t = await q(`SELECT symbol, qty, entry_price, status, reason, headline FROM trades WHERE created_at >= $1`, [since]); console.log('trades opened this run:', t.length); for (const x of t) console.log(' *', x.symbol, x.qty, '@', x.entry_price, x.status, '|', x.headline);
  process.exit(0);
})().catch(e => { console.error('E2E FAILED', e); process.exit(1); });
