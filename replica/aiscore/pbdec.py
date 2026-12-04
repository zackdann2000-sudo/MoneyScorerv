#!/usr/bin/env python3
"""Generic protobuf wire-format decoder (no .proto needed).

Usage:
  pbdec.py file.bin [maxdepth] [--paths]   decode a captured body
  pbdec.py --keys file.bin                 list the numeric paths seen (for mapping a schema)

Heuristic: a length-delimited field is decoded as a nested message only if its
payload parses cleanly and contains plausible field tags; otherwise it is shown
as text when printable, else as hex.
"""
import sys, json, re

PRINTABLE = re.compile(rb'^[\x09\x0a\x0d\x20-\x7e\xc2-\xf4\x80-\xbf]*$')


def read_varint(b, i):
    v = 0
    s = 0
    while i < len(b):
        c = b[i]
        i += 1
        v |= (c & 0x7F) << s
        if not c & 0x80:
            return v, i
        s += 7
        if s > 63:
            raise ValueError('varint too long')
    raise ValueError('truncated varint')


def try_message(b):
    """Return list of (field, wire, value) if b parses as a message (tolerates trailing padding)."""
    i, out = 0, []
    while i < len(b):
        start = i
        try:
            key, i = read_varint(b, i)
        except ValueError:
            break
        field, wire = key >> 3, key & 7
        if field == 0 or field > 2000:
            i = start
            break
        try:
            if wire == 0:
                v, i = read_varint(b, i)
                out.append((field, 0, v))
            elif wire == 1:
                if i + 8 > len(b):
                    i = start
                    break
                out.append((field, 1, b[i:i + 8].hex()))
                i += 8
            elif wire == 2:
                ln, i = read_varint(b, i)
                if i + ln > len(b):
                    i = start
                    break
                out.append((field, 2, b[i:i + ln]))
                i += ln
            elif wire == 5:
                if i + 4 > len(b):
                    i = start
                    break
                out.append((field, 5, b[i:i + 4].hex()))
                i += 4
            else:
                i = start
                break
        except ValueError:
            i = start
            break
        if len(out) > 200000:
            break
    # accept partial parses that consumed most of the buffer
    if out and (i >= len(b) - 8):
        return out
    return None


def decode(b, depth, maxdepth, path, keys, ancestors):
    if depth > maxdepth:
        return f'<{len(b)}B>'
    nested = try_message(b) if len(b) >= 2 else None
    if nested and len(b) >= 3 and len(b) not in ancestors and (_is_msg(b, 3) or depth == 0):
        ancestors = ancestors | {len(b)}
        d = {}
        for field, wire, val in nested:
            p = f'{path}.{field}'
            keys.add(p)
            if wire == 2:
                d.setdefault(field, []).append(decode(val, depth + 1, maxdepth, p, keys, ancestors))
            else:
                d.setdefault(field, []).append(val)
        return d
    if PRINTABLE.match(b):
        try:
            return b.decode('utf-8')
        except UnicodeDecodeError:
            pass
    if len(b) <= 12:
        try:
            return b.decode('utf-8')
        except UnicodeDecodeError:
            return b.hex()
    return f'<{len(b)}B>'


def _is_msg(b, rounds):
    """True when b really looks like a protobuf message, not a lucky byte blob."""
    if rounds <= 0 or len(b) < 2:
        return False
    nested = try_message(b)
    if not nested:
        return False
    printable = sum(1 for f, w, v in nested
                    if w == 2 and isinstance(v, bytes) and PRINTABLE.match(v))
    if printable / len(nested) > 0.55:
        return True
    varint = sum(1 for f, w, v in nested if w == 0)
    if varint / len(nested) > 0.5:
        return True
    for f, w, v in nested:
        if w == 2 and len(v) >= 2 and _is_msg(v, rounds - 1):
            return True
    return False


def main():
    args = sys.argv[1:]
    maxdepth = 8
    if '--keys' in args:
        args.remove('--keys')
    if '--depth' in args:
        i = args.index('--depth')
        maxdepth = int(args[i + 1])
        del args[i:i + 2]
    raw = open(args[0], 'rb').read()
    keys = set()
    tree = decode(raw, 0, maxdepth, '', keys, frozenset())
    if '--keys' in sys.argv:
        print('\n'.join(sorted(keys)))
        return
    print(json.dumps(tree, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
