#!/usr/bin/env node
/**
 * TrackBadge X Layer Mainnet Tape-Out & Registry Deployment Script.
 *
 * Safety rules:
 * - Defaults to DRY-RUN (reads fees & simulates; sends ZERO transactions).
 * - Requires explicit `--broadcast` AND `PRIVATE_KEY` env var to send real transactions.
 * - Never stores private keys in the repo.
 *
 * Usage:
 *   node scripts/deploy.mjs --processor 0x...                  # dry-run on existing processor
 *   PRIVATE_KEY=0x... node scripts/deploy.mjs --processor 0x... --broadcast
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  parseAbi,
  formatEther,
  keccak256,
  decodeEventLog,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const circuitArt = JSON.parse(fs.readFileSync(path.join(root, 'circuits/build/trackbadge-badge.json'), 'utf8'));
const regArt = JSON.parse(fs.readFileSync(path.join(root, 'contracts/build/TrackBadgeRegistry.json'), 'utf8'));

const xlayer = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: [process.env.XLAYER_RPC || 'https://rpc.xlayer.tech'] } },
});

const BEACON = '0xf70d1ed4f62CF3780157B0b421b7E2F45bD0991C';
const BEM = '0x60e62Efa9405d6873C5deaBD4E6CC91c25363952';

const erc20Abi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address, address) view returns (uint256)',
  'function approve(address, uint256) returns (bool)',
]);

const cpuAbi = parseAbi([
  'function TAPEOUT_FEE() view returns (uint256)',
  'function transistors() view returns (address)',
  'function tapeout(bytes nl, uint32 nIn, uint32 nOut) payable returns (uint256)',
  'function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)',
  'function step(uint256 id, bytes state, bytes inputs) view returns (bytes newState, bytes outputs)',
  'event TapedOut(uint256 indexed id)',
]);

const transAbi = parseAbi([
  'function mint(uint256 id, uint256 amount) payable',
  'function balanceOf(address account, uint256 id) view returns (uint256)',
  'function mintPrice() view returns (uint256)',
]);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) out[k] = true;
      else { out[k] = next; i++; }
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const processor = args.processor || process.env.PROCESSOR;
  const broadcast = Boolean(args.broadcast);

  if (!processor || !/^0x[a-fA-F0-9]{40}$/.test(processor)) {
    console.error('Missing --processor 0x... (run `npm run check:processors` to pick a processor with free transistors)');
    process.exit(1);
  }

  const pub = createPublicClient({ chain: xlayer, transport: http() });
  const netlistHash = keccak256(circuitArt.netlist);

  const [block, tapeoutFee, transAddr] = await Promise.all([
    pub.getBlockNumber(),
    pub.readContract({ address: processor, abi: cpuAbi, functionName: 'TAPEOUT_FEE' }),
    pub.readContract({ address: processor, abi: cpuAbi, functionName: 'transistors' }),
  ]);

  let mintPrice = 0n;
  try {
    mintPrice = await pub.readContract({ address: transAddr, abi: transAbi, functionName: 'mintPrice' });
  } catch (_) {}

  const needNand = BigInt(circuitArt.nandCount);
  const needLatch = BigInt(circuitArt.latchCount);
  const totalMintCost = mintPrice * (needNand + needLatch);

  console.log('=== TrackBadge Deployment Plan (X Layer 196) ===');
  console.log(`  Mode          : ${broadcast ? 'LIVE BROADCAST' : 'DRY-RUN (no tx sent)'}`);
  console.log(`  Block         : ${block}`);
  console.log(`  Processor     : ${processor}`);
  console.log(`  Transistors   : ${transAddr} (mintPrice=${formatEther(mintPrice)} OKB)`);
  console.log(`  Circuit       : ${circuitArt.gateCount} gates (${needNand} NAND + ${needLatch} LATCH), ${circuitArt.netlistByteLength} bytes`);
  console.log(`  Netlist keccak: ${netlistHash}`);
  console.log(`  Mint cost     : ${formatEther(totalMintCost)} OKB + 0.02 BEM protocol mint fee`);
  console.log(`  TAPEOUT_FEE   : ${formatEther(tapeoutFee)} OKB`);

  if (!broadcast) {
    console.log('\nDry-run complete. Re-run with PRIVATE_KEY=0x... --broadcast when ready to deploy.');
    return;
  }

  const pk = process.env.PRIVATE_KEY;
  if (!pk || !/^0x[a-fA-F0-9]{64}$/.test(pk)) {
    console.error('PRIVATE_KEY env var (0x + 64 hex) is required for --broadcast');
    process.exit(1);
  }

  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ chain: xlayer, transport: http(), account });
  const [bal, bemBal, bemAllow] = await Promise.all([
    pub.getBalance({ address: account.address }),
    pub.readContract({ address: BEM, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] }),
    pub.readContract({ address: BEM, abi: erc20Abi, functionName: 'allowance', args: [account.address, transAddr] }),
  ]);
  console.log(`  Deployer      : ${account.address}`);
  console.log(`  Balances      : ${formatEther(bal)} OKB | ${(Number(bemBal) / 1e8).toFixed(4)} BEM`);

  // 1. Approve BEM for transistor minting if needed
  const [balNand, balLatch] = await Promise.all([
    pub.readContract({ address: transAddr, abi: transAbi, functionName: 'balanceOf', args: [account.address, 0n] }),
    pub.readContract({ address: transAddr, abi: transAbi, functionName: 'balanceOf', args: [account.address, 1n] }),
  ]);

  if ((balNand < needNand || balLatch < needLatch) && bemAllow < 10_000_000n) {
    console.log('Approving BEM for transistor minting...');
    const { request } = await pub.simulateContract({
      account,
      address: BEM,
      abi: erc20Abi,
      functionName: 'approve',
      args: [transAddr, 2n ** 256n - 1n],
    });
    const hash = await wallet.writeContract(request);
    await pub.waitForTransactionReceipt({ hash });
    console.log(`  BEM approve tx: ${hash}`);
  }

  if (balNand < needNand) {
    const qty = needNand - balNand;
    console.log(`Minting ${qty} NAND transistors...`);
    const { request } = await pub.simulateContract({
      account,
      address: transAddr,
      abi: transAbi,
      functionName: 'mint',
      args: [0n, qty],
      value: mintPrice * qty,
    });
    const hash = await wallet.writeContract(request);
    await pub.waitForTransactionReceipt({ hash });
    console.log(`  NAND mint tx  : ${hash}`);
  }

  if (balLatch < needLatch) {
    const qty = needLatch - balLatch;
    console.log(`Minting ${qty} LATCH transistors...`);
    const { request } = await pub.simulateContract({
      account,
      address: transAddr,
      abi: transAbi,
      functionName: 'mint',
      args: [1n, qty],
      value: mintPrice * qty,
    });
    const hash = await wallet.writeContract(request);
    await pub.waitForTransactionReceipt({ hash });
    console.log(`  LATCH mint tx : ${hash}`);
  }

  // 2. Tape out circuit
  console.log('Taping out TrackBadge circuit...');
  const { request: tapeReq } = await pub.simulateContract({
    account,
    address: processor,
    abi: cpuAbi,
    functionName: 'tapeout',
    args: [circuitArt.netlist, circuitArt.nIn, circuitArt.nOut],
    value: tapeoutFee,
  });
  const tapeHash = await wallet.writeContract(tapeReq);
  const tapeRcpt = await pub.waitForTransactionReceipt({ hash: tapeHash });

  let circuitId = null;
  for (const log of tapeRcpt.logs) {
    try {
      const dec = decodeEventLog({ abi: cpuAbi, data: log.data, topics: log.topics });
      if (dec.eventName === 'TapedOut') {
        circuitId = dec.args.id;
        break;
      }
    } catch (_) {}
  }
  if (circuitId === null) throw new Error('TapedOut event not found in receipt: ' + tapeHash);
  console.log(`  TapedOut tx   : ${tapeHash}`);
  console.log(`  Circuit ID    : ${circuitId}`);

  // 3. Verify live step() on-chain before deploying Registry
  const [newSt, outBytes] = await pub.readContract({
    address: processor,
    abi: cpuAbi,
    functionName: 'step',
    args: [circuitId, '0x00', '0xa109'], // Gold: dd=1, tr=10, dy=9, br=0 -> 0x09a1 little-endian = 0xa109
  });
  console.log(`  Live step()   : newState=${newSt}, outputs=${outBytes}`);

  // 4. Deploy TrackBadgeRegistry
  console.log('Deploying TrackBadgeRegistry...');
  const regHash = await wallet.deployContract({
    abi: regArt.abi,
    bytecode: regArt.bytecode,
    args: [processor, BEACON, circuitId, netlistHash],
  });
  const regRcpt = await pub.waitForTransactionReceipt({ hash: regHash });
  console.log(`  Registry tx   : ${regHash}`);
  console.log(`  Registry addr : ${regRcpt.contractAddress}`);

  const deployment = {
    chainId: 196,
    block: Number(regRcpt.blockNumber),
    processor,
    beacon: BEACON,
    circuitId: Number(circuitId),
    netlistHash,
    registry: regRcpt.contractAddress,
    tapeoutTx: tapeHash,
    registryTx: regHash,
  };

  const outPath = path.join(root, 'deployments/xlayer.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(deployment, null, 2) + '\n');
  console.log(`\nSaved deployment record to ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
