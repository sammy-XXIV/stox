/**
 * Reproducible TrackBadge Metrics, Canonical Snapshot Hashing, & Circuit Replay.
 *
 * Anyone who runs this module on the same trade + price inputs obtains the
 * exact same `snapshotHash` (SHA-256 over canonical sorted-key JSON) and the
 * exact same TAP-02 circuit beat trace.
 */

import crypto from 'node:crypto';
import { bucketMetrics, packInputs, unpackOutputs } from '../../circuits/src/rules.mjs';
import { compileTrackBadgeCircuit } from '../../circuits/src/trackbadge.mjs';
import { decodeNetlist, stepNetlist, bytesToHex } from '../../circuits/src/tap02.mjs';

const _compiled = compileTrackBadgeCircuit();
const _decoded = decodeNetlist(_compiled.netlistBytes, _compiled.nIn, _compiled.nOut);

/** Deterministic sorted-key JSON serializer. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJson).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

export function sha256Hex(str) {
  return '0x' + crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

/**
 * Compute equity series, max drawdown, trade count, active days, bucketed metrics,
 * canonical snapshotHash, and TAP-02 circuit beat trace from chronological trades & daily marks.
 *
 * @param {object} params
 * @param {string} params.wallet
 * @param {number} params.startBlock
 * @param {number} params.endBlock
 * @param {number} params.startingCashUsd
 * @param {Array<{date:string, symbol:string, side:'BUY'|'SELL', qty:number, priceUsd:number}>} params.trades
 * @param {Array<{date:string, prices:Record<string,number>, ruleBreach?:boolean}>} params.dailyMarks
 * @param {string} params.dataMode - 'SIMULATED_DEMO' or 'ONCHAIN_LIVE'
 */
