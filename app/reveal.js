/**
 * TrackBadge — Super-smooth scroll reveal (IntersectionObserver + RAF paint gate).
 * Ensures the initial opacity:0 state paints cleanly before observing, so both
 * above-the-fold and scrolled elements glide in smoothly with staggered timing.
 */

(function () {
  'use strict';

  const SELECTORS = [
    '.hero > div',
    '.grid-canvas',
    '.eco-item',
    '.band-header',
    '.step',
    '.cred-card',
    '.cta-band > *',
    '.sub-hero > *',
    '.dir-toolbar',
    '.creator-card',
    '.stat-cell',
    '.panel',
    '.info-list li',
  ].join(', ');

  let observer = null;

  function ensureObserver() {
    if (observer) return observer;
    if (!('IntersectionObserver' in window)) return null;
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.06, rootMargin: '0px 0px -36px 0px' }
    );
    return observer;
  }

  function observeReveals(root) {
    const scope = root || document;
    const nodes = scope.querySelectorAll(SELECTORS);
    const obs = ensureObserver();
    const fresh = [];
    const parentCount = new Map();

    nodes.forEach((el) => {
      if (el.dataset.revealBound) return;
      el.dataset.revealBound = '1';
      el.classList.add('reveal');

      const parent = el.parentElement;
      const idx = parentCount.get(parent) || 0;
      parentCount.set(parent, idx + 1);
      const delay = Math.min(idx * 80, 320);
      el.style.setProperty('--reveal-delay', `${delay}ms`);
      fresh.push(el);
    });

    if (fresh.length === 0) return;

    // Wait two frames so the browser commits the hidden state before triggering transitions
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        for (const el of fresh) {
          if (!obs) el.classList.add('in');
          else obs.observe(el);
        }
      });
    });
  }

  window.observeReveals = observeReveals;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => observeReveals());
  } else {
    observeReveals();
  }
})();
