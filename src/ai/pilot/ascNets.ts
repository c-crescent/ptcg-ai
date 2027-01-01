import type { PackedNet } from './net';

/**
 * The nets of the ASC format's decks, by deck name: every file in `asc/` is one, so a deck gets its pilot by adding
 * `asc/<Deck>.json`, with no list to edit. `asc/<Deck> (New).json` puts it on trial instead: a deck of that name with the
 * same cards and plan then appears next to the old one (strategy/asc/index.ts, opponents/index.ts).
 */
const files = import.meta.glob<{ default: PackedNet }>('./asc/*.json');

export const ASC_NETS: Record<string, () => Promise<{ default: PackedNet }>> = Object.fromEntries(
  Object.entries(files).map(([path, load]) => [path.replace(/^.*\/|\.json$/g, ''), load]),
);

const TRIAL = / \(New\)$/;

/** The ASC decks whose pilot is on trial, by the trial's name, with the deck each is a copy of. */
export const ASC_TRIALS: Record<string, string> = Object.fromEntries(
  Object.keys(ASC_NETS)
    .filter((name) => TRIAL.test(name))
    .map((name) => [name, name.replace(TRIAL, '')]),
);
