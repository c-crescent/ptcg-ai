import type {
  ChoiceOption,
  GameState,
  PendingAttach,
  PendingChoice,
  PlayerId,
  PokemonInPlay,
} from './types';
import { CARD_DB } from '../cards/data';
import { pokemonAt } from './helpers';
import { paysEnergyCost } from './passives';
import { matchesFilter } from './search';

export { pokemonAt } from './helpers';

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
  // Neutralization Zone can't be put into the hand or deck from the discard pile: no recovery may offer it.
  return state.players[owner].discard.flatMap((cardId, index) =>
    CARD_DB[cardId]?.name !== 'Neutralization Zone' && test(cardId)
      ? [{ kind: 'discard' as const, owner, cardId, index }]
      : [],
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

/** Options for the Pokemon Tools attached to `owner`'s Pokemon that pass `test`. */
export function toolOptions(
  state: GameState,
  owner: PlayerId,
  test: (cardId: string, pokemon: PokemonInPlay) => boolean = () => true,
): ChoiceOption[] {
  return pokemonOptions(state, owner).flatMap((option) => {
    if (option.kind !== 'pokemon') return [];
    const pokemon = pokemonAt(state, owner, option.slot)!;
    return pokemon.tools.flatMap((cardId, index) =>
      test(cardId, pokemon)
        ? [{ kind: 'tool' as const, owner, slot: option.slot, index, cardId }]
        : [],
    );
  });
}

/** The Stadium in play as an option (none when there is no Stadium). */
export function stadiumOptions(state: GameState): ChoiceOption[] {
  return state.stadium ? [{ kind: 'stadium', cardId: state.stadium }] : [];
}

export { isBasicEnergy } from './helpers';

/** The Pokemon an option points at (Pokemon, Energy and Tool options), or null. */
export function optionPokemon(state: GameState, option: ChoiceOption): PokemonInPlay | null {
  return option.kind === 'pokemon' || option.kind === 'energy' || option.kind === 'tool'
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

/** For a choice with an `energyCost`: whether these picks pay it. */
export function paysChoiceCost(state: GameState, choice: PendingChoice, picks: number[]): boolean {
  const chosen = picks.flatMap((i) => {
    const option = choice.options[i];
    return option?.kind === 'energy' ? [option] : [];
  });
  const pokemon = chosen[0] && pokemonAt(state, chosen[0].owner, chosen[0].slot);
  return Boolean(
    pokemon &&
    chosen.length === picks.length &&
    paysEnergyCost(
      state,
      pokemon,
      chosen.map((option) => option.index),
      choice.energyCost ?? 0,
    ),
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
