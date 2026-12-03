/**
 * Experiment switches for self-play tuning: EXP=a,b,c in the environment turns on the named variants. Off (no
 * process, as in the browser) everything is the committed behaviour.
 * Every exp('name') in src/ shows up as a switch in the tune GUI (npm run tune-gui); the `//` comment on the line
 * above it is its description. See "Experiment switches" in CLAUDE.md before adding one.
 */
const raw: string =
  ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {})
    .EXP ?? '';
const on = new Set(
  raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

export const exp = (name: string): boolean => on.has(name);
