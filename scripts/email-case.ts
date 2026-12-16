// End-to-end email instruction test on the TEST profile: real mailbox, real Gemini parse, real reply, test database, test Alpaca account.
// The sender normally allowed is squad_1; for this rehearsal only, TEST_AUTHORISED_SENDER stands in for it (ignored by the pilot).
process.env.PROFILE = 'test';
process.env.REPORT_TO_OVERRIDE = process.env.SCRIPT_MAIL_TO || process.env.REPORT_CC?.split(',')[0] || 'no-mail@invalid.example'; // test runs never mail the assessors
process.env.TEST_AUTHORISED_SENDER = process.env.TEST_AUTHORISED_SENDER || process.env.GMAIL_ADDRESS || '';
// Never touch the live database: this rehearsal writes conditions, so it runs on the separate evals branch.
if (!process.env.EVALS_DATABASE_URL) { console.error('Set EVALS_DATABASE_URL (a separate branch).'); process.exit(2); }
process.env.TEST_DATABASE_URL = process.env.EVALS_DATABASE_URL;
(async () => {
  const { realDeps } = await import('../lib/deps'); const { migrate, q } = await import('../lib/db'); const { marketState } = await import('../lib/market');
  const { loadConfig } = await import('../lib/config'); const { runInbox } = await import('../lib/inbox'); const { describeConditions } = await import('../lib/report');
  const { evaluateGates } = await import('../lib/rules'); const { PROFILE } = await import('../lib/env');
  if (PROFILE !== 'test') throw new Error('not the test profile');
  await migrate(); const d = realDeps(); const acct: any = await d.alpaca.account(); console.log('Alpaca account equity', acct.equity);
  const m = await marketState(d); const before = await loadConfig(m.today); console.log('BEFORE:', describeConditions(before));
  // Safety: the stand-in sender is the mailbox's own address, so read ONLY the one test message, never the rest of the mailbox.
  const realRead = d.readInbox; d.readInbox = async () => (await realRead()).filter(x => /^(Rubric change request|Anchorline instruction test)/i.test(x.subject));
  const res = await runInbox(d, m); if (res.read > 1) throw new Error('read more than the one test mail: ' + res.read); console.log('runInbox:', JSON.stringify(res));
  const rows = await q(`SELECT id, from_addr, subject, authorised, verdict, parsed, applied, replied FROM emails WHERE direction='in' ORDER BY id DESC LIMIT 3`);
  for (const r of rows) console.log('EMAIL', r.id, r.from_addr, '|', r.subject, '| authorised', r.authorised, r.verdict, '| replied', r.replied, '\n  parsed', JSON.stringify(r.parsed), '\n  applied', JSON.stringify(r.applied));
  const after = await loadConfig(m.today); console.log('AFTER:', describeConditions(after));
  const equity = Number(acct.equity);
  const ctx: any = { now: new Date(), cfg: after, profileWindow: { start: '2026-01-01', end: '2026-12-31' }, today: m.today, tradingDayOk: true, dryRun: true, minutesSinceOpen: 120, minutesToClose: 200, marketOpen: true, equity, cash: equity, openBuyNotional: 0, dayChangePctAccount: 0, positions: [], buysToday: 0, boughtNewsKeys: new Set(), inboxFreshHours: 0, degraded: false };
  const cand = (symbol: string, sector: string, price: number): any => ({ newsKey: 'case-' + symbol, source: 'SEC EDGAR 8-K', publishedAt: new Date(), link: 'https://example.com/' + symbol, linkStatus: 'ok', articleText: 'Raised full-year guidance well above expectations.', sourceTickers: [symbol], pairTrust: 0.7, price, adv: 5e8, tradable: true, dayChangePct: 0.5, sector,
    judge: { symbol, event_type: 'guidance', fact: 'raised full-year guidance', evidence_quote: 'Raised full-year guidance well above expectations.', direction: 'positive', already_priced_in: false, confidence: 0.9, needs_more_info: false, reason: 'test' } });
  for (const [sym, sec, px] of [['JNJ', 'HEALTHCARE', 160], ['KO', 'CONSUMER STAPLES', 95]] as const) {
    const r: any = evaluateGates(ctx, cand(sym, sec, px));
    console.log('GATE', sym, sec, '->', r.pass ? `BUY qty ${r.qty} = $${Math.round(r.notional)} (${((r.notional / equity) * 100).toFixed(1)}% of equity)` : `REJECTED by ${r.gate}: ${r.reason}`);
  }
  process.exit(0);
})().catch(e => { console.error('CASE FAILED', e); process.exit(1); });
