// What has been tried before: searches the tuning notes (docs/ai, CHANGELOG.md) and the measurements kept in code
// comments (src/ai) for an idea, the rejected ones first.
//   node scripts/tried.mjs boss 1-prize          every word must be in the entry
//   node scripts/tried.mjs "boss|gust" "1.prize"  each word is a regular expression, so a|b takes either
//   node scripts/tried.mjs --prune [days=14]      rejected table rows to delete: older than that, and too small to
//                                                 tell anything (within twice the error, or no game changed). Lists only.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const pruning = process.argv[2] === '--prune';
if (pruning) {
  const days = Number(process.argv[3] ?? 14);
  let count = 0;
  for (const name of readdirSync(join(root, 'docs/ai')).filter((file) => file.endsWith('.md'))) {
    const file = `docs/ai/${name}`;
    const stale = [];
    // The age is that of the last date written above the row (a heading's, mostly); none above it counts as old.
    // (Not git's: a formatting commit makes every row look new.)
    let time = 0;
    for (const [index, row] of readFileSync(join(root, file), 'utf8').split('\n').entries()) {
      const date = row.match(/20\d\d-\d\d-\d\d/)?.[0];
      if (date) time = Date.parse(date);
      if (!row.startsWith('|') || !/\|\s*\**no\b/i.test(row)) continue;
      if ((Date.now() - time) / 86_400_000 < days) continue;
      const diffs = [...row.matchAll(/([-−+]?\d+(?:\.\d+)?)\s*±\s*(\d+(?:\.\d+)?)/g)]
        .map(([, diff, error]) => [Math.abs(Number(diff.replace('−', '-'))), Number(error)])
        .filter(([diff]) => diff < 25); // (a larger one is a win rate, not a difference)
      const told = diffs.some(([diff, error]) => diff >= 2 * error && diff >= 0.5);
      if (
        told ||
        (diffs.length === 0 &&
          !/no (game )?change(?! made)|changed no game|games? changed/i.test(row))
      )
        continue;
      stale.push(`${index + 1}  ${row.slice(0, 200)}`);
    }
    if (stale.length)
      console.log(`\n${file} (${stale.length})\n${stale.map((row) => `- ${row}`).join('\n')}`);
    count += stale.length;
  }
  console.log(`\n${count} rows rejected on no real evidence, older than ${days} days.`);
  process.exit(0);
}
const words = process.argv.slice(2).map((word) => new RegExp(word, 'i'));
if (words.length === 0) {
  console.error('usage: node scripts/tried.mjs <word> [<word> …]');
  process.exit(1);
}

const files = [
  'CHANGELOG.md',
  ...readdirSync(join(root, 'docs/ai')).map((name) => `docs/ai/${name}`),
  ...readdirSync(join(root, 'src/ai'), { recursive: true }).map((name) => `src/ai/${name}`),
].filter((name) => /\.(md|txt|ts)$/.test(name) && !name.endsWith('.test.ts'));

// An entry: a table row, a bullet with its continuation lines, a paragraph, or a block of comment lines.
const entries = files.flatMap((file) => {
  const found = [];
  const code = file.endsWith('.ts');
  let open = null;
  readFileSync(join(root, file), 'utf8')
    .split('\n')
    .forEach((line, index) => {
      const text = code
        ? (line.match(/^\s*(?:\/\/|\/?\*+)\s?(.*?)(?:\*\/)?$/)?.[1] ?? '')
        : line.trim();
      if (!text) open = null;
      else if (open && !/^(\||[-*] |#|\d+\. )/.test(text)) open.text += ` ${text}`;
      else found.push((open = { file, line: index + 1, text, code }));
    });
  return found;
});

const REJECTED =
  /\|\s*\**no\b|\bnot (kept|used|adopted)\b|\b(removed|reverted|undone|dropped|rejected|worse)\b|\bheld back pending|[-−]\d+\.\d/i;
const MEASURED = /[-−+]\d+(\.\d+)?|\d\d\.\d|not measured|neutral/i;
const hits = entries.filter(
  (entry) =>
    words.every((word) => word.test(entry.text)) && (!entry.code || MEASURED.test(entry.text)),
);
const show = (title, list) => {
  if (list.length === 0) return;
  console.log(`\n${title} (${list.length})`);
  for (const { file, line, text } of list) console.log(`- ${file}:${line}  ${text.slice(0, 420)}`);
};
const rejected = hits.filter((entry) => REJECTED.test(entry.text));
show('Rejected, or measured with a loss', rejected);
show(
  'Other mentions',
  hits.filter((entry) => !rejected.includes(entry)),
);
if (hits.length === 0)
  console.log(
    'Nothing found. Try other words for the same idea (gust, Boss, pull up) before calling it new.',
  );
