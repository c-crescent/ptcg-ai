// Parallel self-play sweep: builds src/ai/tune/record.ts once (Vite, SSR) and plays the games in worker threads
// that each take the next game as they finish one.
//   node scripts/tune-par.mjs [n=1000] [seed=1000] [jobs=4] [label]
// Env passes through (EXP=... for experiment switches, PAR_DECK / PAR_OPP for the decks).
// Writes every game to .tune/<label>.jsonl and prints a summary.
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';

const [n = 1000, seed = 1000, jobs = 4, label = `run-${Date.now()}`] = process.argv.slice(2);
const N = Number(n);
// Hard cap: never more than 10 cores.
const J = Math.min(10, Math.max(1, Number(jobs)));
const subject = process.env.PAR_DECK ?? 'Dragapult';
const opponent = process.env.PAR_OPP ?? 'Mega Lucario';

/** The newest modification time under these paths (the sources the build is made from). */
function newest(paths) {
  let most = 0;
  for (const path of paths) {
    const stat = statSync(path);
    if (stat.isDirectory()) most = Math.max(most, newest(readdirSync(path).map((name) => join(path, name))));
    else most = Math.max(most, stat.mtimeMs);
  }
  return most;
}

/** A build of record.ts, made again only when a source is newer. Built aside and moved in, so runs can share it. */
async function bundle() {
  const dir = resolve('.tune/build');
  const file = join(dir, 'record.js');
  let built = 0;
  try {
    built = statSync(file).mtimeMs;
  } catch {}
  if (built > newest(['src', 'package.json'])) return file;
  const { build } = await import('vite');
  const temp = resolve(`.tune/build-${process.pid}`);
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: { ssr: 'src/ai/tune/record.ts', outDir: temp, emptyOutDir: true, minify: false },
  });
  rmSync(dir, { recursive: true, force: true });
  renameSync(temp, dir);
  return file;
}

const t0 = Date.now();
const file = await bundle();
const games = [];
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(J, N) }, () =>
    new Promise((done, fail) => {
      const worker = new Worker(new URL('./par-worker.mjs', import.meta.url), {
        workerData: { bundle: file, subject, opponent, seed: Number(seed) },
      });
      const give = () => worker.postMessage(next < N ? next++ : null);
      worker.on('message', (message) => {
        if (message.error) {
          fail(new Error(`game ${message.index}: ${message.error}`));
          worker.terminate();
          return;
        }
        if (message.game) games.push(message.game);
        give();
      });
      worker.on('error', fail);
      worker.on('exit', () => done());
    }),
  ),
);
games.sort((a, b) => a.i - b.i);
mkdirSync('.tune', { recursive: true });
writeFileSync(`.tune/${label}.jsonl`, games.map((g) => JSON.stringify(g)).join('\n') + '\n');
const rate = (gs) => (100 * gs.filter((g) => g.won).length) / Math.max(1, gs.length);
const win = rate(games);
const se = Math.sqrt((win / 100) * (1 - win / 100) / games.length) * 100;
const summary = {
  label,
  exp: process.env.EXP ?? '',
  n: games.length,
  win: +win.toFixed(1),
  se: +se.toFixed(1),
  winFirst: +rate(games.filter((g) => g.first)).toFixed(1),
  winSecond: +rate(games.filter((g) => !g.first)).toFixed(1),
  noResult: games.filter((g) => g.won === null).length,
  turns: +(games.reduce((s, g) => s + g.turns, 0) / games.length).toFixed(1),
  prizesFor: +(games.reduce((s, g) => s + g.pf, 0) / games.length).toFixed(2),
  prizesAgainst: +(games.reduce((s, g) => s + g.pa, 0) / games.length).toFixed(2),
  secs: Math.round((Date.now() - t0) / 1000),
};
console.log('SUMMARY ' + JSON.stringify(summary));
