import { applyAction, createInitialState } from '../engine/actions';
import { mulberry32Step, shuffle } from '../engine/rng';
import { actingPlayer, chooseAction, runBotSetup } from '../ai/bot';
import type { GameState, PlayerId } from '../engine/types';
import { GAMER_TAGS } from './tags';
import { pairRound, seedCut, standings, type StandingRow } from './swiss';

/** One of the players in the event. The human is the one with `isPlayer`. */
export interface Entrant {
  id: number;
  /** The deck's name, by which the bot finds its game plan. */
  name: string;
  /** A bot player's gamer tag (absent in an event from before there were tags). */
  tag?: string;
  cards: string[];
  isPlayer: boolean;
}

/** A match between two entrants (by id). `winner` is set once it is played. */
export interface Match {
  a: number;
  b: number;
  winner: number | null;
  /** Games won so far by `a` and by `b` (absent in a bracket saved before best-of-3 existed). */
  wins?: [number, number];
  /** The loser of the last game played: chooses who goes first in the next game. */
  lastLoser?: number;
  /** The player's own match, once a game of it is played: their time left, in ms. */
  clock?: number;
}

export type BestOf = 1 | 3;

/** Plain JSON, so it can be kept in localStorage. */
export interface Tournament {
  /** Games per match (absent: 1). */
  bestOf?: BestOf;
  /** A Swiss event: so many Swiss rounds, then a knockout of the best `cut` players (0: the standings decide). */
  swiss?: { rounds: number; cut: number };
  /** The player has a clock (MATCH_CLOCK). */
  clock?: boolean;
  /** The player left a Swiss event: their remaining rounds are losses. */
  dropped?: boolean;
  seed: number;
  entrants: Entrant[];
  /**
   * Swiss rounds first (in a Swiss event), then the knockout, down to the final. A round that isn't paired yet is empty.
   * In the 8-deck knockout: the quarterfinals (4 matches), the semifinals (2) and the final (1).
   */
  rounds: Match[][];
}

/** The rounds of the 8-deck knockout. A top cut of 4 starts at the semifinal. */
export const ROUND_NAMES = ['Quarterfinal', 'Semifinal', 'Final'];
export const FIELD_SIZE = 8;

/** The Swiss events on offer: the single-day table of the Play! Pokémon Tournament Rules Handbook. */
export const SWISS_EVENTS = [
  { players: 32, rounds: 5, cut: 8 },
  { players: 16, rounds: 5, cut: 4 },
  { players: 8, rounds: 3, cut: 0 },
] as const;

/** The player's time for a whole match, in ms: a single game as in Pokémon TCG Live, a best of 3 by the owner. */
export const MATCH_CLOCK: Record<BestOf, number> = { 1: 20 * 60_000, 3: 25 * 60_000 };

export interface PoolDeck {
  name: string;
  cards: string[];
}

/** The players in their seats, each bot with a gamer tag of its own. */
function enter(seats: (PoolDeck & { isPlayer: boolean })[], rng: { rngState: number }): Entrant[] {
  const tags = shuffle([...GAMER_TAGS], rng);
  return seats.map(({ name, cards, isPlayer }, id) => ({ id, name, ...(isPlayer ? {} : { tag: tags[id] }), cards, isPlayer }));
}

/**
 * A new bracket: the player's deck plus 7 distinct decks from `pool` (the decks with their own AI), in
 * random seats. A pool deck with the player's deck's name is left out.
 */
export function createTournament(player: PoolDeck, pool: PoolDeck[], seed: number, bestOf: BestOf = 1): Tournament {
  const rng = { rngState: seed >>> 0 };
  const others = shuffle(
    pool.filter((deck) => deck.name !== player.name),
    rng,
  ).slice(0, FIELD_SIZE - 1);
  if (others.length < FIELD_SIZE - 1) throw new Error('not enough opponent decks for a tournament');
  const seats = shuffle(
    [{ ...player, isPlayer: true }, ...others.map((deck) => ({ ...deck, isPlayer: false }))],
    rng,
  );
  const entrants = enter(seats, rng);
  const quarter: Match[] = [0, 1, 2, 3].map((i) => ({ a: i * 2, b: i * 2 + 1, winner: null }));
  return { bestOf, seed: seed >>> 0, entrants, rounds: [quarter, [], []] };
}

