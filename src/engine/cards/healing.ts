import { pokemonOptions } from '../choice';
import { optionPokemon } from '../choice';
import { CARD_DB } from '../../cards/data';
import { startChoice } from '../effects';
import { healDamage, log } from '../helpers';
import type { EffectModule } from './registry';

/** Batch A6: Items that heal (Poké Vital A, Tasty Rice Ball). */

export const effects: EffectModule = {
  trainers: {
    'Poké Vital A': {
      unavailable: (state, player) =>
        pokemonOptions(state, player, (pokemon) => pokemon.damageCounters > 0).length > 0
          ? null
          : 'None of your Pokémon is damaged',
      // "Heal 150 damage from 1 of your Pokemon." (It can't come back from the discard pile: `canReturnFromDiscard`.)
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Choose 1 of your Pokémon to heal 150 damage from.',
          options: pokemonOptions(state, player, (pokemon) => pokemon.damageCounters > 0),
          min: 1,
          max: 1,
          handler: 'healChosen',
          data: { amount: 150 },
        }),
    },

    'Tasty Rice Ball': {
      unavailable: (state, player) =>
        state.players[player].active?.damageCounters ? null : 'Your Active Pokémon has no damage',
      // 30, and 30 more for each other Tasty Rice Ball in the discard pile.
      play: (state, player, source) => {
        const active = state.players[player].active;
        if (!active) return;
        const others = state.players[player].discard.filter(
          (id) => CARD_DB[id].name === 'Tasty Rice Ball',
        ).length;
        const healed = healDamage(active, 30 * (1 + others));
        log(state, `${player} healed ${healed} damage from ${active.card.name} (${source}).`);
      },
    },
  },

  choices: {
    healChosen: {
      resolve: (state, choice, [pick]) => {
        const pokemon = optionPokemon(state, pick);
        if (!pokemon) return;
        const healed = healDamage(pokemon, Number(choice.data?.amount ?? 0));
        log(state, `${choice.player} healed ${healed} damage from ${pokemon.card.name}.`);
      },
      // The Pokémon with the most damage on it.
      bot: (state, choice) => {
        const damage = choice.options.map(
          (option) => optionPokemon(state, option)?.damageCounters ?? 0,
        );
        return [damage.indexOf(Math.max(...damage))];
      },
    },
  },
};
