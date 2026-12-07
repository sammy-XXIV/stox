/**
 * TrackBadge — Interactive TAP-02 Circuit Stepper logic.
 * Executes the exact 606-byte NAND/LATCH netlist in-browser on every slider change and beat.
 */

(function () {
  'use strict';

  const DATA = window.TRACKBADGE_DATA;
  const TIER_NAMES = ['None', 'Bronze', 'Silver', 'Gold'];

  const menuBtn = document.getElementById('menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }

  function hexToBytes(hex) {
    const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  function bytesToHex(bytes) {
    let s = '0x';
    for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
    return s;
  }

  function packBits(bits) {
    const out = new Uint8Array(Math.ceil(bits.length / 8));
    for (let i = 0; i < bits.length; i++) if (bits[i] & 1) out[i >> 3] |= 1 << (i & 7);
    return out;
  }

  function unpackBits(bytes, n) {
    const bits = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const idx = i >> 3;
      bits[i] = idx < bytes.length ? (bytes[idx] >> (i & 7)) & 1 : 0;
    }
    return bits;
  }

  function decodeNetlist(hex, nIn, nOut) {
    const bytes = hexToBytes(hex);
    const records = [];
    let off = 0;
    let sig = 2 + nIn;
    while (off < bytes.length) {
      const op = bytes[off++];
      if (op === 0x00) {
        const a = (bytes[off] << 16) | (bytes[off + 1] << 8) | bytes[off + 2];
        const b = (bytes[off + 3] << 16) | (bytes[off + 4] << 8) | bytes[off + 5];
        off += 6;
        records.push({ op: 0, a, b, sig });
        sig++;
      } else if (op === 0x01) {
        const d = (bytes[off] << 16) | (bytes[off + 1] << 8) | bytes[off + 2];
        off += 3;
        records.push({ op: 1, d, sig });
        sig++;
      }
    }
    const nState = records.filter((r) => r.op === 1).length;
    return { records, nIn, nOut, nState, totalSignals: sig };
  }

  function stepNetlist(decoded, stateHex, inputHex) {
    const { records, nIn, nOut, nState, totalSignals } = decoded;
    const s = new Uint8Array(totalSignals);
    s[0] = 0;
    s[1] = 1;
    const inBits = unpackBits(hexToBytes(inputHex), nIn);
    for (let i = 0; i < nIn; i++) s[2 + i] = inBits[i];
    const stBits = unpackBits(hexToBytes(stateHex), nState);
    let stIdx = 0;
    for (const r of records) {
      if (r.op === 0) s[r.sig] = (s[r.a] & s[r.b]) ^ 1;
      else s[r.sig] = stBits[stIdx++];
    }
    const newSt = new Uint8Array(nState);
    let nsIdx = 0;
    for (const r of records) if (r.op === 1) newSt[nsIdx++] = s[r.d];
    const outBits = new Uint8Array(nOut);
    const outStart = totalSignals - nOut;
    for (let i = 0; i < nOut; i++) outBits[i] = s[outStart + i];
    const newStateHex = bytesToHex(packBits(newSt));
    const outputsHex = bytesToHex(packBits(outBits));
    const outByte = parseInt(outputsHex.slice(2), 16) || 0;
    const tier = outByte & 0x03;
    const revoked = (outByte >> 2) & 0x01;
    return { newStateHex, outputsHex, tier, revoked, tierName: revoked ? 'Revoked' : TIER_NAMES[tier] };
  }

  function packInputsHex(dd, tr, dy, br) {
    const v = (dd & 15) | ((tr & 15) << 4) | ((dy & 15) << 8) | ((br & 1) << 12);
    return bytesToHex(new Uint8Array([v & 0xff, (v >> 8) & 0xff]));
  }

  function tierClass(name) {
    if (name === 'Gold') return 'tier-gold';
    if (name === 'Silver') return 'tier-silver';
    if (name === 'Bronze') return 'tier-bronze';
    if (name === 'Revoked') return 'tier-revoked';
    return 'tier-silver';
  }

  const DECODED = decodeNetlist(DATA.circuit.netlist, DATA.circuit.nIn, DATA.circuit.nOut);

  let stateHex = '0x00';
  let dd = 1;
  let tr = 10;
  let dy = 9;
  let br = 0;
  const log = [];

  const ddEl = document.getElementById('pg-dd');
  const trEl = document.getElementById('pg-tr');
  const dyEl = document.getElementById('pg-dy');
  const breachBtn = document.getElementById('pg-breach-btn');
  const nlHexEl = document.getElementById('pg-nl-hex');
  if (nlHexEl) nlHexEl.textContent = DATA.circuit.netlist;

  function render() {
    const inHex = packInputsHex(dd, tr, dy, br);
    const res = stepNetlist(DECODED, stateHex, inHex);

    document.getElementById('pg-in-hex').textContent = inHex;
    document.getElementById('pg-dd-val').textContent = `Bucket ${dd} (${dd * 5}–${(dd + 1) * 5}%)`;
    document.getElementById('pg-tr-val').textContent = `Bucket ${tr} (${tr * 10}+ trades)`;
    document.getElementById('pg-dy-val').textContent = `Bucket ${dy} (${dy * 10}+ days)`;

    breachBtn.textContent = br ? 'Tripped (1)' : 'Off (0)';
    breachBtn.className = br ? 'btn-danger' : 'btn-secondary';

    const dot = document.getElementById('pg-pass-dot');
    dot.textContent = res.revoked ? 'Revoked' : 'Active';
    dot.className = res.revoked ? 'status-dot revoked' : 'status-dot';

    document.getElementById('pg-pass-title').textContent = res.revoked
      ? 'Revoked by circuit'
      : res.tier === 0
        ? 'No tier yet'
        : `${res.tierName} credential`;

    document.getElementById('pg-pass-desc').textContent = res.revoked
      ? stateHex === '0x01'
        ? 'Sticky latch is already 0x01 — even with clean metrics, the badge stays permanently revoked.'
        : 'Breach flag is set — committing this beat will flip the sticky latch to 0x01 permanently.'
      : `Evaluated through ${DATA.circuit.gateCount} TAP-02 gates with latch at ${stateHex}.`;

    document.getElementById('pg-pass-latch').textContent = `Latch ${stateHex} → ${res.newStateHex}`;
    document.getElementById('pg-pass-out').textContent = `Out ${res.outputsHex} · ${DATA.circuit.gateCount} gates`;

    document.getElementById('pg-log-count').textContent = `${log.length} beat${log.length === 1 ? '' : 's'}`;
    const listEl = document.getElementById('pg-log-list');
    if (log.length === 0) {
      listEl.innerHTML = `<div style="font-size: 13.5px; color: var(--muted);">Tap <strong>Step beat</strong> or <strong>Fire breach</strong> above to record state transitions.</div>`;
    } else {
      listEl.innerHTML = log
        .map(
          (item, i) => `
          <div class="beat-row">
            <div class="beat-main">
              <div class="beat-title">Beat #${i + 1} · dd=${item.dd} tr=${item.tr} dy=${item.dy} br=${item.br}</div>
              <div class="beat-sub">${item.prev} + ${item.inHex} → ${item.next} / ${item.outHex}</div>
            </div>
            <span class="tier-pill ${tierClass(item.tierName)}">${item.tierName}</span>
          </div>
        `
        )
        .join('');
    }
  }

  ddEl.addEventListener('input', (e) => { dd = Number(e.target.value); render(); });
  trEl.addEventListener('input', (e) => { tr = Number(e.target.value); render(); });
  dyEl.addEventListener('input', (e) => { dy = Number(e.target.value); render(); });

  breachBtn.addEventListener('click', () => {
    br = br ? 0 : 1;
    render();
  });

  document.getElementById('pg-step-btn').addEventListener('click', () => {
    const inHex = packInputsHex(dd, tr, dy, br);
    const res = stepNetlist(DECODED, stateHex, inHex);
    log.push({ dd, tr, dy, br, prev: stateHex, inHex, next: res.newStateHex, outHex: res.outputsHex, tierName: res.tierName });
    stateHex = res.newStateHex;
    render();
  });

  document.getElementById('pg-trip-btn').addEventListener('click', () => {
    const inHex = packInputsHex(dd, tr, dy, 1);
    const res = stepNetlist(DECODED, stateHex, inHex);
    log.push({ dd, tr, dy, br: 1, prev: stateHex, inHex, next: res.newStateHex, outHex: res.outputsHex, tierName: res.tierName });
    stateHex = res.newStateHex;
    br = 0; // Reset breach flag so user immediately sees sticky revocation!
    render();
  });

  document.getElementById('pg-reset-btn').addEventListener('click', () => {
    stateHex = '0x00';
    br = 0;
    log.length = 0;
    render();
  });

  document.getElementById('copy-nl-btn')?.addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(DATA.circuit.netlist);
      e.target.textContent = 'Copied';
      setTimeout(() => (e.target.textContent = 'Copy hex'), 1500);
    } catch (_) {}
  });

  render();
})();
