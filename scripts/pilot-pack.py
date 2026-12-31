#!/usr/bin/env python3
"""Packs a fitted pilot net for the app: python3 scripts/pilot-pack.py <net.json> <out.json>
The first layer (nearly all of it) becomes one byte a weight, scaled per hidden unit (unpack in src/ai/pilot/net.ts)."""
import base64, json, sys
import numpy as np
f = json.load(open(sys.argv[1])); out = dict(vocabulary=f['vocabulary'], size=f['size'], h1=f['h1'], h2=f['h2'], nets=[])
r = lambda v: [round(float(q), 4) for q in v]
for n in f['nets']:
    w = np.array(n['w1']).reshape(f['size'], f['h1']); scale = np.maximum(np.abs(w).max(0), 1e-6) / 127
    out['nets'].append(dict(w1=base64.b64encode(np.round(w / scale).astype(np.int8).tobytes()).decode(), scale=[float(f'{q:.5g}') for q in scale],
                            b1=r(n['b1']), w2=r(n['w2']), b2=r(n['b2']), w3=r(n['w3']), b3=round(n['b3'], 4)))
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':')); open(sys.argv[2], 'a').write('\n')
