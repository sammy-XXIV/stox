# Stox

**Verified tokenized stock (xStocks) trading track records on X Layer, enforced by a TapeOut TAP-02 NAND/LATCH circuit.**

- **Live App:** https://sammy-xxiv.github.io/stox/
- **Repository:** https://github.com/sammy-XXIV/stox
- **Hackathon:** X Layer TapeOut Accelerate (Chain ID `196`)

---

## Live on X Layer Mainnet — Verifiable On-Chain Proofs

Every contract, circuit byte, and transaction below is live on **X Layer Mainnet (`chainId = 196`, `https://rpc.xlayer.tech`)**:

| Component | Address / Value | Proof / Explorer |
|---|---|---|
| **TapeOut Processor** | `0x776D3B3dF2567cA631f3c48b22442B5d608775F0` | [OKLink](https://www.oklink.com/xlayer/address/0x776D3B3dF2567cA631f3c48b22442B5d608775F0) |
| **Circuit ID** | **`3`** (`nIn=13`, `nOut=3`, `nState=1`, `87` gates, `606` bytes) | Block `77,887,591` |
| **TrackBadgeRegistry** | `0xccceb47ab0be4493e70d67992a974a654fce82ac` | [OKLink](https://www.oklink.com/xlayer/address/0xccceb47ab0be4493e70d67992a974a654fce82ac) |
| **TapeOut Circuit Beacon** | `0xf70d1ed4f62CF3780157B0b421b7E2F45bD0991C` | Pinned impl `0x977f217887E085D298Cb3819cDAD5A0ee35F29B2` |
| **Netlist `keccak256`** | `0xa16d3d1a8a2ca77e3f8d8d45e1033c4af46786502e6ef5950e53c5a3802a7a1a` | Byte-exact match on-chain (`netlist(3)`) |
| **Netlist `sha256`** | `0x4ce2c648c048839a5950b5a528601781b713826a5387a289b82524b6f0409166` | Matches `circuits/build/trackbadge-badge.json` |

### Mainnet Transaction Trail (X Layer 196)

| Step | Tx Hash |
|---|---|
| 1. Swap OKB → BEM (Uniswap v3 WOKB/BEM 1%) | [`0x40be17e2…6e011db`](https://www.oklink.com/xlayer/tx/0x40be17e26108c334a12b7fd7a5df8ebed149803270e341f6a7861069d6e011db) |
| 2. Approve BEM for Transistors | [`0xada7849e…f1ebfe0`](https://www.oklink.com/xlayer/tx/0xada7849e74832d43da3e1f3b77771e41627723c210d60a94581d7840df1ebfe0) |
| 3. Mint 86 NAND Transistors | [`0xa53ca0fd…9180e6`](https://www.oklink.com/xlayer/tx/0xa53ca0fd391531c69b14176f1ed1ceeb33a34fecb11643e8b4ddb203409180e6) |
| 4. Mint 1 LATCH Transistor | [`0xacbdcda2…f77fa08`](https://www.oklink.com/xlayer/tx/0xacbdcda24dafc96a554f98c362dc7338d82837b960b8b60e07ef13554f77fa08) |
| 5. **`tapeout()` Circuit #3** | [`0xa4f86b3f…fb1413`](https://www.oklink.com/xlayer/tx/0xa4f86b3f40a5d4a72ceda812b138f21a3ac0e02879d558b7c26bbad4e7fb1413) |
| 6. **Deploy `TrackBadgeRegistry`** | [`0xcc7e0bd0…528360`](https://www.oklink.com/xlayer/tx/0xcc7e0bd027290eb45764f2618bb2ce39b19de6d219ef89ca21ff3f2565528360) |

### Verify Circuit #3 Live via `curl` (Read-Only, $0)

Anyone can verify `circuitInfo(3)` directly against X Layer mainnet right now:

```bash
curl -s -X POST https://rpc.xlayer.tech -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_call","params":[{"to":"0x776D3B3dF2567cA631f3c48b22442B5d608775F0","data":"0x084d60f10000000000000000000000000000000000000000000000000000000000000003"},"latest"],"id":1}'
# Returns: nIn=13 (0x0d), nOut=3 (0x03), nState=1 (0x01), gateCount=87 (0x57)
```

Live `step(3, state, inputs)` transitions verified directly on X Layer mainnet:

| Scenario | Input State | Packed Inputs | On-Chain `newState` | On-Chain `outputs` | Decoded Result |
|---|---|---|---|---|---|
| **Gold metrics** (`dd=1, tr=10, dy=9, br=0`) | `0x00` | `0xa109` | `0x00` | `0x03` | **Gold (`tier=3, revoked=0`)** |
| **Rule breach** (`dd=1, tr=10, dy=9, br=1`) | `0x00` | `0xa119` | `0x01` | `0x04` | **Revoked (`tier=0, revoked=1`)** |
| **Post-breach recovery** (`dd=1, tr=10, dy=9, br=0`) | `0x01` | `0xa109` | `0x01` | `0x04` | **Permanently Revoked (`latch=1`)** |

---

## Problem, Solution & Architecture

Followers cannot tell real xStock trading results from edited screenshots, and honest trading creators cannot prove risk discipline without giving up custody. **Stox** solves this with a clean separation between off-chain math and on-chain gate enforcement:

```
  1. Creator Wallet (X Layer 196)
        │  register(wallet, startBlock)
        ▼
  2. Open-Source Indexer (indexer/src/cli.mjs)
        │  Reads xStock Transfer logs (100-block chunks) + Chainlink equity feeds
        │  Computes equity curve, max DD, trades, active days -> 4-bit buckets + snapshotHash
        ▼
  3. TrackBadgeRegistry (0xccceb47a...82ac)
        │  submitSnapshot(...) -> pins beacon impl & netlist hash
        │  calls processor.step(3, state, packedInputs)
        ▼
  4. TapeOut Processor (0x776D3B3d...75F0, Circuit #3)
        │  86 NAND + 1 sticky LATCH (606 B TAP-02 netlist)
        │  Returns (newState, tier[2 bits] + revoked[1 bit])
        ▼
  5. Shareable Profile Page (https://sammy-xxiv.github.io/stox/)
           Re-runs TAP-02 verification locally AND via live X Layer RPC eth_call
```

### Honest Scope: What the Circuit Does (and Does Not) Do
- **The circuit does:** Deterministic threshold evaluation and permanent sticky revocation on small bucketed integers (`13` input bits, `1` state bit, `3` output bits).
- **The circuit does NOT:** Read blockchain state, parse ERC-20 logs, or do floating-point PnL/drawdown math.
- **Off-chain indexer:** Computes metrics from public chain data and outputs a canonical `snapshotHash` anyone can reproduce locally.

---

## TAP-02 Circuit Specification (`circuits/build/trackbadge-badge.json`)

| Property | Value |
|---|---|
| Standard | TAP-02 (`0x00` NAND, `0x01` LATCH, LSB-first bit packing) |
| Inputs (`nIn`) | `13` bits (2 bytes): `drawdown[0..3]`, `trades[4..7]`, `days[8..11]`, `breach[12]` |
| State (`nState`) | `1` bit (1 byte): sticky `revoked` LATCH (`next = prev OR breach`) |
| Outputs (`nOut`) | `3` bits (1 byte): `tier[0..1]` (`0=None, 1=Bronze, 2=Silver, 3=Gold`), `revoked[2]` |
| Gate Count | **87 gates** (86 NAND + 1 LATCH), **606 bytes** |
| Exhaustive Proofs | **16,384 / 16,384** `(state, input)` pairs verified in both Node.js (`circuits/test/circuit.test.mjs`) and clean-room Python (`circuits/test/verify_tap02.py`) |

### Public Tier Thresholds (when not revoked)

| Tier | Active Days (10d/bucket) | Trades (10/bucket) | Max Drawdown (5%/bucket) |
|---|---|---|---|
| **Gold (`3`)** | ≥ 90 days (`bucket >= 9`) | ≥ 100 trades (`bucket >= 10`) | < 10% (`bucket <= 1`) |
| **Silver (`2`)** | ≥ 60 days (`bucket >= 6`) | ≥ 50 trades (`bucket >= 5`) | < 15% (`bucket <= 2`) |
| **Bronze (`1`)** | ≥ 30 days (`bucket >= 3`) | ≥ 20 trades (`bucket >= 2`) | < 25% (`bucket <= 4`) |
| **Revoked** | Sticky once `breach == 1` (e.g. ≥ 35% hard drawdown breach) | — | — |

---

## Reproducible Indexer & Demo Snapshot Proofs

Run `npm run index:demo` to independently reproduce every `snapshotHash` below byte for byte:

| Profile (`SIMULATED_DEMO`) | Return | Max DD | Trades / Days | Final Badge | Latch | Canonical `snapshotHash` (SHA-256) |
|---|---|---|---|---|---|---|
| **Elena Vance** (`elena`) | `+15.61%` | `-7.89%` | `118` / `105d` | **Gold** | `0x00` | `0xa4c4ce386ff038b0b9ad2b6e1b479148a6b491cd29738b95a62baca52a1bce5f` |
| **Marcus Chen** (`marcus`) | `+9.76%` | `-11.44%` | `72` / `68d` | **Silver** | `0x00` | `0x8df0691b3a8006d0e405832c618570935244a0dbf2d11644884dc4e29c708546` |
| **Soren Lindqvist** (`soren`) | `-7.17%` | `-16.89%` | `38` / `36d` | **Bronze** | `0x00` | `0x57915934414c4e42c101d13613751f9b7c119be7512cd1355987b5976789c580` |
| **Kyle Mercer** (`kyle`) | `-15.37%` | `-35.91%` | `96` / `92d` | **Revoked** | `0x01` | `0xf8f77227e653642352602cb36dedc6bf83b4d86d88726cd53a09ed5f4b88d341` |

### Verified X Layer xStocks & Chainlink Feeds
- `wNVDAx`: `0xa8ddb5Cd96b5222AFe198316E9A57CAA642850D5` (Feed `0x761FE3B4C1043862bB0c53F5fAAe19F159F6b303`)
- `wSPYx`: `0xE7E553Cd128F0011777323A0b44a7b96EA1CB540` (Feed `0xFf1Ad069D1500970e5f0e5375b011C24EA819950`)
- `wQQQx`: `0x4C1AE29c159838fC1b224636E28E086EB69101f7` (Feed `0x70149e006a03dF3739B8C37E4d80145Dea4c09F6`)
- `wGOOGLx`: `0xf8c5308F80E459bb53d9EbE689854d9cBb2Caa6f` (Feed `0x64B67C4C176E78064E0470a062C83c17AE0FA779`)

---

## Quick Start (Reproduce Everything Locally)

Requires **Node.js ≥ 20** and **Python 3** (zero npm dependencies for circuits, indexer, and frontend).

```bash
# 1. Run ALL tests (16,384-state JS + Python circuit tests + indexer determinism + live X Layer RPC)
npm test

# 2. Reproduce all 4 demo creator snapshotHashes
npm run index:demo

# 3. Read live Chainlink xStock prices from X Layer mainnet
node indexer/src/cli.mjs --prices

# 4. Scan a live X Layer wallet's xStock Transfer logs (respects 100-block RPC limit)
node indexer/src/cli.mjs --wallet 0xYourWallet --start-block 77887000

# 5. Preview the static frontend locally
python3 -m http.server 8080 --directory app
```

---

## Target Users & Business Model

- **Target Users:** Trading creators on X/Telegram who need verifiable credibility without giving up custody, and followers who cannot tell real results from fake screenshots.
- **Revenue:** Creator subscriptions for verified badge tiers and shareable profile pages, plus embed fees for creators embedding verified stats. Later: a verified-signal marketplace.

---

## TapeOut Ecosystem Tools Used (Claimed Honestly)

- **TapeOut TAP-02 Circuit & Processor on X Layer:** Core badge-tier and sticky-revocation state machine taped out live at `0x776D3B3dF2567cA631f3c48b22442B5d608775F0`, Circuit ID **`3`**, invoked via `step()` by `TrackBadgeRegistry` (`0xccceb47ab0be4493e70d67992a974a654fce82ac`).
- **Not claimed:** FabX, TapeCode, TapeSend, DeWEB (static frontend is hosted on GitHub Pages; a DeWEB chunk packager is included in `scripts/deweb-package.mjs` for optional future upload).

---

## Known Limitations & Risks

1. **Multi-wallet survivorship bias:** A trader can run multiple wallets and only promote the best-performing one. Stox proves only what the declared wallet did from `startBlock` onward.
2. **Historical xStock pricing:** Chainlink equity feeds on X Layer are verified live for spot prices, but public RPCs prune historical state and equity feeds rest outside US market hours. Demo profiles are explicitly labeled `SIMULATED_DEMO` with deterministic reproducible fixtures.
3. **Unaudited & unsealed TapeOut factory:** Verified live on X Layer that factory `0x1f09DAeFA827f02CBb40967cc91b259763760761` has `isSealed() == false` and TapeOut contracts are test-phase and unaudited. `TrackBadgeRegistry` mitigates upgrades by pinning `beacon.implementation()` and `keccak256(netlist)` and failing closed if either changes.
4. **Regulatory considerations:** Publishing performance claims may attract financial-promotion scrutiny in some jurisdictions.
5. **Moat:** The TAP-02 netlist is public; long-term defensibility is creator distribution and follower trust, not secret circuit logic.

## License

MIT
