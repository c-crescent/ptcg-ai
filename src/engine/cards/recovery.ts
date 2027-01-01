import { discardOptions, handOptions } from '../choice';
import { CARD_DB } from '../../cards/data';
import { CHOICE_HANDLERS, deckSearch, startChoice } from '../effects';
import { canReturnFromDiscard, isBasicEnergyOfType, log } from '../helpers';
import { shuffle } from '../rng';
import { beginSearch, matchesFilter } from '../search';
import type { CardFilter, ChoiceOption, GameState, PendingChoice, PlayerId } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch A3: Trainers that take cards back from the discard pile into the hand or the deck (Max Rod, Miracle
 * Headset, Tarragon, Great Haul Net), and Perrin, which swaps Pokemon from the hand for Pokemon from the deck.
 */

const isPokemon = (cardId: string): boolean => CARD_DB[cardId]?.supertype === 'Pokemon';
const matches = (filter: CardFilter) => (cardId: string) =>
  canReturnFromDiscard(cardId) && matchesFilter(CARD_DB[cardId], filter);

/** Recovery: take the best cards the choice allows (Pokemon with more Prize cards first, then Supporters, Energy). */
const recoveryValue = (option: ChoiceOption): number => {
  if (option.kind !== 'discard') return 0;
  const card = CARD_DB[option.cardId];
  if (card?.supertype === 'Pokemon') return 10 + (card.prizeValue ?? 1);
  return card?.supertype === 'Trainer' ? 5 : 1;
};
export const takeBest = (_state: GameState, choice: PendingChoice): number[] =>
  choice.options
    .map((option, index) => ({ index, value: recoveryValue(option) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, choice.max)
    .map((entry) => entry.index);

/** "Put up to N cards that match from your discard pile into your hand." */
const toHand = (filter: CardFilter, max: number, prompt: string, none: string) => ({
  unavailable: (state: GameState, player: PlayerId) =>
    discardOptions(state, player, matches(filter)).length > 0 ? null : none,
  play: (state: GameState, player: PlayerId, source: string) =>
    startChoice(state, {
      player,
      source,
      prompt,
      options: discardOptions(state, player, matches(filter)),
      min: 1,
      max,
      handler: 'recoverToHand',
    }),
});

const GREAT_HAUL_MODES = {
  pokemon: {
    label: 'Shuffle up to 3 [W] Pokémon from your discard pile into your deck',
    test: (id: string) => isPokemon(id) && CARD_DB[id].type === 'Water',
  },
  energy: {
    label: 'Shuffle up to 3 Basic [W] Energy cards from your discard pile into your deck',
    test: (id: string) => isBasicEnergyOfType(id, 'Water'),
  },
} as const;
const GREAT_HAUL = [GREAT_HAUL_MODES.pokemon, GREAT_HAUL_MODES.energy];

/** Ask for the next of Great Haul Net's chosen halves (`left` lists their indices into GREAT_HAUL). */
function greatHaulStep(
  state: GameState,
  player: PlayerId,
  source: string,
  left: number[],
  then: PendingChoice['then'],
): void {
  const [index, ...rest] = left;
  if (index === undefined) return;
  const mode = GREAT_HAUL[index];
  startChoice(state, {
    player,
    source,
    prompt: `${mode.label}.`,
    options: discardOptions(state, player, mode.test),
    min: 1,
    max: 3,
    handler: 'greatHaulShuffle',
    data: { left: rest.join(',') },
    then,
  });
}

export const effects: EffectModule = {
  trainers: {
    'Max Rod': toHand(
      { anyOf: [{ supertype: 'Pokemon' }, { supertype: 'Energy', subtype: 'Basic' }] },
      5,
      'Choose up to 5 Pokémon and basic Energy cards from your discard pile.',
      'No Pokémon or basic Energy in your discard pile',
    ),
    'Miracle Headset': toHand(
      { supertype: 'Trainer', subtype: 'Supporter' },
      2,
      'Choose up to 2 Supporter cards from your discard pile.',
      'No Supporter in your discard pile',
    ),
    Tarragon: toHand(
      {
        anyOf: [
          { supertype: 'Pokemon', type: 'Fighting' },
          { supertype: 'Energy', subtype: 'Basic', type: 'Fighting' },
        ],
      },
      4,
      'Choose up to 4 [F] Pokémon and basic [F] Energy cards from your discard pile.',
      'No [F] Pokémon or basic [F] Energy in your discard pile',
    ),

    'Great Haul Net': {
      // "Choose 1 or both": only a half that has cards to move is offered.
      unavailable: (state, player) =>
        GREAT_HAUL.some((mode) => discardOptions(state, player, mode.test).length > 0)
          ? null
          : 'No [W] Pokémon or Basic [W] Energy in your discard pile',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Choose 1 or both.',
          options: GREAT_HAUL.filter(
            (mode) => discardOptions(state, player, mode.test).length > 0,
          ).map((mode) => ({
            kind: 'mode' as const,
            label: mode.label,
          })),
          min: 1,
          max: 2,
          handler: 'greatHaulModes',
        }),
    },

    Perrin: {
      unavailable: (state, player) =>
        handOptions(state, player, isPokemon).length > 0
          ? null
          : 'You have no Pokémon in your hand',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Reveal up to 2 Pokémon in your hand and put them into your deck.',
          options: handOptions(state, player, isPokemon),
          min: 0,
          max: 2,
          handler: 'perrinReturn',
        }),
    },
  },

  choices: {
    recoverToHand: {
      resolve: (state, choice, picks) =>
        CHOICE_HANDLERS.discardToHand.resolve(state, choice, picks),
      bot: takeBest,
    },

    greatHaulModes: {
      resolve: (state, choice, picks) => {
        const left = picks.flatMap((pick) => {
          const index = GREAT_HAUL.findIndex(
            (mode) => pick.kind === 'mode' && mode.label === pick.label,
          );
          return index >= 0 ? [index] : [];
        });
        greatHaulStep(state, choice.player, choice.source, left.sort(), choice.then);
      },
      // Both halves, when both are offered.
      bot: (_state, choice) => choice.options.map((_, index) => index).slice(0, choice.max),
    },

    greatHaulShuffle: {
      resolve: (state, choice, picks) => {
        const owner = state.players[choice.player];
        const indices = picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []));
        const cards = indices.map((index) => owner.discard[index]);
        owner.discard = owner.discard.filter((_, index) => !indices.includes(index));
        owner.deck = shuffle([...owner.deck, ...cards], state);
        log(
          state,
          `${choice.player} shuffled ${cards.map((id) => CARD_DB[id].name).join(', ')} from their discard pile into their deck.`,
        );
        greatHaulStep(
          state,
          choice.player,
          choice.source,
          String(choice.data?.left ?? '')
            .split(',')
            .filter((index) => index !== '')
            .map(Number),
          choice.then,
        );
      },
      bot: takeBest,
    },

    perrinReturn: {
      resolve: (state, choice, picks) => {
        const owner = state.players[choice.player];
        const indices = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
        if (indices.length === 0) return; // "If you do": nothing returned, nothing searched
        const cards = indices.map((index) => owner.hand[index]);
        owner.hand = owner.hand.filter((_, index) => !indices.includes(index));
        owner.deck.push(...cards);
        log(
          state,
          `${choice.player} revealed ${cards.map((id) => CARD_DB[id].name).join(', ')} and put them into their deck.`,
        );
        beginSearch(
          state,
          deckSearch(choice.player, choice.source, {
            filter: { supertype: 'Pokemon' },
            max: cards.length,
            destination: 'hand',
            reveal: true,
            then: choice.then,
          }),
        );
      },
    },
  },
};
