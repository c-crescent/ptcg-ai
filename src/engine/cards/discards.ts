import { energyOptions, optionPokemon, pokemonOptions, toolOptions } from '../choice';
import { CARD_DB } from '../../cards/data';
import { addDamageBoost, startChoice } from '../effects';
import { discardStadium, inPlay, isBasicEnergy, log, other } from '../helpers';
import { addSideEffect } from '../lasting';
import { sailShielded } from '../passives';
import type { ChoiceOption, GameState, PlayerId, PokemonInPlay } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch B5: Trainers that discard the opponent's Tools and Energy, and ones with a lasting effect on a side (Iron
 * Defender, Roxie's Performance, Gladion's Final Battle).
 */

const isSpecialEnergy = (cardId: string) =>
  CARD_DB[cardId]?.supertype === 'Energy' && !isBasicEnergy(cardId);
const name = (cardId: string) => CARD_DB[cardId].name;

/** Antique Sail Fossil: a Supporter of the opponent does nothing to it (it may still be chosen). */
function shielded(state: GameState, pokemon: PokemonInPlay): boolean {
  if (!sailShielded(state, pokemon)) return false;
  log(state, `Protective Sail: ${pokemon.card.name} isn't affected by the Supporter.`);
  return true;
}

/** Take `cardId` off the Pokémon at this option and put it in its owner's discard pile. */
function discardAttached(state: GameState, pick: ChoiceOption): void {
  if (pick.kind !== 'energy' && pick.kind !== 'tool') return;
  const pokemon = optionPokemon(state, pick);
  if (!pokemon || shielded(state, pokemon)) return;
  const list = pick.kind === 'energy' ? pokemon.energyCards : pokemon.tools;
  const [cardId] = list.splice(pick.index, 1);
  if (!cardId) return;
  state.players[pick.owner].discard.push(cardId);
  log(state, `${name(cardId)} was discarded from ${pokemon.card.name}.`);
}

/** Discard these picks (Energy and Tools, possibly on several Pokémon): the highest index of each list first. */
function discardPicks(state: GameState, picks: ChoiceOption[]): void {
  const order = [...picks].sort((a, b) =>
    a.kind !== 'energy' && a.kind !== 'tool'
      ? 0
      : b.kind !== 'energy' && b.kind !== 'tool'
        ? 0
        : b.index - a.index,
  );
  for (const pick of order) discardAttached(state, pick);
}

/** Discard every Tool and Special Energy of a Pokémon, as Megaton Blower does. */
function stripPokemon(state: GameState, owner: PlayerId, pokemon: PokemonInPlay): number {
  if (shielded(state, pokemon)) return 0;
  const specials = pokemon.energyCards.filter(isSpecialEnergy);
  const tools = pokemon.tools;
  pokemon.energyCards = pokemon.energyCards.filter((id) => !isSpecialEnergy(id));
  pokemon.tools = [];
  state.players[owner].discard.push(...specials, ...tools);
  for (const id of [...tools, ...specials]) {
    log(state, `${name(id)} was discarded from ${pokemon.card.name}.`);
  }
  return specials.length + tools.length;
}

const hasToolOrSpecial = (pokemon: PokemonInPlay) =>
  pokemon.tools.length > 0 || pokemon.energyCards.some(isSpecialEnergy);

