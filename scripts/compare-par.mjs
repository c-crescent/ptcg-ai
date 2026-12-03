// Paired comparison of two self-play runs over the same seeds (see tune-par.mjs: the same n and seed give the same
// games, so each game is a pair of the old and the new bot on one shuffle).
//   node scripts/compare-par.mjs <labelA> <labelB>
// Prints the win rate difference B - A with its paired standard error, at each prefix of the run (so a screen at
// 200 or 300 games can be read off a 1000-game pair), and how many games changed result.
import { commonSeeds, loadRun, paired, verdict } from './paired.mjs';

const [a, b] = process.argv.slice(2);
if (!a || !b) {
  console.error('usage: node scripts/compare-par.mjs <labelA> <labelB>');
  process.exit(1);
}
const A = loadRun(`.tune/${a}.jsonl`);
const B = loadRun(`.tune/${b}.jsonl`);
const seeds = commonSeeds(A, B);
const stats = (keys) => paired(A, B, keys);

const f = (x) => x.toFixed(1).padStart(5);
console.log(`${a} -> ${b} (${seeds.length} paired games)`);
console.log('  games    A      B    diff   ±paired  ±unpaired  won→lost lost→won  verdict');
const sizes = [...new Set([100, 200, 300, 500, 1000, seeds.length])].filter((size) => size <= seeds.length);
for (const size of sizes) {
  const s = stats(seeds.slice(0, size));
  console.log(
    `  ${String(s.n).padStart(5)} ${f(s.a)}  ${f(s.b)}  ${f(s.diff)}   ${f(s.se)}     ${f(s.unpaired)}    ${String(s.lost).padStart(6)}   ${String(s.gained).padStart(6)}   ${verdict(s.z)}`,
  );
}
