/**
 * Why the bot made a move: a short note of the rule that fired and the options it passed over, recorded in self-play
 * traces (src/ai/tune/record.ts) and shown by the game dumps and scripts/tune-digest.mjs. Off (the browser, the
 * tests) nothing is kept and the bot plays the same either way: a note never changes a decision.
 *
 * `because(rule, action)` tags a returned move. `note(text)` adds a detail (a ranking, the alternatives). Lookahead
 * that plays the bot's own choices on a copy runs inside `quiet`, so its notes don't mix with the real move's.
 */
let on = false;
let muted = 0;
let notes: string[] = [];

/** Self-play only: starts or stops keeping notes. */
export function keepWhy(value: boolean): void {
  on = value;
  notes = [];
}

/** True while notes are kept: build an expensive note only then. */
export const whyOn = (): boolean => on && muted === 0;

export function note(text: string | (() => string)): void {
  if (on && muted === 0) notes.push(typeof text === 'string' ? text : text());
}

/** The move, tagged with the rule that chose it (only a move that is made: null passes through untagged). */
export function because<T>(rule: string, action: T): T {
  if (action && on && muted === 0) notes.push(rule);
  return action;
}

export function quiet<T>(fn: () => T): T {
  muted += 1;
  try {
    return fn();
  } finally {
    muted -= 1;
  }
}

/** The notes for the move just chosen, and a fresh start for the next one. */
export function takeWhy(): string | null {
  if (notes.length === 0) return null;
  const text = notes.join(' · ');
  notes = [];
  return text;
}
