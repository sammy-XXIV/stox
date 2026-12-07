/**
 * TAP-02 Netlist Builder, Binary Encoder/Decoder, and One-Beat Evaluator.
 *
 * Conforms strictly to TapeOutProtocol/TAPs/TAPs/TAP-02.md:
 * - Signal 0 = const 0, Signal 1 = const 1, Signals 2..(2+nIn-1) = inputs
 * - Records (big-endian, u24 = 3 bytes):
 *     0x00 NAND  : a:u24 b:u24 (7 bytes)  -> 1 signal: 1 - (s[a] & s[b])
 *     0x01 LATCH : d:u24       (4 bytes)  -> 1 signal: stored state bit; nextState = s[d]
 *     0x02 REF   : cpu:20B id:u64 nIns:u8 nOuts:u8 ins:u24*nIns
 * - Outputs are the last nOut signals produced by elements.
 * - Bit packing is LSB-first: bit i is (bytes[floor(i/8)] >> (i % 8)) & 1.
 */

export const OP_NAND = 0x00;
export const OP_LATCH = 0x01;
export const OP_REF = 0x02;

export const CONST_0 = 0;
export const CONST_1 = 1;

/** Pack an array of 0/1 bits into a Uint8Array (LSB-first, TAP-02 §5). */
export function packBits(bits) {
  const len = Math.ceil(bits.length / 8);
  const out = new Uint8Array(len);
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] & 1) {
      out[i >> 3] |= 1 << (i & 7);
    }
  }
  return out;
}

/** Unpack n bits from a Uint8Array (LSB-first, lenient beyond end per TAP-02 §5). */
export function unpackBits(bytes, n) {
  const bits = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const byteIdx = i >> 3;
    bits[i] = byteIdx < bytes.length ? (bytes[byteIdx] >> (i & 7)) & 1 : 0;
  }
  return bits;
}

export function bytesToHex(bytes) {
  let s = '0x';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, '0');
  }
  return s;
}

export function hexToBytes(hex) {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) throw new Error('Odd hex length');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Builder for TAP-02 NAND/LATCH circuits.
 * Supports forward-referenced LATCH inputs via latchPlaceholder() + setLatchD().
 */
export class NetlistBuilder {
  constructor(nIn) {
    if (!Number.isInteger(nIn) || nIn < 0 || nIn > 65536) {
      throw new Error(`Invalid nIn: ${nIn}`);
    }
    this.nIn = nIn;
    this.records = [];
    this.nextSignal = 2 + nIn;
    this._notCache = new Map();
  }

  /** Return signal index for input bit i (0 <= i < nIn). */
  input(i) {
    if (i < 0 || i >= this.nIn) throw new Error(`Input index out of range: ${i}`);
    return 2 + i;
  }

  /** Emit a NAND gate: NOT(a AND b). */
  nand(a, b) {
    if (a < 0 || a >= this.nextSignal || b < 0 || b >= this.nextSignal) {
      throw new Error(`NAND future/invalid signal: a=${a}, b=${b}, next=${this.nextSignal}`);
    }
    const sig = this.nextSignal++;
    this.records.push({ op: OP_NAND, a, b, sig });
    return sig;
  }

  /**
   * Allocate a LATCH record whose next-state signal `d` will be wired later
   * via `setLatchD(handle, dSignal)` (allowed by TAP-02 §3 condition 5).
   */
  latchPlaceholder() {
    const sig = this.nextSignal++;
    const rec = { op: OP_LATCH, d: null, sig };
    this.records.push(rec);
    return { sig, rec };
  }

  setLatchD(handle, dSignal) {
    handle.rec.d = dSignal;
  }

  // ---- Logic helpers built purely from NAND ----

  not(a) {
    if (a === CONST_0) return CONST_1;
    if (a === CONST_1) return CONST_0;
    if (this._notCache.has(a)) return this._notCache.get(a);
    const out = this.nand(a, a);
    this._notCache.set(a, out);
    return out;
  }

  and(a, b) {
    const n = this.nand(a, b);
    return this.nand(n, n);
  }

  or(a, b) {
    return this.nand(this.not(a), this.not(b));
  }

  /** Emit a fresh buffer element (NOT(NOT(x))) so `x` appears at the tail as an output signal. */
  emitOutput(x) {
    const inv = this.nand(x, x);
    return this.nand(inv, inv);
  }

