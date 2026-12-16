import { applyAction, createInitialState } from '../engine/actions';
import { mulberry32Step, shuffle } from '../engine/rng';
import { actingPlayer, chooseAction, runBotSetup } from '../ai/bot';
import type { GameState, PlayerId } from '../engine/types';

/** One of the 8 players in the bracket. The human is the one with `isPlayer`. */
export interface Entrant {
  id: number;
  name: string;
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
}

export type BestOf = 1 | 3;

/** Plain JSON, so it can be kept in localStorage. */
export interface Tournament {
  /** Games per match (absent: 1). */
  bestOf?: BestOf;
  seed: number;
  entrants: Entrant[];
  /** rounds[0] is the quarterfinals (4 matches), then the semifinals (2) and the final (1). */
  rounds: Match[][];
}

export const ROUND_NAMES = ['Quarterfinal', 'Semifinal', 'Final'];
export const FIELD_SIZE = 8;

export interface PoolDeck {
  name: string;
  cards: string[];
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
  const entrants = seats.map((entry, id) => ({ id, name: entry.name, cards: entry.cards, isPlayer: entry.isPlayer }));
  const quarter: Match[] = [0, 1, 2, 3].map((i) => ({ a: i * 2, b: i * 2 + 1, winner: null }));
  return { bestOf, seed: seed >>> 0, entrants, rounds: [quarter, [], []] };
}

/** The round being played: the first with an unplayed match, or null when the final is done. */
export function currentRound(t: Tournament): number | null {
  const index = t.rounds.findIndex((round) => round.some((match) => match.winner === null));
  return index === -1 ? null : index;
}

export function champion(t: Tournament): Entrant | null {
  const final = t.rounds[2][0];
  return final?.winner == null ? null : t.entrants[final.winner];
}

/** Games a side must win to take a match. */
export const gamesToWin = (t: Tournament): number => Math.floor((t.bestOf ?? 1) / 2) + 1;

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
  const lost = t.rounds.some((round) => round.some((m) => m.winner !== null && (m.a === me || m.b === me) && m.winner !== me));
  return lost ? 'eliminated' : 'playing';
}

/** Records a result and, when the round is complete, fills in the next round. Returns a new tournament. */
export function recordResult(t: Tournament, round: number, index: number, winner: number): Tournament {
  const rounds = t.rounds.map((r) => r.map((m) => ({ ...m })));
  const match = rounds[round][index];
  if (match.winner !== null || (winner !== match.a && winner !== match.b)) return t;
  match.winner = winner;
  if (round < 2 && rounds[round].every((m) => m.winner !== null)) {
    rounds[round + 1] = [];
    for (let i = 0; i < rounds[round].length; i += 2) {
      rounds[round + 1].push({ a: rounds[round][i].winner!, b: rounds[round][i + 1].winner!, winner: null });
    }
  }
  return { ...t, rounds };
}

/**
 * Records one game of a match. The match is decided when a side reaches `gamesToWin`; until then it stays open
 * and its next game is played. Returns a new tournament.
 */
export function recordGame(t: Tournament, round: number, index: number, winner: number): Tournament {
  const match = t.rounds[round][index];
  if (match.winner !== null || (winner !== match.a && winner !== match.b)) return t;
  const wins: [number, number] = [...(match.wins ?? [0, 0])] as [number, number];
  wins[winner === match.a ? 0 : 1] += 1;
  const lastLoser = winner === match.a ? match.b : match.a;
  const updated = { ...t, rounds: t.rounds.map((r, i) => (i === round ? r.map((m, j) => (j === index ? { ...m, wins, lastLoser } : m)) : r)) };
  if (wins[0] >= gamesToWin(t) || wins[1] >= gamesToWin(t)) return recordResult(updated, round, index, winner);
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
  } catch {
    // fall through to the seed
  }
  return mulberry32Step(seed)[0] < 0.5 ? a.id : b.id;
}

/** Plays a whole match of `bestOf` games with no board. Returns the winner's id. */
export function simulateMatch(a: Entrant, b: Entrant, seed: number, bestOf: BestOf = 1): number {
  const need = Math.floor(bestOf / 2) + 1;
  const wins = { [a.id]: 0, [b.id]: 0 };
  let chooser: PlayerId | undefined;
  for (let game = 0; ; game += 1) {
    const winner = simulateGame(a, b, (seed + game * 1009) >>> 0, chooser);
    wins[winner] += 1;
    chooser = winner === a.id ? 'bot' : 'player';
    if (wins[winner] >= need) return winner;
  }
}

/** The other matches of the current round that are still open (the player's own is played on the board). */
function openOthers(t: Tournament, round: number): number[] {
  const me = playerId(t);
  return t.rounds[round].flatMap((m, i) => (m.winner === null && m.a !== me && m.b !== me ? [i] : []));
}

/**
 * Plays one game of every other open match of the current round, so their series move along with the
 * player's. A single-game match is decided by it.
 */
export function simulateGameRound(t: Tournament): Tournament {
  const round = currentRound(t);
  if (round === null) return t;
  let next = t;
  for (const index of openOthers(t, round)) {
    const match = next.rounds[round][index];
    const played = (match.wins?.[0] ?? 0) + (match.wins?.[1] ?? 0);
    const seed = (t.seed + round * 101 + index * 7 + 13 + played * 1009) >>> 0;
    next = recordGame(next, round, index, simulateGame(t.entrants[match.a], t.entrants[match.b], seed, firstChooser(match, match.a)));
  }
  return next;
}

/** Plays every other match of the current round to its end. */
export function simulateRound(t: Tournament): Tournament {
  let next = t;
  for (let guard = 0; guard < 3; guard += 1) {
    const round = currentRound(next);
    if (round === null || openOthers(next, round).length === 0) break;
    next = simulateGameRound(next);
  }
  return next;
}

/** After the player is out, plays everything that is left. */
export function simulateAll(t: Tournament): Tournament {
  let next = t;
  for (let guard = 0; guard < 4 && currentRound(next) !== null; guard += 1) next = simulateRound(next);
  return next;
}
