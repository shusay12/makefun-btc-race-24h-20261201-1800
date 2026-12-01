// Dip-and-breakout bot for btc-race-24h-20261201-1800 ("Race a BTC trading bot
// live for 24 hours"): trades cbBTC (CBBTC) on 1-minute bars, long only, one
// open position, full cash per trade. Speaks agent-fun/bars-replay/v1 via the
// vendored SDK (vendor/makefun-bars.ts).
//
// Strategy (all decisions exact BigInt on the closes the harness has sent;
// no floats, no clock, no network, no files, no randomness, so two runs on
// the same data answer byte for byte alike):
//
//   Entry, flat and no order outstanding:
//     - DIP: the latest close is at least 40 bps below the trailing 120-bar
//       (2-hour) mean of closes AND back above the trailing 10-bar mean
//       (the fall is pausing, not still accelerating) -> buy with all cash.
//     - BREAKOUT: the latest close is at least 100 bps above the trailing
//       120-bar mean AND above the trailing 10-bar mean (a rising market
//       with no dip to buy) -> buy with all cash.
//   Exit, holding, vs the price the buy filled at (and the highest close
//   since entry):
//     - take-profit: close >= fill price + 600 bps -> sell all.
//     - trailing exit: close <= peak close since entry - 250 bps -> sell all.
//     - stop-loss: close <= fill price - 200 bps -> sell all.
//   The harness flattens any open position at the last close.
//
//   A full-size round trip pays about 26 bps in fee, slippage and price
//   impact, so entries wait for a dislocation (dip) or a genuine breakout
//   instead of trading every wiggle. No bar-count or end-of-window logic:
//   nothing here assumes how long the window is.
//
// Orders fill 1 bar after they are decided, so the bot tracks one
// outstanding order by client_id: a filled OR rejected fill clears it, and
// it never sends a second full-cash buy while one is pending.
import { runBars, type BuyInput, type SellInput, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const LONG_N = 120; // 2-hour mean
const SHORT_N = 10; // 10-minute mean
const DIP_BPS = 40;
const BREAKOUT_BPS = 100;
const TAKE_PROFIT_BPS = 600;
const TRAIL_BPS = 250;
const STOP_BPS = 200;
const MAX_SLIPPAGE_BPS = 150;

const BPS = 10000n;

// Running sums of the closes, so the two means are O(1) per bar.
const closes: bigint[] = [];
let sumLong = 0n;
let sumShort = 0n;

function pushClose(c: bigint): void {
  closes.push(c);
  sumLong += c;
  sumShort += c;
  if (closes.length > LONG_N) sumLong -= closes[closes.length - 1 - LONG_N]!;
  if (closes.length > SHORT_N) sumShort -= closes[closes.length - 1 - SHORT_N]!;
}

const meanLong = (): bigint | null =>
  closes.length >= LONG_N ? sumLong / BigInt(LONG_N) : null;
const meanShort = (): bigint | null =>
  closes.length >= SHORT_N ? sumShort / BigInt(SHORT_N) : null;

const atLeastBpsAbove = (c: bigint, ref: bigint, bps: number): boolean =>
  c * BPS >= ref * (BPS + BigInt(bps));
const atLeastBpsBelow = (c: bigint, ref: bigint, bps: number): boolean =>
  c * BPS <= ref * (BPS - BigInt(bps));

// One outstanding order, by client_id: fills land 1 bar after the order.
let pending: { id: string; side: 'buy' | 'sell' } | null = null;
// The price the current position's buy filled at, and the highest close since.
let fillPrice: bigint | null = null;
let peak: bigint | null = null;

await runBars({
  onBatch(state, batch) {
    // 1. Fold in this batch's fills: a filled OR rejected fill clears pending.
    for (const f of batch.fills) {
      if (pending !== null && f.client_id === pending.id) pending = null;
      if (f.symbol === SYMBOL && f.status === 'filled') {
        if (f.side === 'buy') {
          fillPrice = BigInt(f.price);
          // Seed the trailing peak at the fill price: a sharp fall straight
          // after the fill must count against the peak, not be absorbed by
          // the first close after it.
          peak = BigInt(f.price);
        } else {
          fillPrice = null;
          peak = null;
        }
      }
    }
    // 2. Defensive clear: if the account shows a position/cash state that
    //    contradicts the pending order, the order is gone; clear the flag.
    const held = state.positions.get(SYMBOL)?.qty ?? 0n;
    if (pending !== null) {
      if (pending.side === 'buy' && held > 0n) pending = null;
      if (pending.side === 'sell' && held === 0n) pending = null;
    }
    // 3. Track the bar.
    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    pushClose(BigInt(bar.c));
    const close = BigInt(bar.c);
    const longMean = meanLong();
    const shortMean = meanShort();
    if (state.warmingUp || longMean === null || shortMean === null) return [];
    if (pending !== null) return [];

    const orders: OrderInput[] = [];
    if (held === 0n) {
      // Flat: enter on a pausing dip, or on a breakout when no dip comes.
      const dip = atLeastBpsBelow(close, longMean, DIP_BPS) && close >= shortMean;
      const breakout = atLeastBpsAbove(close, longMean, BREAKOUT_BPS) && close > shortMean;
      if ((dip || breakout) && state.cash > 0n) {
        const id = state.clientId();
        pending = { id, side: 'buy' };
        orders.push({
          side: 'buy',
          client_id: id,
          symbol: SYMBOL,
          notional_quote_units: state.cash,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        } satisfies BuyInput);
      }
      return orders;
    }

    // Holding: exits on price structure only.
    if (peak === null || close > peak) peak = close;
    const trailHit = peak !== null && atLeastBpsBelow(close, peak, TRAIL_BPS);
    const tpHit = fillPrice !== null && atLeastBpsAbove(close, fillPrice, TAKE_PROFIT_BPS);
    const stopHit = fillPrice !== null && atLeastBpsBelow(close, fillPrice, STOP_BPS);
    if (trailHit || tpHit || stopHit) {
      const id = state.clientId();
      pending = { id, side: 'sell' };
      orders.push({
        side: 'sell',
        client_id: id,
        symbol: SYMBOL,
        qty: held,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      } satisfies SellInput);
    }
    return orders;
  },
});
