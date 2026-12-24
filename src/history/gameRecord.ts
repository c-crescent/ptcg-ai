/**
 * Match history: what is kept of a game that was played on the board, and the win rates worked out from it.
 * Pure; `historyStore.ts` notices the games and `historyDb.ts` stores them.
 */
import type { GameState } from '../engine/types';
import type { ReplayData } from '../ui/replaySession';

/** A `tie` is followed by a tiebreaker game, which has a record of its own. */
export type GameResult = 'win' | 'loss' | 'tie' | 'unfinished';
export type EndReason = 'prizes' | 'no-pokemon' | 'deck-out' | 'conceded' | 'time' | 'effect';

export interface RecordedDeck {
  name: string;
  /** The same for the same 60 cards: tells a deck apart from itself before an edit. */
  list: string;
}

/** One game, without its recording (the list and the win rates need only this). */
export interface GameSummary {
  id: string;
  /** When the game ended, ISO. */
  date: string;
  result: GameResult;
  /** Why it ended (null for a tie or an unfinished game). */
  reason: EndReason | null;
  /** Turns played, counting both players'. */
  turns: number;
  wentFirst: boolean;
  deck: RecordedDeck;
  opponent: RecordedDeck;
  /** Prize cards each side still had to take. */
  prizesLeft: { me: number; opponent: number };
  /**
   * The tournament match it belonged to: its round, games per match and the round's name (absent in games from before
   * Swiss events, whose round 0 is the quarterfinal).
   */
  tournament?: { round: number; bestOf: number; stage?: string };
  /** The bot's hand and Prizes were shown at some point. */
  peeked: boolean;
  tiebreaker: boolean;
  /** The game's version (package.json). */
  version: string;
}

export interface GameRecord extends GameSummary {
  replay: ReplayData;
}

/** A short fingerprint of a deck's cards, in any order. */
export function listKey(cards: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const char of [...cards].sort().join('|')) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

export function endReason(state: GameState, replay: ReplayData): EndReason | null {
  if (state.phase !== 'game-over' || !state.winner) return null;
  const last = replay.actions[replay.actions.length - 1];
  if (last?.type === 'Concede') return last.reason ?? 'conceded';
  const winner = state.players[state.winner];
  const loser = state.players[state.winner === 'player' ? 'bot' : 'player'];
  if (winner.prizes.length === 0) return 'prizes';
  if (!loser.active && loser.bench.length === 0) return 'no-pokemon';
  if (state.tiebreaker && winner.prizes.length < loser.prizes.length) return 'prizes';
  // An attack that says "you win this game" (Victory Symbol) leaves the loser with cards to draw.
  return loser.deck.length === 0 ? 'deck-out' : 'effect';
}

export function gameResult(state: GameState): GameResult {
  if (state.phase !== 'game-over') return 'unfinished';
  if (state.tie) return 'tie';
  return state.winner === 'player' ? 'win' : 'loss';
}

export interface Tally {
  wins: number;
  losses: number;
}

export interface Rates {
  all: Tally;
  first: Tally;
  second: Tally;
}

const newTally = (): Tally => ({ wins: 0, losses: 0 });

/** Wins and losses, over all and by who went first. Ties (their tiebreaker counts) and unfinished games are left out. */
export function rates(games: readonly GameSummary[]): Rates {
  const out: Rates = { all: newTally(), first: newTally(), second: newTally() };
  for (const game of games) {
    if (game.result !== 'win' && game.result !== 'loss') continue;
    const key = game.result === 'win' ? 'wins' : 'losses';
    out.all[key] += 1;
    out[game.wentFirst ? 'first' : 'second'][key] += 1;
  }
  return out;
}

export const played = (tally: Tally): number => tally.wins + tally.losses;

/** The rates of each deck (or opponent), most played first; names with no decided game are left out. */
export function ratesBy(
  games: readonly GameSummary[],
  key: 'deck' | 'opponent',
): { name: string; rates: Rates }[] {
  const groups = new Map<string, GameSummary[]>();
  for (const game of games) {
    const group = groups.get(game[key].name);
    if (group) group.push(game);
    else groups.set(game[key].name, [game]);
  }
  return [...groups]
    .map(([name, group]) => ({ name, rates: rates(group) }))
    .filter((row) => played(row.rates.all) > 0)
    .sort((a, b) => played(b.rates.all) - played(a.rates.all) || a.name.localeCompare(b.name));
}

const FORMAT = 'ptcg-history';

export const historyFile = (games: readonly GameRecord[]): string =>
  JSON.stringify({ format: FORMAT, version: 1, games });

const RESULTS: readonly unknown[] = ['win', 'loss', 'tie', 'unfinished'];
const isDeck = (value: unknown): boolean => {
  const deck = value as Partial<RecordedDeck> | null;
  return typeof deck?.name === 'string' && typeof deck.list === 'string';
};

function isRecord(value: unknown): value is GameRecord {
  const game = value as Partial<GameRecord> | null;
  return (
    Boolean(game) &&
    typeof game!.id === 'string' &&
    typeof game!.date === 'string' &&
    !Number.isNaN(Date.parse(game!.date)) &&
    RESULTS.includes(game!.result) &&
    typeof game!.turns === 'number' &&
    typeof game!.wentFirst === 'boolean' &&
    isDeck(game!.deck) &&
    isDeck(game!.opponent) &&
    typeof game!.prizesLeft?.me === 'number' &&
    typeof game!.prizesLeft.opponent === 'number' &&
    typeof game!.replay?.seed === 'number' &&
    Array.isArray(game!.replay.actions)
  );
}

/** The games in an exported file. Throws an Error whose message can be shown; `skipped` counts unreadable games. */
export function readHistoryFile(text: string): { games: GameRecord[]; skipped: number } {
  let data: { format?: unknown; games?: unknown } | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    // falls through: not a history file
  }
  if (data?.format !== FORMAT || !Array.isArray(data.games)) {
    throw new Error('This is not a history file exported from this game.');
  }
  const games = data.games.filter(isRecord);
  return { games, skipped: data.games.length - games.length };
}