  /**
   * Finalize outputs as the exact last `outputSignals.length` signals of the netlist.
   * Ensures TAP-02 §3 condition 3 (outputs are always element outputs in exact order).
   */
  finalize(outputSignals) {
    if (!Array.isArray(outputSignals) || outputSignals.length === 0) {
      throw new Error('At least one output required');
    }
    // Emit a dedicated buffer pair for each output so the last nOut signals
    // are guaranteed to be in the exact requested order.
    // Wait: we can emit inv_i first, then final_i = nand(inv_i, inv_i) consecutively at the very end!
    const invs = outputSignals.map((s) => this.nand(s, s));
    for (const inv of invs) {
      this.nand(inv, inv);
    }

    const totalSignals = this.nextSignal;
    for (const rec of this.records) {
      if (rec.op === OP_LATCH) {
        if (rec.d === null || rec.d < 0 || rec.d >= totalSignals) {
          throw new Error(`Unwired or out-of-range LATCH d: ${rec.d} (S=${totalSignals})`);
        }
      }
    }

    const bytes = encodeNetlist(this.records);
    const nOut = outputSignals.length;
    const nState = this.records.filter((r) => r.op === OP_LATCH).length;
    const nandCount = this.records.filter((r) => r.op === OP_NAND).length;

    return {
      nIn: this.nIn,
      nOut,
      nState,
      gateCount: this.records.length,
      nandCount,
      latchCount: nState,
      totalSignals,
      netlistBytes: bytes,
      netlistHex: bytesToHex(bytes),
    };
  }
}

function writeU24(buf, offset, val) {
  buf[offset] = (val >>> 16) & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = val & 0xff;
}

function readU24(buf, offset) {
  return (buf[offset] << 16) | (buf[offset + 1] << 8) | buf[offset + 2];
}

/** Encode records into TAP-02 raw netlist bytes. */
export function encodeNetlist(records) {
  let size = 0;
  for (const r of records) {
    if (r.op === OP_NAND) size += 7;
    else if (r.op === OP_LATCH) size += 4;
    else throw new Error(`Unsupported opcode in encodeNetlist: ${r.op}`);
  }
  const buf = new Uint8Array(size);
  let off = 0;
  for (const r of records) {
    if (r.op === OP_NAND) {
      buf[off] = OP_NAND;
      writeU24(buf, off + 1, r.a);
      writeU24(buf, off + 4, r.b);
      off += 7;
    } else if (r.op === OP_LATCH) {
      buf[off] = OP_LATCH;
      writeU24(buf, off + 1, r.d);
      off += 4;
    }
  }
  return buf;
}

/** Decode and validate TAP-02 netlist bytes (conditions 1-5, 7-8). */
export function decodeNetlist(bytes, nIn, nOut) {
  if (nIn < 0 || nIn > 65536 || nOut < 1 || nOut > 65536) {
    throw new Error('Invalid nIn/nOut');
  }
  const records = [];
  let off = 0;
  let sig = 2 + nIn;
  while (off < bytes.length) {
    const op = bytes[off++];
    if (op === OP_NAND) {
      if (off + 6 > bytes.length) throw new Error('Truncated NAND record');
      const a = readU24(bytes, off);
      const b = readU24(bytes, off + 3);
      off += 6;
      if (a >= sig || b >= sig) throw new Error(`NAND: future signal (${a}, ${b} >= ${sig})`);
      records.push({ op: OP_NAND, a, b, sig });
      sig++;
    } else if (op === OP_LATCH) {
      if (off + 3 > bytes.length) throw new Error('Truncated LATCH record');
      const d = readU24(bytes, off);
      off += 3;
      records.push({ op: OP_LATCH, d, sig });
      sig++;
    } else {
      throw new Error(`bad opcode: 0x${op.toString(16)}`);
    }
  }
  const totalSignals = sig;
  if (2 + nIn + nOut > totalSignals) {
    throw new Error('too few signals for outputs');
  }
  let nState = 0;
  for (const r of records) {
    if (r.op === OP_LATCH) {
      if (r.d >= totalSignals) throw new Error('LATCH d out of range');
      nState++;
    }
  }
  return { records, nIn, nOut, nState, totalSignals, gateCount: records.length };
}

/**
 * Evaluate one beat of a decoded TAP-02 netlist, matching `processor.step(id, state, inputs)` bit for bit.
 */
export function stepNetlist(decoded, stateBytes, inputBytes) {
  const { records, nIn, nOut, nState, totalSignals } = decoded;
  const s = new Uint8Array(totalSignals);
  s[0] = 0;
  s[1] = 1;

  const inBits = unpackBits(inputBytes, nIn);
  for (let i = 0; i < nIn; i++) {
    s[2 + i] = inBits[i];
  }

  const stateBits = unpackBits(stateBytes, nState);
  let stateIdx = 0;

  for (const r of records) {
    if (r.op === OP_NAND) {
      s[r.sig] = (s[r.a] & s[r.b]) ^ 1;
    } else if (r.op === OP_LATCH) {
      s[r.sig] = stateBits[stateIdx++];
    }
  }

  const newStateBits = new Uint8Array(nState);
  let nsIdx = 0;
  for (const r of records) {
    if (r.op === OP_LATCH) {
      newStateBits[nsIdx++] = s[r.d];
    }
  }

  const outBits = new Uint8Array(nOut);
  const outStart = totalSignals - nOut;
  for (let i = 0; i < nOut; i++) {
    outBits[i] = s[outStart + i];
  }

  return {
    newState: packBits(newStateBits),
    outputs: packBits(outBits),
  };
}
