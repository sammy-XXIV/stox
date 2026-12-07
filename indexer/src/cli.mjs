#!/usr/bin/env node
/**
 * TrackBadge Open-Source Reproducible Indexer CLI
 *
 * Usage:
 *   node indexer/src/cli.mjs --demo all
 *   node indexer/src/cli.mjs --demo elena
 *   node indexer/src/cli.mjs --prices
 *   node indexer/src/cli.mjs --wallet 0x... --start-block 77737000 [--end-block 77737167]
 */

import { getDemoProfiles } from './demo-data.mjs';
import { getBlockNumber, getChainlinkPrices, getWalletXStockTransfers } from './rpc.mjs';
import { computeTrackRecord } from './metrics.mjs';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[k] = true;
      } else {
        args[k] = next;
        i++;
      }
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.prices) {
    const [block, prices] = await Promise.all([getBlockNumber(), getChainlinkPrices()]);
    console.log(JSON.stringify({ chainId: 196, block, prices }, null, 2));
    return;
  }

  if (args.demo) {
    const profiles = getDemoProfiles();
    const selected =
      args.demo === 'all' || args.demo === true
        ? profiles
        : profiles.filter((p) => p.id === args.demo || p.wallet.toLowerCase() === String(args.demo).toLowerCase());

    if (selected.length === 0) {
      console.error(`Unknown demo profile: ${args.demo}. Available: ${profiles.map((p) => p.id).join(', ')}`);
      process.exit(1);
    }

    if (args.json) {
      console.log(JSON.stringify(selected, null, 2));
      return;
    }

    for (const p of selected) {
      console.log(`\n=== ${p.displayName} (${p.handle}) [${p.dataMode}] ===`);
      console.log(`  Wallet      : ${p.wallet}`);
      console.log(`  Blocks      : ${p.startBlock} -> ${p.endBlock}`);
      console.log(`  Metrics     : return=${p.totalReturnPct}% | maxDD=${p.maxDrawdownPct}% | trades=${p.tradeCount} | activeDays=${p.activeDays}`);
      console.log(`  Buckets     : dd=${p.buckets.drawdown} | tr=${p.buckets.trades} | dy=${p.buckets.days} | breach=${p.buckets.breach}`);
      console.log(`  Badge       : ${p.tierName} (tier=${p.finalTier}, revoked=${p.finalRevoked}, state=${p.finalStateHex})`);
      console.log(`  SnapshotHash: ${p.snapshotHash}`);
      for (const b of p.beats) {
        console.log(
          `    Beat ${b.beat} (${b.date}): state ${b.prevStateHex} + in ${b.inputsHex} -> state ${b.newStateHex}, out ${b.outputsHex} [${b.tierName}]`
        );
      }
    }
    return;
  }

  if (args.wallet) {
    const wallet = args.wallet;
    const latest = await getBlockNumber();
    const startBlock = Number(args['start-block'] ?? latest - 200);
    const endBlock = Number(args['end-block'] ?? latest);

    console.error(`Scanning X Layer blocks ${startBlock}..${endBlock} for ${wallet} (100-block chunks)...`);
    const [prices, transfers] = await Promise.all([
      getChainlinkPrices(),
      getWalletXStockTransfers(wallet, startBlock, endBlock),
    ]);

    const today = new Date().toISOString().slice(0, 10);
    const spotPrices = Object.fromEntries(
      Object.entries(prices).map(([sym, p]) => [sym, p.priceUsd])
    );
    const trades = transfers.map((t) => ({
      date: today,
      symbol: t.symbol,
      side: t.side,
      qty: t.qty,
      priceUsd: spotPrices[t.symbol] || 0,
    }));

    const record = computeTrackRecord({
      wallet,
      startBlock,
      endBlock,
      startingCashUsd: 10000,
      trades,
      dailyMarks: [{ date: today, prices: spotPrices }],
      dataMode: 'ONCHAIN_LIVE',
    });

    console.log(JSON.stringify({ liveSpotPrices: prices, transfersFound: transfers.length, record }, null, 2));
    return;
  }

  console.log('TrackBadge Indexer CLI');
  console.log('  --demo all | <id>                 Run deterministic demo profiles');
  console.log('  --prices                          Read live Chainlink xStock prices on X Layer');
  console.log('  --wallet <0x..> --start-block <N> Scan live X Layer xStock Transfer logs');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
