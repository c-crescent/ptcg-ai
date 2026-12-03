// Parallel self-play sweep: runs src/ai/tune/par.test.ts in several processes and adds the shards up.
//   node scripts/tune-par.mjs [n=1000] [seed=1000] [jobs=4] [label]
// Env passes through (EXP=... for experiment switches, PAR_DECK / PAR_OPP for the decks).
// Writes every game to .tune/<label>.jsonl and prints a summary.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const [n = 1000, seed = 1000, jobs = 4, label = `run-${Date.now()}`] = process.argv.slice(2);
const N = Number(n);
// Hard cap: never more than 10 cores.
const J = Math.min(10, Math.max(1, Number(jobs)));
const per = Math.ceil(N / J);

function shard(from, to) {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['vitest', 'run', 'src/ai/tune/par.test.ts'], {
      env: { ...process.env, PAR: '1', PAR_FROM: String(from), PAR_TO: String(to), PAR_SEED: String(seed) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => {
      const games = out
        .split('\n')
        .filter((l) => l.startsWith('GAME '))
        .map((l) => JSON.parse(l.slice(5)));
      if (games.length !== to - from) reject(new Error(`shard ${from}-${to}: ${games.length} games, code ${code}\n${out.slice(-3000)}\n${err.slice(-3000)}`));
      else resolve(games);
    });
  });
}

const t0 = Date.now();
const shards = [];
for (let j = 0; j < J; j += 1) {
  const from = j * per;
  const to = Math.min(N, from + per);
  if (from < to) shards.push(shard(from, to));
}
const games = (await Promise.all(shards)).flat().sort((a, b) => a.i - b.i);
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
