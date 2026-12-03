// Paired comparison of two self-play runs over the same seeds (see tune-par.mjs: the same n and seed give the same
// games, so each game is a pair of the old and the new bot on one shuffle).
//   node scripts/compare-par.mjs <labelA> <labelB>
// Prints the win rate difference B - A with its paired standard error, at each prefix of the run (so a screen at
// 200 or 300 games can be read off a 1000-game pair), and how many games changed result.
import { readFileSync } from 'node:fs';

const [a, b] = process.argv.slice(2);
if (!a || !b) {
  console.error('usage: node scripts/compare-par.mjs <labelA> <labelB>');
  process.exit(1);
}
const load = (label) =>
  new Map(
    readFileSync(`.tune/${label}.jsonl`, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .map((game) => [game.seed, game]),
  );
const A = load(a);
const B = load(b);
const seeds = [...A.keys()].filter((seed) => B.has(seed)).sort((x, y) => x - y);
const won = (game) => (game.won ? 1 : 0);

function stats(keys) {
  const d = keys.map((seed) => won(B.get(seed)) - won(A.get(seed)));
  const n = d.length;
  const mean = d.reduce((s, x) => s + x, 0) / n;
  const variance = d.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1);
  const se = Math.sqrt(variance / n);
  // The unpaired standard error, for comparison: two independent runs of n games.
  const pa = keys.reduce((s, k) => s + won(A.get(k)), 0) / n;
  const pb = keys.reduce((s, k) => s + won(B.get(k)), 0) / n;
  const unpaired = Math.sqrt((pa * (1 - pa) + pb * (1 - pb)) / n);
  return {
    n,
    a: 100 * pa,
    b: 100 * pb,
    diff: 100 * mean,
    se: 100 * se,
    unpaired: 100 * unpaired,
    gained: d.filter((x) => x > 0).length,
    lost: d.filter((x) => x < 0).length,
  };
}

const f = (x) => x.toFixed(1).padStart(5);
console.log(`${a} -> ${b} (${seeds.length} paired games)`);
console.log('  games    A      B    diff   ±paired  ±unpaired  won→lost lost→won  verdict');
const sizes = [...new Set([100, 200, 300, 500, 1000, seeds.length])].filter((size) => size <= seeds.length);
for (const size of sizes) {
  const s = stats(seeds.slice(0, size));
  const z = s.se > 0 ? s.diff / s.se : 0;
  const verdict = Math.abs(z) >= 2 ? (z > 0 ? 'better' : 'worse') : 'no clear change';
  console.log(
    `  ${String(s.n).padStart(5)} ${f(s.a)}  ${f(s.b)}  ${f(s.diff)}   ${f(s.se)}     ${f(s.unpaired)}    ${String(s.lost).padStart(6)}   ${String(s.gained).padStart(6)}   ${verdict}`,
  );
}
