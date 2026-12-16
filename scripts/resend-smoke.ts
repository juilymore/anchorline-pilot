// Real round trip through the Resend mailbox: send one message to the owner copy address, then read the inbox and classify what is there.
// Sends to the first REPORT_CC address only, never to the assessors. Run: npx tsx --env-file=.env.local scripts/resend-smoke.ts
process.env.PROFILE = 'test';
(async () => {
  const { resendSend, readInboxResend } = await import('../lib/resend'); const { classifyEmail } = await import('../lib/mailrules'); const { env } = await import('../lib/env'); const { textToHtml } = await import('../lib/emailhtml');
  const e = env(); const to = e.reportCc[0]; if (!e.resendKey || !to) throw new Error('RESEND_API_KEY and REPORT_CC must be set');
  const mask = (a: string) => a.replace(/^(.).*(@.*)$/, '$1***$2');
  const text = 'Anchorline Pilot - sending test\nPaper account only. Not investment advice.\n\nBOUGHT since last report: 0\n\nThis message was sent through the Resend mailbox to check delivery and formatting. It is not a report.';
  const id = await resendSend({ from: `${e.mailFromName} <${e.mailFrom}>`, to: [to], subject: 'Anchorline Pilot: sending test (ignore)', text, html: textToHtml('Anchorline Pilot: sending test', text), headers: { 'X-Anchorline': '1' } });
  console.log('SENT through Resend, id', id, 'to', mask(to), 'from', e.mailFrom);
  const mails = await readInboxResend(10); console.log('INBOX', e.mailFrom, ': mails not yet stored =', mails.length);
  for (const m of mails) { const v: any = classifyEmail(m, new Set()); console.log(' -', mask(m.fromAddr), '|', m.subject.slice(0, 40), '|', v.kind === 'authorised' ? 'AUTHORISED' : 'ignored: ' + v.reason); }
  process.exit(0);
})().catch(e => { console.error('SMOKE FAILED', e instanceof Error ? e.message : e); process.exit(1); });
