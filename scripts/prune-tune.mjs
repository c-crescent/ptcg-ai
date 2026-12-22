// Prunes .tune/ (self-play runs, game dumps, baseline caches): lists what it would delete, and deletes with --yes.
//   node scripts/prune-tune.mjs [--days 3] [--yes]
// Deletes, once older than --days (by modification time):
//   - a run's files (.jsonl, .trace.jsonl, dumps <label>-<i>.txt, .leads.json, .misplays.json, .oracle.json, logs),
//     keeping its .summary.json and .digest.md (small: what the run found);
//   - the baseline caches base-<commit>-* and worktrees wt-<commit> of commits other than HEAD (screen.mjs and
//     auto-tune.mjs play the baseline again when they need it).
// Always kept: auto.log, auto.pid, auto-report-*.md (the tune GUI's), the build* folders (rebuilt when src/ changes).
// Empty folders go too.
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const at = args.indexOf('--days');
const days = at >= 0 ? Number(args[at + 1]) : 3;
const yes = args.includes('--yes');
if (!Number.isFinite(days) || days < 0) {
  console.error('usage: node scripts/prune-tune.mjs [--days 3] [--yes]');
  process.exit(1);
}

const DIR = '.tune';
const cutoff = Date.now() - days * 24 * 3600 * 1000;
const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
const ofHead = (sha) => head.startsWith(sha) || sha.startsWith(head);

/** Bytes under a path. */
function size(path) {
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(path).reduce((sum, name) => sum + size(join(path, name)), 0);
}

const KEEP = [
  /^auto\.log$/,
  /^auto\.pid$/,
  /^auto-report-.*\.md$/,
  /\.summary\.json$/,
  /\.digest\.md$/,
];
const files = [];
const worktrees = [];
const empty = [];
for (const name of readdirSync(DIR)) {
  const path = join(DIR, name);
  const stat = statSync(path);
  const old = stat.mtimeMs < cutoff;
  if (stat.isDirectory()) {
    const wt = /^wt-([0-9a-f]+)$/.exec(name);
    if (wt && old && !ofHead(wt[1])) worktrees.push(path);
    else if (!name.startsWith('build') && readdirSync(path).length === 0) empty.push(path);
    continue;
  }
  const base = /^base-([0-9a-f]+)-/.exec(name);
  if (base && ofHead(base[1])) continue;
  if (KEEP.some((re) => re.test(name))) continue;
  if (old) files.push(path);
}

const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const kinds = new Map();
for (const path of files) {
  const kind = /\.trace\.jsonl$/.test(path)
    ? 'traces (.trace.jsonl)'
    : /^\.tune\/base-/.test(path)
      ? 'baseline caches (base-*)'
      : /-\d+\.txt$/.test(path)
        ? 'game dumps (<label>-<i>.txt)'
        : /\.jsonl$/.test(path)
          ? 'game records (.jsonl)'
          : 'other (leads, misplays, oracle, logs)';
  const k = kinds.get(kind) ?? { n: 0, bytes: 0 };
  k.n += 1;
  k.bytes += statSync(path).size;
  kinds.set(kind, k);
}
const wtBytes = worktrees.reduce((sum, path) => sum + size(path), 0);
const total = [...kinds.values()].reduce((sum, k) => sum + k.bytes, 0) + wtBytes;
console.log(`.tune: ${mb(size(DIR))}. Older than ${days} days, HEAD ${head}:`);
for (const [kind, k] of [...kinds].sort((a, b) => b[1].bytes - a[1].bytes))
  console.log(`  ${kind}: ${k.n} files, ${mb(k.bytes)}`);
for (const path of worktrees) console.log(`  worktree ${path}: ${mb(size(path))}`);
for (const path of empty) console.log(`  empty folder ${path}`);
console.log(`  total: ${mb(total)}`);

if (!yes) {
  console.log('Nothing deleted: run again with --yes to delete these.');
  process.exit(0);
}
for (const path of files) rmSync(path);
for (const path of worktrees) execFileSync('git', ['worktree', 'remove', '--force', path]);
if (worktrees.length) execFileSync('git', ['worktree', 'prune']);
for (const path of empty) rmSync(path, { recursive: true });
console.log(`Deleted. .tune is now ${mb(size(DIR))}.`);
