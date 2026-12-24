// What a deck used every card on over one or more self-play runs, for a misplay review (the misplay-review skill):
// Energy by target, what each Trainer and Ability did, what was discarded for what, retreats, promotions and attacks.
//   node scripts/card-uses.mjs <label> [<label> ...]
// Reads .tune/<label>.trace.jsonl (scripts/tune-par.mjs), all of the same deck, and prints a table with the game and
// move of up to three examples. Also written to .tune/<first label>.uses.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bundleEntry } from './bundle.mjs';

const labels = process.argv.slice(2);
if (!labels.length) {
  console.error('usage: node scripts/card-uses.mjs <label> [<label> ...]');
  process.exit(1);
}
const runs = labels.map((label) => {
  const file = `.tune/${label}.trace.jsonl`;
  if (!existsSync(file)) {
    console.error(`no ${file}: play it with scripts/tune-par.mjs first`);
    process.exit(1);
  }
  const [head, ...traces] = readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  return { label, head, traces };
});
const decks = new Set(runs.map((run) => run.head.deck));
if (decks.size > 1) {
  console.error(`these runs test different decks: ${[...decks].join(', ')}`);
  process.exit(1);
}
const { cardUses } = await import(
  pathToFileURL(await bundleEntry('src/ai/tune/cardUses.ts', 'build-uses')).href
);
const text = cardUses(runs);
writeFileSync(`.tune/${labels[0]}.uses.md`, text + '\n');
console.log(text);
