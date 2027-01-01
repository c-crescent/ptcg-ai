import { energyOptions, optionPokemon, pokemonOptions } from '../choice';
import { CARD_DB } from '../../cards/data';
import { startChoice } from '../effects';
import { healDamage, log, other } from '../helpers';
import { remainingHp } from '../damage';
import { removeStatus } from '../status';
import type { EffectModule } from './registry';
import type { GameState, PlayerId, PokemonInPlay } from '../types';

/** Healing Trainers: A6 (Poké Vital A, Tasty Rice Ball) and B1 (the twelve Potion / Supporter heals). */

const damaged = (pokemon: PokemonInPlay) => pokemon.damageCounters > 0;
const isType = (type: string) => (pokemon: PokemonInPlay) => pokemon.card.type === type;

/** "Heal `amount` from 1 of your Pokémon that passes `test`": a choice answered by `healChosen`. */
function healOne(
  amount: number,
  test: (pokemon: PokemonInPlay, state: GameState) => boolean,
  none: string,
  data: Record<string, number> = {},
) {
  return {
    unavailable: (state: GameState, player: PlayerId) =>
      pokemonOptions(state, player, (pokemon) => test(pokemon, state)).length > 0 ? null : none,
    play: (state: GameState, player: PlayerId, source: string) =>
      startChoice(state, {
        player,
        source,
        prompt: `Choose 1 of your Pokémon to heal ${amount > 1000 ? 'all' : amount} damage from.`,
        options: pokemonOptions(state, player, (pokemon) => test(pokemon, state)),
        min: 1,
        max: 1,
        handler: 'healChosen',
        data: { amount, ...data },
      }),
  };
}

/** "Heal `amount` from each of your Pokémon that passes `test`" (or each Pokémon of both players). */
export function healEach(
  amount: number,
  test: (pokemon: PokemonInPlay) => boolean,
  none: string,
  bothSides = false,
) {
  const sides = (player: PlayerId): PlayerId[] => (bothSides ? [player, other(player)] : [player]);
  const targets = (state: GameState, player: PlayerId) =>
    sides(player).flatMap((side) =>
      [state.players[side].active, ...state.players[side].bench].filter(
        (pokemon): pokemon is PokemonInPlay => !!pokemon && damaged(pokemon) && test(pokemon),
      ),
    );
  return {
    unavailable: (state: GameState, player: PlayerId) =>
      targets(state, player).length > 0 ? null : none,
    play: (state: GameState, player: PlayerId, source: string) => {
      for (const pokemon of targets(state, player)) {
        const healed = healDamage(state, pokemon, amount);
        log(state, `${player} healed ${healed} damage from ${pokemon.card.name} (${source}).`);
      }
    },
  };
}

/** "Heal `amount` from your Active Pokémon" (the card may add to it). */
function healActive(
  amount: (pokemon: PokemonInPlay) => number,
  test: (pokemon: PokemonInPlay) => boolean,
  none: string,
  after?: (state: GameState, player: PlayerId, pokemon: PokemonInPlay, source: string) => void,
) {
  return {
    unavailable: (state: GameState, player: PlayerId) => {
      const active = state.players[player].active;
      return active && test(active) ? null : none;
    },
    play: (state: GameState, player: PlayerId, source: string) => {
      const active = state.players[player].active;
      if (!active) return;
      const healed = healDamage(state, active, amount(active));
      log(state, `${player} healed ${healed} damage from ${active.card.name} (${source}).`);
      after?.(state, player, active, source);
    },
  };
}

