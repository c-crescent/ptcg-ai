import { CARD_DB } from '../cards/data';
import { mulberry32Step, shuffle } from './rng';
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from './types';

/**
 * Small functions every part of the engine needs, in one place so card effects, Abilities, the reducer and
 * the bot all do these things the same way. This file imports nothing from the rest of the engine (only
 * the card data and the random numbers), so anything can import it without creating a cycle.
 */

/** The other player. */
export const other = (id: PlayerId): PlayerId => (id === 'player' ? 'bot' : 'player');

/** Add a line to the game log. */
export function log(state: GameState, message: string): void {
  state.log.push(message);
}

/** The Pokemon `player` has in play: the Active Pokemon first, then the Bench. */
export function inPlay(state: GameState, player: PlayerId): PokemonInPlay[] {
  // (A hot path for the bot: a plain loop, not spreads.)
  const side = state.players[player];
  const { active, bench } = side;
  const start = active ? 1 : 0;
  const out = new Array<PokemonInPlay>(bench.length + start);
  if (active) out[0] = active;
  for (let i = 0; i < bench.length; i += 1) out[i + start] = bench[i];
  return out;
}

/**
 * Draw up to `count` cards. A card effect that asks for more than the deck holds draws what is there and
 * never loses (only the draw at the start of a turn can; see drawCards in actions.ts).
 */
export function drawUpTo(state: GameState, player: PlayerId, count: number): void {
  const side = state.players[player];
  side.hand.push(...side.deck.splice(0, count));
}

/** Flip a coin with the game's seeded generator (silently). */
export function flipCoin(state: GameState): 'heads' | 'tails' {
  const [value, next] = mulberry32Step(state.rngState);
  state.rngState = next;
  return value < 0.5 ? 'heads' : 'tails';
}

/** Flip a coin and say what came up in the log. */
export function flipCoinLogged(state: GameState): 'heads' | 'tails' {
  const result = flipCoin(state);
  log(state, `Coin flip: ${result}.`);
  state.coinFlips = [...(state.coinFlips ?? []), result]; // the board animates each flip
  return result;
}

/**
 * Take a Pokemon of `owner` out of play with every card attached to it (not a Knock Out: no Prize cards), into the
 * deck (shuffled) or the discard pile. A new Active Pokemon is asked for when it was the Active one.
 */
export function removeFromPlay(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  to: 'deck' | 'discard',
): void {
  const side = state.players[owner];
  const cards = [pokemon.card.id, ...pokemon.evolvedFrom, ...pokemon.energyCards, ...pokemon.tools];
  if (side.active === pokemon) {
    side.active = null;
    if (side.bench.length > 0 && !state.pendingPromotions.includes(owner)) {
      state.pendingPromotions.push(owner);
    }
  } else {
    const at = side.bench.indexOf(pokemon);
    if (at < 0) return;
    side.bench.splice(at, 1);
  }
  if (to === 'deck') side.deck = shuffle([...side.deck, ...cards], state);
  else side.discard.push(...cards);
  log(
    state,
    `${owner} ${to === 'deck' ? 'shuffled' : 'discarded'} ${pokemon.card.name} and all attached cards${to === 'deck' ? ' into their deck' : ''}.`,
  );
}

/** Shuffle a player's hand into their deck (their hand is then empty). */
export function shuffleHandIntoDeck(state: GameState, player: PlayerId): void {
  const side = state.players[player];
  side.deck = shuffle([...side.deck, ...side.hand], state);
  side.hand = [];
  noteHandToDeck(state, player);
}

/** A whole hand went into the deck (shuffled in, or put on the bottom). */
export function noteHandToDeck(state: GameState, player: PlayerId): void {
  (state.handShuffles ??= {})[player] = (state.handShuffles[player] ?? 0) + 1;
}

/** Discard a player's whole hand, returning the cards. */
export function discardHand(state: GameState, player: PlayerId): string[] {
  const side = state.players[player];
  const dropped = side.hand.splice(0);
  side.discard.push(...dropped);
  (state.handDiscards ??= {})[player] = (state.handDiscards[player] ?? 0) + 1;
  return dropped;
}

let healBlocker: ((state: GameState, pokemon: PokemonInPlay) => boolean) | null = null;
/** Registered by passives.ts: whether something stops this Pokémon from being healed (Life-Locked). */
export function setHealBlocker(blocker: typeof healBlocker): void {
  healBlocker = blocker;
}

/** Heal up to `amount` damage (in HP) from a Pokemon. Returns how much was actually healed. */
export function healDamage(state: GameState, pokemon: PokemonInPlay, amount: number): number {
  if (healBlocker?.(state, pokemon)) return 0;
  // Legendary Trench: whenever a Pokemon (either player's) is healed, the amount healed is doubled.
  const doubled = stadiumName(state) === 'Legendary Trench' ? amount * 2 : amount;
  const healed = Math.min(pokemon.damageCounters * 10, doubled);
  pokemon.damageCounters -= healed / 10;
  if (healed > 0) pokemon.healedTurn = state.turnNumber;
  return healed;
}

