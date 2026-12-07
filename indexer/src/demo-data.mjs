/**
 * Clearly Labeled Reproducible Demo Creator Profiles (SIMULATED_DEMO).
 *
 * Why simulated fixtures exist:
 * Public X Layer RPC nodes prune historical state and Chainlink equity feeds
 * do not expose historical daily series via a single view call. These deterministic
 * demo wallets let anyone re-run the indexer and verify the exact snapshotHash
 * and TAP-02 circuit state machine end-to-end.
 */

import { computeTrackRecord } from './metrics.mjs';

function makeDate(startIso, offsetDays) {
  const d = new Date(startIso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

/** Deterministic PRNG (Mulberry32) so every demo run is 100% reproducible byte for byte. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateProfile({
  id,
  handle,
  displayName,
  bio,
  wallet,
  startBlock,
  endBlock,
  seed,
  totalDays,
  targetTrades,
  symbols,
  driftPerDay,
  volatility,
  crashDay = null,
  crashDepth = 0,
  recoveryDrift = 0,
  startingCashUsd = 25000,
}) {
  const rand = mulberry32(seed);
  const startIso = '2026-08-01';
  const basePrices = { wNVDAx: 122, wSPYx: 680, wQQQx: 610, wGOOGLx: 255 };
  const px = { ...basePrices };
  const holdings = Object.fromEntries(symbols.map((s) => [s, 0]));
  let cash = startingCashUsd;

  const trades = [];
  const dailyMarks = [];
  let tradesLeft = targetTrades;

  for (let day = 0; day < totalDays; day++) {
    const date = makeDate(startIso, day);
    // Update prices deterministically with realistic pullbacks
    for (const sym of symbols) {
      let step = driftPerDay + (rand() - 0.5) * volatility;
      if (crashDay !== null && day >= crashDay && day < crashDay + 6) {
        step = -crashDepth / 6;
      } else if (crashDay !== null && day >= crashDay + 6) {
        step = recoveryDrift + (rand() - 0.45) * (volatility * 0.7);
      } else if (day >= Math.floor(totalDays * 0.42) && day < Math.floor(totalDays * 0.42) + 5) {
        // Realistic mid-period pullback
        step = -volatility * 0.85;
      }
      px[sym] = Number(Math.max(10, px[sym] * (1 + step)).toFixed(2));
    }

    // Schedule trades spread across active days
    const daysRemaining = totalDays - day;
    const tradesToday =
      tradesLeft > 0
        ? Math.min(
            tradesLeft,
            Math.max(1, Math.round(tradesLeft / daysRemaining))
          )
        : 0;

    for (let k = 0; k < tradesToday; k++) {
      const sym = symbols[(day + k) % symbols.length];
      const curHold = holdings[sym];
      const curPx = px[sym];
      const shouldBuy = curHold * curPx < startingCashUsd * 0.32 || (k % 2 === 0 && cash > startingCashUsd * 0.12);
      if (shouldBuy && cash > curPx * 2) {
        const spend = Math.min(cash * 0.28, startingCashUsd * 0.22);
        const qty = Number((spend / curPx).toFixed(4));
        if (qty > 0) {
          cash -= qty * curPx;
          holdings[sym] += qty;
          trades.push({ date, symbol: sym, side: 'BUY', qty, priceUsd: curPx });
          tradesLeft--;
        }
      } else if (curHold > 0.01) {
        const qty = Number((curHold * 0.35).toFixed(4));
        if (qty > 0) {
          cash += qty * curPx;
          holdings[sym] -= qty;
          trades.push({ date, symbol: sym, side: 'SELL', qty, priceUsd: curPx });
          tradesLeft--;
        }
      }
    }

    dailyMarks.push({
      date,
      prices: { ...px },
      ruleBreach: crashDay !== null && day === crashDay + 5,
    });
  }

  // Pick beat checkpoints that cleanly highlight tier progression (and breach if present)
  let beatCheckpoints;
  if (crashDay !== null) {
    beatCheckpoints = [
      Math.min(totalDays - 1, Math.floor(crashDay * 0.52)),
      Math.min(totalDays - 1, crashDay - 2),
      Math.min(totalDays - 1, crashDay + 5),
      totalDays - 1,
    ];
  } else {
    beatCheckpoints = [
      Math.floor((totalDays - 1) * 0.25),
      Math.floor((totalDays - 1) * 0.55),
      Math.floor((totalDays - 1) * 0.8),
      totalDays - 1,
    ];
  }

  const record = computeTrackRecord({
    wallet,
    startBlock,
    endBlock,
    startingCashUsd,
    trades,
    dailyMarks,
    dataMode: 'SIMULATED_DEMO',
    beatCheckpoints,
  });

  return {
    id,
    handle,
    displayName,
    bio,
    symbols,
    isDemo: true,
    demoNotice: 'Simulated xStock trade & price series for reproducible verification (not live wallet PnL).',
    ...record,
  };
}

export function getDemoProfiles() {
  return [
    generateProfile({
      id: 'elena',
      handle: '@elena_xstocks',
      displayName: 'Elena Vance',
      bio: 'Systematic xStocks swing trader focusing on wNVDAx, wSPYx & wQQQx. Strict <10% max-drawdown discipline.',
      wallet: '0x71C9a0000000000000000000000000000000E1e4',
      startBlock: 75_120_400,
      endBlock: 77_737_167,
      seed: 101,
      totalDays: 105,
      targetTrades: 118,
      symbols: ['wNVDAx', 'wSPYx', 'wQQQx'],
      driftPerDay: 0.0032,
      volatility: 0.022,
      startingCashUsd: 50000,
    }),
    generateProfile({
      id: 'marcus',
      handle: '@marcus_macro',
      displayName: 'Marcus Chen',
      bio: 'Index & mega-cap allocator rotating across wSPYx, wQQQx, and wGOOGLx on X Layer.',
      wallet: '0x82A4b0000000000000000000000000000000C4e2',
      startBlock: 76_010_000,
      endBlock: 77_737_167,
      seed: 202,
      totalDays: 68,
      targetTrades: 72,
      symbols: ['wSPYx', 'wQQQx', 'wGOOGLx'],
      driftPerDay: 0.0028,
      volatility: 0.032,
      startingCashUsd: 25000,
    }),
    generateProfile({
      id: 'soren',
      handle: '@soren_tape',
      displayName: 'Soren Lindqvist',
      bio: 'Building a public 30-day xStock track record from scratch with declared startBlock.',
      wallet: '0x39F1d000000000000000000000000000000050e9',
      startBlock: 76_850_000,
      endBlock: 77_737_167,
      seed: 303,
      totalDays: 36,
      targetTrades: 38,
      symbols: ['wNVDAx', 'wGOOGLx'],
      driftPerDay: 0.0026,
      volatility: 0.045,
      startingCashUsd: 15000,
    }),
    generateProfile({
      id: 'kyle',
      handle: '@kyle_highbeta',
      displayName: 'Kyle Mercer',
      bio: 'Concentrated wNVDAx momentum trader. Hit hard drawdown breach on Beat 3 — sticky LATCH permanently revoked badge.',
      wallet: '0x99B7e0000000000000000000000000000000B7e4',
      startBlock: 75_400_000,
      endBlock: 77_737_167,
      seed: 404,
      totalDays: 92,
      targetTrades: 96,
      symbols: ['wNVDAx', 'wQQQx'],
      driftPerDay: 0.0026,
      volatility: 0.018,
      crashDay: 66,
      crashDepth: 0.52,
      recoveryDrift: 0.011,
      startingCashUsd: 40000,
    }),
  ];
}
