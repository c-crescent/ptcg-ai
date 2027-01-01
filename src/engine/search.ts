import { CARD_DB } from '../cards/data';
import { hasRuleBox } from './helpers';
import type { CardDef, CardFilter, GameState, PendingSearch, SearchScope } from './types';

/** True when `card` satisfies every field of the filter. */
export function matchesFilter(card: CardDef | undefined, filter: CardFilter): boolean {
  if (!card) return false;
  if (filter.supertype && card.supertype !== filter.supertype) return false;
  if (filter.subtype && !(card.subtypes ?? []).includes(filter.subtype)) return false;
  if (filter.name && card.name !== filter.name) return false;
  if (filter.notName && card.name === filter.notName) return false;
  if (filter.type && card.type !== filter.type && card.provides !== filter.type) return false;
  if (filter.maxHp !== undefined && (card.hp === undefined || card.hp > filter.maxHp)) return false;
  if (filter.nameIncludes && !card.name.includes(filter.nameIncludes)) return false;
  if (filter.tag && !(card.tags ?? []).includes(filter.tag)) return false;
  if (filter.evolution !== undefined && Boolean(card.evolvesFrom) !== filter.evolution)
    return false;
  if (filter.evolvesFrom && card.evolvesFrom !== filter.evolvesFrom) return false;
  if (filter.resistance && card.resistance !== filter.resistance) return false;
  if (filter.noAbilities && (card.abilities ?? []).length > 0) return false;
  if (filter.noRuleBox && (card.supertype !== 'Pokemon' || hasRuleBox(card))) return false;
  if (filter.anyOf && !filter.anyOf.some((either) => matchesFilter(card, either))) return false;
  return true;
}

/**
 * Indices into the deck (top = index 0) of the cards a search looks at, in deck order. A scope
 * larger than the deck just covers what is there.
 */
export function searchWindow(deckLength: number, scope: SearchScope): number[] {
  const count = scope.kind === 'all' ? deckLength : Math.max(0, Math.min(scope.count, deckLength));
  const start = scope.kind === 'bottom' ? deckLength - count : 0;
  return Array.from({ length: count }, (_, i) => start + i);
}

/** Whether `card` may be taken by this search (a Bench destination also needs a Basic Pokemon). */
export function isValidPick(card: CardDef | undefined, search: PendingSearch): boolean {
  if (!matchesFilter(card, search.filter)) return false;
  if (search.modes && !search.modes.some((mode) => matchesFilter(card, mode.filter))) return false;
  if (search.destination === 'bench') {
    // (Fossil Quarry: an Antique Item goes onto the Bench as a Pokémon.)
    const fossil = card?.supertype === 'Trainer' && card.name.includes('Antique ');
    if (search.benchAny) return card?.supertype === 'Pokemon';
    return fossil || (card?.supertype === 'Pokemon' && (card.subtypes ?? []).includes('Basic'));
  }
  return true;
}

/** The alternatives (modes) that every one of these cards still fits, with the count they would make. */
export function compatibleModes(
  search: PendingSearch,
  cardIds: string[],
): NonNullable<PendingSearch['modes']> {
  return (search.modes ?? []).filter((mode) =>
    cardIds.every((cardId) => matchesFilter(CARD_DB[cardId], mode.filter)),
  );
}

/** Whether these cards fit one of the search's alternatives (always true when it has none). */
export function picksFitModes(search: PendingSearch, cardIds: string[]): boolean {
  if (!search.modes) return true;
  return compatibleModes(search, cardIds).some((mode) => cardIds.length <= mode.max);
}

export interface SearchChoice {
  /** Position in the deck (0 = top): what `ResolveSearch.picks` refers to. */
  index: number;
  cardId: string;
  valid: boolean;
}