export function computeTrackRecord({
  wallet,
  startBlock,
  endBlock,
  startingCashUsd = 10000,
  trades = [],
  dailyMarks = [],
  dataMode = 'SIMULATED_DEMO',
  beatCheckpoints = null,
}) {
  const sortedTrades = [...trades].sort((a, b) => a.date.localeCompare(b.date));
  const tradesByDate = new Map();
  for (const t of sortedTrades) {
    if (!tradesByDate.has(t.date)) tradesByDate.set(t.date, []);
    tradesByDate.get(t.date).push(t);
  }

  let cash = startingCashUsd;
  const holdings = {};
  let peakEquity = startingCashUsd;
  let maxDrawdownPct = 0;
  let cumulativeTrades = 0;
  const activeDaySet = new Set();
  const equitySeries = [];

  for (const mark of dailyMarks) {
    const dayTrades = tradesByDate.get(mark.date) || [];
    for (const t of dayTrades) {
      const notional = t.qty * t.priceUsd;
      if (t.side === 'BUY') {
        cash -= notional;
        holdings[t.symbol] = (holdings[t.symbol] || 0) + t.qty;
      } else {
        cash += notional;
        holdings[t.symbol] = (holdings[t.symbol] || 0) - t.qty;
      }
      cumulativeTrades++;
      activeDaySet.add(mark.date);
    }

    let stockValue = 0;
    for (const [sym, qty] of Object.entries(holdings)) {
      const px = mark.prices[sym] ?? 0;
      stockValue += qty * px;
    }
    const equity = Number((cash + stockValue).toFixed(2));
    if (equity > peakEquity) peakEquity = equity;
    const ddPct = peakEquity > 0 ? Number((((peakEquity - equity) / peakEquity) * 100).toFixed(2)) : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equitySeries.push({
      date: mark.date,
      equity,
      drawdownPct: ddPct,
      maxDrawdownPctSoFar: maxDrawdownPct,
      tradesSoFar: cumulativeTrades,
      activeDaysSoFar: activeDaySet.size,
      ruleBreach: Boolean(mark.ruleBreach),
    });
  }

  const finalPoint = equitySeries[equitySeries.length - 1] || {
    date: null,
    equity: startingCashUsd,
    drawdownPct: 0,
    maxDrawdownPctSoFar: 0,
    tradesSoFar: sortedTrades.length,
    activeDaysSoFar: activeDaySet.size,
    ruleBreach: false,
  };

  const totalReturnPct = Number(
    (((finalPoint.equity - startingCashUsd) / startingCashUsd) * 100).toFixed(2)
  );

  // Build beat checkpoints (default: up to 4 evenly spaced milestones through the equity series)
  let checkpointIndices = beatCheckpoints;
  if (!checkpointIndices && equitySeries.length > 0) {
    const n = equitySeries.length;
    if (n <= 4) {
      checkpointIndices = Array.from({ length: n }, (_, i) => i);
    } else {
      checkpointIndices = [
        Math.floor((n - 1) * 0.25),
        Math.floor((n - 1) * 0.5),
        Math.floor((n - 1) * 0.75),
        n - 1,
      ];
    }
  }

  // Run the real TAP-02 circuit beat-by-beat across checkpoints
  let state = new Uint8Array([0]);
  const beats = [];
  for (let i = 0; i < (checkpointIndices || []).length; i++) {
    const idx = checkpointIndices[i];
    const pt = equitySeries[idx];
    const buckets = bucketMetrics({
      maxDrawdownPct: pt.maxDrawdownPctSoFar,
      tradeCount: pt.tradesSoFar,
      activeDays: pt.activeDaysSoFar,
      ruleBreach: pt.ruleBreach,
    });
    const inBytes = packInputs(buckets);
    const prevStateHex = bytesToHex(state);
    const { newState, outputs } = stepNetlist(_decoded, state, inBytes);
    const decodedOut = unpackOutputs(outputs);
    state = newState;

    beats.push({
      beat: i + 1,
      date: pt.date,
      equity: pt.equity,
      maxDrawdownPct: pt.maxDrawdownPctSoFar,
      tradeCount: pt.tradesSoFar,
      activeDays: pt.activeDaysSoFar,
      buckets,
      prevStateHex,
      inputsHex: bytesToHex(inBytes),
      newStateHex: bytesToHex(newState),
      outputsHex: bytesToHex(outputs),
      tier: decodedOut.tier,
      tierName: decodedOut.tierName,
      revoked: decodedOut.revoked,
    });
  }

  const finalBeat = beats[beats.length - 1] || null;
  const finalBuckets = finalBeat
    ? finalBeat.buckets
    : bucketMetrics({
        maxDrawdownPct,
        tradeCount: cumulativeTrades,
        activeDays: activeDaySet.size,
      });

  const canonicalPayload = {
    schema: 'trackbadge-snapshot/1',
    chainId: 196,
    wallet: wallet.toLowerCase(),
    startBlock,
    endBlock,
    dataMode,
    startingCashUsd,
    finalEquityUsd: finalPoint.equity,
    totalReturnPct,
    maxDrawdownPct,
    tradeCount: cumulativeTrades,
    activeDays: activeDaySet.size,
    buckets: finalBuckets,
    finalStateHex: finalBeat ? finalBeat.newStateHex : '0x00',
    finalTier: finalBeat ? finalBeat.tier : 0,
    finalRevoked: finalBeat ? finalBeat.revoked : 0,
    netlistSha256: sha256Hex(bytesToHex(_compiled.netlistBytes)),
    tradesDigest: sha256Hex(canonicalJson(sortedTrades)),
  };

  const snapshotHash = sha256Hex(canonicalJson(canonicalPayload));

  return {
    ...canonicalPayload,
    snapshotHash,
    tierName: finalBeat ? finalBeat.tierName : 'None',
    beats,
    equitySeries: equitySeries.map(({ date, equity, drawdownPct }) => ({
      date,
      equity,
      drawdownPct,
    })),
  };
}
