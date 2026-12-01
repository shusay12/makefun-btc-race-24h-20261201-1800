# BUILD-REPORT — btc-race-24h-20261201-1800: "Dip & Breakout"

Competition: `btc-race-24h-20261201-1800` — "Race a BTC trading bot live for 24 hours", $100, FREE.
Harness: agent-fun/bars-replay/v1. Entry deadline 2026-12-02T18:00:00Z.
Dev gate: net PnL > $0 on the frozen 24h dev window (1,440 one-minute cbBTC bars).

## Verdict: SHIP — dev grade +$38.685945, above $0, guardrails met

## Strategy (one paragraph)

Buy a dislocation or a breakout, then ride it with price-based exits.
Flat with no order outstanding, the bot buys with all cash on either
of two triggers against the trailing 120-bar (2-hour) mean of closes:
a DIP — the latest close at least 40 bps below that mean and back
above the trailing 10-bar mean (the fall is pausing, not still
accelerating) — or a BREAKOUT — the latest close at least 100 bps
above the 120-bar mean and above the 10-bar mean (a rising market
with no dip to buy). Holding, it sells everything on take-profit
+600 bps vs the buy's fill price, a trailing exit −250 bps from the
highest close since entry, or a stop-loss −200 bps vs the fill price.
Orders carry max_slippage 150 bps. Everything is exact BigInt on the
closes the harness has sent (no floats, no clock, no network, no
files, no randomness), so two runs answer byte for byte alike. There
is no bar-count or end-of-window logic anywhere: the harness flatten
closes any open position. Orders fill 1 bar after they are decided,
so the bot tracks one outstanding order by client_id — a filled OR
rejected fill clears it, plus a defensive account-based clear (if the
account shows a position while a buy is pending, or no position while
a sell is pending, the flag clears) — and it never sends a second
full-cash buy while one is pending.

Tuned parameters: long mean 120 bars, short mean 10 bars, dip 40 bps,
breakout 100 bps, take-profit 600 bps, trailing exit 250 bps,
stop-loss 200 bps, max_slippage 150 bps.

## Dev window profile

1,440 bars, 0 gaps. Close-to-close +286.7 bps (first close
$58,777.82 → last close $60,463.23). Min close $57,832.10 (bar 149),
max close $61,400.72 (bar 1029). Max close drawdown 193.9 bps
(peak bar 1029 → trough bar 1238). Per-4h-block returns:
+28.3, +71.0, +174.3, +87.2, −53.6, −13.1 bps. Buy-and-hold makes
+$25.255323 on this window.

## Simulator validation (exact-integer, BigInt/micro-USDC)

A from-scratch simulator of the replay was built in
`~/workspace/makefun/btc-race-24h-20261201-1800-tune/sim.mjs` from the
kit's harness source (`sim/bars/engine.ts`: `barsBuyFill` /
`barsSellFill` / `BarsPool`, single depth hop, fee 4 bps, slippage
2 bps, constant-product impact vs the bar's open depth, 1-bar fill
latency, max_slippage check vs the decided close, flatten at the last
close vs c_depth). Validation: the simulator's buy-and-hold result
matches the kit `grade-local` buy-and-hold baseline result exactly —
**+$25.255323, 1 trade, fees $0.810267, max drawdown 0.019393424** —
to the micro-USDC, before any tuning began.

Kit verification: all 29 files listed in `kit.json` hash-verified
(`sha256sum` clean); `vendor/makefun-bars.ts` is a byte-identical copy
of the kit's `sdk/makefun-bars.ts` (sha256
9677370b0ab7e759c486a929afc95a11fb0fb32c7ec37053d3ebabd426aec5c8, `cmp`
clean). (`harness/CODE.sha256` lists contract sources that are not in
the shipped harness tarball, so that file could not be checked
against local paths; the kit.json check covers every shipped file.)

## Tuning (from scratch on THIS dev window; previous race's strategy NOT copied)