/**
 * A new Swiss event, with as many different decks as fit: the bots bring every deck of `pool` once before any comes twice
 * (owner, 2026-12-24), the one the player plays last. The Swiss rounds are `bestOf`, the top cut is always best of 3.
 */
export function createSwiss(
  player: PoolDeck,
  pool: PoolDeck[],
  seed: number,
  { players, bestOf, clock }: { players: number; bestOf: BestOf; clock: boolean },
): Tournament {
  const event = SWISS_EVENTS.find((e) => e.players === players);
  if (!event || pool.length === 0) throw new Error('no such tournament');
  const rng = { rngState: seed >>> 0 };
  const others = shuffle(pool.filter((deck) => deck.name !== player.name), rng);
  others.push(...pool.filter((deck) => deck.name === player.name));
  while (others.length < players - 1) others.push(...shuffle([...pool], rng));
  const seats = shuffle(
    [{ ...player, isPlayer: true }, ...others.slice(0, players - 1).map((deck) => ({ ...deck, isPlayer: false }))],
    rng,
  );
  const entrants = enter(seats, rng);
  // (The seats are random, so round 1 pairs neighbours.)
  const first: Match[] = Array.from({ length: players / 2 }, (_, i) => ({ a: i * 2, b: i * 2 + 1, winner: null }));
  const later: Match[][] = Array.from({ length: event.rounds - 1 + (event.cut ? Math.log2(event.cut) : 0) }, () => []);
  return {
    bestOf,
    swiss: { rounds: event.rounds, cut: event.cut },
    clock,
    seed: seed >>> 0,
    entrants,
    rounds: [first, ...later],
  };
}

const swissRounds = (t: Tournament): number => t.swiss?.rounds ?? 0;
export const isSwissRound = (t: Tournament, round: number): boolean => round < swissRounds(t);
const isComplete = (round: Match[]): boolean => round.length > 0 && round.every((match) => match.winner !== null);

export const roundName = (t: Tournament, round: number): string =>
  isSwissRound(t, round) ? `Swiss round ${round + 1}` : ROUND_NAMES[round - t.rounds.length + ROUND_NAMES.length];

/** What the entrant goes by: a bot's gamer tag. Without tags, the deck's name, numbered when several bots play it. */
export function displayName(t: Tournament, id: number): string {
  const entrant = t.entrants[id];
  if (entrant.tag) return entrant.tag;
  if (entrant.isPlayer) return entrant.name;
  const same = t.entrants.filter((e) => !e.isPlayer && e.name === entrant.name);
  return same.length > 1 ? `${entrant.name} ${same.indexOf(entrant) + 1}` : entrant.name;
}

/** The deck to show beside `displayName`: null when that already is the deck. */
export const deckBeside = (t: Tournament, id: number): string | null => (t.entrants[id].tag ? t.entrants[id].name : null);

/** The Swiss standings, best first: over the matches played so far. */
export const swissStandings = (t: Tournament): StandingRow[] =>
  standings(t.entrants.map((e) => e.id), t.rounds.slice(0, swissRounds(t)));

/** The round being played: the first with an unplayed match, or null when the event is over. */
export function currentRound(t: Tournament): number | null {
  const index = t.rounds.findIndex((round) => round.some((match) => match.winner === null));
  return index === -1 ? null : index;
}

export function champion(t: Tournament): Entrant | null {
  const last = t.rounds[t.rounds.length - 1];
  if (!isComplete(last)) return null;
  return t.entrants[t.swiss?.cut === 0 ? swissStandings(t)[0].id : last[0].winner!];
}

/** Games per match in a round. */
export const bestOfIn = (t: Tournament, round: number): BestOf =>
  t.swiss && !isSwissRound(t, round) ? 3 : (t.bestOf ?? 1);

/** Games a side must win to take a match of the round. */
export const gamesToWin = (t: Tournament, round: number): number => Math.floor(bestOfIn(t, round) / 2) + 1;

