#!/usr/bin/env python3
"""Paired comparison of pilot batches on the same seeds: python3 scripts/pilot-compare.py <old>[,<old>…] <new>[,<new>…]"""
import json, sys
def load(labels):
    out = {}
    for k, label in enumerate(labels.split(',')):
        for line in list(open(f'.tune/pilot/{label}.jsonl'))[1:]:
            g = json.loads(line); out[k, g['index']] = (g['opp'], 0.5 if g['won'] is None else float(g['won']))
    return out
a, b = load(sys.argv[1]), load(sys.argv[2]); both = sorted(a.keys() & b.keys())
def say(name, keys):
    d = [b[k][1] - a[k][1] for k in keys]; n = len(d); m = sum(d) / n; e = (sum((x - m) ** 2 for x in d) / max(1, n - 1) / n) ** 0.5
    print(f'{name:24} {n:5} games  {100 * sum(a[k][1] for k in keys) / n:5.1f} % -> {100 * sum(b[k][1] for k in keys) / n:5.1f} %  {100 * m:+5.1f} ± {100 * e:.1f}')
assert all(a[k][0] == b[k][0] for k in both)
for opp in sorted({a[k][0] for k in both}): say(opp, [k for k in both if a[k][0] == opp])
say('all', both)
