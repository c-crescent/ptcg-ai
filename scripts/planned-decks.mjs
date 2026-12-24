// Owner rule: never test with a deck that has no custom AI (its own bot plan), on either side. The scripts that play
// test games call requirePlans before they start; the self-play code itself (src/ai/tune/) refuses such a deck too.
// Which decks have a plan is read from src/ai/strategy/decks.ts, so a deck is allowed once it gets one.
import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bundleEntry } from './bundle.mjs';

let building = null; // one build at a time: the tune GUI can be asked twice at once

/** src/ai/strategy/decks.ts as it is now (built again only when a source is newer). */
export async function deckPlans() {
  building ??= bundleEntry('src/ai/strategy/decks.ts', 'build-decks').finally(() => (building = null));
  const file = await building;
  // (The time in the address: a long-lived process gets the new build, not the module it loaded before.)
  return import(`${pathToFileURL(file).href}?t=${statSync(file).mtimeMs}`);
}

/** Stops the script with a message when any of these decks has no bot plan of its own. */
export async function requirePlans(...decks) {
  const { requireCustomPlans } = await deckPlans();
  try {
    requireCustomPlans(...decks);
  } catch (error) {
    console.error(`REFUSED: ${error.message}`);
    process.exit(1);
  }
}
