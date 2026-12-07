/**
 * TrackBadge Reference Model & Public Threshold Specification.
 *
 * This is the ground-truth specification that the TAP-02 NAND/LATCH circuit
 * must match on all 16,384 (state, input) pairs.
 *
 * Input layout (13 bits, LSB-first, 2 bytes):
 *   bits  0..3 : drawdown bucket (0..15, each step = 5% max drawdown)
 *   bits  4..7 : trade-count bucket (0..15, each step = 10 trades)
 *   bits  8..11: active-days bucket (0..15, each step = 10 active days)
 *   bit  12    : breach flag (1 = rule breached on this beat)
 *
 * State layout (1 bit, 1 byte):
 *   bit 0      : sticky revoked latch (once set to 1, never clears)
 *
 * Output layout (3 bits, LSB-first, 1 byte):
 *   bits 0..1  : tier (0 = None/Revoked, 1 = Bronze, 2 = Silver, 3 = Gold)
 *   bit  2     : revoked (1 = revoked, 0 = active)
 */

export const TIER_NAMES = ['None', 'Bronze', 'Silver', 'Gold'];

export const THRESHOLDS = {
  bronze: { minDaysBucket: 3, minTradesBucket: 2, maxDrawdownBucket: 4, label: '30+ days · 20+ trades · <25% DD' },
  silver: { minDaysBucket: 6, minTradesBucket: 5, maxDrawdownBucket: 2, label: '60+ days · 50+ trades · <15% DD' },
  gold:   { minDaysBucket: 9, minTradesBucket: 10, maxDrawdownBucket: 1, label: '90+ days · 100+ trades · <10% DD' },
  hardBreachDrawdownPct: 35,
};

/** Bucket raw indexer metrics into 4-bit integers (0..15). */
export function bucketMetrics({ maxDrawdownPct, tradeCount, activeDays, ruleBreach = false }) {
  const drawdown = Math.max(0, Math.min(15, Math.floor(maxDrawdownPct / 5)));
  const trades = Math.max(0, Math.min(15, Math.floor(tradeCount / 10)));
  const days = Math.max(0, Math.min(15, Math.floor(activeDays / 10)));
  const breach = (ruleBreach || maxDrawdownPct >= THRESHOLDS.hardBreachDrawdownPct) ? 1 : 0;
  return { drawdown, trades, days, breach };
}

/** Pack structured inputs into 2-byte TAP-02 LSB-first Uint8Array. */
export function packInputs({ drawdown, trades, days, breach }) {
  const val =
    (drawdown & 0x0f) |
    ((trades & 0x0f) << 4) |
    ((days & 0x0f) << 8) |
    ((breach & 0x01) << 12);
  return new Uint8Array([val & 0xff, (val >> 8) & 0xff]);
}

/** Unpack 2-byte TAP-02 inputs into fields. */
export function unpackInputs(bytes) {
  const val = (bytes[0] ?? 0) | ((bytes[1] ?? 0) << 8);
  return {
    drawdown: val & 0x0f,
    trades: (val >> 4) & 0x0f,
    days: (val >> 8) & 0x0f,
    breach: (val >> 12) & 0x01,
  };
}

/** Decode 1-byte TAP-02 output into { tier, tierName, revoked }. */
export function unpackOutputs(bytes) {
  const v = bytes[0] ?? 0;
  const tier = v & 0x03;
  const revoked = (v >> 2) & 0x01;
  return {
    tier,
    tierName: revoked ? 'Revoked' : TIER_NAMES[tier],
    revoked,
  };
}

/**
 * Pure reference model for one beat of the TrackBadge state machine.
 */
export function referenceStep(prevRevoked, { drawdown, trades, days, breach }) {
  const revoked = (prevRevoked & 1) | (breach & 1);
  if (revoked) {
    return { newState: 1, tier: 0, revoked: 1 };
  }

  let tier = 0;
  if (
    days >= THRESHOLDS.gold.minDaysBucket &&
    trades >= THRESHOLDS.gold.minTradesBucket &&
    drawdown <= THRESHOLDS.gold.maxDrawdownBucket
  ) {
    tier = 3; // Gold
  } else if (
    days >= THRESHOLDS.silver.minDaysBucket &&
    trades >= THRESHOLDS.silver.minTradesBucket &&
    drawdown <= THRESHOLDS.silver.maxDrawdownBucket
  ) {
    tier = 2; // Silver
  } else if (
    days >= THRESHOLDS.bronze.minDaysBucket &&
    trades >= THRESHOLDS.bronze.minTradesBucket &&
    drawdown <= THRESHOLDS.bronze.maxDrawdownBucket
  ) {
    tier = 1; // Bronze
  }

  return { newState: 0, tier, revoked: 0 };
}
