/**
 * Stox — Declare Wallet page logic.
 * Fetches live X Layer blockNumber from https://rpc.xlayer.tech and builds
 * the canonical register(wallet, startBlock) commitment payload.
 */

(function () {
  'use strict';

  const RPC_URL = 'https://rpc.xlayer.tech';
  const menuBtn = document.getElementById('menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }
  const blockInput = document.getElementById('block-input');
  const blockStatus = document.getElementById('block-status');
  const form = document.getElementById('declare-form');
  const resultEl = document.getElementById('declare-result');

  async function fetchLatestBlock() {
    try {
      const res = await fetch(RPC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 }),
      });
      const json = await res.json();
      if (json.result) {
        const blk = parseInt(json.result, 16);
        blockInput.value = String(blk);
        blockStatus.textContent = `Live · #${blk.toLocaleString()}`;
        return;
      }
    } catch (_) {
      // Fallback below
    }
    blockInput.value = '77738454';
    blockStatus.textContent = 'Offline fallback';
  }

  async function sha256Hex(str) {
    if (!window.crypto || !window.crypto.subtle) return '0x(unavailable)';
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return (
      '0x' +
      Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const wallet = document.getElementById('wallet-input').value.trim().toLowerCase();
    const handle = document.getElementById('handle-input').value.trim() || null;
    const startBlock = Number(blockInput.value);

    const payload = {
      schema: 'trackbadge-register/1',
      chainId: 196,
      wallet,
      handle,
      startBlock,
      netlistSha256: '0x4ce2c648c048839a5950b5a528601781b713826a5387a289b82524b6f0409166',
    };

    const jsonStr = JSON.stringify(payload, null, 2);
    const commitment = await sha256Hex(jsonStr);

    resultEl.innerHTML = `
      <div class="result-box">
        <div class="result-label">
          <span>Declaration payload ready</span>
          <button type="button" class="copy-mini" id="copy-payload-btn">Copy JSON</button>
        </div>
        <pre style="margin:0;white-space:pre-wrap">${esc(jsonStr)}</pre>
        <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.1);color:#9CA3AF">
          SHA-256: ${esc(commitment)}
        </div>
      </div>
    `;

    document.getElementById('copy-payload-btn')?.addEventListener('click', async (ev) => {
      try {
        await navigator.clipboard.writeText(jsonStr);
        ev.target.textContent = 'Copied';
        setTimeout(() => (ev.target.textContent = 'Copy JSON'), 1500);
      } catch (_) {}
    });
  });

  fetchLatestBlock();
})();
