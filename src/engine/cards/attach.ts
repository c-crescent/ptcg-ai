import { CARD_DB } from '../../cards/data';
import { discardOptions, pokemonAt, pokemonOptions } from '../choice';
import { deckSearch, startChoice } from '../effects';
import { flipCoinLogged, inPlay, isBasicEnergy, isBasicEnergyOfType, log } from '../helpers';
import { isFuture, isTera } from '../passives';
import { beginSearch } from '../search';
import type { ChoiceOption, GameState, PendingChoice, PendingSearch, PlayerId } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch A4: Trainers that attach Energy from the discard pile or from a search of the deck (Glass Trumpet, Reboot
 * Pod, Philippe, Energy Coin, Misty's Vitality).
 */

type Slot = 'active' | number;
const token = (slot: Slot): string => (slot === 'active' ? 'a' : String(slot));
const slotOf = (text: string): Slot => (text === 'a' ? 'active' : Number(text));
const slotsOf = (options: ChoiceOption[]): Slot[] =>
  options.flatMap((option) => (option.kind === 'pokemon' ? [option.slot] : []));
const parseSlots = (text: unknown): Slot[] =>
  String(text ?? '')
    .split(',')
    .filter((part) => part !== '')
    .map(slotOf);

const needsBasicEnergyInDiscard = (state: GameState, player: PlayerId): string | null =>
  discardOptions(state, player, isBasicEnergy).length > 0
    ? null
    : 'No basic Energy in your discard pile';

/**
 * "Attach a Basic Energy card from your discard pile to each of" these Pokemon: one question for each, in order,
 * skipping the rest once the discard pile has no Basic Energy left.
 */
function attachSteps(
  state: GameState,
  player: PlayerId,
  source: string,
  slots: Slot[],
  then: PendingChoice['then'],
): void {
  const [slot, ...rest] = slots;
  if (slot === undefined) return;
  const options = discardOptions(state, player, isBasicEnergy);
  const target = pokemonAt(state, player, slot);
  if (options.length === 0 || !target) return;
  startChoice(state, {
    player,
    source,
    prompt: `Choose a Basic Energy card from your discard pile to attach to ${target.card.name}.`,
    options,
    min: 1,
    max: 1,
    handler: 'attachStep',
    data: { slot: token(slot), left: rest.map(token).join(',') },
    then,
  });
}

const isMetal = (pokemon: { card: { type?: string } }): boolean => pokemon.card.type === 'Metal';

export const effects: EffectModule = {
  trainers: {
    'Glass Trumpet': {
      // "You can use this card only if you have any Tera Pokemon in play."
      unavailable: (state, player) => {
        if (!inPlay(state, player).some((pokemon) => isTera(pokemon.card))) {
          return 'You can use this card only if you have a Tera Pokémon in play';
        }
        if (pokemonOptions(state, player, trumpetTarget).length === 0) {
          return 'You have no Benched [C] Pokémon';
        }
        return needsBasicEnergyInDiscard(state, player);
      },
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Choose up to 2 of your Benched [C] Pokémon.',
          options: pokemonOptions(state, player, trumpetTarget),
          min: 1,
          max: 2,
          handler: 'trumpetTargets',
        }),
    },

    'Reboot Pod': {
      unavailable: (state, player) =>
        pokemonOptions(state, player, (pokemon) => isFuture(pokemon.card)).length === 0
          ? 'You have no Future Pokémon in play'
          : needsBasicEnergyInDiscard(state, player),
      play: (state, player, source) =>
        attachSteps(
          state,
          player,
          source,
          slotsOf(pokemonOptions(state, player, (pokemon) => isFuture(pokemon.card))),
          undefined,
        ),
    },

    Philippe: {
      unavailable: (state, player) =>
        pokemonOptions(state, player, isMetal).length === 0
          ? 'You have no [M] Pokémon in play'
          : discardOptions(state, player, (id) => isBasicEnergyOfType(id, 'Metal')).length > 0
            ? null
            : 'No basic [M] Energy in your discard pile',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Choose 1 of your [M] Pokémon.',
          options: pokemonOptions(state, player, isMetal),
          min: 1,
          max: 1,
          handler: 'philippeTarget',
        }),
    },

    'Energy Coin': {
      unavailable: (state, player) =>
        state.players[player].deck.length > 0 ? null : 'Your deck is empty',
      // "Flip 2 coins. If both of them are heads, search your deck for a Basic Energy card and attach it."
      play: (state, player, source) => {
        const first = flipCoinLogged(state);
        const second = flipCoinLogged(state);
        if (first !== 'heads' || second !== 'heads') return;
        beginSearch(
          state,
          deckSearch(player, source, {
            filter: { supertype: 'Energy', subtype: 'Basic' },
            max: 1,
            destination: 'attach',
          }),
        );
      },
    },

    "Misty's Vitality": {
      unavailable: (state, player) =>
        state.players[player].deck.length > 0 ? null : 'Your deck is empty',
      // The Pokemon is chosen first, then the Energy found is attached to it; "your turn ends" follows.
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Choose 1 of your Pokémon to attach the Energy to.',
          options: pokemonOptions(state, player),
          min: 1,
          max: 1,
          handler: 'mistyTarget',
        }),
    },
  },

  choices: {
    attachStep: {
      resolve: (state, choice, [pick]) => {
        const owner = state.players[choice.player];
        const slot = slotOf(String(choice.data?.slot));
        const target = pokemonAt(state, choice.player, slot);
        if (pick.kind === 'discard' && target) {
          const [cardId] = owner.discard.splice(pick.index, 1);
          target.energyCards.push(cardId);
          log(
            state,
            `${choice.player} attached ${CARD_DB[cardId].name} from their discard pile to ${target.card.name}.`,
          );
        }
        attachSteps(
          state,
          choice.player,
          choice.source,
          parseSlots(choice.data?.left),
          choice.then,
        );
      },
    },

    trumpetTargets: {
      resolve: (state, choice, picks) =>
        attachSteps(state, choice.player, choice.source, slotsOf(picks), choice.then),
    },

    philippeTarget: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon') return;
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: 'Choose up to 2 basic [M] Energy cards from your discard pile.',
          options: discardOptions(state, choice.player, (id) => isBasicEnergyOfType(id, 'Metal')),
          min: 1,
          max: 2,
          handler: 'attachPicked',
          data: { slot: token(pick.slot) },
          then: choice.then,
        });
      },
    },

    // The chosen discard cards all go to the Pokemon in `data.slot` (Philippe).
    attachPicked: {
      resolve: (state, choice, picks) => {
        const owner = state.players[choice.player];
        const target = pokemonAt(state, choice.player, slotOf(String(choice.data?.slot)));
        const indices = picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []));
        if (!target || indices.length === 0) return;
        const cards = indices.map((index) => owner.discard[index]);
        owner.discard = owner.discard.filter((_, index) => !indices.includes(index));
        target.energyCards.push(...cards);
        log(
          state,
          `${choice.player} attached ${cards.map((id) => CARD_DB[id].name).join(', ')} from their discard pile to ${target.card.name}.`,
        );
      },
      bot: (_state, choice) => choice.options.map((_, index) => index).slice(0, choice.max),
    },

    mistyTarget: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon') return;
        const search: PendingSearch = {
          ...deckSearch(choice.player, choice.source, {
            filter: { supertype: 'Energy', subtype: 'Basic', type: 'Water' },
            max: 4,
            destination: 'attach',
            // "Your turn ends."
            then: { kind: 'endTurn', player: choice.player },
          }),
          attachTo: pick.slot,
        };
        beginSearch(state, search);
      },
    },
  },
};

/** Glass Trumpet: a Benched [C] Pokemon (the chosen option is checked against the Bench only). */
function trumpetTarget(pokemon: { card: { type?: string } }, slot: Slot): boolean {
  return slot !== 'active' && pokemon.card.type === 'Colorless';
}
