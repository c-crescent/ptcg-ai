// A tuning session's starting point from one self-play run: misplay counts per 100 games, why the lost games were
// lost (src/ai/tune/turningPoints.ts), and the lost games' turns most worth reading (the flagged ones, then each lost
// game's turning point by the learned eval), with the board, the moves and why the bot made them, and a puzzle to keep.
//   node scripts/tune-digest.mjs <label> [--vs <earlier label>] [--top 8]
// Reads .tune/<label>.trace.jsonl and .tune/<label>.jsonl (written by scripts/tune-par.mjs). Writes
// .tune/<label>.digest.md (also printed), .tune/<label>.misplays.json (the counts, for a later --vs) and
// .tune/<label>.leads.json (the listed turns, for `node scripts/puzzle.mjs save --digest <label> --lead <n>`).
// With .tune/<label>.oracle.json (scripts/oracle.mjs, run first), it also lists the turns the oracle doubts.
// Plays the games back and judges other attacks with the current bot: run it on the build that played them.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bundleEntry } from './bundle.mjs';

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const label = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!label) {
  console.error('usage: node scripts/tune-digest.mjs <label> [--vs <earlier label>] [--top 8]');
  process.exit(1);
}
const vs = flag('--vs');
const top = Number(flag('--top') ?? 8);

/** A build of src/ai/tune/digest.ts, made again only when a source is newer. */
const bundleDigest = () => bundleEntry('src/ai/tune/digest.ts', 'build-digest');

const lines = (path) =>
  readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));

function load(name) {
  const traceFile = `.tune/${name}.trace.jsonl`;
  const gamesFile = `.tune/${name}.jsonl`;
  if (!existsSync(traceFile) || !existsSync(gamesFile)) {
    console.error(
      `no .tune/${name}.trace.jsonl or .tune/${name}.jsonl: play it with scripts/tune-par.mjs first`,
    );
    process.exit(1);
  }
  const [head, ...traces] = lines(traceFile);
  return { head, traces, records: lines(gamesFile) };
}

const t0 = Date.now();
const { digest } = await import(pathToFileURL(await bundleDigest()).href);
let prev;
if (vs) {
  const countsFile = `.tune/${vs}.misplays.json`;
  if (!existsSync(countsFile)) {
    const other = load(vs);
    const result = digest(vs, other.head, other.traces, other.records, { top: 0 });
    writeFileSync(countsFile, JSON.stringify(result.counts) + '\n');
  }
  prev = { label: vs, counts: JSON.parse(readFileSync(countsFile, 'utf8')) };
}
const { head, traces, records } = load(label);
// The blunder scan's doubts (scripts/oracle.mjs), when it was run on this very run.
let oracle;
const oracleFile = `.tune/${label}.oracle.json`;
if (existsSync(oracleFile)) {
  const found = JSON.parse(readFileSync(oracleFile, 'utf8'));
  if (JSON.stringify(found.head) === JSON.stringify(head)) oracle = found;
  else
    console.error(
      `(${oracleFile} is from an earlier run of ${label}: left out; run scripts/oracle.mjs again)`,
    );
}
const result = digest(label, head, traces, records, { top, prev, oracle });
writeFileSync(`.tune/${label}.digest.md`, result.markdown + '\n');
writeFileSync(`.tune/${label}.misplays.json`, JSON.stringify(result.counts) + '\n');
writeFileSync(
  `.tune/${label}.leads.json`,
  JSON.stringify({ label, deck: head.deck, opp: head.opp, seed: head.seed, leads: result.leads }) +
    '\n',
);
console.log(result.markdown);
console.error(`(${Math.round((Date.now() - t0) / 1000)}s; also in .tune/${label}.digest.md)`);
