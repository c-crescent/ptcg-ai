// Screening a bot change against the last commit (or another git ref), game for game on the same seeds:
//   1. screen: the working tree plays N1 games (default 300) on the target matchup; a change that is likely worse
//      (z <= -1 and at least 1 point down against the baseline's same games) stops here;
//   2. confirm: otherwise it plays N2 games (default 1000) on every matchup, with the paired verdict for each.
// The baseline is played once per commit and matchup, in a git worktree, and cached in .tune/.
//   node scripts/screen.mjs [--target "Mega Excadrill"] [--opps "A,B,C"] [--base HEAD] [--n1 300] [--n2 1000]
//                           [--deck "Alakazam Dudunsparce"] [--screen-only] [--label name]
// Env passes through to both (an experiment knob read only by the working tree's code changes only its runs).
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { commonSeeds, loadRun, paired, verdict } from './paired.mjs';
import { requirePlans } from './planned-decks.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const deck = opt('deck', process.env.PAR_DECK ?? 'Alakazam Dudunsparce');
const opps = opt('opps', 'Mega Excadrill,Mega Lucario,Dragapult').split(',');
const target = opt('target', opps[0]);
const n1 = Number(opt('n1', 300));
const n2 = Number(opt('n2', 1000));
const ref = opt('base', 'HEAD');
const label = opt('label', `cand-${Date.now()}`);
const screenOnly = args.includes('--screen-only');
const SEED = 1000;
await requirePlans(deck, target, ...opps);

const root = resolve('.');
const commit = execFileSync('git', ['rev-parse', '--short', ref], { encoding: 'utf8' }).trim();
const slug = (s) => s.replace(/[^A-Za-z0-9]+/g, '_');
mkdirSync('.tune', { recursive: true });

/** One self-play run (scripts/tune-par.mjs) in a directory; resolves to its games file. */
function run(cwd, n, opp, name, env) {
  return new Promise((done, fail) => {
    const child = spawn('node', ['scripts/tune-par.mjs', String(n), String(SEED), '4', name], {
      cwd,
      env: { ...env, PAR_DECK: deck, PAR_OPP: opp },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.on('close', (code) =>
      code === 0
        ? done(resolve(cwd, '.tune', `${name}.jsonl`))
        : fail(new Error(`${name}: exit ${code}`)),
    );
  });
}

/** The baseline for a matchup at n games: cached, or played in a worktree of the base commit. */
async function baseline(opp, n) {
  const file = `.tune/base-${commit}-${slug(deck)}-${slug(opp)}-${n}.jsonl`;
  if (existsSync(file)) return file;
  // A cached longer run covers a shorter one (same seeds from the start).
  if (n < n2 && existsSync(`.tune/base-${commit}-${slug(deck)}-${slug(opp)}-${n2}.jsonl`))
    return `.tune/base-${commit}-${slug(deck)}-${slug(opp)}-${n2}.jsonl`;
  const tree = resolve('.tune', `wt-${commit}`);
  if (!existsSync(tree)) {
    execFileSync('git', ['worktree', 'add', '--detach', tree, commit], { stdio: 'ignore' });
    symlinkSync(resolve(root, 'node_modules'), resolve(tree, 'node_modules'));
  }
  process.stdout.write(`  baseline ${commit} vs ${opp}, ${n} games...\n`);
  const played = await run(tree, n, opp, `base-${n}-${slug(opp)}`, process.env);
  copyFileSync(played, file);
  return file;
}

const f = (x, w = 5) => x.toFixed(1).padStart(w);
function report(opp, baseFile, candFile, n) {
  const A = loadRun(baseFile);
  const B = loadRun(candFile);
  const s = paired(A, B, commonSeeds(A, B).slice(0, n));
  console.log(
    `  ${opp.padEnd(16)} ${String(s.n).padStart(5)}  ${f(s.a)} -> ${f(s.b)}  ${f(s.diff, 6)} ± ${s.se.toFixed(1)}  ` +
      `(${s.lost} won→lost, ${s.gained} lost→won)  ${verdict(s.z)}`,
  );
  return s;
}

const t0 = Date.now();
console.log(`screen: ${deck}, working tree vs ${commit}; target ${target}`);
// 1. Screen on the target.
const screenBase = await baseline(target, n2);
const screenFile = await run(root, n1, target, `${label}-screen-${slug(target)}`, process.env);
console.log('screen:');
const first = report(target, screenBase, screenFile, n1);
const worse = first.z <= -1 && first.diff <= -1;
if (worse || screenOnly) {
  console.log(worse ? 'stopped: likely worse at the screen.' : 'screen only.');
  console.log(`(${Math.round((Date.now() - t0) / 1000)}s)`);
  process.exit(0);
}
// 2. Confirm on every matchup.
console.log('confirm:');
for (const opp of opps) {
  const baseFile = await baseline(opp, n2);
  const candFile = await run(root, n2, opp, `${label}-${slug(opp)}`, process.env);
  report(opp, baseFile, candFile, n2);
}
console.log(`(${Math.round((Date.now() - t0) / 1000)}s)`);