/** Every card the search looks at, in deck order, marked valid or not. */
export function searchChoices(state: GameState, search: PendingSearch): SearchChoice[] {
  const deck = state.players[search.deckOwner ?? search.player].deck;
  return searchWindow(deck.length, search.scope).map((index) => ({
    index,
    cardId: deck[index],
    valid: isValidPick(CARD_DB[deck[index]], search),
  }));
}

/**
 * How many cards the player may take: never more than there are valid cards or (for the Bench)
 * free Bench spots, and never fewer than that allows ("up to" cannot demand cards that aren't there).
 */
export function searchLimits(
  state: GameState,
  search: PendingSearch,
): { min: number; max: number } {
  const valid = searchChoices(state, search).filter((choice) => choice.valid).length;
  const owner = state.players[search.deckOwner ?? search.player];
  const room = search.destination === 'bench' ? owner.benchLimit - owner.bench.length : Infinity;
  const max = Math.max(0, Math.min(search.max, valid, room));
  return { min: Math.min(search.min, max), max };
}

/** The first cards this search may take, as many as it may (for a search whose cards are all alike). */
export function firstPicks(state: GameState, search: PendingSearch): number[] {
  return searchChoices(state, search)
    .filter((choice) => choice.valid)
    .slice(0, searchLimits(state, search).max)
    .map((choice) => choice.index);
}

/**
 * The order the search panel shows cards in: valid cards first, then the invalid (but visible)
 * ones. A look at the top or bottom keeps deck order inside each group, because the order is the
 * information; a whole-deck search sorts by type and name so the deck's shuffled order isn't shown.
 */
export function sortChoices(choices: SearchChoice[], search: PendingSearch): SearchChoice[] {
  const rank = (card: CardDef | undefined) =>
    ['Pokemon', 'Trainer', 'Energy'].indexOf(card?.supertype ?? '');
  return choices.slice().sort((a, b) => {
    if (a.valid !== b.valid) return a.valid ? -1 : 1;
    if (search.scope.kind !== 'all') return a.index - b.index;
    const cardA = CARD_DB[a.cardId];
    const cardB = CARD_DB[b.cardId];
    return (
      rank(cardA) - rank(cardB) ||
      (cardA?.name ?? '').localeCompare(cardB?.name ?? '') ||
      a.index - b.index
    );
  });
}

/**
 * Start a deck search: the game waits until the player answers with `ResolveSearch`. Card effects
 * call this after paying for the card or attack.
 */
export function beginSearch(state: GameState, search: PendingSearch): void {
  state.pendingSearch = search;
  const where =
    search.scope.kind === 'all'
      ? 'their deck'
      : `the ${search.scope.kind} ${search.scope.count} cards of their deck`;
  state.log.push(`${search.player} searches ${where} (${search.source}).`);
  if (search.scope.kind === 'all') state.players[search.player].searchedDeck = true;
}

/** The type a card counts as for "of different types": a Pokemon's type or the type an Energy provides. */
export function typeKey(card: CardDef | undefined): string {
  return card?.provides ?? card?.type ?? card?.name ?? '';
}

/** The key that must differ between the cards a `distinct` search takes (null when it has no such rule). */
export function distinctKey(card: CardDef | undefined, search: PendingSearch): string | null {
  if (search.distinct === 'type') return typeKey(card);
  if (search.distinct === 'trainerKind') return card?.subtypes?.[0] ?? card?.name ?? '';
  if (search.distinct === 'oneEach') {
    const index = (search.filter.anyOf ?? []).findIndex((entry) => matchesFilter(card, entry));
    return index >= 0 ? String(index) : (card?.name ?? '');
  }
  return null;
}

/** Whether these cards (as deck positions) satisfy the search's "different types" rule. */
export function picksAreDistinct(
  state: GameState,
  search: PendingSearch,
  picks: number[],
): boolean {
  if (!search.distinct) return true;
  const deck = state.players[search.deckOwner ?? search.player].deck;
  const keys = picks.map((index) => distinctKey(CARD_DB[deck[index]], search));
  return new Set(keys).size === keys.length;
}
