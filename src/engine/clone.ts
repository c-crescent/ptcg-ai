import { CARD_DB } from '../cards/data';
import type { GameState } from './types';

// Card definitions are big and never edited in place (a Pokemon's card is replaced, not changed), so a copy of
// the game can share them. structuredClone copied every definition on every action, most of the cost of a game.
const SHARED = new WeakSet<object>(Object.values(CARD_DB));

function copy<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (SHARED.has(value)) return value;
  if (Array.isArray(value)) {
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i += 1) out[i] = copy(value[i]);
    return out as T;
  }
  const out: Record<string, unknown> = {};
  for (const key in value) out[key] = copy((value as Record<string, unknown>)[key]);
  return out as T;
}

/** A deep copy of the game (plain data only), sharing the immutable card definitions. */
export function cloneState(state: GameState): GameState {
  return copy(state);
}
