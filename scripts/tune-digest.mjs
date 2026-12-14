// A tuning session's starting point from one self-play run: misplay counts per 100 games, how the lost games ended,
// and the lost games' turns most worth reading (board, moves, why the bot made them), each with a puzzle to keep.
//   node scripts/tune-digest.mjs <label> [--vs <earlier label>] [--top 8]
// Reads .tune/<label>.trace.jsonl and .tune/<label>.jsonl (written by scripts/tune-par.mjs). Writes
// .tune/<label>.digest.md (also printed), .tune/<label>.misplays.json (the counts, for a later --vs) and
// .tune/<label>.leads.json (the listed turns, for `node scripts/puzzle.mjs save --digest <label> --lead <n>`).
// Plays the games back and judges other attacks with the current bot: run it on the build that played them.
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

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

/** A build of src/ai/tune/digest.ts, made again only when a source is newer (as tune-par.mjs does for record.ts). */
export async function bundleDigest() {
  const dir = resolve('.tune/build-digest');
  const file = join(dir, 'digest.js');
  let built = 0;
  try {
    built = statSync(file).mtimeMs;
  } catch {}
  if (built > newest(['src', 'package.json'])) return file;
  const { build } = await import('vite');
  const temp = resolve(`.tune/build-digest-${process.pid}`);
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: { ssr: 'src/ai/tune/digest.ts', outDir: temp, emptyOutDir: true, minify: false },
  });
  rmSync(dir, { recursive: true, force: true });
  renameSync(temp, dir);
  return file;
}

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
const result = digest(label, head, traces, records, { top, prev });
writeFileSync(`.tune/${label}.digest.md`, result.markdown + '\n');
writeFileSync(`.tune/${label}.misplays.json`, JSON.stringify(result.counts) + '\n');
writeFileSync(
  `.tune/${label}.leads.json`,
  JSON.stringify({ label, deck: head.deck, opp: head.opp, seed: head.seed, leads: result.leads }) +
    '\n',
);
console.log(result.markdown);
console.error(`(${Math.round((Date.now() - t0) / 1000)}s; also in .tune/${label}.digest.md)`);
