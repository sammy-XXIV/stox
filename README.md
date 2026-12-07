# Stox

**Verified tokenized stock (xStocks) trading track records on X Layer, enforced by a TapeOut TAP-02 NAND/LATCH circuit.**

Built for **X Layer TapeOut Accelerate** (Chain ID `196`).

## Live on X Layer Mainnet (Chain ID 196)

| Component | Address / Value |
|---|---|
| **TapeOut Processor** | [`0x776D3B3dF2567cA631f3c48b22442B5d608775F0`](https://www.oklink.com/xlayer/address/0x776D3B3dF2567cA631f3c48b22442B5d608775F0) |
| **Circuit ID** | **`3`** (`nIn=13`, `nOut=3`, `nState=1`, `87` gates, `606` bytes) |
| **TrackBadgeRegistry** | [`0xccceb47ab0be4493e70d67992a974a654fce82ac`](https://www.oklink.com/xlayer/address/0xccceb47ab0be4493e70d67992a974a654fce82ac) |
| **Tape-Out Tx** | [`0xa4f86b3f…fb1413`](https://www.oklink.com/xlayer/tx/0xa4f86b3f40a5d4a72ceda812b138f21a3ac0e02879d558b7c26bbad4e7fb1413) (block `77,887,591`) |
| **Registry Deploy Tx** | [`0xcc7e0bd0…528360`](https://www.oklink.com/xlayer/tx/0xcc7e0bd027290eb45764f2618bb2ce39b19de6d219ef89ca21ff3f2565528360) |
| **Netlist `keccak256`** | `0xa16d3d1a8a2ca77e3f8d8d45e1033c4af46786502e6ef5950e53c5a3802a7a1a` |

---

## Problem & Solution

Followers on X/Telegram cannot tell real trading results from edited screenshots. Stox gives trading creators a verifiable, uneditable track record for tokenized stocks (`wNVDAx`, `wSPYx`, `wQQQx`, `wGOOGLx`) on **X Layer**:

1. **Pre-commit one wallet:** A creator declares a wallet and `startBlock` before trading starts.
2. **Reproducible off-chain indexer:** Reads public ERC-20 `Transfer` logs from X Layer (`https://rpc.xlayer.tech`, chunked in ≤100-block windows) and marks equity, max drawdown, trade count, and active days into deterministic 4-bit buckets and a canonical `snapshotHash`.
3. **TapeOut TAP-02 NAND/LATCH circuit:** Evaluates public tier thresholds (`None`, `Bronze`, `Silver`, `Gold`) and holds a **1-bit sticky `revoked` LATCH**. Once a rule breach fires, the badge is revoked immediately and permanently—no subsequent beat can clear the latch.
4. **Shareable profile & one-click re-verification:** Anyone can open a creator's profile page and re-run the exact 606-byte TAP-02 netlist (locally and/or via `processor.step()` on X Layer RPC) to confirm the badge is real.

---

## Honest Scope: What the Circuit Does (and Does Not) Do

- **The circuit does:** Deterministic threshold evaluation and permanent sticky revocation on small bucketed integers (`13` input bits, `1` state bit, `3` output bits).
- **The circuit does NOT:** Read blockchain state, parse ERC-20 logs, or perform floating-point PnL/drawdown math.
- **Off-chain indexer:** Computes metrics from public chain data and produces a deterministic `snapshotHash` anyone can reproduce locally with `node indexer/src/cli.mjs`.

---

## TAP-02 Circuit Specification (`circuits/build/trackbadge-badge.json`)

| Property | Value |
|---|---|
| Standard | TAP-02 (`0x00` NAND, `0x01` LATCH, LSB-first bit packing) |
| Inputs (`nIn`) | `13` bits (2 bytes): `drawdown[0..3]`, `trades[4..7]`, `days[8..11]`, `breach[12]` |
| State (`nState`) | `1` bit (1 byte): sticky `revoked` LATCH (`next = prev OR breach`) |
| Outputs (`nOut`) | `3` bits (1 byte): `tier[0..1]` (`0=None, 1=Bronze, 2=Silver, 3=Gold`), `revoked[2]` |
| Gate Count | **87 gates** (86 NAND + 1 LATCH) |
| Netlist Size | **606 bytes** |
| Estimated `step()` Gas | **~251,550 gas** (well below X Layer tx gas limits) |
| Exhaustive Verification | **16,384 / 16,384** `(state, input)` pairs verified in both Node.js and clean-room Python |

### Public Tier Thresholds (when not revoked)

| Tier | Active Days (10d/bucket) | Trades (10/bucket) | Max Drawdown (5%/bucket) |
|---|---|---|---|
| **Gold (`3`)** | ≥ 90 days (`bucket >= 9`) | ≥ 100 trades (`bucket >= 10`) | < 10% (`bucket <= 1`) |
| **Silver (`2`)** | ≥ 60 days (`bucket >= 6`) | ≥ 50 trades (`bucket >= 5`) | < 15% (`bucket <= 2`) |
| **Bronze (`1`)** | ≥ 30 days (`bucket >= 3`) | ≥ 20 trades (`bucket >= 2`) | < 25% (`bucket <= 4`) |
| **Revoked** | Sticky once `breach == 1` (e.g. ≥ 35% hard drawdown breach) | — | — |

> Because the circuit has `nState = 1`, TapeOut requires calling `processor.step(circuitId, state, inputs)` (`eval()` reverts with `has latch: use step`).

---

## Verified X Layer Mainnet Addresses (Chain ID 196)

Verified live against `https://rpc.xlayer.tech` at block `77,737,167`:

- **TapeOut Factory (UUPS Proxy):** `0x1f09DAeFA827f02CBb40967cc91b259763760761` (`isSealed() == false`, 489 CPUs)
- **TapeOut Circuit Beacon:** `0xf70d1ed4f62CF3780157B0b421b7E2F45bD0991C`
- **xStock Tokens (ERC-20):**
  - `wNVDAx`: `0xa8ddb5Cd96b5222AFe198316E9A57CAA642850D5` (Chainlink feed `0x761FE3B4C1043862bB0c53F5fAAe19F159F6b303`)
  - `wSPYx`: `0xE7E553Cd128F0011777323A0b44a7b96EA1CB540` (Chainlink feed `0xFf1Ad069D1500970e5f0e5375b011C24EA819950`)
  - `wQQQx`: `0x4C1AE29c159838fC1b224636E28E086EB69101f7` (Chainlink feed `0x70149e006a03dF3739B8C37E4d80145Dea4c09F6`)
  - `wGOOGLx`: `0xf8c5308F80E459bb53d9EbE689854d9cBb2Caa6f` (Chainlink feed `0x64B67C4C176E78064E0470a062C83c17AE0FA779`)
- **DeWEB Infrastructure:** Opener `0x536adD8F30f03b69f6fbF29d425A816A0dC50106`, SiteRegistry `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6`, DomainBinding `0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9`

---

## Quick Start & Reproducibility

Requires **Node.js ≥ 20** and **Python 3** (zero external npm packages needed).

```bash
# 1. Build the TAP-02 circuit, sync frontend data, and package DeWEB bundle
npm run build

# 2. Run ALL tests (16,384-state JS + Python circuit tests + indexer determinism + live X Layer RPC)
npm test

# 3. Reproduce the exact snapshotHashes for all 4 demo creator profiles
npm run index:demo

# 4. Read live Chainlink xStock prices from X Layer mainnet
node indexer/src/cli.mjs --prices

# 5. Scan a real X Layer wallet's xStock Transfer logs (100-block chunks)
node indexer/src/cli.mjs --wallet 0xYourWallet --start-block 77737000

# 6. Serve the static frontend locally
python3 -m http.server 8080 --directory app
```

---

## TapeOut Ecosystem Tools Used (Claimed Honestly)

- **TapeOut TAP-02 Circuit & Processor on X Layer:** Core badge tier & sticky-revocation state machine (87 gates, 1 LATCH).
- **DeWEB / TapeKit Packaging:** Self-contained static bundle (`dist/index.html`) packaged into ≤24,000-byte chunks with SHA-256 manifest (`dist/deweb-manifest.json`), ready for `SiteRegistry` upload.
- **Not claimed:** FabX, TapeCode, TapeSend (not used).

---

## Known Limitations & Risks

1. **Multi-wallet gaming:** A trader can operate multiple wallets and only promote the best-performing one. Stox proves only what the declared wallet did from `startBlock` onward.
2. **Historical price source for xStocks:** Chainlink equity feeds on X Layer are verified live for spot prices, but public RPC nodes prune historical state and equity feeds rest outside US market hours. Demo creator profiles are explicitly labeled `SIMULATED_DEMO` with deterministic reproducible fixtures.
3. **Unaudited / unsealed TapeOut contracts:** Verified live on X Layer that factory `0x1f09…0761` has `isSealed() == false` and TapeOut contracts are test-phase / unaudited.
4. **Regulatory considerations:** Publishing verified trading performance claims may trigger financial-promotion regulations in some jurisdictions.
5. **Moat:** The TAP-02 netlist is public; long-term defensibility comes from creator distribution and follower trust, not secret circuit logic.

## License

MIT
