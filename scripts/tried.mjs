// What has been tried before: searches the tuning notes (docs/ai, CHANGELOG.md) and the measurements kept in code
// comments (src/ai) for an idea, the rejected ones first.
//   node scripts/tried.mjs boss 1-prize          every word must be in the entry, its file name or its heading
//   node scripts/tried.mjs "boss|gust" "1.prize"  each word is a regular expression, so a|b takes either
//   node scripts/tried.mjs --prune [days=14]      rejected table rows to delete: older than that, and too small to
//                                                 tell anything (within twice the error, or no game changed). Lists only.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');

const SAYS_NO =
  /^\W*(no\b|not\b|removed|reverted|undone|dropped|rejected|held back)|\*\*(no\b|removed|reverted|undone)/i;
const REJECTED =
  /\bnot (kept|used|adopted)\b|\b(removed|reverted|undone|dropped|rejected|worse)\b|\bheld back pending|\bnothing kept\b/i;
const LOSS = /[-−]\d+\.\d/;
const MEASURED = /[-−+]\d+(\.\d+)?|\d\d\.\d|not measured|neutral/i;
const cellsOf = (row) =>
  row
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());

/**
 * The entries of a note or source file: a table row, a bullet with its continuation lines, a paragraph, or a block of
 * comment lines. Each with its heading, the date that covers it (0: none) and its verdict: 'no', 'yes' or ''.
 */
export function readEntries(file, source) {
  const found = [];
  const code = file.endsWith('.ts');
  let open = null;
  let section = { heading: '', time: 0 };
  let previous = '';
  let header = null; // of the table being read: the place of its "Kept" column, and whether the whole table is a no
  source.split('\n').forEach((line, index) => {
    const text = code
      ? (line.match(/^\s*(?:\/\/|\/?\*+)\s?(.*?)(?:\*\/)?$/)?.[1] ?? '')
      : line.trim().replace(/\s+/g, ' ');
    const row = !code && text.startsWith('|');
    if (!row) header = null;
    const dates = [...text.matchAll(/20\d\d-\d\d-\d\d/g)].map(([date]) => Date.parse(date) || 0);
    if (!code && /^#+ /.test(text)) {
      // A heading with no date of its own keeps the one above it.
      section = { heading: text.replace(/^#+ /, ''), time: Math.max(0, ...dates) || section.time };
    }
    // A date in the text only makes the section newer: notes also mention older days ("the rule of 2026-12-08").
    else if (!row) section.time = Math.max(section.time, ...dates);
    if (!text) open = null;
    else if (row && /^\|[\s|:-]+\|$/.test(text)) {
      header = {
        kept: cellsOf(previous).findIndex((cell) => /^kept$/i.test(cell)),
        no: /not kept/i.test(previous) || /nothing kept|reverted/i.test(section.heading),
      };
      found.pop(); // the header row
      open = null;
    } else if (open && !row && !/^([-*] |#|\d+\. )/.test(text)) open.text += ` ${text}`;
    else {
      open = { file, line: index + 1, text, code, row, section, dates, verdict: '' };
      if (row && header) {
        const cell = header.kept < 0 ? null : (cellsOf(text)[header.kept] ?? '');
        if (cell === null) open.verdict = header.no || /^\| Tried\b/i.test(text) ? 'no' : '';
        else if (SAYS_NO.test(cell)) open.verdict = 'no';
        else if (/^\W*(yes|kept)\b/i.test(cell)) open.verdict = 'yes';
      }
      found.push(open);
    }
    previous = text;
  });
  return found.map(({ section, dates, ...entry }) => ({
    ...entry,
    heading: section.heading,
    time: Math.max(section.time, ...dates),
  }));
}

/** Rejected, or measured with a loss. A row that says it was kept is not, whatever its numbers. */
export const isRejected = ({ verdict, text }) =>
  verdict === 'no' || (verdict !== 'yes' && (REJECTED.test(text) || LOSS.test(text)));

/** A rejected row that proves little: within twice the error, or almost no game changed. Owner rules stay. */
export function provesLittle({ row, verdict, text }) {
  if (!row || verdict !== 'no' || /\bowner|\bthe user\b/i.test(text)) return false;
  const diffs = [...text.matchAll(/([-−+]?\d+(?:\.\d+)?)\s*±\s*(\d+(?:\.\d+)?)/g)]
    .map(([, diff, error]) => [Math.abs(Number(diff.replace('−', '-'))), Number(error)])
    .filter(([diff]) => diff < 25); // (a larger one is a win rate, not a difference)
  if (diffs.length === 0)
    return /no (game )?change(?! made)|changed no game|games? changed/i.test(text);
  return !diffs.some(([diff, error]) => diff >= 2 * error && diff >= 0.5);
}

function main(args) {
  const notes = readdirSync(join(root, 'docs/ai')).map((name) => `docs/ai/${name}`);
  const read = (file) => readEntries(file, readFileSync(join(root, file), 'utf8'));

  if (args[0] === '--prune') {
    const days = Number(args[1] ?? 14);
    let count = 0;
    for (const file of notes.filter((name) => name.endsWith('.md'))) {
      const stale = read(file).filter(
        (entry) => provesLittle(entry) && (Date.now() - entry.time) / 86_400_000 >= days,
      );
      if (stale.length === 0) continue;
      console.log(`\n${file} (${stale.length})`);
      for (const { line, text, time } of stale)
        console.log(`- ${line}${time ? '' : ' (no date)'}  ${text.slice(0, 200)}`);
      count += stale.length;
    }
    console.log(`\n${count} rows rejected on no real evidence, older than ${days} days.`);
    return;
  }

  const words = args.map((word) => new RegExp(word, 'i'));
  if (words.length === 0) {
    console.error('usage: node scripts/tried.mjs <word> [<word> …]');
    process.exit(1);
  }
  const files = [
    'CHANGELOG.md',
    ...notes,
    ...readdirSync(join(root, 'src/ai'), { recursive: true }).map((name) => `src/ai/${name}`),
  ].filter((name) => /\.(md|txt|ts)$/.test(name) && !name.endsWith('.test.ts'));
  const entries = files.flatMap(read).filter((entry) => !entry.code || MEASURED.test(entry.text));
  // The file name and heading may supply a word (the deck, the opponent), but not all of them.
  const matched = ({ file, heading, text }) =>
    words.some((word) => word.test(text))
      ? words.filter((word) => word.test(text) || word.test(`${file} ${heading}`)).length
      : 0;
  const show = (title, list) => {
    if (list.length === 0) return;
    console.log(`\n${title} (${list.length})`);
    for (const { file, line, text, heading, verdict } of list) {
      const kept = verdict === 'no' ? 'NOT KEPT ' : verdict === 'yes' ? 'KEPT ' : '';
      console.log(`- ${file}:${line} [${heading.slice(0, 70)}] ${kept}${text.slice(0, 420)}`);
    }
  };
  let hits = entries.filter((entry) => matched(entry) === words.length);
  if (hits.length === 0 && words.length > 2) {
    hits = entries.filter((entry) => matched(entry) === words.length - 1);
    if (hits.length) console.log('Nothing has every word. These miss one of them:');
  }
  const rejected = hits.filter(isRejected);
  rejected.sort((a, b) => (b.verdict === 'no') - (a.verdict === 'no'));
  show('Rejected, or measured with a loss', rejected);
  show(
    'Other mentions',
    hits.filter((entry) => !rejected.includes(entry)),
  );
  if (hits.length === 0)
    console.log(
      'Nothing found. Try other words for the same idea (gust, Boss, pull up) before calling it new.',
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2));
