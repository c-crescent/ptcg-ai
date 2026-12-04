import { optionPokemon, pokemonOptions } from '../choice';
import { CARD_DB } from '../../cards/data';
import { startChoice } from '../effects';
import { log, stadiumName } from '../helpers';
import { clearStatus } from '../status';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from '../types';
import { fossilForm } from './fossils';
import type { EffectModule } from './registry';

/**
 * Batch B7: Strange Timepiece, which devolves a Pokémon: the top Evolution cards go to the hand and the Pokémon
 * becomes the card under them. Damage, Energy and Tools stay; Special Conditions and attack effects end, as when it
 * evolves; it counts as put into play this turn, so it can't evolve again this turn.
 */

const evolvedPsychic = (pokemon: PokemonInPlay) =>
  pokemon.evolvedFrom.length > 0 && pokemon.card.type === 'Psychic';

/** The card a Pokémon is in play when this card is on top (an Antique Fossil is a Pokémon there). */
const asInPlay = (cardId: string): CardDef => {
  const card = CARD_DB[cardId];
  return card.supertype === 'Trainer' ? fossilForm(card) : card;
};

/** Put the top `count` Evolution cards of the Pokémon into its owner's hand. */
export function devolve(
  state: GameState,
  player: PlayerId,
  pokemon: PokemonInPlay,
  count: number,
  via: string,
): void {
  const n = Math.min(count, pokemon.evolvedFrom.length);
  if (n === 0) return;
  const stack = [...pokemon.evolvedFrom, pokemon.card.id];
  const removed = stack.splice(stack.length - n, n);
  const top = stack.pop()!;
  const before = pokemon.card.name;
  pokemon.evolvedFrom = stack;
  pokemon.card = asInPlay(top);
  pokemon.turnPlayed = state.turnNumber;
  pokemon.movedActiveTurn = undefined;
  clearStatus(pokemon, stadiumName(state) === 'Dizzying Valley');
  state.players[player].hand.push(...removed.reverse());
  log(state, `${player} devolved ${before} into ${pokemon.card.name} with ${via}.`);
}

export const effects: EffectModule = {
  trainers: {
    // "Devolve 1 of your evolved [P] Pokémon by putting any number of Evolution cards on it into your hand."
    'Strange Timepiece': {
      unavailable: (state, player) =>
        pokemonOptions(state, player, evolvedPsychic).length > 0
          ? null
          : 'You have no evolved [P] Pokémon',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Choose 1 of your evolved [P] Pokémon to devolve.',
          options: pokemonOptions(state, player, evolvedPsychic),
          min: 1,
          max: 1,
          handler: 'timepieceTarget',
        }),
    },
  },

  choices: {
    timepieceTarget: {
      resolve: (state, choice, [pick]) => {
        const pokemon = optionPokemon(state, pick);
        if (!pokemon || pick.kind !== 'pokemon') return;
        // How far down: one option per card it can become.
        const stack = [...pokemon.evolvedFrom].reverse();
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: `How many Evolution cards to put into your hand from ${pokemon.card.name}?`,
          options: stack.map((cardId, index) => ({
            kind: 'mode' as const,
            label: `${index + 1}: becomes ${CARD_DB[cardId].name}`,
          })),
          min: 1,
          max: 1,
          handler: 'timepieceCount',
          data: { slot: String(pick.slot) },
        });
      },
    },

    timepieceCount: {
      resolve: (state, choice, [pick]) => {
        const raw = String(choice.data?.slot);
        const slot = raw === 'active' ? 'active' : Number(raw);
        const side = state.players[choice.player];
        const pokemon = slot === 'active' ? side.active : side.bench[slot];
        if (!pokemon || pick.kind !== 'mode') return;
        devolve(state, choice.player, pokemon, choice.options.indexOf(pick) + 1, choice.source);
      },
    },
  },
};
