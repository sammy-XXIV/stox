/**
 * TrackBadge — Verified Creators Directory logic.
 * Renders clean credential cards from app/data.js with tier filtering & search.
 */

(function () {
  'use strict';

  const profiles = (window.TRACKBADGE_DATA && window.TRACKBADGE_DATA.profiles) || [];
  const grid = document.getElementById('creator-grid');
  const tabs = document.getElementById('filter-tabs');
  const searchInput = document.getElementById('creator-search');
  const menuBtn = document.getElementById('menu-toggle');
  const drawer = document.getElementById('mobile-drawer');

  let activeTier = 'All';
  let query = '';

  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shortAddr(addr) {
    return addr.slice(0, 6) + '…' + addr.slice(-4);
  }

  function tierClass(name) {
    if (name === 'Gold') return 'tier-gold';
    if (name === 'Silver') return 'tier-silver';
    if (name === 'Bronze') return 'tier-bronze';
    return 'tier-revoked';
  }

  function render() {
    const q = query.trim().toLowerCase();
    const list = profiles.filter((p) => {
      const matchTier = activeTier === 'All' || p.tierName === activeTier;
      const matchQuery =
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        p.handle.toLowerCase().includes(q) ||
        p.wallet.toLowerCase().includes(q);
      return matchTier && matchQuery;
    });

    if (list.length === 0) {
      grid.innerHTML = `<div class="empty-state">No creators match that filter.</div>`;
      return;
    }

    grid.innerHTML = list
      .map((p) => {
        const retSign = p.totalReturnPct >= 0 ? '+' : '';
        const retCls = p.totalReturnPct >= 0 ? 'pos' : 'neg';
        const latchText = p.finalRevoked ? 'LATCH 0x01 · REVOKED' : 'LATCH 0x00 · ACTIVE';
        return `
          <a href="./profile.html?id=${encodeURIComponent(p.id)}" class="creator-card">
            <div class="creator-head">
              <div>
                <h2 class="creator-name">${esc(p.displayName)}</h2>
                <p class="creator-handle">${esc(p.handle)} · ${shortAddr(p.wallet)}</p>
              </div>
              <span class="tier-pill ${tierClass(p.tierName)}">${esc(p.tierName)}</span>
            </div>

            <p class="creator-bio">${esc(p.bio)}</p>

            <div class="creator-metrics">
              <div>
                <div class="metric-label">Return</div>
                <div class="metric-val ${retCls}">${retSign}${p.totalReturnPct}%</div>
              </div>
              <div>
                <div class="metric-label">Max DD</div>
                <div class="metric-val">-${p.maxDrawdownPct}%</div>
              </div>
              <div>
                <div class="metric-label">Activity</div>
                <div class="metric-val">${p.tradeCount} · ${p.activeDays}d</div>
              </div>
            </div>

            <div class="creator-foot">
              <span class="latch-tag ${p.finalRevoked ? 'tripped' : ''}">${latchText}</span>
              <span class="inspect-link">Inspect record →</span>
            </div>
          </a>
        `;
      })
      .join('');
    if (window.observeReveals) window.observeReveals(grid);
  }

  tabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-tab');
    if (!btn) return;
    activeTier = btn.dataset.tier;
    tabs.querySelectorAll('.filter-tab').forEach((b) => b.classList.toggle('active', b === btn));
    render();
  });

  searchInput.addEventListener('input', (e) => {
    query = e.target.value;
    render();
  });

  render();
})();
