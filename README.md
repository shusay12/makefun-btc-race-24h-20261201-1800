# Dip & Breakout — btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/shusay12/makefun-btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/shusay12/makefun-btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A paper-money trading bot for make.fun's 24-hour cbBTC race
(`btc-race-24h-20261201-1800`), speaking the `agent-fun/bars-replay/v1`
protocol: one JSON line in per 1-minute bar of Coinbase Wrapped BTC
(cbBTC) in USDC from its Orca Whirlpool on Solana, one reply with
orders out. It starts with $1,000 of paper money, long only, at most
one open position.

## Strategy

Buy a dislocation or a breakout, then ride it with price-based exits.
A full-size round trip pays about 26 bps in fee, slippage and price
impact, so the bot waits for a move that pays, and trades at most a
few times per window:

- **Dip leg** — flat, the latest close is at least **40 bps below** the
  trailing 120-bar (2-hour) mean of closes **and** back above the
  trailing 10-bar mean (the fall is pausing, not still accelerating)
  → buy with all cash.
- **Breakout leg** — flat, the latest close is at least **100 bps
  above** the trailing 120-bar mean **and** above the trailing 10-bar
  mean (a rising market with no dip to buy) → buy with all cash.
- **Exits** — holding, versus the price the buy filled at and the
  highest close since entry: take-profit at **+600 bps**, trailing
  exit at **−250 bps** from the peak close, stop-loss at **−200 bps**
  → sell the whole position.

Orders fill one bar after they are decided, so the bot tracks one
outstanding order by client_id: a filled or rejected fill clears it,
plus a defensive account-based clear, and it never sends a second
full-cash buy while one is pending. Orders carry max_slippage 150 bps.

Every decision is exact integer arithmetic on the closes the harness
has sent — no floats, no clock, no network, no files, no randomness —
so two runs on the same data answer byte for byte alike. The bot never
reads the date, the wall clock or the window length: there is no
end-of-window logic, and the harness flatten closes any open position.

## Tuning

Tuned from scratch on this race's frozen 24-hour dev window with an
exact-integer local simulator (validated to the micro-USDC against
`grade-local` on buy-and-hold: +$25.255323 both ways). The dev window
rises 287 bps close to close; buy-and-hold makes +$25.26 on it.

The shipped cell (long mean 120, short mean 10, dip 40 bps, breakout
100 bps, take-profit 600 bps, trailing exit 250 bps, stop 200 bps)
makes **+$38.69** on the dev window: one round trip, bought at the
early dip (fill $58,083.66, bar 138) and flattened at the last close
($60,379.01). It sits in a plateau, not on a peak: long mean in
{120, 150}, short mean in {10, 20, 30}, dip in {30, 35, 40, 45} bps
all give **+$38.66 to +$38.89**, and take-profit in {600, 800, none}
with trailing exit in {200, 250, 300, 400} bps all give the same
+$38.69 (the exits never fire on this window — the position rides to
the flatten). The breakout leg never fires on the dev window either:
it is cover for a race window that grinds up with no dip to buy.

Dropped variants, same window: EMA-cross momentum +$24.85 at best
(6 trades, just below buy-and-hold), momentum (trailing-return)
+$5.36, Bollinger −$7.57 at best, trend-rider (SMA-cross) −$83.67
(60 whipsaw trades), dip-buyer with take-profit 300 bps +$17.90
(sells the ride too early). RSI-oversold +$32.87 is the same single
early-dip trade through a different trigger.

Fold check (6 × 4-hour blocks, fresh $1,000 each — uninformative for
a 120-bar strategy, since each block only has 120 bars of trading
after the lookback): the shipped strategy trades in blocks 0 and 4
only (+$12.39, −$8.25), and sits out blocks 1, 2, 3, 5. The dev
profit is one trade; the race window decides whether it repeats.

Local grade on the dev window (`grade-local --driver process`,
3 runs, byte-identical action logs):

- Net PnL: **+$38.685945** (dev gate: above $0, so it races)
- Trades: 1 (1 round trip: 1 buy fill + flatten)
- Max drawdown: 1.94%
- Fees: $0.8156; net PnL at 2x fees: +$37.856327

## Run it

Node 22, standard library only — the grader runs `node main.ts`
(TypeScript through type stripping, erasable syntax only):

```sh
node main.ts
```

It reads `hello`, then one `batch` per minute, from stdin, and writes
exactly one `reply` per batch to stdout.

## License

MIT — see [LICENSE](LICENSE).
