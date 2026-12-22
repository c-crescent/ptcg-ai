/**
 * Experiment switches for self-play tuning: EXP=a,b,c in the environment turns on the named variants. Off (no
 * process, as in the browser) everything is the committed behaviour.
 * Every exp('name') in src/ shows up as a switch in the tune GUI (npm run tune-gui); the `//` comment on the line
 * above it is its description. See "Experiment switches" in CLAUDE.md before adding one.
 */
const raw: string =
  ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {})
    .EXP ?? '';
let on = new Set(
  raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

/** A switch read outside a game's moves (when a module loads): it can change any game from its start. */
export const AT_LOAD = -1;

// Which switches the bot read, and on which move first (see src/ai/tune/record.ts): a game in which a switch was
// never read plays the same with it on, so self-play can skip it, or replay it up to that move.
const loadReads = new Set<string>();
let move: number | null = null;
let firstReads = new Map<string, number>();

/** Counts `setSwitches` calls, so a cache of what the bot read under some switches can tell they changed. */
export let switchEpoch = 0;

// Self-play with the switches on for one side only (PAR_SIDE=subject): off while the other side decides.
let muted = false;

/** Self-play only: whether every switch reads as off from here (see PAR_SIDE in scripts/tune-par.mjs). */
export function muteSwitches(value: boolean): void {
  muted = value;
}

export const exp = (name: string): boolean => {
  if (muted) return false;
  if (move === null) loadReads.add(name);
  else if (!firstReads.has(name)) firstReads.set(name, move);
  return on.has(name);
};

/** Self-play only: starts recording the switches read in one game. */
export function beginReads(): void {
  firstReads = new Map();
  move = 0;
}

/** Self-play only: the number of the move the bot is deciding now (reads are counted against it). */
export function readingMove(n: number): void {
  move = n;
}

/** Self-play only: ends the game's recording; each switch read, with the move it was first read on. */
export function endReads(): Record<string, number> {
  const reads: Record<string, number> = {};
  for (const name of loadReads) reads[name] = AT_LOAD;
  for (const [name, at] of firstReads) if (!(name in reads)) reads[name] = at;
  move = null;
  firstReads = new Map();
  return reads;
}

/** Tests only: forgets the reads made outside a game (other test files sharing the worker read switches too). */
export function forgetLoadReads(): void {
  loadReads.clear();
}

/** Tests only: the switches that are on (EXP from the environment otherwise). Returns the ones that were. */
export function setSwitches(names: string[]): string[] {
  const before = [...on];
  on = new Set(names);
  switchEpoch++;
  return before;
}