/** A Basic Pokemon card. */
export function isBasicPokemon(card: CardDef): boolean {
  return card.supertype === 'Pokemon' && (card.subtypes ?? []).includes('Basic');
}

/** A Basic Energy card (by id). */
export function isBasicEnergy(cardId: string): boolean {
  const card = CARD_DB[cardId];
  return card?.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic');
}

/** A Basic Energy card (by id) that provides this type. */
export function isBasicEnergyOfType(cardId: string, type: EnergyType): boolean {
  return isBasicEnergy(cardId) && CARD_DB[cardId].provides === type;
}

/** The Pokemon in a slot of a player's side ('active' or a Bench index), or null if there is none. */
export function pokemonAt(
  state: GameState,
  owner: PlayerId,
  slot: 'active' | number,
): PokemonInPlay | null {
  const side = state.players[owner];
  return (slot === 'active' ? side.active : side.bench[slot]) ?? null;
}

/** The name of the Stadium in play, or null. */
export function stadiumName(state: GameState): string | null {
  return state.stadium ? (CARD_DB[state.stadium]?.name ?? null) : null;
}

/** Whether a card has this rule-box / deck marker in `CardDef.tags` ('ex', 'Mega', 'Tera', 'ACE SPEC'). */
export function hasTag(card: CardDef, tag: string): boolean {
  return (card.tags ?? []).includes(tag);
}

/** Pokemon ex, Mega Evolution Pokemon ex, V, VSTAR, VMAX, GX and EX have a Rule Box. */
export function hasRuleBox(card: CardDef): boolean {
  if (hasTag(card, 'ex') || hasTag(card, 'Mega') || hasTag(card, 'Tera')) return true;
  return /( V| VMAX| VSTAR| V-UNION| GX| EX|-GX|-EX)$/.test(card.name);
}

/**
 * The Paradox Pokémon with the Ancient trait. The card data has no marker for it, so they are listed by name
 * (every printing, and the ex versions).
 */
const ANCIENT = new Set([
  'Great Tusk',
  'Scream Tail',
  'Brute Bonnet',
  'Flutter Mane',
  'Slither Wing',
  'Sandy Shocks',
  'Roaring Moon',
  'Koraidon',
  'Walking Wake',
  'Gouging Fire',
  'Raging Bolt',
]);
export function isAncient(card: CardDef): boolean {
  return card.supertype === 'Pokemon' && ANCIENT.has(card.name.replace(/ ex$/, ''));
}

/** The tag of an Item card played as a Pokémon (the Antique Fossils): its in-play card carries it. */
export const ITEM_POKEMON = 'Item Pokémon';
/** The button such a card has in play: "At any time during your turn, you may discard this card from play." */
export const DISCARD_FROM_PLAY = 'Discard from Play';
export function isItemPokemon(card: CardDef): boolean {
  return hasTag(card, ITEM_POKEMON);
}

/** Discard the Stadium in play (both halves of a Legendary Stadium) to the pile of the player who played it. */
export function discardStadium(state: GameState): void {
  if (state.stadium !== null && state.stadiumOwner !== null) {
    const discard = state.players[state.stadiumOwner].discard;
    discard.push(state.stadium);
    if (state.stadiumPartner !== null) discard.push(state.stadiumPartner);
  }
  state.stadium = null;
  state.stadiumPartner = null;
  state.stadiumOwner = null;
}

/** Cards that can't be put into the hand or the deck from the discard pile (Poké Vital A). */
const NOT_RETURNABLE = new Set(['Poké Vital A']);

/**
 * Whether an effect that returns cards from the discard pile to the hand or the deck may take this card. Every such
 * effect that could meet a Trainer must filter with it.
 */
export function canReturnFromDiscard(cardId: string): boolean {
  return !NOT_RETURNABLE.has(CARD_DB[cardId]?.name ?? '');
}

/** Take up to `count` Prize cards into the hand (all that remain if there are fewer). */
export function takePrizes(state: GameState, playerId: PlayerId, count: number): void {
  const player = state.players[playerId];
  let taken = 0;
  while (taken < count && player.prizes.length > 0) {
    const prize = player.prizes.pop();
    if (prize) player.hand.push(prize);
    taken += 1;
  }
  if (taken > 0)
    state.prizeLog = [
      ...(state.prizeLog ?? []),
      { player: playerId, turn: state.turnNumber, count: taken },
    ];
  if (taken > 0) log(state, `${playerId} took ${taken} prize card${taken === 1 ? '' : 's'}.`);
}
