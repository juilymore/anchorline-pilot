// Everything with side effects reaches the pipeline through Deps, so evals can swap in fakes.
import { alpaca, type Alpaca } from './alpaca';
import { smtpMailer, readInbox, inboxPing, type Mailer } from './mail';
import { SOURCES, checkLink, fetchExtraDocument, sectorForCik, cikForTicker, type NewsItem, type LinkStatus } from './news';
import { screenHeadlines, judgeItems, vetoCheck, parseEmailChange, callsToday, JUDGE_MODEL, SCREEN_MODEL } from './gemini';
import type { InMail } from './mailrules';
import { env, PROFILE, WINDOW } from './env';

export interface Deps {
  now: () => Date;
  alpaca: Alpaca;
  mailer: Mailer;
  readInbox: () => Promise<InMail[]>;
  inboxPing: () => Promise<void>;
  sources: { name: string; run: (sinceIso: string) => Promise<NewsItem[]> }[];
  checkLink: (url: string) => Promise<{ status: LinkStatus; html?: string }>;
  fetchExtra: (item: { source: any; link: string }, url?: string | null) => Promise<string>;
  sectorFor: (symbol: string, cik?: string) => Promise<{ sic: string | null; sector: string | null }>;
  model: { screen: typeof screenHeadlines; judge: typeof judgeItems; veto: typeof vetoCheck; parseEmail: typeof parseEmailChange; callsToday: typeof callsToday; JUDGE_MODEL: string; SCREEN_MODEL: string };
  dryRun: boolean;
  forwardTo: string | null; // every handled instruction email is copied here once (the owner's own address); null = off
  window: { start: string; end: string; final: string };
  profile: string;
  sleep: (ms: number) => Promise<void>;
  deadlineMs: number; // absolute epoch ms after which no new work starts
}

export function realDeps(): Deps {
  const started = Date.now();
  return {
    now: () => new Date(), alpaca, mailer: smtpMailer, readInbox: () => readInbox(), inboxPing, sources: SOURCES, checkLink, fetchExtra: fetchExtraDocument,
    sectorFor: async (symbol, cik) => { const c = cik ?? (await cikForTicker(symbol)); if (!c) return { sic: null, sector: null }; return sectorForCik(c); },
    model: { screen: screenHeadlines, judge: judgeItems, veto: vetoCheck, parseEmail: parseEmailChange, callsToday, JUDGE_MODEL, SCREEN_MODEL },
    dryRun: env().dryRun, forwardTo: env().reportCc[0] ?? null, window: WINDOW, profile: PROFILE, sleep: (ms) => new Promise(r => setTimeout(r, ms)),
    deadlineMs: started + 240_000,
  };
}
