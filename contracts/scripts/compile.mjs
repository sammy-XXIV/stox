#!/usr/bin/env node
/**
 * Compiles contracts/src/TrackBadgeRegistry.sol with solc 0.8.28
 * and writes contracts/build/TrackBadgeRegistry.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const srcPath = path.join(root, 'src/TrackBadgeRegistry.sol');
const buildDir = path.join(root, 'build');

const source = fs.readFileSync(srcPath, 'utf8');

const input = {
  language: 'Solidity',
  sources: {
    'TrackBadgeRegistry.sol': { content: source },
  },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'paris',
    outputSelection: {
      '*': {
        '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'],
      },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));

if (output.errors) {
  let fatal = false;
  for (const err of output.errors) {
    console.error(err.formattedMessage);
    if (err.severity === 'error') fatal = true;
  }
  if (fatal) process.exit(1);
}

const contract = output.contracts['TrackBadgeRegistry.sol']['TrackBadgeRegistry'];
fs.mkdirSync(buildDir, { recursive: true });

const artifact = {
  contractName: 'TrackBadgeRegistry',
  solcVersion: solc.version(),
  abi: contract.abi,
  bytecode: '0x' + contract.evm.bytecode.object,
  deployedBytecode: '0x' + contract.evm.deployedBytecode.object,
};

const outPath = path.join(buildDir, 'TrackBadgeRegistry.json');
fs.writeFileSync(outPath, JSON.stringify(artifact, null, 2) + '\n');
console.log(`Compiled ${outPath} (${contract.evm.bytecode.object.length / 2} bytes)`);
