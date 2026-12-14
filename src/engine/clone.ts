import { CARD_DB } from '../cards/data';
import type { GameState, PlayerState, PokemonInPlay } from './types';

// Card definitions are big and never edited in place (a Pokemon's card is replaced, not changed), so a copy of
// the game can share them. structuredClone copied every definition on every action, most of the cost of a game.
const SHARED = new WeakSet<object>(Object.values(CARD_DB));

// The bot copies the game thousands of times a game (every look-ahead applies an action), so this is a hot
// path: primitives are taken inline rather than through a call, as most of a game is card-id strings.
// (`slice` copies the primitives natively; only the objects in it are then copied one by one.)
function copyArray(value: unknown[]): unknown[] {
  const out = value.slice();
  for (let i = 0; i < out.length; i += 1) {
    const item = out[i];
    if (item !== null && typeof item === 'object') out[i] = copy(item);
  }
  return out;
}

// A spread copies the object with its shape in one step (adding the keys one by one to `{}` was slower); then
// only the fields that hold objects are replaced, which keeps the keys and their order.
function copy<T extends object>(value: T): T {
  // (Arrays first: they are never card definitions, and the check is cheaper than the WeakSet's.)
  if (Array.isArray(value)) return copyArray(value) as T;
  if (SHARED.has(value)) return value;
  const out = { ...value } as Record<string, unknown>;
  for (const key in out) {
    const item = out[key];
    if (item !== null && typeof item === 'object') out[key] = copy(item);
  }
  return out as T;
}

/** The keys of T whose values can hold an object (an array included). */
type ObjectKeys<T> = {
  [K in keyof T]-?: NonNullable<T[K]> extends string | number | boolean ? never : K;
}[keyof T];

/**
 * How each field of a Pokemon in play or a player that can hold an object is copied: `strings`, an array of
 * strings (a shallow copy); `deep`, a full copy. The two copiers below go by these lists and share everything
 * else with the original, so a field added to PokemonInPlay or PlayerState that holds an object fails to compile
 * until it is listed here.
 */
const POKEMON_FIELDS: Record<ObjectKeys<PokemonInPlay>, 'strings' | 'deep'> = {
  card: 'deep', // (shared when it is a card definition, as it nearly always is)
  energyCards: 'strings',
  evolvedFrom: 'strings',
  status: 'strings',
  tools: 'strings',
  effects: 'deep',
  attackDamageTaken: 'deep',
};
const PLAYER_FIELDS: Record<ObjectKeys<PlayerState>, 'strings' | 'deep' | 'pokemon'> = {
  deck: 'strings',
  hand: 'strings',
  discard: 'strings',
  prizes: 'strings',
  active: 'pokemon',
  bench: 'pokemon',
  stacked: 'deep',
};

/**
 * Fields of the game that are only ever replaced, never changed in place (their types are readonly): a copy of
 * the game shares them with the original. They grow all game, so copying them was a good part of each copy.
 */
const APPEND_ONLY: ReadonlySet<string> = new Set<keyof GameState>([
  'prizeLog',
  'attackHits',
  'knockedOutNames',
  'attackLog',
  'coinFlips',
  'deckLists', // written once when the game is created, frozen, and only read after that
]);

function copyPokemon(pokemon: PokemonInPlay): PokemonInPlay {
  const out = { ...pokemon };
  const { card, energyCards, evolvedFrom, status, tools, effects, attackDamageTaken } = pokemon;
  out.card = SHARED.has(card) ? card : copy(card);
  out.energyCards = energyCards.slice();
  out.evolvedFrom = evolvedFrom.slice();
  out.status = status.slice();
  out.tools = tools.slice();
  if (effects) out.effects = copyArray(effects) as typeof effects;
  if (attackDamageTaken) out.attackDamageTaken = { ...attackDamageTaken };
  return out;
}

function copyPlayer(player: PlayerState): PlayerState {
  const out = { ...player };
  out.deck = player.deck.slice();
  out.hand = player.hand.slice();
  out.discard = player.discard.slice();
  out.prizes = player.prizes.slice();
  if (player.active) out.active = copyPokemon(player.active);
  const bench = player.bench;
  const n = bench.length;
  const copied = new Array<PokemonInPlay>(n);
  for (let i = 0; i < n; i += 1) copied[i] = copyPokemon(bench[i]);
  out.bench = copied;
  if (player.stacked) out.stacked = copy(player.stacked);
  return out;
}

/**
 * A deep copy of the game (plain data only), sharing the immutable card definitions, the deck lists and the
 * append-only logs (APPEND_ONLY).
 */
export function cloneState(state: GameState): GameState {
  const out = { ...state } as unknown as Record<string, unknown>;
  for (const key in out) {
    const item = out[key];
    if (item === null || typeof item !== 'object' || APPEND_ONLY.has(key)) continue;
    out[key] = key === 'players' ? copyPlayers(item as GameState['players']) : copy(item);
  }
  return out as unknown as GameState;
}

function copyPlayers(players: GameState['players']): GameState['players'] {
  const out = { ...players };
  for (const id in out) out[id as keyof typeof out] = copyPlayer(players[id as keyof typeof out]);
  return out;
}

/** For the test: the copy rule of each field of a Pokemon in play and of a player. */
export const COPY_RULES = {
  pokemon: POKEMON_FIELDS,
  player: PLAYER_FIELDS,
  appendOnly: APPEND_ONLY,
};