export const effects: EffectModule = {
  trainers: {
    'Enhanced Hammer': {
      unavailable: (state, player) =>
        energyOptions(state, other(player), isSpecialEnergy).length > 0
          ? null
          : 'Your opponent has no Special Energy attached to their Pokémon',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: "Choose a Special Energy attached to 1 of your opponent's Pokémon to discard.",
          options: energyOptions(state, other(player), isSpecialEnergy),
          min: 1,
          max: 1,
          handler: 'discardPicked',
        }),
    },

    // "Discard all Pokémon Tools and Special Energy from all of your opponent's Pokémon, and discard a Stadium."
    'Megaton Blower': {
      unavailable: (state, player) =>
        state.stadium !== null || inPlay(state, other(player)).some(hasToolOrSpecial)
          ? null
          : "Your opponent's Pokémon have no Tools or Special Energy, and there is no Stadium in play",
      play: (state, player) => {
        for (const pokemon of inPlay(state, other(player)))
          stripPokemon(state, other(player), pokemon);
        if (state.stadium !== null) {
          log(state, `${name(state.stadium)} was discarded.`);
          discardStadium(state);
        }
      },
    },

    // "Choose up to 2 Pokémon Tool cards attached to Pokémon in play (yours or your opponent's)."
    'Tool Scrapper': {
      unavailable: (state) =>
        toolOptions(state, 'player').length + toolOptions(state, 'bot').length > 0
          ? null
          : 'There are no Pokémon Tools attached to any Pokémon',
      play: (state, player, source) => {
        const options = [...toolOptions(state, other(player)), ...toolOptions(state, player)];
        startChoice(state, {
          player,
          source,
          prompt: 'Choose up to 2 Pokémon Tools attached to Pokémon in play to discard.',
          options,
          min: 1,
          max: 2,
          handler: 'discardPicked',
        });
      },
    },

    // "During your opponent's next turn, all of your [M] Pokémon take 30 less damage from attacks."
    'Iron Defender': {
      unavailable: () => null,
      play: (state, player, source) => {
        addSideEffect(state, {
          player,
          kind: 'typeReduction',
          type: 'Metal',
          amount: 30,
          source,
          inTurns: 1,
        });
        log(state, `${player}'s [M] Pokémon take 30 less damage during the next turn (${source}).`);
      },
    },

    // A Tool and a Special Energy from the same Pokémon.
    Ruffian: {
      unavailable: (state, player) =>
        pokemonOptions(state, other(player), hasToolOrSpecial).length > 0
          ? null
          : "None of your opponent's Pokémon has a Tool or Special Energy",
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt:
            "Choose 1 of your opponent's Pokémon to discard a Tool and a Special Energy from.",
          options: pokemonOptions(state, other(player), hasToolOrSpecial),
          min: 1,
          max: 1,
          handler: 'ruffianTarget',
        }),
    },

    'Rust Syndicate Grunt': {
      unavailable: (state, player) =>
        state.knockedOutTurn[player] !== state.turnNumber - 1
          ? "None of your Pokémon were Knocked Out during your opponent's last turn"
          : energyOptions(state, other(player)).length > 0
            ? null
            : "Your opponent's Pokémon have no Energy attached",
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: "Choose an Energy attached to 1 of your opponent's Pokémon to discard.",
          options: energyOptions(state, other(player)),
          min: 1,
          max: 1,
          handler: 'discardPicked',
        }),
    },

    // "During your opponent's next turn, their Poisoned Pokémon can't retreat."
    "Roxie's Performance": {
      unavailable: () => null,
      play: (state, player, source) => {
        addSideEffect(state, {
          player: other(player),
          kind: 'poisonedCantRetreat',
          source,
          inTurns: 1,
        });
        log(
          state,
          `${other(player)}'s Poisoned Pokémon can't retreat during their next turn (${source}).`,
        );
      },
    },

    // "You can use this card only when it is the last card in your hand."
    "Gladion's Final Battle": {
      unavailable: (state, player) =>
        state.players[player].hand.length === 1 ? null : 'It must be the last card in your hand',
      play: (state, _player, source) =>
        addDamageBoost(state, { source, amount: 80, noRuleBox: true }),
    },
  },

  choices: {
    // Enhanced Hammer, Grunt and Tool Scrapper: discard what was picked.
    discardPicked: {
      resolve: (state, _choice, picks) => discardPicks(state, picks),
      // The opponent's cards first; Energy before Tools.
      bot: (_state, choice) => {
        const mine = choice.options.map((o, index) => ({
          index,
          own: o.kind === 'energy' || o.kind === 'tool' ? o.owner === choice.player : false,
        }));
        return mine
          .sort((a, b) => Number(a.own) - Number(b.own))
          .slice(0, choice.min)
          .map((entry) => entry.index);
      },
    },

    // Ruffian: the Tool (the Pokémon's only one, or the first) and a Special Energy (asked when there are several).
    ruffianTarget: {
      resolve: (state, choice, [pick]) => {
        const pokemon = optionPokemon(state, pick);
        if (!pokemon || pick.kind !== 'pokemon' || shielded(state, pokemon)) return;
        const owner = pick.owner;
        if (pokemon.tools.length > 0) {
          const [tool] = pokemon.tools.splice(0, 1);
          state.players[owner].discard.push(tool);
          log(state, `${name(tool)} was discarded from ${pokemon.card.name}.`);
        }
        const specials = energyOptions(
          state,
          owner,
          (id, p) => p === pokemon && isSpecialEnergy(id),
        );
        if (specials.length === 0) return;
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: `Choose a Special Energy to discard from ${pokemon.card.name}.`,
          options: specials,
          min: 1,
          max: 1,
          handler: 'discardPicked',
        });
      },
      bot: (state, choice) => {
        const worth = choice.options.map((o) => {
          const p = optionPokemon(state, o);
          return p ? p.energyCards.length + p.tools.length : 0;
        });
        return [worth.indexOf(Math.max(...worth))];
      },
    },
  },
};
