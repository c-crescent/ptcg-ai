// The blunder scan (src/ai/tune/oracle.ts) over a self-play run's lost games: each main-phase decision of the losing
// subject is replayed, every legal move is rolled out a few turns by the greedy bot on both sides, and the decisions
// where another move did clearly better are listed by regret (Prize difference). Offline only, and CPU-heavy.
//   node scripts/oracle.mjs <label> [--games 10] [--jobs 4] [--seeds 12] [--screen 3] [--keep 3] [--turns 3] [--score prizes|eval] [--min 1] [--focus 2]
// --focus N judges only each lost game's N turning points (the subject's turns after which the eval's win chance fell
// most, src/ai/tune/turningPoints.ts) instead of every turn: far fewer decisions, so far less time.
// Reads .tune/<label>.trace.jsonl and .tune/<label>.jsonl (scripts/tune-par.mjs).
// --score eval scores a rollout's end by the learned eval's win chance (src/ai/evalModel.ts) instead of the Prize
// difference, so a regret is in win chance (0..1; listed from --min 0.1). Writes .tune/<label>.oracle.json,
// which scripts/tune-digest.mjs then shows as "Turns the oracle doubts" (run the digest after this). --games takes
// the first N lost games (0: all). The rollouts are the current bot: run it on the build that played the games.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { bundleEntry } from './bundle.mjs';
import { requirePlans } from './planned-decks.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? Number(args[at + 1]) : fallback;
};
const label = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!label) {
  console.error(
    'usage: node scripts/oracle.mjs <label> [--games 10] [--jobs 4] [--seeds 12] [--screen 3] [--keep 3] [--turns 3] [--score prizes|eval] [--min 1] [--focus 2]',
  );
  process.exit(1);
}
const games = flag('games', 10);
// Hard cap: never more than 10 cores.
const jobs = Math.min(10, Math.max(1, flag('jobs', 4)));
const settings = {
  seeds: flag('seeds', 12),
  screenSeeds: flag('screen', 3),
  keep: flag('keep', 3),
  turns: flag('turns', 3),
  score: args.includes('--score') ? args[args.indexOf('--score') + 1] : 'prizes',
  focus: flag('focus', 0),
};
if (!['prizes', 'eval'].includes(settings.score)) {
  console.error('--score is prizes or eval');
  process.exit(1);
}
// (A Prize with the Prize score, a tenth of a win chance with the eval's.)
const minRegret = flag('min', settings.score === 'eval' ? 0.1 : 1);

const lines = (path) =>
  readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
const traceFile = `.tune/${label}.trace.jsonl`;
const gamesFile = `.tune/${label}.jsonl`;
if (!existsSync(traceFile) || !existsSync(gamesFile)) {
  console.error(`no ${traceFile} or ${gamesFile}: play it with scripts/tune-par.mjs first`);
  process.exit(1);
}
const [head, ...traces] = lines(traceFile);
await requirePlans(head.deck, head.opp);
const lost = new Set(
  lines(gamesFile)
    .filter((r) => r.won === false)
    .map((r) => r.i),
);
let todo = traces.filter((t) => lost.has(t.i)).sort((a, b) => a.i - b.i);
if (games > 0) todo = todo.slice(0, games);
if (todo.length === 0) {
  console.error(`no lost games in ${gamesFile}`);
  process.exit(1);
}

const t0 = Date.now();
const bundle = await bundleEntry('src/ai/tune/oracle.ts', 'build-oracle');
console.error(
  `${head.deck} vs ${head.opp}: judging ${todo.length} lost games in ${jobs} threads ` +
    `(${settings.seeds} guesses, ${settings.turns} turns, scored by ${settings.score}` +
    `${settings.focus ? `, only the ${settings.focus} biggest falls of each` : ''})...`,
);

const results = [];
const failed = [];
await new Promise((done) => {
  let next = 0;
  let running = 0;
  const give = (worker) => {
    if (next >= todo.length) {
      worker.postMessage(null);
      return;
    }
    const trace = todo[next++];
    running += 1;
    worker.postMessage({ index: trace.i, moves: trace.moves });
  };
  const workers = Math.min(jobs, todo.length);
  let alive = workers;
  for (let k = 0; k < workers; k += 1) {
    const worker = new Worker(resolve('scripts/oracle-worker.mjs'), {
      workerData: { bundle, head, settings },
    });
    worker.on('message', (msg) => {
      if (msg.ready) return give(worker);
      running -= 1;
      if (msg.error) failed.push(`game ${msg.index}: ${msg.error.split('\n')[0]}`);
      else {
        results.push(msg);
        console.error(
          `  game ${msg.index}: ${msg.decisions} decisions, ${msg.doubts.length} doubted, ${Math.round(msg.ms / 1000)}s ` +
            `(${results.length + failed.length}/${todo.length})`,
        );
      }
      give(worker);
    });
    worker.on('error', (error) => {
      failed.push(String(error));
      alive -= 1;
      if (alive === 0) done();
    });
    worker.on('exit', () => {
      alive -= 1;
      if (alive <= 0) done();
    });
  }
});

const all = results.flatMap((r) => r.doubts);
const { worthReading } = await import(pathToFileURL(bundle).href);
const listed = all
  .filter((d) => worthReading(d, minRegret))
  .sort((a, b) => b.regret - a.regret || a.game - b.game || a.move - b.move);
const out = {
  label,
  head,
  settings: { ...settings, minRegret },
  games: results.map((r) => r.index).sort((a, b) => a - b),
  decisions: results.reduce((n, r) => n + r.decisions, 0),
  doubted: all.length,
  failed,
  doubts: listed,
};
writeFileSync(`.tune/${label}.oracle.json`, JSON.stringify(out) + '\n');
for (const d of listed.slice(0, 15))
  console.log(
    `game ${d.game} move ${d.move} (turn ${d.turn}): played ${d.played.text} (${d.played.mean}), ` +
      `prefers ${d.best.text} (${d.best.mean}), regret ${d.regret}, better on ${d.better}/${d.played.n}, worse on ${d.worse}`,
  );
console.log(
  `\n${listed.length} doubts worth reading of ${all.length} doubted, ${out.decisions} decisions in ${results.length} games` +
    `${failed.length ? `; ${failed.length} games failed (${failed[0]})` : ''}. ` +
    `${Math.round((Date.now() - t0) / 1000)}s. Written to .tune/${label}.oracle.json: ` +
    `node scripts/tune-digest.mjs ${label} shows them.`,
);
