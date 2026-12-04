import { CARD_DB } from '../../cards/data';
import { discardOptions, pokemonOptions } from '../choice';
import { CHOICE_HANDLERS, deckSearch, effectEvolveTargets, startChoice } from '../effects';
import { hasTag } from '../helpers';
import { beginSearch } from '../search';
import type { CardFilter, GameState, PlayerId } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch A5: Trainers that evolve or swap Pokemon in play (Salvatore, Ogre's Mask). Transformation Tome, the other
 * swap card, is in effects.ts; Ogre's Mask uses its `tomeSwap` choice.
 */

const isOgerponEx = (cardId: string): boolean => {
  const card = CARD_DB[cardId];
  return card?.supertype === 'Pokemon' && card.name.includes('Ogerpon') && hasTag(card, 'ex');
};

/** Salvatore's search: cards with no Abilities that evolve from one of the Pokemon it may evolve. */
function salvatoreFilter(state: GameState, player: PlayerId): CardFilter {
  const names = new Set(
    effectEvolveTargets(state, player).flatMap((option) =>
      option.kind === 'pokemon'
        ? [
            (option.slot === 'active'
              ? state.players[player].active
              : state.players[player].bench[option.slot]
            )?.card.name,
          ]
        : [],
    ),
  );
  return {
    supertype: 'Pokemon',
    noAbilities: true,
    anyOf: [...names].flatMap((name) => (name ? [{ evolvesFrom: name }] : [])),
  };
}

export const effects: EffectModule = {
  trainers: {
    Salvatore: {
      unavailable: (state, player) =>
        state.players[player].deck.length === 0
          ? 'Your deck is empty'
          : effectEvolveTargets(state, player).length === 0
            ? 'You have no Pokémon that can evolve'
            : null,
      // "Search your deck for a card that has no Abilities and evolves from 1 of your Pokemon, and put it onto
      // that Pokemon to evolve it." Allowed on a Pokemon put into play this turn or during setup.
      play: (state, player, source) =>
        beginSearch(state, {
          ...deckSearch(player, source, {
            filter: salvatoreFilter(state, player),
            max: 1,
            destination: 'evolve',
            reveal: true,
          }),
        }),
    },

    "Ogre's Mask": {
      unavailable: (state, player) => {
        if (discardOptions(state, player, isOgerponEx).length === 0) {
          return 'No Ogerpon ex in your discard pile';
        }
        return pokemonOptions(state, player, (pokemon) => isOgerponEx(pokemon.card.id)).length > 0
          ? null
          : 'You have no Ogerpon ex in play';
      },
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt:
            'Choose an Ogerpon ex in your discard pile to switch with 1 of your Ogerpon ex in play.',
          options: discardOptions(state, player, isOgerponEx),
          min: 1,
          max: 1,
          handler: 'maskDiscard',
        }),
    },
  },

  choices: {
    maskDiscard: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'discard') return;
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: `Choose the Ogerpon ex in play to switch with ${CARD_DB[pick.cardId].name}.`,
          options: pokemonOptions(state, choice.player, (pokemon) => isOgerponEx(pokemon.card.id)),
          min: 1,
          max: 1,
          handler: 'tomeSwap',
          data: { cardId: pick.cardId },
          then: choice.then,
        });
      },
      bot: (state, choice) => CHOICE_HANDLERS.tomeDiscard.bot!(state, choice),
    },
  },
};
