## 4. Coverage of the two requirement checklists

Legend: covered = a test in this report proves it; partial = handled but not fully; gap = not done.

### Tool and API failures

| Requirement | Status | Evidence |
|---|---|---|
| Every external call wrapped, one failure never crashes the run | covered | C28, FI06, FI07, FI10 |
| Explicit timeout on every outbound call | covered | HTTP 15 s default (FI03); SMTP and IMAP timeouts added; database calls rely on the 300 s function limit (partial) |
| Retry transient failures with exponential backoff and jitter, cap attempts; never retry permanent errors | covered | C29, FI01, FI02 |
| Respect 429 and Retry-After; throttle | covered | Retry-After added (FI02, capped at 30 s); scan limit 10 per day with 25 minute gaps; daily model budgets. Bulk sends do not apply (one recipient) |
| Idempotency: a retry never duplicates an action | covered | order ids are deterministic (C07, C24); report slot is claimed before sending and marked sent after (FI09). Partial: a crash between sending an instruction reply and saving its flag could repeat that one reply |
| Partial failure: other sends still go, failures recorded, retried and shown | covered for what exists | one recipient, so no 3-of-14 case; steps fail independently (C28); a failed report send releases its claim and is retried (FI09); failed sends listed under "Needs attention" on the Karthik page |
| Auth failures show a clear "reconnect" message, no silent loop | covered | FI01 (never retried), FI05 (plain message, no key or URL leaked). Keys are static, so no OAuth refresh exists |
| Validate every API and model response; unparseable output falls back to a safe default | covered | FI04, FI06, FI07 (an unparseable instruction changes nothing and pauses new buys until parsed). Partial: the sender is not asked a clarifying question |
| Model refusals, timeouts, limits; a failed classification never changes state | covered | C26 (fallback with a higher bar, both down means no buys), FI06, FI07. Gap: no keyword-based fallback parser for common emails when the model is down |
| Database errors, atomic writes | partial | C27, FI10 (sells continue, nothing else runs). Report claim and send flag follow a claim-then-confirm pattern; an order and its trade row are not in one database transaction |
| Degraded mode: app loads, shows last known data, says what is unavailable | partial | pages show "Data temporarily unavailable"; the numbers bar falls back to the last stored equity and labels it. Tables do not show cached rows |
| Failure log with attempt count and next retry; escalate to a human | partial | errors table with a "Needs attention" panel (failed sends, unparsed instructions, repeating errors with counts and last time) and a PROBLEMS section in each report. Attempt count and next-retry time are not stored |
| Plain user-facing errors, no stack traces, keys or internal URLs | covered | FI05; pages show friendly messages; the run endpoint returns only a short JSON error |
| Test with fault injection | covered | FI01 to FI10: 401, 403, 404, 400, 429 with Retry-After, 500, network error, timeout, malformed and empty bodies, bad model output, unparseable email, database down |

### Content and requirement checks

| Requirement | Status | Evidence |
|---|---|---|
| Whole lifecycle, not only the first step | partial | scan, order, fill, exits, final-day flatten, learning, reports all tested. The final summary email on the last day is covered by logic tests only, never sent |
| Input handling | covered for what exists | no file uploads; email and the settings form tested (S01 to S06, I01, I02, X03) |
| Prompt and content injection, treated as data | covered | X01 to X10, FI08, E02, U07, M04 (needs the live model) |
| Header injection, HTML and script escaping | covered | I01, I02, E02, U07; subjects are stripped of line breaks before any reply |
| Only the expected sender; spoofed and unknown ignored | covered | C16 to C20, messy simulation |
| Ignore auto-replies, quoted history and signatures | covered | FI08; quoted history and signature in the messy simulation |
| Message understanding: yes, no, ambiguous, changed mind, duplicate, typos, mixed language | partial | ambiguous gets the cautious reading (not one question then escalation); changed mind (later email overrides) C30; duplicate message id processed once. Typos and mixed language need the live model and are not tested. No opt-out feature (not applicable to this brief) |
| Explicit state machine with a test per transition | partial | trade states pending, open, closing, closed, cancelled are exercised by C15, C21, C22, L-tests; there is no table-driven test of every transition |
| Boundaries at, over and under the limit | covered | G01 to G14 |
| Counts and totals reconcile | covered | R01 (statuses sum to total, database equals Alpaca, 14 family shares equal the portfolio) |
| Server-side scheduler, idempotent, planned versus actual logged | covered | D06 (12 cron jobs), D07 (lease stops double work), FI09; Run health table now shows planned time, actual start and delay. Interval limits are constants, not environment settings (partial) |
| Output format matches the brief exactly | partial | R02 checks the subject pattern and section order. The brief text itself was not available to compare word for word |
| No secrets in repository, history or browser bundle | covered | D03 (25 commits, 8 secret values), D04 (6 bundles) |
| Public repository, deployed app equals latest commit, links open, home explains use | covered | D01 (deployed commit equals repository HEAD), D02, D05, U01, U02 |
| Messy end-to-end run with expected versus actual and an action log, on the deployed site | covered | section 3 (offline fakes); section 2 runs against the deployed URL |

## 5. Defects found and fixed while testing (today)

1. Running the evals deleted rows from the live database (the live site now uses the test database). Data restored from Neon history; evals and the live test now refuse to run unless pointed at a separate branch.
2. The header was never frozen: `overflow-x:hidden` on the page body stopped `position:sticky`. Fixed with `overflow-x:clip`.
3. An email the system treated as unclear still applied the values it asked for (position 100% became 25%). Now the cautious values win, and a suspicious email contributes none of its own.
4. Hidden text in an article page (display:none, comments) reached the judge because markup was stripped before it was sanitised.
5. A missing or NaN day-change figure passed the gates. All numeric inputs are now validated.
6. The mailbox search returned message sequence numbers but fetched them as UIDs, so real instructions could be missed.
7. A crash between sending a report and recording it could send it twice. The slot is now claimed first.
8. Retry-After was ignored; SMTP and IMAP had no timeouts.
9. Automatic replies and bounces were not excluded from instructions.
10. A plain request to switch to the live account was treated as an attack instead of simply refused.

## 6. Open items

- Profit: see the trading analysis in the chat reply; the rules pass their tests but the strategy has no proven edge yet.
- The four M-rows depend on Google's model being available.
- GitHub Actions backup schedule has not fired on time since it was created.
- Reports still go to the owner Gmail, not squad_1.
- The pilot Alpaca account (PA3HUWX92) is not being driven while the site runs in test mode.
- Not tested: typos and mixed-language instructions, the final-day summary email sent for real, attempts and next-retry bookkeeping, cached last-known tables.
