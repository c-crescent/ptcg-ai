/**
 * Swiss rounds: standings, pairings and the seeds of the top cut, after the Play! Pokémon Tournament Rules Handbook. Pure,
 * over entrant ids and the matches of the Swiss rounds.
 */
import { shuffle } from '../engine/rng';
import type { Match } from './bracket';

export const WIN_POINTS = 3;
/** A player's win percentage counts as at least this for their opponents' tiebreakers. */
const MIN_WIN_RATE = 0.25;

export interface StandingRow {
  id: number;
  wins: number;
  losses: number;
  points: number;
  /** Opponents' win percentage, and their opponents' (0 to 1). */
  opponents: number;
  opponentsOpponents: number;
}

const average = (values: number[]): number =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Best first: points, then opponents' win percentage, then their opponents', then the match two tied players played
 * against each other. What is still level goes by seat, which is random.
 */
export function standings(ids: readonly number[], rounds: readonly Match[][]): StandingRow[] {
  const decided = rounds.flat().filter((match) => match.winner !== null);
  const opponents = new Map<number, number[]>(ids.map((id) => [id, []]));
  const wins = new Map<number, number>(ids.map((id) => [id, 0]));
  for (const { a, b, winner } of decided) {
    opponents.get(a)!.push(b);
    opponents.get(b)!.push(a);
    wins.set(winner!, wins.get(winner!)! + 1);
  }
  const winRate = (id: number) => Math.max(MIN_WIN_RATE, wins.get(id)! / opponents.get(id)!.length);
  const rate = new Map(ids.map((id) => [id, average(opponents.get(id)!.map(winRate))]));
  const rows = ids.map((id) => ({
    id,
    wins: wins.get(id)!,
    losses: opponents.get(id)!.length - wins.get(id)!,
    points: wins.get(id)! * WIN_POINTS,
    opponents: rate.get(id)!,
    opponentsOpponents: average(opponents.get(id)!.map((other) => rate.get(other)!)),
  }));
  // (Averages of the same numbers in another order can differ in the last digits.)
  const apart = (x: number, y: number) => (Math.abs(x - y) < 1e-9 ? 0 : y - x);
  const compare = (x: StandingRow, y: StandingRow) =>
    y.points - x.points || apart(x.opponents, y.opponents) || apart(x.opponentsOpponents, y.opponentsOpponents);
  rows.sort((x, y) => compare(x, y) || x.id - y.id);
  // Head to head settles a tie of exactly two (three can have beaten each other in a circle).
  for (let i = 0; i < rows.length - 1; i += 1) {
    const [x, y] = [rows[i], rows[i + 1]];
    const tied = compare(x, y) === 0;
    const more = (i > 0 && compare(rows[i - 1], x) === 0) || (i + 2 < rows.length && compare(y, rows[i + 2]) === 0);
    if (!tied || more) continue;
    if (decided.some((m) => m.winner === y.id && (m.a === x.id || m.b === x.id))) [rows[i], rows[i + 1]] = [y, x];
  }
  return rows;
}

/**
 * The next round: players on the same record meet, at random; whoever is left over plays someone from the next record
 * down. Nobody meets the same opponent twice.
 */
export function pairRound(rows: readonly StandingRow[], rounds: readonly Match[][], seed: number): [number, number][] {
  const met = new Set(rounds.flat().flatMap(({ a, b }) => [`${a}-${b}`, `${b}-${a}`]));
  const rng = { rngState: seed >>> 0 };
  const order = [...new Set(rows.map((row) => row.points))]
    .sort((x, y) => y - x)
    .flatMap((points) => shuffle(rows.filter((row) => row.points === points).map((row) => row.id), rng));
  const pair = (left: readonly number[]): [number, number][] | null => {
    if (left.length === 0) return [];
    const [first, ...others] = left;
    for (const other of others) {
      if (met.has(`${first}-${other}`)) continue;
      const rest = pair(others.filter((id) => id !== other));
      if (rest) return [[first, other], ...rest];
    }
    return null;
  };
  const pairs = pair(order);
  if (!pairs) throw new Error('no pairing without a rematch'); // (can't happen with the events on offer)
  return pairs;
}

/** The top cut's first round, from the best seed down: 1 plays the last seed, and 1 and 2 can only meet in the final. */
export function seedCut(ids: readonly number[]): [number, number][] {
  let seats = [0];
  while (seats.length < ids.length) {
    const size = seats.length * 2;
    seats = seats.flatMap((seat) => [seat, size - 1 - seat]);
  }
  return Array.from({ length: ids.length / 2 }, (_, i) => [ids[seats[i * 2]], ids[seats[i * 2 + 1]]]);
}
