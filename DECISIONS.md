# Decisions

Choices made without stopping to ask, simplest option first.

1. **Two Alpaca paper accounts.** `ALPACA_*` is the *pilot* (submission) account; `TEST_ALPACA_*` is a separate paper account used for all testing. `PROFILE=test` selects the test account and a separate Neon branch (`TEST_DATABASE_URL`); production never sets it. Evals always run in the test profile and can never touch the pilot database.
2. **Test profile may trade any open market day** so end-to-end tests can use the test account. The pilot profile is locked to 2026-12-14..2026-12-18 in `lib/env.ts` (the date gate is also in `lib/rules.ts`).
3. **Report recipient override.** Until testing is finished, every report and reply goes to an address set on the dashboard (`/settings`, protected by `ADMIN_CODE`) and stored in the database, not in code or git. Clearing it switches to the brief's rule (owner mailbox before 14 Dec, `squad_1@pg27.mesaschool.co` from then).
4. **Judge schema has one extra field**, `is_acquisition_target`, so the "skip acquisition targets" rule is a code gate on a model fact rather than a regex.
5. **Sectors** come from the SEC SIC code (via CIK) grouped into coarse names (HEALTHCARE, TECHNOLOGY, FINANCIALS, ...) in `lib/news.ts` so "stop buying healthcare" and the 3-per-sector cap are meaningful.
6. **Wire/FDA tickers** are taken only from the source's own text (`NYSE: ABC` / `Nasdaq: ABC` patterns). Items without one are context only. FDA items almost never carry a ticker, so they rarely become buys.
7. **Trust scaling of size**: size = target % x clamp(pair_trust / 0.80, 0.4, 1), never above the cap.
8. **Email cap follows target**: an emailed `max_position_pct` of X sets the target to X and the ceiling to X+2 points (default 8 -> 10).
9. **Unclear emails** take a cautious reading: target size x0.75, confidence bar >= 0.75, and the words become a binding free-text rule.
10. **Scan cadence**: at most 10 scans a day, at least 25 minutes apart, only while a buy is currently allowed (market open, outside blackouts). Per scan: <=60 items (120 when behind pace), screened 20 per call, judged 4 per call, at most 3 judge calls.
11. **Model latency is high** on the free tier (11-40 s per call measured on 9 December), so every scan checks the remaining time before each model call and stops starting new work at 240 s.
12. **Gmail route** is an app password over SMTP/IMAP. If Google refuses to issue one for the college account the Gmail API with OAuth is the fallback (see README, limits).
13. **GitHub Actions backup** runs every 15 minutes around the clock (not only market hours) because the mailbox must also be read at night.
14. **No ETF/leveraged-fund list** exists in Alpaca's asset API, so funds are excluded by a name heuristic (`ETF`, `ETN`, `2X`, `3X`, `Ultra`, `Inverse`, `Bull`, `Bear`, `Fund`, `Trust`) plus the US-equity class and non-OTC exchange check.
15. `tsx` is used only as the script runner for `npm run evals` / `migrate`; it is not part of the runtime.
