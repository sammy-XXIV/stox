import test from 'node:test';
import assert from 'node:assert/strict';
import { getDemoProfiles } from '../src/demo-data.mjs';
import { canonicalJson } from '../src/metrics.mjs';
import { getBlockNumber, getChainlinkPrices } from '../src/rpc.mjs';

test('demo profiles are 100% deterministic and reproduce identical snapshotHashes', () => {
  const run1 = getDemoProfiles();
  const run2 = getDemoProfiles();

  assert.equal(run1.length, 4);
  for (let i = 0; i < run1.length; i++) {
    assert.equal(run1[i].snapshotHash, run2[i].snapshotHash);
    assert.equal(run1[i].tradesDigest, run2[i].tradesDigest);
    assert.equal(run1[i].dataMode, 'SIMULATED_DEMO');
    assert.equal(run1[i].isDemo, true);
  }
});

test('demo profiles cover Gold, Silver, Bronze, and Revoked-after-breach', () => {
  const byId = Object.fromEntries(getDemoProfiles().map((p) => [p.id, p]));

  assert.equal(byId.elena.tierName, 'Gold', `elena got ${byId.elena.tierName} (dd=${byId.elena.maxDrawdownPct}, tr=${byId.elena.tradeCount}, dy=${byId.elena.activeDays})`);
  assert.equal(byId.elena.finalRevoked, 0);

  assert.equal(byId.marcus.tierName, 'Silver', `marcus got ${byId.marcus.tierName} (dd=${byId.marcus.maxDrawdownPct}, tr=${byId.marcus.tradeCount}, dy=${byId.marcus.activeDays})`);
  assert.equal(byId.marcus.finalRevoked, 0);

  assert.equal(byId.soren.tierName, 'Bronze', `soren got ${byId.soren.tierName} (dd=${byId.soren.maxDrawdownPct}, tr=${byId.soren.tradeCount}, dy=${byId.soren.activeDays})`);
  assert.equal(byId.soren.finalRevoked, 0);

  assert.equal(byId.kyle.tierName, 'Revoked', `kyle got ${byId.kyle.tierName}`);
  assert.equal(byId.kyle.finalRevoked, 1);
  assert.equal(byId.kyle.finalStateHex, '0x01');
  // Verify kyle had an active badge BEFORE the breach, then stayed revoked after
  const preBreach = byId.kyle.beats[1];
  const breachBeat = byId.kyle.beats[2];
  const postBreach = byId.kyle.beats[3];
  assert.equal(preBreach.revoked, 0);
  assert.ok(preBreach.tier >= 1, 'Expected kyle to hold a badge before breach');
  assert.equal(breachBeat.revoked, 1);
  assert.equal(postBreach.revoked, 1);
  assert.equal(postBreach.tier, 0);
});

test('canonicalJson sorts object keys deterministically', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
});

test('live X Layer RPC smoke test: blockNumber and Chainlink equity prices', async () => {
  const [block, prices] = await Promise.all([getBlockNumber(), getChainlinkPrices()]);
  assert.ok(block > 77_000_000, `Unexpected X Layer block: ${block}`);
  for (const sym of ['wNVDAx', 'wSPYx', 'wQQQx', 'wGOOGLx']) {
    assert.ok(prices[sym] && prices[sym].priceUsd > 10, `Missing/invalid live price for ${sym}`);
  }
});
