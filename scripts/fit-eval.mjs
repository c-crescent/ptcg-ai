// Fits a logistic regression: the position at the end of a turn (src/ai/tune/features.ts) -> whether the subject won.
// Usage: node scripts/fit-eval.mjs <log.jsonl> [more.jsonl ...]   (logs from scripts/tune-par.mjs)
// Prints held-out quality (5 folds, split by game) against two simple baselines, then the weights, and writes
// .tune/eval-model.json (names, mean, std, weights, bias) for use as a scoring function.
import fs from 'node:fs';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node scripts/fit-eval.mjs <log.jsonl> [...]');
  process.exit(1);
}
const games = files.flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse));
const cols = games.find((g) => g.cols)?.cols;
if (!cols) {
  console.error('no rows in these logs (recorded before the feature rows existed)');
  process.exit(1);
}
const usable = games.filter((g) => g.rows?.length && g.won !== null);
const data = usable.flatMap((g, gi) => g.rows.map((x) => ({ x, y: g.won ? 1 : 0, game: gi })));
console.log(`${usable.length} games, ${data.length} positions, ${(100 * usable.filter((g) => g.won).length / usable.length).toFixed(1)}% won`);

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

// IRLS (Newton) with a small ridge on every weight but the bias. `use`: the feature indices to fit on.
function fit(rows, use, ridge = 1) {
  const mean = use.map((j) => rows.reduce((s, r) => s + r.x[j], 0) / rows.length);
  const std = use.map((j, k) => Math.sqrt(rows.reduce((s, r) => s + (r.x[j] - mean[k]) ** 2, 0) / rows.length) || 1);
  const z = (r) => [1, ...use.map((j, k) => (r.x[j] - mean[k]) / std[k])];
  const Z = rows.map(z);
  let w = new Array(use.length + 1).fill(0);
  for (let it = 0; it < 25; it++) {
    const g = new Array(w.length).fill(0);
    const H = w.map(() => new Array(w.length).fill(0));
    rows.forEach((r, i) => {
      const p = sigmoid(Z[i].reduce((s, v, k) => s + v * w[k], 0));
      const d = r.y - p;
      for (let a = 0; a < w.length; a++) {
        g[a] += d * Z[i][a];
        for (let b = 0; b < w.length; b++) H[a][b] += p * (1 - p) * Z[i][a] * Z[i][b];
      }
    });
    for (let a = 1; a < w.length; a++) {
      g[a] -= ridge * w[a];
      H[a][a] += ridge;
    }
    const step = solve(H, g);
    w = w.map((v, k) => v + step[k]);
    if (Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  return { w, mean, std, use, predict: (x) => sigmoid(w[0] + use.reduce((s, j, k) => s + (w[k + 1] * (x[j] - mean[k])) / std[k], 0)) };
}

const auc = (pairs) => {
  const sorted = [...pairs].sort((a, b) => a.p - b.p);
  let rank = 0, sum = 0, pos = 0;
  for (const s of sorted) { rank++; if (s.y) { sum += rank; pos++; } }
  const neg = sorted.length - pos;
  return (sum - (pos * (pos + 1)) / 2) / (pos * neg);
};
const logloss = (pairs) => -pairs.reduce((s, { p, y }) => s + (y ? Math.log(Math.max(p, 1e-9)) : Math.log(Math.max(1 - p, 1e-9))), 0) / pairs.length;

const idx = (name) => cols.indexOf(name);
const sets = {
  'turn only': [idx('turn')],
  'prizes only': [idx('me_prizes'), idx('opp_prizes')],
  'all features': cols.map((_, j) => j),
};
console.log('\nheld-out (5 folds by game):');
for (const [label, use] of Object.entries(sets)) {
  const out = [];
  for (let f = 0; f < 5; f++) {
    const model = fit(data.filter((r) => r.game % 5 !== f), use);
    for (const r of data.filter((r) => r.game % 5 === f)) out.push({ p: model.predict(r.x), y: r.y });
  }
  const acc = out.filter((o) => (o.p > 0.5) === !!o.y).length / out.length;
  console.log(`  ${label.padEnd(13)} AUC ${auc(out).toFixed(3)}  log loss ${logloss(out).toFixed(3)}  accuracy ${(100 * acc).toFixed(1)}%`);
}

const model = fit(data, sets['all features']);
console.log('\nweights (per standard deviation, so comparable; + means more wins):');
cols
  .map((name, j) => ({ name, w: model.w[j + 1], sd: model.std[j], mean: model.mean[j] }))
  .sort((a, b) => Math.abs(b.w) - Math.abs(a.w))
  .forEach((c) => console.log(`  ${c.name.padEnd(16)} ${c.w >= 0 ? '+' : ''}${c.w.toFixed(2)}   (1 unit = ${(c.w / c.sd >= 0 ? '+' : '')}${((100 * c.w) / c.sd / 4).toFixed(1)} points of win rate near 50%, mean ${c.mean.toFixed(1)})`));

fs.mkdirSync('.tune', { recursive: true });
fs.writeFileSync('.tune/eval-model.json', JSON.stringify({ cols, mean: model.mean, std: model.std, weights: model.w.slice(1), bias: model.w[0] }, null, 1));
console.log('\nwrote .tune/eval-model.json');
