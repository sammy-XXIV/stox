/**
 * Stox — Shareable Profile Page logic.
 * Renders SVG equity curve, beat timeline, reproducibility proof, and
 * embeds the exact TAP-02 netlist evaluator for one-click verification.
 */

(function () {
  'use strict';

  const DATA = window.TRACKBADGE_DATA;
  const TIER_NAMES = ['None', 'Bronze', 'Silver', 'Gold'];
  const RPC_URL = DATA.network.rpcUrl;

  const menuBtn = document.getElementById('menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }

  // ---- Embedded TAP-02 Evaluator (byte-exact with circuits/src/tap02.mjs) ----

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
      } else {
        throw new Error('Unsupported TAP-02 opcode: ' + op);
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

  function encodeStepCalldata(circuitId, stateHex, inputsHex) {
    const pad64 = (n) => BigInt(n).toString(16).padStart(64, '0');
    const st = stateHex.replace(/^0x/, '');
    const inp = inputsHex.replace(/^0x/, '');
    const stPad = st.padEnd(Math.ceil(st.length / 64) * 64 || 64, '0');
    const inpPad = inp.padEnd(Math.ceil(inp.length / 64) * 64 || 64, '0');
    const offState = 0x60;
    const offInputs = offState + 32 + stPad.length / 2;
    return (
      '0xe8281a1a' +
      pad64(circuitId) +
      pad64(offState) +
      pad64(offInputs) +
      pad64(st.length / 2) +
      stPad +
      pad64(inp.length / 2) +
      inpPad
    );
  }

  const DECODED = decodeNetlist(DATA.circuit.netlist, DATA.circuit.nIn, DATA.circuit.nOut);

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function tierClass(name) {
    if (name === 'Gold') return 'tier-gold';
    if (name === 'Silver') return 'tier-silver';
    if (name === 'Bronze') return 'tier-bronze';
    return 'tier-revoked';
  }

  function renderChart(series, isRevoked) {
    if (!series || series.length < 2) return '';
    const W = 640, H = 220, padL = 54, padR = 14, padT = 18, padB = 28;
    const vals = series.map((p) => p.equity);
    const minV = Math.min(...vals) * 0.96;
    const maxV = Math.max(...vals) * 1.03;
    const span = maxV - minV || 1;

    const x = (i) => padL + (i / (series.length - 1)) * (W - padL - padR);
    const y = (v) => padT + (1 - (v - minV) / span) * (H - padT - padB);

    const pts = series.map((p, i) => `${x(i).toFixed(1)},${y(p.equity).toFixed(1)}`).join(' ');
    const area = `${x(0).toFixed(1)},${(H - padB).toFixed(1)} ${pts} ${x(series.length - 1).toFixed(1)},${(H - padB).toFixed(1)}`;
    const stroke = isRevoked ? '#B42318' : '#232836';
    const fill = isRevoked ? 'rgba(180, 35, 24, 0.08)' : 'rgba(58, 64, 78, 0.10)';

    let worstIdx = 0;
    for (let i = 1; i < series.length; i++) {
      if (series[i].drawdownPct > series[worstIdx].drawdownPct) worstIdx = i;
    }

    const grid = [0, 0.5, 1]
      .map((t) => {
        const val = minV + t * span;
        const py = y(val);
        return `
          <line x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" stroke="#E0DBD1" stroke-dasharray="3 3"/>
          <text x="${padL - 8}" y="${(py + 4).toFixed(1)}" text-anchor="end" fill="#747883" font-size="11" font-family="ui-monospace,monospace">$${Math.round(val).toLocaleString()}</text>
        `;
      })
      .join('');

    return `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Equity curve">
        ${grid}
        <polygon points="${area}" fill="${fill}"/>
        <polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="${x(worstIdx).toFixed(1)}" cy="${y(series[worstIdx].equity).toFixed(1)}" r="4.5" fill="${isRevoked ? '#B42318' : '#3A404E'}" stroke="#FFFFFF" stroke-width="2"/>
        <text x="${padL}" y="${H - 7}" fill="#747883" font-size="11" font-family="ui-monospace,monospace">${esc(series[0].date)}</text>
        <text x="${W - padR}" y="${H - 7}" text-anchor="end" fill="#747883" font-size="11" font-family="ui-monospace,monospace">${esc(series[series.length - 1].date)}</text>
      </svg>
    `;
  }

  const params = new URLSearchParams(window.location.search);
  const reqId = (params.get('id') || 'elena').toLowerCase();
  const profile =
    DATA.profiles.find((p) => p.id === reqId || p.wallet.toLowerCase() === reqId) || DATA.profiles[0];

  document.title = `${profile.displayName} — Stox`;

  const retSign = profile.totalReturnPct >= 0 ? '+' : '';
  const retCls = profile.totalReturnPct >= 0 ? 'pos' : 'neg';
  const lastBeat = profile.beats[profile.beats.length - 1];

  const beatRows = profile.beats
    .map(
      (b) => `
      <div class="beat-row">
        <div class="beat-main">
          <div class="beat-title">Beat #${b.beat} · ${esc(b.date)}</div>
          <div class="beat-sub">
            dd=${b.buckets.drawdown} tr=${b.buckets.trades} dy=${b.buckets.days} br=${b.buckets.breach}
            · ${b.prevStateHex} + ${b.inputsHex} → ${b.newStateHex}/${b.outputsHex}
          </div>
        </div>
        <span class="tier-pill ${tierClass(b.tierName)}">${esc(b.tierName)}</span>
      </div>
    `
    )
    .join('');

  function shortAddr(addr) {
    return addr.slice(0, 6) + '…' + addr.slice(-4);
  }

  document.getElementById('profile-root').innerHTML = `
    <section class="sub-hero">
      <div class="sub-top-row">
        <a href="./creators.html" class="back-link">← Back to creators</a>
        <button type="button" class="btn-secondary" id="copy-url-btn" style="padding: 6px 12px; font-size: 12.5px;">Copy shareable link</button>
      </div>

      <div class="profile-header">
        <div>
          <h1 class="sub-title">${esc(profile.displayName)}</h1>
          <div class="profile-wallet" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span>${esc(profile.handle)} · ${shortAddr(profile.wallet)}</span>
            <button type="button" id="copy-wallet-btn" style="background:none;border:none;padding:0;font-family:var(--font-sans);font-size:12.5px;color:var(--ink-2);text-decoration:underline;cursor:pointer;">copy</button>
          </div>
          <p class="sub-copy">${esc(profile.bio)}</p>
          <div class="token-row">
            ${profile.symbols.map((s) => `<span class="token-chip">${esc(s)}</span>`).join('')}
          </div>
        </div>

        <article class="cred-card dark">
          <div class="cred-top">
            <span class="cred-label">Stox Pass</span>
            <span class="status-dot ${profile.finalRevoked ? 'revoked' : ''}">${profile.finalRevoked ? 'Revoked' : 'Active'}</span>
          </div>
          <div>
            <h2 class="cred-title">${profile.finalRevoked ? 'Revoked by circuit' : `${esc(profile.tierName)} credential`}</h2>
            <p class="cred-desc">
              ${profile.finalRevoked
                ? 'A drawdown breach tripped the sticky LATCH. This badge cannot be restored on future beats.'
                : `Verified across ${profile.beats.length} beats on the 87-gate TAP-02 circuit from block #${profile.startBlock.toLocaleString()}.`}
            </p>
          </div>
          <div class="cred-meta">
            <span>LATCH ${esc(profile.finalStateHex)}</span>
            <span>TAP-02 · ${DATA.circuit.gateCount} GATES</span>
          </div>
        </article>
      </div>
    </section>

    <section class="band" style="padding-top: 40px;">
      <div class="stat-grid">
        <div class="stat-cell">
          <div class="stat-label">Total Return</div>
          <div class="stat-num ${retCls}">${retSign}${profile.totalReturnPct}%</div>
          <div class="stat-sub">$${profile.startingCashUsd.toLocaleString()} → $${profile.finalEquityUsd.toLocaleString()}</div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Max Drawdown</div>
          <div class="stat-num">-${profile.maxDrawdownPct}%</div>
          <div class="stat-sub">bucket ${profile.buckets.drawdown} (${profile.buckets.drawdown * 5}–${(profile.buckets.drawdown + 1) * 5}%)</div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Trade Count</div>
          <div class="stat-num">${profile.tradeCount}</div>
          <div class="stat-sub">bucket ${profile.buckets.trades} (${profile.buckets.trades * 10}+ trades)</div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Active Days</div>
          <div class="stat-num">${profile.activeDays}</div>
          <div class="stat-sub">bucket ${profile.buckets.days} (${profile.buckets.days * 10}+ days)</div>
        </div>
      </div>

      <div class="profile-grid">
        <div class="stack">
          <div class="panel">
            <div class="panel-head">
              <h3 class="panel-title">Equity curve</h3>
              <span class="panel-meta">${profile.equitySeries.length} daily marks</span>
            </div>
            ${renderChart(profile.equitySeries, Boolean(profile.finalRevoked))}
          </div>

          <div class="panel">
            <div class="panel-head">
              <h3 class="panel-title">Circuit beat history</h3>
              <span class="panel-meta">${profile.beats.length} beats</span>
            </div>
            <div class="beat-list">${beatRows}</div>
          </div>
        </div>

        <div class="stack">
          <div class="panel">
            <div class="panel-head">
              <h3 class="panel-title">Re-run verification</h3>
              <span class="panel-meta">606 B netlist</span>
            </div>
            <p style="margin: 0 0 18px; font-size: 14px; color: var(--muted); line-height: 1.55;">
              Replay every beat from initial state <code>0x00</code> through the compiled TAP-02 NAND/LATCH netlist to confirm this badge.
            </p>
            <button type="button" class="btn-primary" id="rerun-btn" style="width: 100%; padding: 11px 16px;">
              Re-run TAP-02 verification
            </button>
            <div id="verify-out"></div>

            <details class="rpc-details" open>
              <summary>Verify live on X Layer RPC (Circuit #${DATA.deployment ? DATA.deployment.circuitId : 3})</summary>
              <div style="margin-top: 14px;">
                <div class="field">
                  <label for="rpc-proc"><span>Processor address</span><span class="field-hint">X Layer 196</span></label>
                  <input id="rpc-proc" class="input mono" type="text" value="${DATA.deployment ? esc(DATA.deployment.processor) : '0x776D3B3dF2567cA631f3c48b22442B5d608775F0'}" />
                </div>
                <div class="field">
                  <label for="rpc-cid"><span>Circuit ID</span></label>
                  <input id="rpc-cid" class="input mono" type="number" value="${DATA.deployment ? DATA.deployment.circuitId : 3}" min="1" />
                </div>
                <button type="button" class="btn-secondary" id="rpc-call-btn" style="width: 100%;">
                  Call step() live on X Layer
                </button>
                <div id="rpc-out"></div>
              </div>
            </details>
          </div>

          <div class="panel">
            <div class="panel-head">
              <h3 class="panel-title">Reproducibility proof</h3>
              <span class="panel-meta">SHA-256</span>
            </div>
            <div class="result-box" style="margin-top: 0;">
              <div class="result-label">
                <span>snapshotHash</span>
                <button type="button" class="copy-mini" id="copy-hash-btn">Copy</button>
              </div>
              <div>${esc(profile.snapshotHash)}</div>
              <div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.1); color: #B4B7C1;">
                $ node indexer/src/cli.mjs --demo ${esc(profile.id)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;

  if (window.observeReveals) window.observeReveals();

  document.getElementById('copy-wallet-btn')?.addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(profile.wallet);
      e.target.textContent = 'copied';
      setTimeout(() => (e.target.textContent = 'copy'), 1500);
    } catch (_) {}
  });

  document.getElementById('copy-url-btn')?.addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      e.target.textContent = 'Copied link';
      setTimeout(() => (e.target.textContent = 'Copy shareable link'), 1500);
    } catch (_) {}
  });

  document.getElementById('copy-hash-btn')?.addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(profile.snapshotHash);
      e.target.textContent = 'Copied';
      setTimeout(() => (e.target.textContent = 'Copy'), 1500);
    } catch (_) {}
  });

  document.getElementById('rerun-btn')?.addEventListener('click', () => {
    let st = '0x00';
    let okAll = true;
    const lines = [];
    const t0 = performance.now();
    for (const b of profile.beats) {
      const res = stepNetlist(DECODED, st, b.inputsHex);
      const ok = res.newStateHex === b.newStateHex && res.outputsHex === b.outputsHex;
      if (!ok) okAll = false;
      lines.push(`#${b.beat}: ${st} + ${b.inputsHex} → ${res.newStateHex}/${res.outputsHex} (${res.tierName}) ${ok ? '✓' : '✗'}`);
      st = res.newStateHex;
    }
    const ms = (performance.now() - t0).toFixed(2);
    document.getElementById('verify-out').innerHTML = `
      <div class="${okAll ? 'verify-ok' : 'verify-err'}">
        <strong>${okAll ? 'VERIFIED' : 'MISMATCH'}</strong> — Replayed ${profile.beats.length} beats across ${DATA.circuit.gateCount} gates in ${ms} ms.
        <pre style="margin: 8px 0 0; font-family: var(--font-mono); font-size: 11.5px; white-space: pre-wrap;">${esc(lines.join('\n'))}</pre>
      </div>
    `;
  });

  document.getElementById('rpc-call-btn')?.addEventListener('click', async () => {
    const proc = (document.getElementById('rpc-proc')?.value || '').trim();
    const cid = Number(document.getElementById('rpc-cid')?.value || 1);
    const out = document.getElementById('rpc-out');
    if (!/^0x[a-fA-F0-9]{40}$/.test(proc)) {
      out.innerHTML = `<div class="verify-err">Enter a valid X Layer TapeOut processor address first.</div>`;
      return;
    }
    const data = encodeStepCalldata(cid, lastBeat.prevStateHex, lastBeat.inputsHex);
    out.innerHTML = `<div style="margin-top:12px;font-size:12.5px;color:var(--muted)">Calling X Layer RPC…</div>`;
    try {
      const res = await fetch(RPC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_call', params: [{ to: proc, data }, 'latest'], id: 1 }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error.message);
      out.innerHTML = `<div class="verify-ok"><strong>X Layer RPC result:</strong><div style="font-family:var(--font-mono);font-size:11.5px;word-break:break-all;margin-top:6px;">${esc(json.result)}</div></div>`;
    } catch (err) {
      out.innerHTML = `<div class="verify-err">RPC call failed: ${esc(err.message)}</div>`;
    }
  });
})();
