#!/usr/bin/env python3
"""
Clean-room Python TAP-02 evaluator & exhaustive verifier for circuits/build/trackbadge-badge.json.
Independent cross-language check against TAP-02 §2-§5.
"""

import json
import pathlib
import sys

ARTIFACT = pathlib.Path(__file__).resolve().parent.parent / "build" / "trackbadge-badge.json"


def unpack_bits(data: bytes, n: int) -> list[int]:
    return [((data[i >> 3] >> (i & 7)) & 1) if (i >> 3) < len(data) else 0 for i in range(n)]


def pack_bits(bits: list[int]) -> bytes:
    out = bytearray((len(bits) + 7) // 8)
    for i, b in enumerate(bits):
        if b & 1:
            out[i >> 3] |= 1 << (i & 7)
    return bytes(out)


def decode_netlist(raw: bytes, n_in: int, n_out: int):
    records = []
    off = 0
    sig = 2 + n_in
    while off < len(raw):
        op = raw[off]
        off += 1
        if op == 0x00:  # NAND
            assert off + 6 <= len(raw), "truncated NAND"
            a = int.from_bytes(raw[off : off + 3], "big")
            b = int.from_bytes(raw[off + 3 : off + 6], "big")
            off += 6
            assert a < sig and b < sig, f"NAND future signal {a},{b} >= {sig}"
            records.append(("NAND", a, b, sig))
            sig += 1
        elif op == 0x01:  # LATCH
            assert off + 3 <= len(raw), "truncated LATCH"
            d = int.from_bytes(raw[off : off + 3], "big")
            off += 3
            records.append(("LATCH", d, sig))
            sig += 1
        else:
            raise ValueError(f"bad opcode {op:#x}")

    total_signals = sig
    assert 2 + n_in + n_out <= total_signals, "too few signals for outputs"
    n_state = 0
    for rec in records:
        if rec[0] == "LATCH":
            assert rec[1] < total_signals, "LATCH d out of range"
            n_state += 1
    return records, n_state, total_signals


def step(records, n_in, n_out, n_state, total_signals, state_bytes: bytes, input_bytes: bytes):
    s = [0] * total_signals
    s[0] = 0
    s[1] = 1
    in_bits = unpack_bits(input_bytes, n_in)
    for i in range(n_in):
        s[2 + i] = in_bits[i]

    st_bits = unpack_bits(state_bytes, n_state)
    st_i = 0
    for rec in records:
        if rec[0] == "NAND":
            _, a, b, out_sig = rec
            s[out_sig] = 1 - (s[a] & s[b])
        else:
            _, _, out_sig = rec
            s[out_sig] = st_bits[st_i]
            st_i += 1

    new_st = [s[rec[1]] for rec in records if rec[0] == "LATCH"]
    out_bits = s[total_signals - n_out : total_signals]
    return pack_bits(new_st), pack_bits(out_bits)


def expected(prev_revoked: int, dd: int, tr: int, dy: int, br: int):
    rev = prev_revoked | br
    if rev:
        return 1, 0, 1
    if dy >= 9 and tr >= 10 and dd <= 1:
        tier = 3
    elif dy >= 6 and tr >= 5 and dd <= 2:
        tier = 2
    elif dy >= 3 and tr >= 2 and dd <= 4:
        tier = 1
    else:
        tier = 0
    return 0, tier, 0


def main():
    art = json.loads(ARTIFACT.read_text())
    raw = bytes.fromhex(art["netlist"][2:])
    records, n_state, total_signals = decode_netlist(raw, art["nIn"], art["nOut"])
    assert n_state == art["nState"] == 1
    assert len(records) == art["gateCount"]

    checked = 0
    for prev_rev in (0, 1):
        st_bytes = bytes([prev_rev])
        for br in (0, 1):
            for dy in range(16):
                for tr in range(16):
                    for dd in range(16):
                        packed_in = (dd | (tr << 4) | (dy << 8) | (br << 12)).to_bytes(2, "little")
                        new_st, out_b = step(records, art["nIn"], art["nOut"], n_state, total_signals, st_bytes, packed_in)
                        got_ns = new_st[0]
                        got_tier = out_b[0] & 0x03
                        got_rev = (out_b[0] >> 2) & 0x01
                        exp_ns, exp_tier, exp_rev = expected(prev_rev, dd, tr, dy, br)
                        if (got_ns, got_tier, got_rev) != (exp_ns, exp_tier, exp_rev):
                            print(f"FAIL prev={prev_rev} dd={dd} tr={tr} dy={dy} br={br}: got={(got_ns,got_tier,got_rev)} exp={(exp_ns,exp_tier,exp_rev)}", file=sys.stderr)
                            sys.exit(1)
                        checked += 1

    print(f"Python TAP-02 verifier: PASS ({checked:,}/16,384 states matched, {len(records)} gates, {len(raw)} bytes)")


if __name__ == "__main__":
    main()
