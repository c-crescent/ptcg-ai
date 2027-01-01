// Parallel self-play sweep: builds src/ai/tune/record.ts once (Vite, SSR) and plays the games in worker threads
// that each take the next game as they finish one.
//   node scripts/tune-par.mjs [n=1000] [seed=1000] [jobs=4] [label]
// Env passes through (EXP=... for experiment switches, PAR_DECK / PAR_OPP for the decks).
// Both decks must have a bot plan of their own (planned-decks.mjs); otherwise it refuses to play.
// Writes every game to .tune/<label>.jsonl, its moves, switch reads and why the bot made each move (src/ai/why.ts;
// WHY=0 leaves the reasons out) to .tune/<label>.trace.jsonl, and prints a summary. scripts/tune-digest.mjs reads them.
// PAR_SIDE=subject: the switches are on for the PAR_DECK side only (scripts/audit.mjs needs it; a mirror match then
// measures them on their own).
// PAR_BASE=<label>: a run of the same code with fewer switches on (the baseline). A game in which the bots never
// read a switch this run adds is the same game: its record is copied, not played. Otherwise the baseline's moves
// are replayed up to the first such read, and the bots play from there. Only with the same build, decks, first
// seed and games; otherwise every game is played. PAR_VERIFY=1 plays every game whole too and stops on any
// difference.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { requirePlans } from './planned-decks.mjs';

const [n = 1000, seed = 1000, jobs = 4, label = `run-${Date.now()}`] = process.argv.slice(2);
const N = Number(n);
// Hard cap: never more than 10 cores.
const J = Math.min(10, Math.max(1, Number(jobs)));
const subject = process.env.PAR_DECK ?? 'Dragapult';
const opponent = process.env.PAR_OPP ?? 'Mega Lucario';
await requirePlans(subject, opponent);

/** The newest modification time under these paths (the sources the build is made from). */
function newest(paths) {
  let most = 0;
  for (const path of paths) {
    const stat = statSync(path);
    if (stat.isDirectory())
      most = Math.max(most, newest(readdirSync(path).map((name) => join(path, name))));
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
    build: { ssr: 'src/ai/tune/record.ts', target: 'node20', outDir: temp, emptyOutDir: true, minify: false },
  });
  rmSync(dir, { recursive: true, force: true });
  renameSync(temp, dir);
  return file;
}

const switchList = (text) =>
  (text ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const t0 = Date.now();
const file = await bundle();
const build = createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 12);
const exp = switchList(process.env.EXP).sort().join(',');
const side = process.env.PAR_SIDE === 'subject' ? { side: 'subject' } : {};
const header = { exp, deck: subject, opp: opponent, seed: Number(seed), build, ...side };

/** The baseline's games and traces by index, and the switches this run adds; null when it can't be used. */
function baseline(base) {
  const traceFile = `.tune/${base}.trace.jsonl`;
  const gamesFile = `.tune/${base}.jsonl`;
  if (!existsSync(traceFile) || !existsSync(gamesFile)) {
    console.error(`PAR_BASE ${base}: no games or trace, playing every game`);
    return null;
  }
  const [head, ...lines] = readFileSync(traceFile, 'utf8').trim().split('\n');
  const them = JSON.parse(head);
  const mine = switchList(exp);
  const theirs = switchList(them.exp);
  const why =
    them.build !== build
      ? 'another build of the code'
      : // (A one-sided run doesn't keep what the other side read; a run with no switches on serves either way.)
        them.side !== side.side && (them.side || them.exp)
        ? 'switches on for other sides'
        : them.deck !== subject || them.opp !== opponent || them.seed !== Number(seed)
          ? 'other decks or seeds'
          : !theirs.every((name) => mine.includes(name))
            ? `a switch on there and off here (${them.exp})`
            : '';
  if (why) {
    console.error(`PAR_BASE ${base}: ${why}, playing every game`);
    return null;
  }
  const traces = new Map(lines.map((line) => JSON.parse(line)).map((t) => [t.i, t]));
  const records = new Map(
    readFileSync(gamesFile, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .map((g) => [g.i, g]),
  );
  return { traces, records, added: mine.filter((name) => !theirs.includes(name)) };
}

const base = process.env.PAR_BASE ? baseline(process.env.PAR_BASE) : null;
const verify = !!process.env.PAR_VERIFY;
const { divergesAt } = base ? await import(pathToFileURL(file).href) : {};
const games = [];
const traces = [];
let next = 0;
let skipped = 0;
let replayed = 0;
let replayedMoves = 0; // moves taken from the baseline's trace, of
let replayedOf = 0; // all the moves of the replayed games

/** The next game for a worker: its index, and what the baseline says of it. Skipped games are filled in here. */
function nextJob() {
  while (next < N) {
    const index = next++;
    const trace = base?.traces.get(index);
    const record = base?.records.get(index);
    if (!trace || !record) return { index };
    const liveFrom = divergesAt(trace, base.added);
    if (liveFrom === Infinity) {
      skipped += 1;
      if (verify) return { index, expect: record };
      games.push(record);
      traces.push(trace);
      continue;
    }
    replayed += 1;
    replayedMoves += liveFrom;
    replayedOf += trace.moves.length;
    return { index, replay: { trace, liveFrom } };
  }
  return null;
}

await Promise.all(
  Array.from(
    { length: Math.min(J, N) },
    () =>
      new Promise((done, fail) => {
        const worker = new Worker(new URL('./par-worker.mjs', import.meta.url), {
          workerData: { bundle: file, subject, opponent, seed: Number(seed), verify },
        });
        const give = () => worker.postMessage(nextJob());
        worker.on('message', (message) => {
          if (message.error) {
            fail(new Error(`game ${message.index}: ${message.error}`));
            worker.terminate();
            return;
          }
          if (message.game) {
            games.push(message.game);
            traces.push({ i: message.index, ...message.trace });
          }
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
traces.sort((a, b) => a.i - b.i);
writeFileSync(
  `.tune/${label}.trace.jsonl`,
  [header, ...traces].map((t) => JSON.stringify(t)).join('\n') + '\n',
);
const rate = (gs) => (100 * gs.filter((g) => g.won).length) / Math.max(1, gs.length);
const win = rate(games);
const se = Math.sqrt(((win / 100) * (1 - win / 100)) / games.length) * 100;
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
  ...(base
    ? {
        base: process.env.PAR_BASE,
        skipped,
        replayed,
        replayedShare: +((100 * replayedMoves) / Math.max(1, replayedOf)).toFixed(0),
        ...(verify ? { verified: true } : {}),
      }
    : {}),
};
writeFileSync(`.tune/${label}.summary.json`, JSON.stringify(summary) + '\n');
console.log('SUMMARY ' + JSON.stringify(summary));
