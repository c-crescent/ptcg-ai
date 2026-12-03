// Paired statistics for two self-play runs over the same seeds (shared by compare-par.mjs and screen.mjs).
import { readFileSync } from 'node:fs';

/** A run's games by seed. */
export const loadRun = (path) =>
  new Map(
    readFileSync(path, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .map((game) => [game.seed, game]),
  );

const won = (game) => (game.won ? 1 : 0);

/** B against A over the given seeds: win rates, the difference with its paired and unpaired errors, flips. */
export function paired(A, B, seeds) {
  const d = seeds.map((seed) => won(B.get(seed)) - won(A.get(seed)));
  const n = d.length;
  const mean = d.reduce((s, x) => s + x, 0) / n;
  const variance = d.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1);
  const pa = seeds.reduce((s, k) => s + won(A.get(k)), 0) / n;
  const pb = seeds.reduce((s, k) => s + won(B.get(k)), 0) / n;
  const se = 100 * Math.sqrt(variance / n);
  const diff = 100 * mean;
  return {
    n,
    a: 100 * pa,
    b: 100 * pb,
    diff,
    se,
    unpaired: 100 * Math.sqrt((pa * (1 - pa) + pb * (1 - pb)) / n),
    z: se > 0 ? diff / se : 0,
    gained: d.filter((x) => x > 0).length,
    lost: d.filter((x) => x < 0).length,
  };
}

/** The seeds both runs played, in order. */
export const commonSeeds = (A, B) => [...A.keys()].filter((seed) => B.has(seed)).sort((x, y) => x - y);

export const verdict = (z) => (z >= 2 ? 'better' : z <= -2 ? 'worse' : 'no clear change');
