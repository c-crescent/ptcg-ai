// What a switch is worth, from a few games (src/ai/tune/audit.ts): every play it changed in a self-play run is played
// on to the end of the game with the switch off, against the play it replaced, on the same guesses at the hidden cards.
//   EXP=<switch> PAR_SIDE=subject PAR_DECK=… PAR_OPP=… node scripts/tune-par.mjs 20 1000 4 <label>
//   node scripts/audit.mjs <label> [<label> …] [--playouts 16] [--jobs 4]
// Prints the win rate gained per game with its error, by kind of change, and the changes that lost the most.
// The run must be of the current build. Writes .tune/<label>.audit.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { bundleEntry } from './bundle.mjs';
import { requirePlans } from './planned-decks.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? Number(args[at + 1]) : fallback;
};
const labels = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (labels.length === 0) {
  console.error('usage: node scripts/audit.mjs <label> [<label> …] [--playouts 16] [--jobs 4]');
  process.exit(1);
}
const playouts = flag('playouts', 16);
// Hard cap: never more than 10 cores.
const jobs = Math.min(10, Math.max(1, flag('jobs', 4)));

const t0 = Date.now();
const bundle = await bundleEntry('src/ai/tune/audit.ts', 'build-audit');
const runs = labels.map((label) => {
  const [head, ...traces] = readFileSync(`.tune/${label}.trace.jsonl`, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  if (head.side !== 'subject')
    console.error(`${label}: played without PAR_SIDE=subject, so the total is only a rough guide`);
  return { label, head, traces };
});
await requirePlans(...runs.flatMap(({ head }) => [head.deck, head.opp]));

async function audit({ label, head, traces }) {
  const todo = traces.map(({ i, moves }) => ({ index: i, moves }));
  const games = [];
  await Promise.all(
    Array.from(
      { length: Math.min(jobs, todo.length) },
      () =>
        new Promise((done, fail) => {
          const worker = new Worker(new URL('./audit-worker.mjs', import.meta.url), {
            workerData: { bundle, head, playouts },
          });
          worker.on('message', (m) => {
            if (m.error) {
              fail(new Error(`game ${m.index}: ${m.error}`));
              worker.terminate();
              return;
            }
            if (m.changes) games.push(m);
            worker.postMessage(todo.shift() ?? null);
          });
          worker.on('error', fail);
          worker.on('exit', () => done());
        }),
    ),
  );
  games.sort((a, b) => a.index - b.index);
  writeFileSync(`.tune/${label}.audit.json`, JSON.stringify({ label, playouts, games }) + '\n');
  return games;
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
const error = (list) =>
  Math.sqrt(mean(list.map((x) => (x - mean(list)) ** 2)) / Math.max(1, list.length - 1));
const points = (x) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`;
const all = [];
for (const run of runs) {
  const games = await audit(run);
  const gains = games.map((g) => g.changes.reduce((sum, c) => sum + c.gain, 0));
  all.push(...games.map((g, i) => ({ ...g, label: run.label, gain: gains[i] })));
  console.log(
    `${run.label}: ${run.head.deck} vs ${run.head.opp}, EXP=${run.head.exp}: ${games.length} games, ` +
      `${games.reduce((n, g) => n + g.changes.length, 0)} changed plays, ` +
      `${points(mean(gains))} ± ${(100 * error(gains)).toFixed(1)} points of win rate`,
  );
}
if (runs.length > 1) {
  const gains = all.map((g) => g.gain);
  console.log(
    `all: ${all.length} games, ${points(mean(gains))} ± ${(100 * error(gains)).toFixed(1)}`,
  );
}
const changes = all.flatMap((g) => g.changes.map((c) => ({ ...c, label: g.label })));
const kinds = new Map();
for (const c of changes) {
  const kind = `${c.was.split(' ')[0]} -> ${c.now.split(' ')[0]}`;
  kinds.set(kind, [...(kinds.get(kind) ?? []), c.gain]);
}
console.log('\nby kind of change: how many, mean gain of one');
for (const [kind, gains] of [...kinds].sort((a, b) => b[1].length - a[1].length))
  console.log(
    `  ${kind.padEnd(38)} ${String(gains.length).padStart(3)}  ${points(mean(gains))} ± ${(100 * error(gains)).toFixed(1)}`,
  );
const worst = changes.filter((c) => c.gain < -c.se).sort((a, b) => a.gain - b.gain);
if (worst.length) console.log('\nthe changes that lost the most (read these on the board)');
for (const c of worst.slice(0, 8))
  console.log(
    `  ${points(c.gain)} ± ${(100 * c.se).toFixed(0)}  ${c.label} game ${c.game} turn ${c.turn} move ${c.move}: ${c.was} => ${c.now}`,
  );
console.log(`(${Math.round((Date.now() - t0) / 1000)} s)`);
