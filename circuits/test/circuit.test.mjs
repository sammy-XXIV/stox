import test from 'node:test';
import assert from 'node:assert/strict';
import { compileTrackBadgeCircuit } from '../src/trackbadge.mjs';
import { decodeNetlist, encodeNetlist, stepNetlist } from '../src/tap02.mjs';
import { packInputs, unpackOutputs, referenceStep } from '../src/rules.mjs';

const compiled = compileTrackBadgeCircuit();
const decoded = decodeNetlist(compiled.netlistBytes, compiled.nIn, compiled.nOut);

test('circuit metadata & TAP-02 well-formedness', () => {
  assert.equal(compiled.nIn, 13);
  assert.equal(compiled.nOut, 3);
  assert.equal(compiled.nState, 1);
  assert.equal(compiled.latchCount, 1);
  assert.ok(compiled.gateCount < 150, `Expected compact circuit (<150 gates), got ${compiled.gateCount}`);

  // Round-trip encode/decode must match byte for byte
  const reencoded = encodeNetlist(decoded.records);
  assert.deepEqual(reencoded, compiled.netlistBytes);
});

test('exhaustive truth table over all 16,384 (state, input) pairs', () => {
  let checked = 0;
  for (let prevRevoked = 0; prevRevoked <= 1; prevRevoked++) {
    const stateBytes = new Uint8Array([prevRevoked]);
    for (let breach = 0; breach <= 1; breach++) {
      for (let days = 0; days < 16; days++) {
        for (let trades = 0; trades < 16; trades++) {
          for (let drawdown = 0; drawdown < 16; drawdown++) {
            const input = { drawdown, trades, days, breach };
            const inBytes = packInputs(input);
            const { newState, outputs } = stepNetlist(decoded, stateBytes, inBytes);
            const got = unpackOutputs(outputs);
            const exp = referenceStep(prevRevoked, input);

            assert.equal(
              newState[0],
              exp.newState,
              `newState mismatch at prev=${prevRevoked} ${JSON.stringify(input)}`
            );
            assert.equal(
              got.tier,
              exp.tier,
              `tier mismatch at prev=${prevRevoked} ${JSON.stringify(input)}`
            );
            assert.equal(
              got.revoked,
              exp.revoked,
              `revoked mismatch at prev=${prevRevoked} ${JSON.stringify(input)}`
            );
            checked++;
          }
        }
      }
    }
  }
  assert.equal(checked, 16384);
});

test('sticky latch cannot be cleared once breached across multi-beat sequence', () => {
  let state = new Uint8Array([0]);

  // Beat 1: Gold metrics, no breach -> Gold (3), active
  let res = stepNetlist(decoded, state, packInputs({ drawdown: 1, trades: 12, days: 10, breach: 0 }));
  assert.deepEqual(unpackOutputs(res.outputs), { tier: 3, tierName: 'Gold', revoked: 0 });
  assert.equal(res.newState[0], 0);
  state = res.newState;

  // Beat 2: Breach fires -> immediately Revoked, tier 0, latch becomes 1
  res = stepNetlist(decoded, state, packInputs({ drawdown: 8, trades: 13, days: 11, breach: 1 }));
  assert.deepEqual(unpackOutputs(res.outputs), { tier: 0, tierName: 'Revoked', revoked: 1 });
  assert.equal(res.newState[0], 1);
  state = res.newState;

  // Beat 3: Perfect metrics, breach=0 -> MUST stay Revoked forever
  res = stepNetlist(decoded, state, packInputs({ drawdown: 0, trades: 15, days: 15, breach: 0 }));
  assert.deepEqual(unpackOutputs(res.outputs), { tier: 0, tierName: 'Revoked', revoked: 1 });
  assert.equal(res.newState[0], 1);
});