/** The player's time for the match's next game, in ms (undefined: no clock). */
export const clockFor = (t: Tournament, round: number, match: Match): number | undefined =>
  t.clock ? (match.clock ?? MATCH_CLOCK[bestOfIn(t, round)]) : undefined;

const playerId = (t: Tournament) => t.entrants.find((entrant) => entrant.isPlayer)!.id;

/**
 * Who chooses who goes first in the match's next game, seen from side `me` of the board: the loser of the last
 * game. Undefined for a match's first game, which starts with a coin flip.
 */
export function firstChooser(match: Match, me: number): PlayerId | undefined {
  if (match.lastLoser === undefined || match.winner !== null) return undefined;
  return match.lastLoser === me ? 'player' : 'bot';
}

/** The player's unplayed match in the current round, if they are still in. */
export function playerMatch(t: Tournament): { round: number; index: number; match: Match } | null {
  const round = currentRound(t);
  if (round === null) return null;
  const me = playerId(t);
  const index = t.rounds[round].findIndex((m) => m.winner === null && (m.a === me || m.b === me));
  return index === -1 ? null : { round, index, match: t.rounds[round][index] };
}

export type Standing = 'playing' | 'eliminated' | 'champion';

export function standing(t: Tournament): Standing {
  const me = playerId(t);
  if (champion(t)?.id === me) return 'champion';
  if (t.dropped) return 'eliminated';
  if (t.swiss && isComplete(t.rounds[t.swiss.rounds - 1])) {
    const cut = t.rounds[t.swiss.rounds];
    if (!cut?.some((m) => m.a === me || m.b === me)) return 'eliminated';
  }
  // (A lost Swiss round costs only points.)
  const lost = t.rounds
    .slice(swissRounds(t))
    .some((round) => round.some((m) => m.winner !== null && (m.a === me || m.b === me) && m.winner !== me));
  return lost ? 'eliminated' : 'playing';
}

/** The matches of the round after `round`, which is complete. */
function nextMatches(t: Tournament, round: number): Match[] {
  const fresh = ([a, b]: [number, number]): Match => ({ a, b, winner: null });
  const played = t.rounds[round];
  if (!isSwissRound(t, round)) {
    return Array.from({ length: played.length / 2 }, (_, i) => fresh([played[i * 2].winner!, played[i * 2 + 1].winner!]));
  }
  const rows = swissStandings(t);
  if (isSwissRound(t, round + 1)) {
    return pairRound(rows, t.rounds.slice(0, round + 1), t.seed + round + 1).map((pair) => {
      const match = fresh(pair);
      const me = playerId(t);
      if (t.dropped && pair.includes(me)) match.winner = match.a === me ? match.b : match.a;
      return match;
    });
  }
  const ranked = rows.map((row) => row.id).filter((id) => !t.dropped || id !== playerId(t));
  return seedCut(ranked.slice(0, t.swiss!.cut)).map(fresh);
}

/** Records a result and, when the round is complete, fills in the next round. Returns a new tournament. */
export function recordResult(t: Tournament, round: number, index: number, winner: number): Tournament {
  const rounds = t.rounds.map((r) => r.map((m) => ({ ...m })));
  const match = rounds[round][index];
  if (match.winner !== null || (winner !== match.a && winner !== match.b)) return t;
  match.winner = winner;
  const next = { ...t, rounds };
  if (round < rounds.length - 1 && isComplete(rounds[round])) rounds[round + 1] = nextMatches(next, round);
  return next;
}

/** The player leaves a Swiss event: the match they have open and every later one is lost. */
export function drop(t: Tournament): Tournament {
  const open = playerMatch(t);
  const left = { ...t, dropped: true };
  if (!open) return left;
  return recordResult(left, open.round, open.index, open.match.a === playerId(t) ? open.match.b : open.match.a);
}

/**
 * Records one game of a match. The match is decided when a side reaches `gamesToWin`; until then it stays open
 * and its next game is played. `clock`: the player's time left, in their own match. Returns a new tournament.
 */
