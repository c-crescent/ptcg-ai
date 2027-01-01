// Fits what the Journey bot thinks a position is worth (src/journey/bot/weights.json) to how its test games ended.
//   node scripts/journey-fit.mjs <label> [<label> ...] [--pull 4] [--write]
// Takes the runs of scripts/journey-games.mjs (best with a=all b=all), keeps one game in five aside to check on, and pulls
// each weight towards the one in use with `--pull`. Prints the fit before and after; `--write` keeps it.
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const at = args.indexOf('--pull');
const pull = at >= 0 ? Number(args.splice(at, 2)[1]) : 4;
const write = args.includes('--write');
const file = 'src/journey/bot/weights.json';
const before = JSON.parse(readFileSync(file, 'utf8'));
const names = Object.keys(before);
const rows = { train: [], check: [] };
for (const label of args.filter((a) => a !== '--write'))
  for (const { won, seed, lessons } of JSON.parse(
    readFileSync(`.tune/journey/${label}.lessons.json`, 'utf8'),
  )) {
    if (!won) continue;
    for (const { who, parts, fixed } of lessons)
      (seed % 5 === 0 ? rows.check : rows.train).push({ x: parts, fixed, y: who === won ? 1 : 0 });
  }
const odds = (w, { x, fixed }) =>
  1 / (1 + Math.exp(-x.reduce((sum, v, i) => sum + v * w[i], fixed)));
const loss = (w, list) =>
  list.reduce((sum, row) => {
    const p = Math.min(1 - 1e-6, Math.max(1e-6, odds(w, row)));
    return sum - Math.log(row.y ? p : 1 - p);
  }, 0) / list.length;
const right = (w, list) =>
  list.filter((row) => odds(w, row) > 0.5 === (row.y === 1)).length / list.length;

/** Solves A x = b (A small, symmetric and positive). */
function solve(A, b) {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i += 1) {
    let best = i;
    for (let j = i + 1; j < n; j += 1) if (Math.abs(m[j][i]) > Math.abs(m[best][i])) best = j;
    [m[i], m[best]] = [m[best], m[i]];
    for (let j = 0; j < n; j += 1) {
      if (j === i) continue;
      const f = m[j][i] / m[i][i];
      for (let k = i; k <= n; k += 1) m[j][k] -= f * m[i][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

const start = names.map((name) => before[name]);
let w = [...start];
// (Newton's method. The turns of one game end alike: they count as about a fifth of their number.)
const share = 0.2;
for (let step = 0; step < 15; step += 1) {
  const H = names.map((_, i) => names.map((__, j) => (i === j ? pull : 0)));
  const g = names.map((_, i) => pull * (start[i] - w[i]));
  for (const row of rows.train) {
    const p = odds(w, row);
    const weight = share * p * (1 - p);
    row.x.forEach((xi, i) => {
      if (xi === 0) return;
      g[i] += share * (row.y - p) * xi;
      row.x.forEach((xj, j) => (H[i][j] += weight * xi * xj));
    });
  }
  const move = solve(H, g);
  w = w.map((value, i) => value + move[i]);
}
console.log(`${rows.train.length} positions to fit, ${rows.check.length} to check on`);
for (const [name, weights] of [
  ['before', start],
  ['after', w],
])
  console.log(
    `${name.padEnd(7)} log-loss ${loss(weights, rows.check).toFixed(4)}, right ${(100 * right(weights, rows.check)).toFixed(1)}% (fitted: ${loss(weights, rows.train).toFixed(4)})`,
  );
names.forEach((name, i) =>
  console.log(name.padEnd(12), start[i].toFixed(2).padStart(7), w[i].toFixed(2).padStart(7)),
);
if (write) {
  writeFileSync(
    file,
    `${JSON.stringify(Object.fromEntries(names.map((name, i) => [name, Number(w[i].toFixed(3))])), null, 2)}\n`,
  );
  console.log(`written to ${file}`);
}
