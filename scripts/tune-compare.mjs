// Paired comparison of two sweeps over the same seeds (.tune/<a>.jsonl vs .tune/<b>.jsonl):
//   node scripts/tune-compare.mjs base variant
// Games are deterministic, so only games where a changed decision came up can differ; the flips give the
// difference and its standard error far tighter than two independent win rates.
import { readFileSync } from 'node:fs';

const load = (label) =>
  readFileSync(`.tune/${label}.jsonl`, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
const [a, b] = process.argv.slice(2).map(load);
const byIndex = new Map(a.map((g) => [g.i, g]));
let gained = 0;
let lost = 0;
let same = 0;
let n = 0;
for (const g of b) {
  const base = byIndex.get(g.i);
  if (!base) continue;
  n += 1;
  if (!!g.won === !!base.won) same += 1;
  else if (g.won) gained += 1;
  else lost += 1;
}
const diff = (100 * (gained - lost)) / n;
const se = (100 * Math.sqrt(gained + lost)) / n;
const rate = (gs) => (100 * gs.filter((g) => g.won).length) / gs.length;
console.log(
  `${process.argv[3]} vs ${process.argv[2]}: ${rate(b).toFixed(1)} vs ${rate(a).toFixed(1)} | ` +
    `diff ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} ± ${se.toFixed(1)} (flips +${gained} -${lost}, same ${same} of ${n})`,
);