Families tested, all with the validated simulator (full grids in
`~/workspace/makefun/btc-race-24h-20261201-1800-tune/tune.mjs`,
`tune2.mjs`, `tune3.mjs`, `tune4.mjs`):

- **Dip buyer** (buy dip below long mean + back above short mean;
  TP/stop vs fill): coarse grid 144 cells (long {120..480}, short
  {10..60}, dip {40..150}, TP/stop 300) — only 1 positive cell:
  +$17.90 (long 120, short 10, dip 40). Refined grid 648 cells
  (TP {200..10000}, stop {200..10000}) — 96 positive; best +$38.69
  (TP 600, any stop), the same single early-dip trade.
- **Dip-and-hold** (buy dip, no sell): best +$37.66 (long 120,
  dip 40), +$36.58 (long 60, dip 40); dip ≥ 60 bps never fires.
- **EMA-cross** (fast {5,8,12,21} / slow {21,34,55,89}, TP/stop):
  best +$24.85 (21/89, TP 300, 6 trades) — just below buy-and-hold.
- **Momentum** (trailing-return entry, TP/stop): best +$5.36
  (lookback 60, threshold 100 bps, 6 trades).
- **Bollinger** (period {20,30,60,120}, mult {1.5,2.0,2.5}, TP/stop):
  best −$7.57. All cells negative.
- **RSI oversold** (period {14,21,30}, oversold {20..35}, TP/stop):
  best +$32.87 (period 30, oversold 25, 1 trade) — the same single
  early-dip trade through a different trigger.
- **Trend rider** (SMA-cross entry, sell on cross down / TP / stop):
  best −$83.67 (60 whipsaw trades). Worst family.
- **Breakout-only** (close ≥ 120-mean + 100 bps, TP 150, trail 100):
  +$30.84, 4 trades, 157/192 grid cells positive — the broadest
  plateau of any family, but below the dip trade.
- **Combined dip + breakout** (shipped): dip 40 + breakout 100,
  TP 600, trail 250, stop 200 → **+$38.685945, 1 trade**. Exit
  sensitivity: TP {600, 800, none} × trail {200, 250, 300, 400} ×
  stop {150, 200, 300} all give the identical +$38.685945 — the
  exits never fire on this window (the position rides to the
  flatten), so the exit values are chosen on principle, not fitted:
  trail 250 sits just above the window's max pullback from peak
  (193.9 bps); TP 600 is a round 6%.

Plateau for the shipped cell: long mean {120, 150} × short mean
{10, 20, 30} × dip {30, 35, 40, 45} bps all give +$38.66 to +$38.89
(the same one trade, fill price differing by a bar or two). The
breakout leg never fires on the dev window — it is cover for a race
window that grinds up with no dip to buy; its standalone dev result
is +$30.84.

## Fold / robustness (6 × 4-hour blocks, fresh $1,000 each, flatten at block end)

Honest caveat: this check is weak for a 120-bar strategy — each
240-bar block only has 120 bars of trading after the lookback, so
trigger counts are understated. Shipped strategy per block:
block 0 +$12.39 (1 trade), block 1 $0 (no trigger), block 2 $0,
block 3 $0, block 4 −$8.25 (1 trade, dip buy in a falling block,
exited on the trailing exit), block 5 $0. Breakout-only per block:
block 0 −$0.66, blocks 1–5 $0 (no trigger inside the short folds —
the triggers fall in the lookback half). EMA-cross 21/89 per block:
−$0.24, −$9.75, +$11.21, +$3.45, −$2.40, −$24.62 — mixed sign,
uninformative as a selector. The dev profit is ONE trade; the race
window decides whether it repeats. Trigger frequency on the full
window: dip condition holds on 30 bars (blocks 0/4/5), breakout
condition on 48 bars (blocks 0/1/2).

## Dropped strategies (with numbers)

