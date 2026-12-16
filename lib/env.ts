import { BUILT_BY } from './identity';
// Two profiles: "pilot" (the real submission account + prod DB) and "test" (end-to-end testing account + test DB branch).
export type Profile = 'pilot' | 'test';

export const PROFILE: Profile = process.env.PROFILE === 'test' ? 'test' : 'pilot';

export const TRADING_HOST = 'https://paper-api.alpaca.markets'; // hard-coded: live host is never reachable
export const DATA_HOST = 'https://data.alpaca.markets';

export function env() {
  const t = PROFILE === 'test';
  return {
    profile: PROFILE,
    alpacaKey: (t ? process.env.TEST_ALPACA_API_KEY : process.env.ALPACA_API_KEY) || '',
    alpacaSecret: (t ? process.env.TEST_ALPACA_SECRET_KEY : process.env.ALPACA_SECRET_KEY) || '',
    databaseUrl: (t ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL) || '',
    geminiKey: process.env.GEMINI_API_KEY || '',
    cronSecret: process.env.CRON_SECRET || '',
    adminCode: process.env.ADMIN_CODE || '',
    gmailAddress: process.env.GMAIL_ADDRESS || '',
    gmailPassword: process.env.GMAIL_APP_PASSWORD || '',
    dryRun: process.env.DRY_RUN === 'true',
    reportToOverride: process.env.REPORT_TO_OVERRIDE || '',
    // Resend: the system mailbox. Sending and receiving both go through it when a key is set; Gmail stays as the fallback.
    resendKey: process.env.RESEND_API_KEY || '',
    mailFrom: process.env.MAIL_FROM || 'system@anchorline.joules.co.in',
    mailFromName: process.env.MAIL_FROM_NAME || `Anchorline Pilot by ${BUILT_BY}`,
    reportCc: (process.env.REPORT_CC || '').split(',').map(x => x.trim().toLowerCase()).filter(x => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x)),
  };
}

// The date window in which orders are allowed. The test profile may trade on any open market day
// (so the end-to-end test can use the test account); the pilot profile is locked to 14-18 Dec 2026.
export const WINDOW = PROFILE === 'test'
  ? { start: '2000-01-01', end: '2999-12-31', final: '2999-12-31' }
  : { start: '2026-12-14', end: '2026-12-18', final: '2026-12-18' };
export const PILOT_START = '2026-12-14';
export const PILOT_END = '2026-12-18';

