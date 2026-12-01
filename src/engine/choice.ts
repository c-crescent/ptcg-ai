import type {
  ChoiceOption,
  GameState,
  PendingAttach,
  PendingChoice,
  PlayerId,
  PokemonInPlay,
} from './types';
import { CARD_DB } from '../cards/data';
import { matchesFilter } from './search';

/** The Pokemon in a slot of a player's side, or null. */
export function pokemonAt(
  state: GameState,
  owner: PlayerId,
  slot: 'active' | number,
): PokemonInPlay | null {
  const side = state.players[owner];
  return (slot === 'active' ? side.active : side.bench[slot]) ?? null;
}

/** Options for every Pokemon of `owner` that passes `test` (Active first, then the Bench in order). */
export function pokemonOptions(
  state: GameState,
  owner: PlayerId,
  test: (pokemon: PokemonInPlay, slot: 'active' | number) => boolean = () => true,
): ChoiceOption[] {
  const side = state.players[owner];
  const slots: ('active' | number)[] = [
    ...(side.active ? (['active'] as const) : []),
    ...side.bench.map((_, index) => index),
  ];
  return slots.flatMap((slot) => {
    const pokemon = pokemonAt(state, owner, slot);
    return pokemon && test(pokemon, slot) ? [{ kind: 'pokemon' as const, owner, slot }] : [];
  });
}

/** Options for the cards in `player`'s hand that pass `test`. */
export function handOptions(
  state: GameState,
  player: PlayerId,
  test: (cardId: string) => boolean = () => true,
): ChoiceOption[] {
  return state.players[player].hand.flatMap((cardId, index) =>
    test(cardId) ? [{ kind: 'hand' as const, cardId, index }] : [],
  );
}

/** Options for the cards in `owner`'s discard pile that pass `test`. */
export function discardOptions(
  state: GameState,
  owner: PlayerId,
  test: (cardId: string) => boolean = () => true,
): ChoiceOption[] {
  return state.players[owner].discard.flatMap((cardId, index) =>
    test(cardId) ? [{ kind: 'discard' as const, owner, cardId, index }] : [],
  );
}

/** Options for the Energy cards attached to `owner`'s Pokemon that pass `test`. */
export function energyOptions(
  state: GameState,
  owner: PlayerId,
  test: (cardId: string, pokemon: PokemonInPlay) => boolean = () => true,
): ChoiceOption[] {
  return pokemonOptions(state, owner).flatMap((option) => {
    if (option.kind !== 'pokemon') return [];
    const pokemon = pokemonAt(state, owner, option.slot)!;
    return pokemon.energyCards.flatMap((cardId, index) =>
      test(cardId, pokemon)
        ? [{ kind: 'energy' as const, owner, slot: option.slot, index, cardId }]
        : [],
    );
  });
}

export const isBasicEnergy = (cardId: string): boolean => {
  const card = CARD_DB[cardId];
  return card?.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic');
};

/** The Pokemon an option points at (Pokemon and Energy options), or null. */
export function optionPokemon(state: GameState, option: ChoiceOption): PokemonInPlay | null {
  return option.kind === 'pokemon' || option.kind === 'energy'
    ? pokemonAt(state, option.owner, option.slot)
    : null;
}

/** Checks a player's answer to a choice: the right number of distinct, existing options. */
export function validPicks(choice: PendingChoice, picks: number[]): boolean {
  const unique = new Set(picks);
  return (
    unique.size === picks.length &&
    picks.length >= choice.min &&
    picks.length <= choice.max &&
    picks.every((i) => Number.isInteger(i) && i >= 0 && i < choice.options.length)
  );
}

/** Whether the held card at `index` can still be attached (it matches the filter and is not used yet). */
export function heldAttachable(held: PendingAttach, index: number): boolean {
  return (
    !held.used.includes(index) &&
    held.cards[index] !== undefined &&
    matchesFilter(CARD_DB[held.cards[index]], held.filter)
  );
}