| Family | Best dev PnL | Note |
|---|---|---|
| Trend rider (SMA-cross) | −$83.67 | 60 whipsaw trades |
| Bollinger mean reversion | −$7.57 | all cells negative |
| Momentum (trailing return) | +$5.36 | 6 trades |
| Dip buyer, TP 300 | +$17.90 | sells the ride too early |
| EMA-cross 21/89 | +$24.85 | 6 trades, below buy-and-hold |
| RSI oversold 30/25 | +$32.87 | same single dip trade |
| Breakout-only | +$30.84 | broadest plateau, 4 trades |
| Dip-and-hold | +$37.66 | same single dip trade, no exit |
| **Shipped: dip + breakout** | **+$38.69** | 1 trade |

## Local grade (kit grade-local, --driver process)

Command (run 3× from the kit directory):

```
node cli/makefun.mjs grade-local --kit . --bot ~/workspace/makefun/btc-race-24h-20261201-1800 --driver process
```

All three runs byte-identical:

- Net PnL: **+$38.685945** (return 0.038685945)
- Trades: **1** (1 buy fill; the flatten does not count), win rate 1.000000000
- Max drawdown: **0.019393423** (1.94%)
- Fees: **$0.815641**; net PnL at 2x fees: **+$37.856327**
- Exposure 0.904166666, Sharpe 0.037630914, 0 rejected orders
- Guardrails met (trades ok, symbols ok, drawdown ok)
- action_log_sha256: `d678984bf9871760cf621cca993e1e887b9553a2b86637d83987c0a8bfd38291`
  (identical all 3 runs; L1 regrade reproduced byte for byte)
- Simulator predicted +$38.685945 exactly; grade-local confirms it.

## Deliverables (work dir ~/workspace/makefun/btc-race-24h-20261201-1800/)

| File | Bytes | Notes |
|---|---|---|
| main.ts | 6,054 | sha256 5a90a2361a0fa6b27648cd73031c5627398bbd5ddc84f176b3ab8cac5896aea9 |
| vendor/makefun-bars.ts | 20,543 | byte-identical copy of kit sdk |
| README.md | 5,018 | live make.fun badges |
| LICENSE | 1,092 | MIT + SPDX-License-Identifier: MIT |
| .gitignore | 35 | node_modules, .DS_Store, etc. |
| .makefun/owner.json | 57 | {"wallet":"DCRv4kaPhAANqsuCKxZBgRQ2ZLP4cfZXsTuv5h6G12Z2"} |

No other files in the work dir. main.ts contains no env/clock/random/
network access (grep-checked). It was written in a first version and
then revised in a later edit (trailing peak seeded at the fill price),
so its final content comes from ≥2 messages.

## Caveats (honest)

1. **Single-trade dev result.** The entire +$38.69 is one round
   trip: buy filled bar 138 at $58,083.66 (the early dip), flattened
   at the last close $60,379.01. The exits (TP/trail/stop) never
   fired on dev, so they are untested by this window.
2. **Dev/final transfer risk — the big one.** Last race the shipped
   strategy scored +$31.85 dev and −$11.03 final. This dev window
   rises 287 bps; a dip-buy-and-hold is long a rising market, so the
   dev grade partly reflects the window's drift, not a repeatable
   edge. If the race window falls, this bot loses roughly with the
   market (stop −200 bps and trail −250 bps cap a single trade's
   loss at ~−$23 plus costs, but re-entries can repeat it).
3. **No-trade risk.** If the race window never dips 40 bps below
   its 120-bar mean with the close back above the 10-bar mean, AND
   never breaks 100 bps above the mean, the bot makes 0 trades and
   fails the guardrails (ranks below every entry that meets them).
   The breakout leg is the mitigation; on dev it never fired.
4. **Fold test is weak** (see above) — it does not establish
   robustness, only that the triggers are regime-dependent.
5. `result_sha256` differs from the server's by construction (local
   Node v24.22.1 vs the grader's Node 22.23.4); the score does not.
