/**
 * TrackBadge Landing Page — Subtle dashed architectural grid animation.
 * Keeps the hero calm and tactile, inspired by Access Grid.
 */

(function () {
  'use strict';

  const menuBtn = document.getElementById('menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }

  const grid = document.getElementById('hero-grid');
  if (!grid) return;

  // Exact 7x5 asymmetrical dashed-square mosaic matching the Access Grid hero composition
  const layout = [
    1, 0, 0, 0, 0, 1, 1,
    1, 1, 1, 0, 1, 1, 1,
    0, 1, 1, 1, 1, 0, 0,
    1, 1, 1, 1, 1, 1, 1,
    0, 1, 0, 1, 1, 0, 1,
  ];

  const glyphs = ['NAND', '0x00', 'BIT', 'GATE', 'LATCH', 'TAP2', 'STEP', '196'];
  const activeCells = [];

  layout.forEach((on, idx) => {
    const cell = document.createElement('div');
    cell.className = on ? 'grid-cell active' : 'grid-cell';
    if (on) {
      const span = document.createElement('span');
      span.className = 'grid-cell-glyph';
      span.textContent = glyphs[idx % glyphs.length];
      cell.appendChild(span);
      activeCells.push(cell);
    }
    grid.appendChild(cell);
  });

  // Gentle, quiet ambient pulse on 2 cells at a time
  let cursor = 0;
  function pulse() {
    activeCells.forEach((c) => c.classList.remove('lit'));
    if (activeCells.length > 0) {
      activeCells[cursor % activeCells.length].classList.add('lit');
      activeCells[(cursor + 7) % activeCells.length].classList.add('lit');
      cursor++;
    }
  }

  pulse();
  setInterval(pulse, 2200);
})();
