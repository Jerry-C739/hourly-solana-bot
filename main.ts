// Hourly Solana momentum bot for make.fun bars-replay/v1.
//
// Strategy (deterministic, long-only, no leverage):
// - Every 6 bars, rank the universe by a blended momentum score:
//   18-bar return plus half the 9-bar return.
// - Hold up to 4 symbols whose 18-bar momentum exceeds +1%; stay in cash
//   otherwise, so a falling market is mostly avoided instead of ridden down.
// - Each position is sized toward 23% of equity (under the 25% weight cap);
//   positions that drop out of the target set are sold in full.
// - Sells are sent one bar before the buys they fund, because sale proceeds
//   only land at the next open.
// - Guardrail fallback: if fewer than 8 trades have filled by bar 54, buy
//   the top 4 ranked symbols regardless of the momentum filter so the entry
//   can meet the minimum-trades guardrail.
//
// Orders fill at the next bar's open in the replay sandbox. This bot never
// touches real funds: it only speaks the bars-replay line protocol.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

const LOOKBACK = 18;
const HALF_LOOKBACK = 9;
const REBALANCE_EVERY = 6;
const TOP_N = 4;
const MIN_MOMENTUM_BPS = 100n; // +1.00% over LOOKBACK bars
const TARGET_WEIGHT_BPS = 2300n; // 23% of equity per position
const MAX_SLIPPAGE_BPS = 300;
const FALLBACK_BAR = 54;
const MIN_TRADES = 8;

const history = new Map<string, (bigint | null)[]>();
let pendingBuys: string[] | null = null;
let filledTrades = 0;
let fallbackDone = false;

function momentumBps(closes: (bigint | null)[], seq: number, lookback: number): bigint | null {
  const now = closes[seq];
  const then = closes[seq - lookback];
  if (now == null || then == null || then === 0n) return null;
  return ((now - then) * BPS) / then;
}

function ranked(state: BarsState, seq: number): { symbol: string; score: bigint; mom: bigint }[] {
  const out: { symbol: string; score: bigint; mom: bigint }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const closes = history.get(symbol)!;
    const mom = momentumBps(closes, seq, LOOKBACK);
    const half = momentumBps(closes, seq, HALF_LOOKBACK);
    if (mom === null || half === null) continue;
    out.push({ symbol, mom, score: mom + half / 2n });
  }
  out.sort((a, b) => (a.score > b.score ? -1 : a.score < b.score ? 1 : a.symbol < b.symbol ? -1 : 1));
  return out;
}

function buys(state: BarsState, symbols: readonly string[]): BuyInput[] {
  const { caps, fees } = state.hello;
  const target = (TARGET_WEIGHT_BPS * state.equity) / BPS;
  const orders: BuyInput[] = [];
  let cashLeft = state.cash;
  for (const symbol of symbols) {
    if (orders.length >= caps.max_orders_per_bar) break;
    if (state.close(symbol) === null) continue;
    const held = state.positions.get(symbol);
    const heldValue = held ? state.value(symbol, held.qty) : 0n;
    if (heldValue >= target / 2n) continue; // already close enough to target
    let spend = target - heldValue;
    const room = state.weightRoom(symbol);
    if (spend > room) spend = room;
    if (spend > cashLeft) spend = cashLeft;
    if (spend < BigInt(fees.min_notional_quote_units)) continue;
    orders.push({ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS });
    cashLeft -= spend;
  }
  return orders;
}

await runBars({
  onBatch(state, batch) {
    for (const fill of batch.fills) {
      if (fill.status === 'filled') filledTrades += 1;
    }
    for (const { symbol } of state.hello.symbols) {
      const closes = history.get(symbol) ?? [];
      closes.push(state.close(symbol));
      history.set(symbol, closes);
    }
    if (state.warmingUp) return [];

    if (pendingBuys !== null) {
      const orders = buys(state, pendingBuys);
      pendingBuys = null;
      return orders;
    }

    const seq = batch.seq;
    const isRebalance = seq >= LOOKBACK && (seq - LOOKBACK) % REBALANCE_EVERY === 0;
    const needFallback = !fallbackDone && seq >= FALLBACK_BAR && filledTrades < MIN_TRADES;
    if (!isRebalance && !needFallback) return [];
    if (needFallback) fallbackDone = true;

    const rank = ranked(state, seq);
    const slots = Math.min(TOP_N, state.hello.caps.max_open_positions);
    const want = rank
      .filter((r) => needFallback || r.mom > MIN_MOMENTUM_BPS)
      .slice(0, slots)
      .map((r) => r.symbol);

    const sells: OrderInput[] = [...state.positions]
      .filter(([symbol]) => !want.includes(symbol))
      .map(([symbol, p]) => ({ side: 'sell', symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }));
    if (sells.length > 0) {
      pendingBuys = want;
      return sells;
    }
    return buys(state, want);
  },
});
