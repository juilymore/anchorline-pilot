// One full dry run end to end (pilot DB, pilot account, DRY_RUN=true: no order can be placed), then a sample report by mail.
process.env.DRY_RUN = 'true';
process.env.REPORT_TO_OVERRIDE = process.env.SCRIPT_MAIL_TO || process.env.REPORT_CC?.split(',')[0] || 'no-mail@invalid.example'; // test runs never mail the assessors
(async () => {
  const { realDeps } = await import('../lib/deps'); const { tick } = await import('../lib/tick'); const { migrate, q } = await import('../lib/db');
  const { marketState } = await import('../lib/market'); const { loadConfig } = await import('../lib/config'); const { buildReport, recipient } = await import('../lib/report');
  await migrate(); const d = realDeps(); d.dryRun = true;
  const out = await tick(d, 'dry-run'); console.log(JSON.stringify(out, (k, v) => (typeof v === 'string' && v.length > 160 ? v.slice(0, 160) + '...' : v), 1).slice(0, 3500));
  const m = await marketState(d); const cfg = await loadConfig(m.today); const rep = await buildReport(d, m, cfg, 'sample', false);
  const to = await recipient(m.today); await d.mailer.send(to, '[SAMPLE] ' + rep.subject, rep.text); console.log('sample report sent to', to.replace(/^(.).*(@.*)$/, '$1***$2'));
  const orders = await d.alpaca.orders(); console.log('orders on pilot account:', orders.length);
})().catch(e => { console.error('DRY RUN FAILED', e); process.exit(1); });
