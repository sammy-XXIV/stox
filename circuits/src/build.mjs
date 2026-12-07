import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compileTrackBadgeCircuit } from './trackbadge.mjs';
import { decodeNetlist, stepNetlist, bytesToHex } from './tap02.mjs';
import { packInputs, unpackOutputs, THRESHOLDS } from './rules.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(__dirname, '../build');
fs.mkdirSync(buildDir, { recursive: true });

const compiled = compileTrackBadgeCircuit();
const decoded = decodeNetlist(compiled.netlistBytes, compiled.nIn, compiled.nOut);
const sha256 = '0x' + crypto.createHash('sha256').update(compiled.netlistBytes).digest('hex');

// Generate canonical multi-beat test vector (None -> Bronze -> Silver -> Gold -> Breach -> Post-breach)
const traceSteps = [
  { label: 'Day 12: Warming up',   input: { drawdown: 1, trades: 1, days: 1, breach: 0 } },
  { label: 'Day 34: Bronze earned', input: { drawdown: 3, trades: 3, days: 3, breach: 0 } },
  { label: 'Day 65: Silver earned', input: { drawdown: 2, trades: 6, days: 6, breach: 0 } },
  { label: 'Day 96: Gold earned',   input: { drawdown: 1, trades: 11, days: 9, breach: 0 } },
  { label: 'Day 102: Drawdown breach!', input: { drawdown: 7, trades: 12, days: 10, breach: 1 } },
  { label: 'Day 140: Recovery attempt (stays revoked)', input: { drawdown: 0, trades: 15, days: 14, breach: 0 } },
];

let state = new Uint8Array([0]);
const sampleTrace = traceSteps.map((s, idx) => {
  const inBytes = packInputs(s.input);
  const prevStateHex = bytesToHex(state);
  const { newState, outputs } = stepNetlist(decoded, state, inBytes);
  const out = unpackOutputs(outputs);
  state = newState;
  return {
    beat: idx + 1,
    label: s.label,
    prevState: prevStateHex,
    inputsHex: bytesToHex(inBytes),
    inputs: s.input,
    newState: bytesToHex(newState),
    outputsHex: bytesToHex(outputs),
    tier: out.tier,
    tierName: out.tierName,
    revoked: out.revoked,
  };
});

const artifact = {
  name: 'trackbadge-badge',
  tapStandard: 'TAP-02',
  nIn: compiled.nIn,
  nOut: compiled.nOut,
  nState: compiled.nState,
  gateCount: compiled.gateCount,
  nandCount: compiled.nandCount,
  latchCount: compiled.latchCount,
  netlistByteLength: compiled.netlistBytes.length,
  netlistSha256: sha256,
  netlist: compiled.netlistHex,
  thresholds: THRESHOLDS,
  estimatedStepGas: Math.round(21000 + compiled.gateCount * 2650),
  sampleTrace,
};

const outPath = path.join(buildDir, 'trackbadge-badge.json');
fs.writeFileSync(outPath, JSON.stringify(artifact, null, 2) + '\n');

console.log(`Built ${outPath}`);
console.log(`  nIn=${artifact.nIn}, nOut=${artifact.nOut}, nState=${artifact.nState}`);
console.log(`  gates=${artifact.gateCount} (${artifact.nandCount} NAND + ${artifact.latchCount} LATCH), ${artifact.netlistByteLength} bytes`);
console.log(`  sha256=${artifact.netlistSha256}`);
console.log(`  est. step() gas ~${artifact.estimatedStepGas.toLocaleString()}`);
