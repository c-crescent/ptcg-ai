#!/usr/bin/env python3
"""Fits the pilot's value net (src/ai/pilot/net.ts) to its games (scripts/pilot-train.mjs).

  python3 scripts/pilot-fit.py <out.json> <label> [<label> ...] [--source <net.json>] [--rank 1] [--tau 0.25]
      [--nets 4] [--h1 48] [--h2 16] [--epochs 8] [--lam 0.8] [--decay 1]

It learns from two things at once:
- results: a position's target is the game's result, mixed with what the --source net thought of the later positions
  (TD(lambda)). One bit a game;
- comparisons (games played with lessons=N): the end a turn was played to should be worth more than the ends it could
  have been played to instead (a softmax over the turn's ends, --tau in logits). A dozen a turn. Where the ends carry a
  worth of their own ('q', from playing on), the softmax is fitted to those worths instead.
Every fifth game is held out for the numbers it prints. Needs numpy only.
"""
import argparse, json
import numpy as np

p = argparse.ArgumentParser()
p.add_argument('out'); p.add_argument('labels', nargs='+')
for name, kind, value in [('nets', int, 4), ('h1', int, 48), ('h2', int, 16), ('epochs', int, 8), ('lam', float, 0.8), ('source', str, None),
                          ('l2', float, 0.003), ('decay', float, 1.0), ('lr', float, 2e-3), ('drop', float, 0.1), ('seed', int, 1),
                          ('rank', float, 1.0), ('tau', float, 0.25), ('result', float, 1.0), ('grade', float, 0.3)]:
    p.add_argument('--' + name, type=kind, default=value)
a = p.parse_args()

# Rows are kept sparse: row i has the inputs idx[ptr[i]:ptr[i+1]].
idx, val, ptr = [], [], [0]
def row(s):
    idx.append(np.array(s['at'], np.int32)); val.append(np.array(s['x'], np.float32)); ptr.append(ptr[-1] + len(s['at']))
    return len(ptr) - 2
main, y, group, age, held, alts, worth, real = [], [], [], [], [], [], [], []
g = 0
for k, label in enumerate(a.labels):
    with open(f'.tune/pilot/{label}.jsonl') as f:
        head = json.loads(next(f)); vocab = head['vocabulary']; size = head['size']
        for line in f:
            game = json.loads(line)
            if game['won'] is None or not game['samples']: continue
            for s in game['samples']:
                main.append(row(s)); y.append(float(game['won'])); group.append(g)
                age.append(len(a.labels) - 1 - k); held.append(game['index'] % 20 < 4)
                real.append(0.0 if s.get('aside') else 1.0)
                more = s.get('alts') or []
                alts.append([row(q) for q in more])
                worth.append([s['q']] + [q['q'] for q in more] if more and 'q' in s else None)
            g += 1
idx = np.concatenate(idx); val = np.concatenate(val); ptr = np.array(ptr)
main = np.array(main); y = np.array(y, np.float32); group = np.array(group); held = np.array(held); real = np.array(real, np.float32)
w = a.decay ** np.array(age, np.float32); n = len(main)
def dense(rows):
    lens = ptr[rows + 1] - ptr[rows]; X = np.zeros((len(rows), size), np.float32)
    at = np.repeat(ptr[rows] - np.concatenate([[0], np.cumsum(lens)[:-1]]), lens) + np.arange(lens.sum())
    X[np.repeat(np.arange(len(rows)), lens), idx[at]] = val[at]
    return X
print(f'{g} games, {n} positions, {sum(map(len, alts))} comparisons, {size} inputs', flush=True)

def sig(z): return 1 / (1 + np.exp(-np.clip(z, -30, 30)))
def forward(net, X):
    h1 = np.maximum(X @ net['w1'] + net['b1'], 0); h2 = np.maximum(h1 @ net['w2'] + net['b2'], 0)
    return h1, h2, h2 @ net['w3'] + net['b3']
def logits(nets, rows):
    return np.concatenate([np.mean([forward(q, X)[2] for q in nets], axis=0) for X in (dense(rows[i:i + 4096]) for i in range(0, len(rows), 4096))])
old = None
if a.source:
    f = json.load(open(a.source))
    if f['size'] == size:
        old = [dict(w1=np.array(q['w1'], np.float32).reshape(size, f['h1']), b1=np.array(q['b1'], np.float32),
          w2=np.array(q['w2'], np.float32).reshape(f['h1'], f['h2']), b2=np.array(q['b2'], np.float32),
          w3=np.array(q['w3'], np.float32), b3=np.float32(q['b3'])) for q in f['nets']]
target = y.copy()
if old and a.lam < 1:
    v = sig(logits(old, main))
    after = -1
    for i in range(n - 1, -1, -1):  # (positions are in order within a game)
        if not real[i]: continue
        if after >= 0 and group[i] == group[after]: target[i] = a.lam * target[after] + (1 - a.lam) * v[after]
        after = i

grade = [None if q is None else np.log(np.clip(np.array(q), 0.01, 0.99) / (1 - np.clip(np.array(q), 0.01, 0.99))) for q in worth]
def goal(i):
    """What the softmax over a turn's ends should be."""
    if worth[i] is None: t = np.zeros(len(alts[i]) + 1, np.float32); t[0] = 1; return t
    z = grade[i] / a.tau; e = np.exp(z - z.max()); return (e / e.sum()).astype(np.float32)

