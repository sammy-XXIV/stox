/**
 * TrackBadge TAP-02 NAND/LATCH Circuit Compiler.
 *
 * Compiles the exact TrackBadge tier + sticky-revocation state machine
 * into a minimal TAP-02 binary netlist.
 */

import { NetlistBuilder } from './tap02.mjs';

export function compileTrackBadgeCircuit() {
  const b = new NetlistBuilder(13);

  // Inputs (13 bits, LSB-first)
  const d0 = b.input(0), d1 = b.input(1), d2 = b.input(2), d3 = b.input(3); // drawdown (4 bits)
  const t0 = b.input(4), t1 = b.input(5), t2 = b.input(6), t3 = b.input(7); // trades   (4 bits)
  const y0 = b.input(8), y1 = b.input(9), y2 = b.input(10), y3 = b.input(11); // days    (4 bits)
  const breach = b.input(12); // breach flag (1 bit)

  // Sticky revoked LATCH (1 bit state)
  const revLatch = b.latchPlaceholder();
  const prevRevoked = revLatch.sig;

  // currRevoked = prevRevoked OR breach (immediately revokes on breaching beat AND latches forever)
  const currRevoked = b.or(prevRevoked, breach);
  b.setLatchD(revLatch, currRevoked);

  const notRevoked = b.not(currRevoked);

  // ---- Drawdown upper bounds (4-bit unsigned) ----
  const nd3 = b.not(d3);
  const nd2 = b.not(d2);
  const nd1 = b.not(d1);
  const nd0 = b.not(d0);
  const nd3_nd2 = b.and(nd3, nd2);

  // drawdown <= 1 (0..1, <10%): !d3 & !d2 & !d1
  const ddLe1 = b.and(nd3_nd2, nd1);
  // drawdown <= 2 (0..2, <15%): !d3 & !d2 & (!d1 | !d0)
  const ddLe2 = b.and(nd3_nd2, b.or(nd1, nd0));
  // drawdown <= 4 (0..4, <25%): !d3 & (!d2 | (!d1 & !d0))
  const ddLe4 = b.and(nd3, b.or(nd2, b.and(nd1, nd0)));

  // ---- Trade-count lower bounds (4-bit unsigned) ----
  // trades >= 2 (20+): t3 | t2 | t1
  const trGe2 = b.or(t3, b.or(t2, t1));
  // trades >= 5 (50+): t3 | (t2 & (t1 | t0))
  const trGe5 = b.or(t3, b.and(t2, b.or(t1, t0)));
  // trades >= 10 (100+): t3 & (t2 | t1)
  const trGe10 = b.and(t3, b.or(t2, t1));

  // ---- Active-days lower bounds (4-bit unsigned) ----
  // days >= 3 (30+): y3 | y2 | (y1 & y0)
  const dyGe3 = b.or(y3, b.or(y2, b.and(y1, y0)));
  // days >= 6 (60+): y3 | (y2 & y1)
  const dyGe6 = b.or(y3, b.and(y2, y1));
  // days >= 9 (90+): y3 & (y2 | y1 | y0)
  const dyGe9 = b.and(y3, b.or(y2, b.or(y1, y0)));

  // ---- Tier predicates ----
  const isBronze = b.and(dyGe3, b.and(trGe2, ddLe4));
  const isSilver = b.and(dyGe6, b.and(trGe5, ddLe2));
  const isGold   = b.and(dyGe9, b.and(trGe10, ddLe1));

  // Since isGold => isSilver => isBronze:
  //   tier1 = !currRevoked & isSilver
  //   tier0 = !currRevoked & (isGold | (isBronze & !isSilver))
  const tier1 = b.and(notRevoked, isSilver);
  const bronzeOnly = b.and(isBronze, b.not(isSilver));
  const tier0 = b.and(notRevoked, b.or(isGold, bronzeOnly));

  // Outputs (last 3 signals, LSB-first): [tier0, tier1, currRevoked]
  return b.finalize([tier0, tier1, currRevoked]);
}