export function recordGame(t: Tournament, round: number, index: number, winner: number, clock?: number): Tournament {
  const match = t.rounds[round][index];
  if (match.winner !== null || (winner !== match.a && winner !== match.b)) return t;
  const wins: [number, number] = [...(match.wins ?? [0, 0])] as [number, number];
  wins[winner === match.a ? 0 : 1] += 1;
  const lastLoser = winner === match.a ? match.b : match.a;
  const updated = { ...t, rounds: t.rounds.map((r, i) => (i === round ? r.map((m, j) => (j === index ? { ...m, wins, lastLoser, ...(clock === undefined ? {} : { clock }) } : m)) : r)) };
  if (Math.max(...wins) >= gamesToWin(t, round)) return recordResult(updated, round, index, winner);
  return updated;
}

function playOut(state: GameState): GameState {
  const winner = state.setup!.coinWinner;
  state = applyAction(state, { type: 'ChooseFirst', player: winner, first: winner });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  for (let steps = 0; state.phase !== 'game-over' && steps < 4000; steps += 1) {
    const next = applyAction(state, chooseAction(state, actingPlayer(state)));
    if (next === state) break;
    state = next;
  }
  return state;
}

/**
 * Plays a bot-vs-bot match with no board. A tie plays a tiebreaker game; a game that still has no winner
 * (or breaks) is settled by the seed, so a bracket never stalls.
 */
export function simulateGame(a: Entrant, b: Entrant, seed: number, chooser?: PlayerId): number {
  try {
    const options = { playerDeck: a.cards, botDeck: b.cards, deckNames: { player: a.name, bot: b.name } };
    let state = playOut(createInitialState(seed, chooser ? { ...options, firstChooser: chooser } : options));
    if (state.phase === 'game-over' && state.tie) {
      state = playOut(createInitialState(seed + 1, { ...options, tiebreaker: true }));
    }
    if (state.phase === 'game-over' && state.winner) return state.winner === 'player' ? a.id : b.id;
  } catch (error) {
    // (Said out loud: the Mega Lopunny mirror crashed for weeks, and its matches were settled by the seed unseen.)
    console.error(`${a.name} against ${b.name} broke (seed ${seed}); settled by the seed.`, error);
  }
  return mulberry32Step(seed)[0] < 0.5 ? a.id : b.id;
}

/** A game between two bots that the event is waiting for: `simulateGame` plays it. */
export interface OwedGame {
  round: number;
  index: number;
  /** Games of the match played before this one. */
  played: number;
  a: Entrant;
  b: Entrant;
  seed: number;
  chooser?: PlayerId;
}

const gamesPlayed = (match: Match): number => (match.wins?.[0] ?? 0) + (match.wins?.[1] ?? 0);

/**
 * The next game to play in the other matches of the current round, or null when none is owed. In a Swiss event they are
 * all owed at once, and are played while the player plays. In the 8-deck knockout every series moves along together: one
 * game for each game the player has played, and the rest once the player's match is decided.
 */
export function owedGame(t: Tournament): OwedGame | null {
  const round = currentRound(t);
  if (round === null) return null;
  const mine = playerMatch(t);
  const limit = t.swiss || !mine ? Infinity : gamesPlayed(mine.match);
  let index = -1;
  t.rounds[round].forEach((match, i) => {
    if (match.winner !== null || i === mine?.index || gamesPlayed(match) >= limit) return;
    if (index === -1 || gamesPlayed(match) < gamesPlayed(t.rounds[round][index])) index = i;
  });
  if (index === -1) return null;
  const match = t.rounds[round][index];
  const played = gamesPlayed(match);
  return {
    round,
    index,
    played,
    a: t.entrants[match.a],
    b: t.entrants[match.b],
    seed: (t.seed + round * 101 + index * 7 + 13 + played * 1009) >>> 0,
    chooser: firstChooser(match, match.a),
  };
}

/** Records the result of an owed game, unless the event has moved on without it. */
export function recordOwed(t: Tournament, owed: OwedGame, winner: number): Tournament {
  const match = t.rounds[owed.round]?.[owed.index];
  if (!match || gamesPlayed(match) !== owed.played) return t;
  return recordGame(t, owed.round, owed.index, winner);
}
