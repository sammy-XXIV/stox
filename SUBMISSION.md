# Stox — X Layer TapeOut Accelerate Submission

- **Project Name:** Stox
- **Network:** X Layer Mainnet (Chain ID `196`)
- **Processor Contract Address:** `0x776D3B3dF2567cA631f3c48b22442B5d608775F0`
- **Circuit ID:** `3`
- **TrackBadgeRegistry Contract:** `0xccceb47ab0be4493e70d67992a974a654fce82ac`
- **Tape-Out Tx:** [`0xa4f86b3f40a5d4a72ceda812b138f21a3ac0e02879d558b7c26bbad4e7fb1413`](https://www.oklink.com/xlayer/tx/0xa4f86b3f40a5d4a72ceda812b138f21a3ac0e02879d558b7c26bbad4e7fb1413) (block `77,887,591`)
- **Registry Deploy Tx:** [`0xcc7e0bd027290eb45764f2618bb2ce39b19de6d219ef89ca21ff3f2565528360`](https://www.oklink.com/xlayer/tx/0xcc7e0bd027290eb45764f2618bb2ce39b19de6d219ef89ca21ff3f2565528360)
- **Compiled Netlist:** `87` gates (`86` NAND + `1` LATCH), `606` bytes, `keccak256 = 0xa16d3d1a8a2ca77e3f8d8d45e1033c4af46786502e6ef5950e53c5a3802a7a1a`, `sha256 = 0x4ce2c648c048839a5950b5a528601781b713826a5387a289b82524b6f0409166`
- **Access Link:** `https://sammy-xxiv.github.io/stox/`
- **Demo Video (≤ 3 min):** `[ADD VIDEO LINK — script in DEMO_SCRIPT.md]`

## Plain Explanation of TapeOut Ecosystem Tools Used

1. **TapeOut TAP-02 Circuit & Processor (X Layer):** Stox compiles its badge-tier and permanent-revocation rules into an **87-gate TAP-02 binary netlist** (`nIn=13`, `nOut=3`, `nState=1`) taped out live on X Layer mainnet at processor `0x776D3B3dF2567cA631f3c48b22442B5d608775F0`, **Circuit ID `3`**. Because the circuit holds a sticky `revoked` LATCH, `TrackBadgeRegistry` (`0xccceb47ab0be4493e70d67992a974a654fce82ac`) calls `processor.step(3, state, inputs)` and pins both the TapeOut beacon implementation (`0xf70d1ed4f62CF3780157B0b421b7E2F45bD0991C`) and the exact netlist `keccak256`. All 16,384 `(state, input)` pairs are exhaustively verified in JS and Python, and live on-chain `step()` calls confirm Gold (`0x00/0x03`), Breach (`0x01/0x04`), and sticky Post-Breach revocation (`0x01/0x04`).
2. **Browser TAP-02 Verifier & Live RPC Check:** Every creator profile page re-runs the exact 606-byte netlist locally and supports one-click live `eth_call step()` verification against X Layer RPC.
