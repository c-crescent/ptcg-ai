// One runner's share of a parallel batch: every opponent and switch, on this runner's own seeds, so all runners finish
// together. Experiment for docs/ai/garchomp.md.
//   node scripts/slice-runner.mjs price|verify <runner 1-5> <switches, comma-separated> <out folder>
// price: 8 games per opponent and switch, each changed play priced by audit.mjs. verify: 60 games per opponent, all the
// switches on together, against none.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [mode, runner, switches, out] = process.argv.slice(2);
const games = mode === 'price' ? 8 : 60;
const seed = 1000 + games * (Number(runner) - 1);
const deck = "Cynthia's Garchomp";
const opponents = ['Festival Lead', 'Dhelmise', 'Starmie Froslass', 'Hydrapple Meganium', 'Mega Venusaur'];
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
const started = new Date();
const run = (script, args, env = {}) =>
  execFileSync('node', [`scripts/${script}`, ...args.map(String)], {
    env: { ...process.env, WHY: '0', PAR_DECK: deck, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 1e9,
  });
const wins = (label) =>
  readFileSync(`.tune/${label}.jsonl`, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .map((g) => [g.seed, g.won ? 1 : 0]);
const results = [];
for (const [o, opp] of opponents.entries()) {
  const t = Date.now();
  const base = `r-base-${o}`;
  run('tune-par.mjs', [games, seed, 4, base], { PAR_OPP: opp });
  for (const exp of mode === 'price' ? switches.split(',') : [switches]) {
    const label = `r-${exp.replaceAll(',', '+')}-${o}`;
    run('tune-par.mjs', [games, seed, 4, label], { PAR_OPP: opp, EXP: exp, PAR_SIDE: 'subject', PAR_BASE: base });
    const row = { opp, exp, base: wins(base), on: wins(label) };
    if (mode === 'price') {
      run('audit.mjs', [label, '--jobs', '4']);
      row.audit = JSON.parse(readFileSync(`.tune/${label}.audit.json`, 'utf8')).games;
    }
    results.push(row);
  }
  console.log(`${opp}: ${Math.round((Date.now() - t) / 1000)} s`);
}
mkdirSync(out, { recursive: true });
const file = `${out}/${mode}-${runner}.json`;
const finished = new Date();
writeFileSync(file, JSON.stringify({ mode, runner, commit, seed, games, started, finished, results }));
console.log(`wrote ${file}, ${Math.round((finished - started) / 1000)} s`);