def train(seed, picks, warm):
    rng = np.random.default_rng(seed)
    if warm is not None: net = {k: np.array(v, np.float32) for k, v in warm.items()}
    else:
        net = dict(w1=rng.normal(0, 0.1, (size, a.h1)), b1=np.zeros(a.h1), w2=rng.normal(0, 1 / np.sqrt(a.h1), (a.h1, a.h2)),
                   b2=np.zeros(a.h2), w3=rng.normal(0, 1 / np.sqrt(a.h2), a.h2), b3=np.zeros(()))
        net = {k: np.asarray(v, np.float32) for k, v in net.items()}
    m = {k: np.zeros_like(v) for k, v in net.items()}; s = {k: np.zeros_like(v) for k, v in net.items()}
    B = 96; steps = len(picks) // B + 1; total = a.epochs * steps; t = 0
    for epoch in range(a.epochs):
        for part in np.array_split(rng.permutation(picks), steps):
            rows = [main[part]]; spans = []; at = len(part)
            for j, i in enumerate(part):
                if alts[i]: rows.append(np.array(alts[i])); spans.append((j, i, at, at + len(alts[i]))); at += len(alts[i])
            X = dense(np.concatenate(rows))
            if a.drop: X *= (rng.random((1, size), np.float32) > a.drop) / (1 - a.drop)  # (the same inputs for all of a turn's ends)
            h1, h2, z = forward(net, X)
            d = np.zeros(len(z), np.float32)
            d[:len(part)] = a.result * (sig(z[:len(part)]) - target[part]) * w[part] * real[part] / len(part)
            for j, i, lo, hi in spans:
                q = np.concatenate([z[j:j + 1], z[lo:hi]]) / a.tau; e = np.exp(q - q.max()); e /= e.sum()
                r = (e - goal(i)) * (a.rank * w[i] / len(part)); d[j] += r[0]; d[lo:hi] += r[1:]
                if grade[i] is not None:  # (and each end is worth its grade)
                    q = (sig(np.concatenate([z[j:j + 1], z[lo:hi]])) - sig(grade[i])) * (a.grade / len(part)); d[j] += q[0]; d[lo:hi] += q[1:]
            gr = {'w3': h2.T @ d, 'b3': d.sum()}
            d2 = np.outer(d, net['w3']) * (h2 > 0); gr['w2'] = h1.T @ d2; gr['b2'] = d2.sum(0)
            d1 = (d2 @ net['w2'].T) * (h1 > 0); gr['w1'] = X.T @ d1; gr['b1'] = d1.sum(0)
            t += 1; lr = a.lr * min(1, t / 100) * 0.5 * (1 + np.cos(np.pi * t / total)) + 1e-5
            for k in net:
                m[k] = 0.9 * m[k] + 0.1 * gr[k]; s[k] = 0.999 * s[k] + 0.001 * gr[k] ** 2
                net[k] = np.asarray(net[k] - lr * (m[k] / (1 - 0.9 ** t) / (np.sqrt(s[k] / (1 - 0.999 ** t)) + 1e-7) + (a.l2 * net[k] if k[0] == 'w' else 0)), np.float32)
    return net

nets = []
fit = np.flatnonzero(~held)
for i in range(a.nets):
    # (Each net learns from its own draw of the games, so that they differ where little is known.)
    times = np.random.default_rng(a.seed * 100 + i).poisson(1, g)
    warm = old[i] if old and i < len(old) and old[i]['w1'].shape == (size, a.h1) and old[i]['w3'].shape == (a.h2,) else None
    nets.append(train(a.seed * 100 + i, np.repeat(fit, times[group[fit]]), warm))

def report(name, at):
    z = logits(nets, main[at]); k = real[at] > 0; lose = lambda z: -(y[at] * np.log(sig(z)) + (1 - y[at]) * np.log(1 - sig(z)))[k].mean()
    base = np.clip(y[~held].mean(), 0.01, 0.99); text = f'{name}: log-loss {lose(z):.4f} (constant {lose(np.full(len(at), np.log(base / (1 - base)))):.4f})'
    top = rank = ce = c = 0; gs, gr, lost, own, any_ = [], [], [], [], []
    for j, i in enumerate(at):
        if not alts[i]: continue
        q = np.concatenate([z[j:j + 1], logits(nets, np.array(alts[i]))]); t = goal(i); e = np.exp((q - q.max()) / a.tau); e /= e.sum()
        top += q.argmax() == t.argmax(); ce -= (t * np.log(e + 1e-9)).sum(); rank += len(q); c += 1
        if worth[i] is not None:
            v = np.array(worth[i]); gs.append(v - v.mean()); e = sig(q); gr.append((v - v.mean()) - (e - e.mean()))
            lost.append(v.max() - v[q.argmax()]); own.append(v.max() - v[0]); any_.append(v.max() - v.mean())
        if c == 1500: break
    if gs: text += f', grades explained {100 * (1 - np.concatenate(gr) .var() / np.concatenate(gs).var()):.0f} %, worth lost {100 * np.mean(lost):.1f} points a turn (the player {100 * np.mean(own):.1f}, one at random {100 * np.mean(any_):.1f})'
    if c: text += f', best end found {100 * top / c:.0f} % of {rank / c:.1f}, comparison loss {ce / c:.3f}'
    print(text, flush=True)
report('held out', np.flatnonzero(held)); report('training', fit[:4000])
r = lambda v: [round(float(q), 4) for q in np.asarray(v).ravel()]
json.dump(dict(vocabulary=vocab, size=size, h1=a.h1, h2=a.h2,
  nets=[dict(w1=r(q['w1']), b1=r(q['b1']), w2=r(q['w2']), b2=r(q['b2']), w3=r(q['w3']), b3=float(q['b3'])) for q in nets]), open(a.out, 'w'), separators=(',', ':'))
