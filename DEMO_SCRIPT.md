# Stox — Demo Video Script (≤ 3 Minutes)

Target runtime: **2:40** (leaves comfortable buffer under the 3:00 cap).

---

### [0:00 – 0:25] The Problem
- **Visual:** Split screen — blurry "up 400%" trading screenshot vs. Stox homepage (`#/`).
- **Voiceover:**
  > "Anyone can photoshop a trading screenshot. Followers have no way to tell which trading creators actually manage risk on tokenized stocks like NVIDIA or S&P 500 xStocks—and honest creators have no way to prove their record without giving up custody. That's why we built **Stox** on X Layer and TapeOut."

### [0:25 – 1:15] Core Demo — Verified Profiles & Sticky Revocation
- **Visual:** Click **Elena Vance (Gold)** on the directory → show SVG equity curve, 4-bit buckets (`dd=1, tr=11, dy=10`), and click **"Re-run TAP-02 Circuit Verification"** (green `VERIFIED` output across all 4 beats).
- **Voiceover:**
  > "A creator links one X Layer wallet before trading begins. Our open-source indexer reads xStock `Transfer` logs in 100-block chunks, computes max drawdown, trade count, and active days, and produces a deterministic `snapshotHash` anyone can reproduce.
  > Here is Elena's Gold profile—clicking **Re-run Verification** executes the exact 606-byte TAP-02 netlist beat-by-beat and confirms her Gold tier."
- **Visual:** Switch to **Kyle Mercer (Revoked)** → show Beat 1 (Bronze) → Beat 2 (Silver) → Beat 3 (-35.9% breach, Latch flips `0x00 → 0x01`) → Beat 4 (still Revoked).
- **Voiceover:**
  > "And here's why TapeOut matters: Kyle hit a hard drawdown breach on Beat 3. The circuit's 1-bit sticky **LATCH** flipped to `0x01` and revoked his badge permanently—even if his metrics recover later."

### [1:15 – 1:55] How TapeOut Is Used (Interactive Circuit Stepper)
- **Visual:** Open `#/circuit` (Interactive TAP-02 Playground). Set Gold metrics → click **Step Beat** (Gold) → click **Fire Breach Beat** (Revoked, `0x01`) → reset breach toggle to `0` and click **Step Beat** again (stays Revoked!). Show terminal running `npm test` (`16,384 / 16,384 states matched`).
- **Voiceover:**
  > "We're honest about scope: the TapeOut circuit doesn't read chains or do heavy math. It's an **87-gate TAP-02 netlist** (86 NAND gates and 1 LATCH, ~251k gas per `step()` call) that enforces public thresholds and permanent revocation on bucketed integers. We verified all 16,384 possible state-and-input combinations exhaustively in both JavaScript and Python. The static frontend is also packaged into ≤24 KB chunks ready for X Layer DeWEB."

### [1:55 – 2:25] Target Users, Business Model & Honest Risks
- **Visual:** Scroll to Directory / Risks section on homepage.
- **Voiceover:**
  > "Our users are trading creators who need verifiable credibility, and followers who want proof instead of screenshots.
  > Revenue starts with creator subscriptions for badge tiers and shareable profile pages, plus embed fees for verified stats—expanding later into a verified-signal marketplace.
  > We also state limitations clearly: a trader could run multiple wallets and only badge the winner; our demo profiles use clearly labeled simulated historical prices since public RPCs prune old state; and TapeOut's factory is currently unaudited and unsealed."

### [2:25 – 2:40] Wrap-Up
- **Visual:** Final card with repo link, X Layer Chain ID 196, processor address + circuit ID (once deployed).
- **Voiceover:**
  > "Stox: uneditable xStock track records enforced by silicon-style logic on X Layer. Thanks for watching."
