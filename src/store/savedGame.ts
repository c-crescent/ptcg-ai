/**
 * The game being played, kept in the browser's storage so it can go on after a reload. What is stored is the
 * recording (seed, options and every action) and not the position: the engine rebuilds the position from it. A few
 * facts about the position are stored with it, to notice a game that an update of the rules now plays differently.
 */
import { applyAction, createInitialState } from '../engine/actions';
import type { GameState, PlayerState, PokemonInPlay } from '../engine/types';
import type { BattleDecks, Replay } from './gameStore';

/** An ordinary battle, a tournament's match and a Journey battle are kept apart, so playing one never costs another. */
export type GameSlot = 'battle' | 'match' | 'journey';
export const GAME_SLOTS: readonly GameSlot[] = ['battle', 'match', 'journey'];

export interface SavedGame {
  /** When this tab started or resumed the game: of two tabs playing, the later one keeps the slot. */
  openedAt: number;
  replay: Replay;
  decks: BattleDecks;
  /** The turn reached (0: still in the setup), for the player to recognise the game by. */
  turn: number;
  /** See `positionOf`. */
  position: string;
}

const KEYS: Record<GameSlot, string> = { battle: 'ptcg.game.v1', match: 'ptcg.matchGame.v1', journey: 'ptcg.journeyGame.v1' };

export const slotOf = (decks: BattleDecks): GameSlot => (decks.journey ? 'journey' : decks.match ? 'match' : 'battle');

export const slotOfKey = (key: string): GameSlot | undefined => GAME_SLOTS.find((slot) => KEYS[slot] === key);

/**
 * The parts of a position that must come out the same when the game is rebuilt: the random numbers to come, whose
 * turn it is and where every card is. (Not the whole state: a field added by an update changes nothing in the game.)
 */
export function positionOf(state: GameState): string {
  const pokemon = (p: PokemonInPlay | null) =>
    p && [p.card.id, p.damageCounters, p.energyCards, p.evolvedFrom, p.tools, p.status];
  const side = (p: PlayerState) => [p.deck, p.hand, p.discard, p.prizes, pokemon(p.active), p.bench.map(pokemon)];
  const text = JSON.stringify([
    state.rngState,
    state.turnNumber,
    state.turn,
    state.phase,
    state.stadium,
    side(state.players.player),
    side(state.players.bot),
  ]);
  // (Only compared with itself, so a short hash will do. FNV-1a.)
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}

/** The value, when it has the parts of a saved game. */
export function asSavedGame(value: unknown): SavedGame | null {
  const saved = value as SavedGame | null | undefined;
  const whole =
    saved &&
    typeof saved.openedAt === 'number' &&
    typeof saved.replay?.seed === 'number' &&
    Array.isArray(saved.replay.actions) &&
    Array.isArray(saved.decks?.player) &&
    Array.isArray(saved.decks.bot);
  return whole ? saved : null;
}

export function readSavedGame(slot: GameSlot): SavedGame | null {
  try {
    return asSavedGame(JSON.parse(localStorage.getItem(KEYS[slot]) ?? 'null'));
  } catch {
    return null; // storage blocked, or not a game
  }
}

/** Keeps the game, unless another tab has started or resumed one since. Returns the one kept. */
export function writeSavedGame(saved: SavedGame): SavedGame {
  const slot = slotOf(saved.decks);
  const stored = readSavedGame(slot);
  if (stored && stored.openedAt > saved.openedAt) return stored;
  try {
    localStorage.setItem(KEYS[slot], JSON.stringify(saved));
  } catch {
    // Storage full or blocked: the game lasts for this session. What was stored is older, so it goes.
    if (stored) clearSavedGame(slot, stored.replay.seed);
  }
  return saved;
}

/** Empties the slot, if it still holds the game with this seed. */
export function clearSavedGame(slot: GameSlot, seed: number): void {
  if (readSavedGame(slot)?.replay.seed !== seed) return;
  try {
    localStorage.removeItem(KEYS[slot]);
  } catch {
    // storage blocked: nothing is kept there anyway
  }
}

/** The position the game was left in, or null when the rules have changed since and it comes out differently. */
export function rebuildGame(saved: SavedGame): GameState | null {
  try {
    let state = createInitialState(saved.replay.seed, saved.replay.options);
    for (const action of saved.replay.actions) {
      const next = applyAction(state, action);
      if (next === state) return null;
      state = next;
    }
    return positionOf(state) === saved.position ? state : null;
  } catch {
    return null; // a card that no longer exists
  }
}

const listeners: ((saved: SavedGame) => void)[] = [];
/** Calls `listener` with every unfinished game that is given up: discarded, or replaced by a new battle. */
export const onAbandoned = (listener: (saved: SavedGame) => void): void => {
  listeners.push(listener);
};
export const tellAbandoned = (saved: SavedGame): void => listeners.forEach((listener) => listener(saved));
