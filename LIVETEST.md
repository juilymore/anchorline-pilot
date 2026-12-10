# Live test on the TEST Alpaca paper account

Run: 2026-12-10T16:15:46.193Z (account PA31DT70U, equity at start $99993.67)

Real: Alpaca orders, prices and fills, the tick pipeline, Neon, Gemini veto. Faked: the news item and the judge verdict (so each rule can be forced).

**19/19 passed**

| ID | Test | Result | Detail |
|---|---|---|---|
| L01 | Test account only; shorting off and no margin enforced | PASS | no_shorting=true margin=1 |
| L02 | Real full pipeline (real feeds, real Gemini) runs end to end without a failed step | PASS | steps ok=true  funnel deduped=79 fetched=125 judged=0 scan_runs=1 screened=79 |
| L03 | Good news buys: bracket order sized <=8%, stop -4%, target +8%, gtc | PASS | qty 23 px 345.955 stop 332.12 target 373.63 |
| L04 | Entry fills and the system records it (pending -> open) | PASS | entry 345.871739 on 2026-12-10 |
| L05 | Same news again buys nothing (no duplicate) | PASS | blocked |
| L06 | Condition: banned symbol blocks | PASS | rejected by banned_symbol |
| L07 | Condition: banned sector blocks | PASS | rejected by banned_sector |
| L08 | Condition: halt buys blocks everything | PASS | rejected by halted |
| L09 | Condition: higher min confidence blocks a 0.90 candidate | PASS | rejected by confidence |
| L10 | Condition: banned source blocks | PASS | rejected by banned_source |
| L11 | Condition: only-symbols list blocks others | PASS | rejected by not_in_only_symbols |
| L12 | Free-text rule enforced by the model veto (real Gemini): "never buy oil and gas companies" | PASS | rejected by free_text_veto |
| L13 | Condition allows: only KO -> KO news buys KO (second position) | PASS | KO bought |
| L14 | Condition: max 2 open positions blocks a third buy | PASS | rejected by max_positions |
| L15 | Condition: smaller position cap -> over-cap holding is trimmed, remainder re-protected (OCO) | PASS | qty 23 -> 8, protective orders 1 |
| L16 | Condition: sell one symbol (email-style) -> legs cancelled, KO sold, trade closed with P&L | PASS | closed, pnl 0.7499999999998295, reason email_sell_symbol |
| L17 | Time exit: a holding past the max hold days is sold | PASS | AAPL closed (overdue_max_hold) pnl -2.6699970000006488 |
| L18 | Sell-all instruction flattens the account and leaves no open orders | PASS | flat |
| L19 | Learning: closed trades fed the trust log; run health recorded | PASS | closed 4, trust_log 4, runs 12 |
