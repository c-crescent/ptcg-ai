import { CARD_DB } from '../cards/data';
import type { GameState } from './types';

// Card definitions are big and never edited in place (a Pokemon's card is replaced, not changed), so a copy of
// the game can share them. structuredClone copied every definition on every action, most of the cost of a game.
const SHARED = new WeakSet<object>(Object.values(CARD_DB));

// The bot copies the game thousands of times a game (every look-ahead applies an action), so this is a hot
// path: primitives are taken inline rather than through a call, as most of a game is card-id strings.
function copyArray(value: unknown[]): unknown[] {
  const n = value.length;
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const item = value[i];
    out[i] = item !== null && typeof item === 'object' ? copy(item) : item;
  }
  return out;
}

function copy<T extends object>(value: T): T {
  if (SHARED.has(value)) return value;
  if (Array.isArray(value)) return copyArray(value) as T;
  const out: Record<string, unknown> = {};
  for (const key in value) {
    const item = (value as Record<string, unknown>)[key];
    out[key] = item !== null && typeof item === 'object' ? copy(item) : item;
  }
  return out as T;
}

/**
 * A deep copy of the game (plain data only), sharing the immutable card definitions and the deck lists (written
 * once when the game is created, frozen, and only read after that).
 */
export function cloneState(state: GameState): GameState {
  const out: Record<string, unknown> = {};
  for (const key in state) {
    const item = (state as unknown as Record<string, unknown>)[key];
    out[key] =
      key !== 'deckLists' && item !== null && typeof item === 'object' ? copy(item) : item;
  }
  return out as unknown as GameState;
}
