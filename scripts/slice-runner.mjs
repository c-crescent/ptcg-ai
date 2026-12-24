// Splits a tuning batch over cloud machines (the tuning-method skill, "On cloud machines: one lead, four runners").
// Each of the 5 slices plays every opponent and switch on its own fifth of the seeds, so all finish at about the same time:
// one opponent per machine doesn't (Festival Lead games take 3 times as long as Mega Venusaur's).
//   node scripts/slice-runner.mjs price  <slice 1-5> "<deck>" "<opponent>,<opponent>" <switch>,<switch> <folder>
//   node scripts/slice-runner.mjs verify <slice 1-5> "<deck>" "<opponent>,<opponent>" <switch>,<switch> <folder>
//   node scripts/slice-runner.mjs merge  price|verify <folder>
// price: seeds 1000-1039 of each opponent, each switch on its own, its changed plays priced by audit.mjs.
// verify: seeds 1000-1299 of each opponent, all the switches together against none.
// merge: the slices in the folder, put together. Of a verify batch also the seeds the pricing didn't use.
// Decks without a bot plan of their own are refused (planned-decks.mjs).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { requirePlans } from './planned-decks.mjs';

const SLICES = 5;
const FIRST_SEED = 1000;
/** Games per opponent, all slices together. A slice's share is a multiple of 4: seats and first turns stay balanced. */
const GAMES = { price: 40, verify: 300 };
const [mode, ...args] = process.argv.slice(2);

const usage = () => {
  console.error('usage: slice-runner.mjs price|verify <slice 1-5> "<deck>" "<opponents>" <switches> <folder>');
  console.error('       slice-runner.mjs merge price|verify <folder>');
  process.exit(1);
};
const list = (text) =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

async function play([slice, deck, opponentList, switchList, folder]) {
  const n = Number(slice);
  if (!folder || !Number.isInteger(n) || n < 1 || n > SLICES) usage();
  const opponents = list(opponentList);
  const switches = list(switchList);
  if (!opponents.length || !switches.length) usage();
  await requirePlans(deck, ...opponents);
  const games = GAMES[mode] / SLICES;
  const seed = FIRST_SEED + games * (n - 1);
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  const started = new Date();
  const run = (script, params, env = {}) =>
    execFileSync('node', [`scripts/${script}`, ...params.map(String)], {
      env: { ...process.env, WHY: '0', EXP: '', PAR_SIDE: '', PAR_BASE: '', PAR_DECK: deck, ...env },
      stdio: ['ignore', 'pipe', 'inherit'],
      maxBuffer: 1e9,
    });
  const wins = (label) =>
    readFileSync(`.tune/${label}.jsonl`, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .map((game) => [game.seed, game.won ? 1 : 0]);
  const results = [];
  for (const [o, opp] of opponents.entries()) {
    const base = `slice-${mode}-base-${o}`;
    run('tune-par.mjs', [games, seed, 4, base], { PAR_OPP: opp });
    for (const exp of mode === 'price' ? switches : [switches.join(',')]) {
      const label = `slice-${mode}-${exp.replaceAll(',', '+')}-${o}`;
      run('tune-par.mjs', [games, seed, 4, label], {
        PAR_OPP: opp,
        EXP: exp,
        PAR_SIDE: 'subject',
        PAR_BASE: base,
      });
      const row = { opp, exp, base: wins(base), on: wins(label) };
      if (mode === 'price') {
        run('audit.mjs', [label, '--jobs', 4]);
        row.audit = JSON.parse(readFileSync(`.tune/${label}.audit.json`, 'utf8')).games;
      }
      results.push(row);
    }
  }
  const finished = new Date();
  const file = `${folder}/${mode}-${n}.json`;
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, JSON.stringify({ slice: n, deck, commit, started, finished, results }) + '\n');
  console.log(`wrote ${file}, ${Math.round((finished - started) / 1000)} s`);
}

/** Mean and standard error, in points of win rate. */
function points(values) {
  if (!values.length) return '-';
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const spread = values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / Math.max(1, values.length - 1);
  return `${mean >= 0 ? '+' : ''}${(100 * mean).toFixed(1)} ± ${(100 * Math.sqrt(spread / values.length)).toFixed(1)}`;
}

function merge([batch, folder]) {
  if (!(batch in GAMES) || !folder) usage();
  const slices = [];
  for (let n = 1; n <= SLICES; n += 1) {
    const file = `${folder}/${batch}-${n}.json`;
    if (existsSync(file)) slices.push(JSON.parse(readFileSync(file, 'utf8')));
    else console.log(`MISSING ${file}`);
  }
  if (!slices.length) process.exit(1);
  for (const s of slices)
    console.log(`slice ${s.slice}: ${s.deck}, commit ${s.commit}, ${s.started} to ${s.finished}`);
  for (const key of ['commit', 'deck'])
    if (new Set(slices.map((s) => s[key])).size > 1) console.log(`WARNING: slices differ in ${key}`);
  const rows = slices.flatMap((s) => s.results);
  for (const exp of new Set(rows.map((r) => r.exp))) {
    console.log(`\n${exp}`);
    const pooled = { games: [], fresh: [], audit: [] };
    for (const opp of new Set(rows.map((r) => r.opp))) {
      const mine = rows.filter((r) => r.exp === exp && r.opp === opp);
      const pairs = mine.flatMap((r) => {
        const on = new Map(r.on);
        return r.base.map(([seed, won]) => ({ seed, was: won, now: on.get(seed), diff: on.get(seed) - won }));
      });
      const diffs = pairs.map((p) => p.diff);
      pooled.games.push(...diffs);
      pooled.fresh.push(...pairs.filter((p) => p.seed >= FIRST_SEED + GAMES.price).map((p) => p.diff));
      const rate = (key) => ((100 * pairs.reduce((sum, p) => sum + p[key], 0)) / pairs.length).toFixed(1);
      let line = `  ${opp.padEnd(22)} ${pairs.length} games  ${rate('was')} -> ${rate('now')}  ${points(diffs)}`;
      if (batch === 'price') {
        // (Games in which the switch changed nothing count as 0, listed by the audit or not.)
        const gains = mine.flatMap((r) => {
          const changed = r.audit.map((g) => g.changes.reduce((sum, c) => sum + c.gain, 0));
          return [...changed, ...Array(r.base.length - changed.length).fill(0)];
        });
        pooled.audit.push(...gains);
        const plays = mine.flatMap((r) => r.audit.flatMap((g) => g.changes)).length;
        line += `  audit ${points(gains)} (${plays} plays)`;
      }
      console.log(line);
    }
    console.log(`  all: ${points(pooled.games)}${batch === 'price' ? `, audit ${points(pooled.audit)}` : ''}`);
    if (batch === 'verify') console.log(`  all, seeds the pricing didn't use: ${points(pooled.fresh)}`);
  }
}

if (mode === 'price' || mode === 'verify') await play(args);
else if (mode === 'merge') merge(args);
else usage();
