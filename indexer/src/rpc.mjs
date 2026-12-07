/**
 * Zero-dependency X Layer JSON-RPC client.
 * Handles 100-block chunked eth_getLogs and Chainlink latestRoundData() calls.
 */

import { XLAYER, TRANSFER_TOPIC } from './config.mjs';

export async function rpcCall(method, params = [], rpcUrl = XLAYER.rpcUrl) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
  });
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  if (json.error) {
    throw new Error(`RPC error ${json.error.code}: ${json.error.message}`);
  }
  return json.result;
}

export async function getBlockNumber(rpcUrl = XLAYER.rpcUrl) {
  const hex = await rpcCall('eth_blockNumber', [], rpcUrl);
  return parseInt(hex, 16);
}

/** Read Chainlink latestRoundData() (selector 0xfeaf968c) for all 4 xStock feeds. */
export async function getChainlinkPrices(rpcUrl = XLAYER.rpcUrl) {
  const prices = {};
  const entries = Object.entries(XLAYER.xstocks);
  const results = await Promise.all(
    entries.map(async ([sym, meta]) => {
      const raw = await rpcCall(
        'eth_call',
        [{ to: meta.chainlinkFeed, data: '0xfeaf968c' }, 'latest'],
        rpcUrl
      );
      if (!raw || raw.length < 2 + 64 * 5) {
        throw new Error(`Unexpected Chainlink response for ${sym}`);
      }
      const answer = Number(BigInt('0x' + raw.slice(2 + 64, 2 + 128))) / 1e8;
      const updatedAt = Number(BigInt('0x' + raw.slice(2 + 192, 2 + 256)));
      return [sym, { priceUsd: Number(answer.toFixed(4)), updatedAt, feed: meta.chainlinkFeed }];
    })
  );
  for (const [sym, data] of results) prices[sym] = data;
  return prices;
}

function padAddressTopic(addr) {
  return '0x' + addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

/**
 * Fetch ERC-20 Transfer logs involving `wallet` across all verified xStock contracts,
 * chunking by <=100 blocks to respect https://rpc.xlayer.tech limits.
 */
export async function getWalletXStockTransfers(
  wallet,
  fromBlock,
  toBlock,
  { rpcUrl = XLAYER.rpcUrl, maxRange = XLAYER.maxLogBlockRange } = {}
) {
  const addrTopic = padAddressTopic(wallet);
  const tokenByAddr = new Map(
    Object.values(XLAYER.xstocks).map((t) => [t.address.toLowerCase(), t])
  );
  const addresses = [...tokenByAddr.keys()];

  const logs = [];
  for (let start = fromBlock; start <= toBlock; start += maxRange) {
    const end = Math.min(toBlock, start + maxRange - 1);
    const fromHex = '0x' + start.toString(16);
    const toHex = '0x' + end.toString(16);

    const [outgoing, incoming] = await Promise.all([
      rpcCall('eth_getLogs', [{ fromBlock: fromHex, toBlock: toHex, address: addresses, topics: [TRANSFER_TOPIC, addrTopic] }], rpcUrl),
      rpcCall('eth_getLogs', [{ fromBlock: fromHex, toBlock: toHex, address: addresses, topics: [TRANSFER_TOPIC, null, addrTopic] }], rpcUrl),
    ]);

    for (const log of [...outgoing, ...incoming]) {
      const meta = tokenByAddr.get(log.address.toLowerCase());
      if (!meta) continue;
      const from = '0x' + log.topics[1].slice(26);
      const to = '0x' + log.topics[2].slice(26);
      const rawValue = BigInt(log.data);
      const qty = Number(rawValue) / 10 ** meta.decimals;
      logs.push({
        blockNumber: parseInt(log.blockNumber, 16),
        txHash: log.transactionHash,
        logIndex: parseInt(log.logIndex, 16),
        symbol: meta.symbol,
        token: meta.address,
        from,
        to,
        side: to.toLowerCase() === wallet.toLowerCase() ? 'BUY' : 'SELL',
        qty: Number(qty.toFixed(6)),
      });
    }
  }

  // Deduplicate self-transfers and sort deterministically
  const seen = new Set();
  return logs
    .filter((l) => {
      const key = `${l.txHash}:${l.logIndex}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
}