export const effects: EffectModule = {
  trainers: {
    'Poké Vital A': healOne(150, damaged, 'None of your Pokémon is damaged'),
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
        const healed = healDamage(state, active, 30 * (1 + others));
        log(state, `${player} healed ${healed} damage from ${active.card.name} (${source}).`);
      },
    },

    Potion: healOne(30, damaged, 'None of your Pokémon is damaged'),

    // "If you do, discard an Energy attached to that Pokémon."
    'Super Potion': healOne(60, damaged, 'None of your Pokémon is damaged', { discardEnergy: 1 }),

    'Dragon Elixir': healActive(
      () => 60,
      (pokemon) => damaged(pokemon) && isType('Dragon')(pokemon),
      'Your Active Pokémon is not a damaged [N] Pokémon',
    ),

    "Arven's Sandwich": healActive(
      (pokemon) => (pokemon.card.name.startsWith("Arven's ") ? 100 : 30),
      damaged,
      'Your Active Pokémon has no damage',
    ),

    // 20 damage, then "a Special Condition": the player picks when there are several.
    'Lumiose Galette': {
      unavailable: (state, player) => {
        const active = state.players[player].active;
        return active && (damaged(active) || active.status.length > 0)
          ? null
          : 'Your Active Pokémon has no damage or Special Condition';
      },
      play: (state, player, source) => {
        const active = state.players[player].active;
        if (!active) return;
        const healed = healDamage(state, active, 20);
        log(state, `${player} healed ${healed} damage from ${active.card.name} (${source}).`);
        if (active.status.length === 0) return;
        startChoice(state, {
          player,
          source,
          prompt: 'Choose a Special Condition to remove from your Active Pokémon.',
          options: active.status.map((label) => ({ kind: 'mode' as const, label })),
          min: 1,
          max: 1,
          handler: 'galetteCondition',
        });
      },
    },

    Cook: healActive(() => 70, damaged, 'Your Active Pokémon has no damage'),
    Fennel: healEach(40, () => true, 'None of your Pokémon is damaged'),
    Jacinthe: healOne(
      150,
      (pokemon) => damaged(pokemon) && isType('Psychic')(pokemon),
      'None of your [P] Pokémon is damaged',
    ),
    "Clemont's Quick Wit": healEach(60, isType('Lightning'), 'None of your [L] Pokémon is damaged'),
    // Both players' Pokémon.
    Grisham: healEach(50, () => true, 'No Pokémon is damaged', true),
    'Pokémon Center Lady': healOne(
      60,
      (pokemon) => damaged(pokemon) || pokemon.status.length > 0,
      'None of your Pokémon is damaged or has a Special Condition',
      { clear: 1 },
    ),
    "Bianca's Devotion": healOne(
      99999,
      (pokemon, state) => damaged(pokemon) && remainingHp(pokemon, state) <= 30,
      'None of your Pokémon has 30 HP or less remaining',
    ),
  },

  choices: {
    healChosen: {
      resolve: (state, choice, [pick]) => {
        const pokemon = optionPokemon(state, pick);
        if (!pokemon) return;
        const healed = healDamage(state, pokemon, Number(choice.data?.amount ?? 0));
        log(state, `${choice.player} healed ${healed} damage from ${pokemon.card.name}.`);
        if (choice.data?.clear) pokemon.status = [];
        // Super Potion: "If you do, discard an Energy attached to that Pokémon."
        if (choice.data?.discardEnergy && healed > 0 && pokemon.energyCards.length > 0) {
          startChoice(state, {
            player: choice.player,
            source: choice.source,
            prompt: `Choose an Energy to discard from ${pokemon.card.name}.`,
            options: energyOptions(state, choice.player, (_, owner) => owner === pokemon),
            min: 1,
            max: 1,
            handler: 'healDiscardEnergy',
          });
        }
      },
      // The Pokémon with the most damage on it.
      bot: (state, choice) => {
        const damage = choice.options.map(
          (option) => optionPokemon(state, option)?.damageCounters ?? 0,
        );
        return [damage.indexOf(Math.max(...damage))];
      },
    },

    healDiscardEnergy: {
      resolve: (state, choice, [pick]) => {
        const pokemon = optionPokemon(state, pick);
        if (!pokemon || pick.kind !== 'energy') return;
        const [cardId] = pokemon.energyCards.splice(pick.index, 1);
        if (cardId) state.players[choice.player].discard.push(cardId);
        log(state, `${choice.player} discarded an Energy from ${pokemon.card.name}.`);
      },
      // The last one attached.
      bot: (_, choice) => [choice.options.length - 1],
    },

    galetteCondition: {
      resolve: (state, choice, [pick]) => {
        const active = state.players[choice.player].active;
        if (!active || pick.kind !== 'mode') return;
        removeStatus(active, pick.label as never);
        log(state, `${choice.player} removed ${pick.label} from ${active.card.name}.`);
      },
      bot: () => [0],
    },
  },
};
