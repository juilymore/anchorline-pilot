# Anchorline Pilot

**Built by Juily More** for the MESA Term 2 end-term build.

A system that trades a $100,000 **Alpaca paper** account on US stock news, entirely on its own, **14-18 December 2026**. The model reads and judges; plain code decides and acts. The model never places orders. Not investment advice.

Stack: Next.js (App Router, TypeScript), Neon Postgres, Gemini API, Vercel Hobby, GitHub Actions. No agent or chart libraries; the pipeline is hand-written.

## Components

```
 GitHub Actions (every 15 min)         Vercel Cron (/api/tick/1..11, 12-22 UTC, Mon-Fri)
            \                                   /
             +--------> /api/tick  (CRON_SECRET, lease row in Neon) <--+
                                |
     1 exits ---- 2 reconcile+learn ---- 3 email ---- 4 report ---- 5 scan+buy
        |               |                    |            |             |
     Alpaca          Alpaca+Neon         Gmail IMAP    Gmail SMTP   news feeds -> screen (Flash-Lite)
   (paper only)                                                      -> judge (3.8 Flash) -> code gates
                                                                     -> bracket order (Alpaca paper)
 Dashboard (public, read-only): / /karthik /learning /family/1..14 /anand /settings
```

## Rules and where each is enforced

| Rule | File |
|---|---|
| Paper host hard-coded; any other host refused | `lib/env.ts`, `lib/alpaca.ts` (`assertPaperHost`) |
| `no_shorting=true`, `max_margin_multiplier="1"` set every run | `lib/alpaca.ts` (`enforceAccountSafety`), `lib/tick.ts` |
| Cash (never buying power) minus open buys never below zero; 5% floor | `lib/rules.ts` (`sizeOrder`, `cashAllows`) |
| Size 8% scaled by trust, never above 10%, trim past 9.9% | `lib/rules.ts` (`sizeOrder`, `holdingNeedsTrim`, `trimQty`), `lib/exits.ts` |
| Max 11 positions, 3 per sector, one per symbol, one buy per news event | `lib/rules.ts` (`evaluateGates`) |
| Orders only 14-18 Dec on trading days; dry run places nothing | `lib/env.ts` (`WINDOW`), `lib/rules.ts`, `lib/scan.ts` |
| No buys: day down 3%, first 5 / last 15 min, inbox unread 3h | `lib/rules.ts` (`evaluateGates`) |
| Price >= $5, 20-day avg dollar volume >= $20M (SIP bars ending 16+ min ago) | `lib/scan.ts`, `lib/alpaca.ts` (`bars`) |
| Skip if up > 8% on the day or an acquisition target | `lib/rules.ts` |
| Whole-share GTC bracket, stop 4% / target 8%, `client_order_id = al-hash-symbol` | `lib/rules.ts` (`bracketPayload`, `clientOrderId`) |
| Sell: day 2 from 18:00 UTC (unless up and no bad news), day 3 first open run, flat on 18 Dec | `lib/rules.ts` (`sellDecision`), `lib/exits.ts` |
| Early sell: cancel legs, confirm cancelled, then sell; re-protect after trim | `lib/exits.ts` |
| Evidence quote must appear in fetched text; symbol must match source's own ticker/CIK | `lib/rules.ts` |
| Confidence >= 0.65 and 0.7c + 0.3t >= 0.65 (0.75 on fallback model) | `lib/rules.ts` |
| Link check: 404/410/unreachable rejected, 403/429 "unverified" ranked lower | `lib/news.ts` (`checkLink`), `lib/rules.ts` |
| Source+event trust, learning, rejected ledger, calibration, funnel | `lib/reconcile.ts`, `lib/scan.ts`, `lib/dash.ts` |
| Model budgets: 15 judge / 300 screen calls a day, 10 scans a day, spaced | `lib/gemini.ts`, `lib/scan.ts` |
| Email: exact From, auth failure rejected, group/echo ignored, clamping, no live account | `lib/mailrules.ts`, `lib/config.ts`, `lib/inbox.ts` |
| Lease (no overlapping runs), 240 s work cutoff, retries 1/2/4 s | `lib/tick.ts`, `lib/http.ts` |

## Failure table

| What fails | What happens |
|---|---|
| A news source | skipped, recorded; the others continue |
| Screen or judge model | judge falls back to Flash-Lite at confidence >= 0.75; if both fail, no new buys |
| Database | sells only (entry day is rebuilt from Alpaca order history) |
| Alpaca | the run stops safely; broker-side bracket legs still protect open positions |
| An order is rejected | logged, never resubmitted with changes |
| A sell fails | retried every run, counted and flagged on the dashboard |
| Mailbox unreadable | after 3 hours no new buys |
| Authorised email cannot be parsed | new buys halt until it parses |

## Setup

Environment variables: `ALPACA_API_KEY`, `ALPACA_SECRET_KEY`, `DATABASE_URL`, `GEMINI_API_KEY`, `CRON_SECRET`, `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD`, `ADMIN_CODE`, `DRY_RUN`. Testing uses `PROFILE=test` with `TEST_ALPACA_*` and `TEST_DATABASE_URL`.

```
npm install
npm run migrate      # create tables
npm run evals        # writes EVALS.md; any Critical failure = not finished
```

GitHub secrets for the backup trigger: `CRON_SECRET`, `APP_URL`.

## Limits that could not be removed

- **Gemini free tier is tight**: `gemini-3.8-flash` allows 20 requests a day and calls take 10-40 seconds, so at most about 3 judge batches fit in one run.
- **Vercel Hobby crons** run once a day per entry, to the hour; hence 11 entries plus a 15-minute GitHub backup. GitHub schedules can run late.
- **Free news feeds are thin**: PR Newswire carries no ticker field, and FDA releases rarely name a ticker, so most buys come from Alpaca/Benzinga news and SEC 8-Ks.
- **20+ completed trades in one week is not guaranteed**: quality gates are never lowered to reach it.
- **Model rows in the evals are not judged by a different model family.**
- Free-tier IEX prices are used for the entry reference; liquidity uses SIP bars ending 16+ minutes ago.
