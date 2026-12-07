#!/usr/bin/env node
/**
 * Read-only check against X Layer mainnet (196) TapeOut Factory & Processors
 * to find exact fees (OKB / BEM) and any public processor with free (mintPrice == 0) transistors.
 */

import { createPublicClient, defineChain, http, parseAbi, formatEther } from 'viem';

const xlayer = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: [process.env.XLAYER_RPC || 'https://rpc.xlayer.tech'] } },
});

const pub = createPublicClient({ chain: xlayer, transport: http() });

const FACTORY = '0x1f09DAeFA827f02CBb40967cc91b259763760761';
const BEACON = '0xf70d1ed4f62CF3780157B0b421b7E2F45bD0991C';

const factoryAbi = parseAbi([
  'function cpuCount() view returns (uint256)',
  'function cpuAt(uint256) view returns (address)',
  'function deployFee() view returns (uint256)',
  'function isSealed() view returns (bool)',
]);

const cpuAbi = parseAbi([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function TAPEOUT_FEE() view returns (uint256)',
  'function transistors() view returns (address)',
  'function nextId() view returns (uint256)',
]);

const transistorsAbi = parseAbi([
  'function mintPrice() view returns (uint256)',
  'function maxSupply() view returns (uint256)',
]);

const beaconAbi = parseAbi(['function implementation() view returns (address)']);

async function main() {
  const [block, cpuCount, deployFee, isSealed, impl] = await Promise.all([
    pub.getBlockNumber(),
    pub.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'cpuCount' }),
    pub.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'deployFee' }),
    pub.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'isSealed' }),
    pub.readContract({ address: BEACON, abi: beaconAbi, functionName: 'implementation' }),
  ]);

  console.log(`X Layer Block    : ${block}`);
  console.log(`TapeOut Factory  : ${FACTORY} (isSealed=${isSealed}, cpuCount=${cpuCount})`);
  console.log(`createCPU Fee    : ${formatEther(deployFee)} BEM`);
  console.log(`Beacon Impl      : ${impl}\n`);

  // Check Sirocco processor + last 12 processors on the factory for mintPrice == 0
  const candidates = [
    '0xF85aC9B76E5053Ec092935FA3EADA6eB09b46578', // Sirocco
    '0x69f663931209096037474d7c20402232e5c762ca', // CPU #265 TAPELIQUID
  ];
  const countNum = Number(cpuCount);
  for (let i = Math.max(0, countNum - 10); i < countNum; i++) {
    const addr = await pub.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'cpuAt', args: [BigInt(i)] });
    if (!candidates.includes(addr)) candidates.push(addr);
  }

  console.log('Checking processors for TAPEOUT_FEE & transistor mintPrice:');
  for (const cpu of candidates) {
    try {
      const [name, sym, fee, trans, nextId] = await Promise.all([
        pub.readContract({ address: cpu, abi: cpuAbi, functionName: 'name' }),
        pub.readContract({ address: cpu, abi: cpuAbi, functionName: 'symbol' }),
        pub.readContract({ address: cpu, abi: cpuAbi, functionName: 'TAPEOUT_FEE' }),
        pub.readContract({ address: cpu, abi: cpuAbi, functionName: 'transistors' }),
        pub.readContract({ address: cpu, abi: cpuAbi, functionName: 'nextId' }),
      ]);
      let mintPrice = 'unknown';
      try {
        const mp = await pub.readContract({ address: trans, abi: transistorsAbi, functionName: 'mintPrice' });
        mintPrice = mp === 0n ? 'FREE (0)' : `${formatEther(mp)} OKB`;
      } catch (_) {}
      console.log(`  ${cpu} | ${name} (${sym}) | nextId=${nextId} | tapeout=${formatEther(fee)} OKB | transistors=${trans} | mintPrice=${mintPrice}`);
    } catch (err) {
      console.log(`  ${cpu} | error: ${err.shortMessage || err.message}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
