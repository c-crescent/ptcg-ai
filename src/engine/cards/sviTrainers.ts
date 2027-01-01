import { CARD_DB } from '../../cards/data';
import { discardOptions, energyOptions, optionPokemon, pokemonOptions } from '../choice';
import { type TrainerEffect, deckSearch, startChoice } from '../effects';
import { discardHand, drawUpTo, flipCoinLogged, log, other, shuffleHandIntoDeck } from '../helpers';
import { heldTargetFits } from '../passives';
import { shuffle } from '../rng';
import { beginSearch } from '../search';
import type { GameState, PlayerId } from '../types';
import { basic } from './energyAbilities';
import { healEach } from './healing';
import { takeBest } from './recovery';
import type { EffectModule } from './registry';
import { oneEach, search, trainer } from './searches';

/**
 * Journey Mode, chapter 1: the Trainers of Scarlet & Violet (SVI) that are played. Its Tools (Defiance Band, Vitality Band,
 * Rock Chestplate: `tools.ts`; Rocky Helmet: `effects.ts`; Exp. Share: `actions.ts`) and Beach Court (`passives.ts`) are
 * rules.
 */

const needsDeck = (state: GameState, player: PlayerId): string | null =>
  state.players[player].deck.length > 0 ? null : 'Your deck is empty';

const draw = (state: GameState, player: PlayerId, count: number): void => {
  const before = state.players[player].hand.length;
  drawUpTo(state, player, count);
  log(state, `${player} drew ${state.players[player].hand.length - before} cards.`);
};

/** "Shuffle your hand into your deck. Then, draw N cards." */
const shuffleThenDraw = (count: number): TrainerEffect => ({
  // (With no deck and no other card in the hand there is nothing to shuffle or draw.)
  unavailable: (state, player) =>
    state.players[player].hand.length > 1 ? null : needsDeck(state, player),
  play: (state, player) => {
    shuffleHandIntoDeck(state, player);
    log(state, `${player} shuffled their hand into their deck.`);
    draw(state, player, count);
  },
});

const isSupporter = (id: string): boolean =>
  CARD_DB[id]?.supertype === 'Trainer' && !!CARD_DB[id].subtypes?.includes('Supporter');
const isPokemonCard = (id: string): boolean => CARD_DB[id]?.supertype === 'Pokemon';

/** "Shuffle up to `max` <cards> from your discard pile into your deck", then maybe draw. */
export const shuffleBack = (
  test: (cardId: string) => boolean,
  max: number,
  what: string,
  drawAfter = 0,
): TrainerEffect => ({
  unavailable: (state, player) =>
    discardOptions(state, player, test).length > 0 ? null : `No ${what} in your discard pile`,
  play: (state, player, source) => {
    const options = discardOptions(state, player, test);
    startChoice(state, {
      player,
      source,
      prompt: `Choose up to ${max} ${what} from your discard pile to shuffle into your deck.`,
      options,
      min: 1,
      max: Math.min(max, options.length),
      handler: 'shuffleBackThenDraw',
      data: { draw: drawAfter, what },
    });
  },
});

export const effects: EffectModule = {
  trainers: {
    // ---- Supporters ----
    // "Search your deck for an Item card and a Pokémon Tool card, reveal them, and put them into your hand."
    Arven: search(oneEach(trainer('Item'), trainer('Tool'))),
    // "Search your deck for up to 2 Evolution Pokémon, reveal them, and put them into your hand."
    Jacq: search({
      filter: { supertype: 'Pokemon', evolution: true },
      max: 2,
      destination: 'hand',
    }),
    // "Shuffle your hand into your deck. Then, draw 8 cards. Your turn ends."
    Katy: { ...shuffleThenDraw(8), endsTurn: true },
    Youngster: shuffleThenDraw(5),
    // "Shuffle up to 5 Pokémon from your discard pile into your deck. If you shuffled any cards into your deck in this way,
    // draw 3 cards."
    Miriam: shuffleBack(isPokemonCard, 5, 'Pokémon', 3),
    Nemona: {
      unavailable: needsDeck,
      play: (state, player) => draw(state, player, 3),
    },
    // "Put 1 of your Basic Pokémon and all attached cards into your hand."
    Penny: {
      unavailable: (state, player) =>
        basicsInPlay(state, player).length > 0 ? null : 'You have no Basic Pokémon in play',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt:
            'Choose 1 of your Basic Pokémon to put into your hand with all cards attached to it.',
          options: basicsInPlay(state, player),
          min: 1,
          max: 1,
          handler: 'scoopUp',
        }),
    },
    "Professor's Research": {
      unavailable: needsDeck,
      play: (state, player) => {
        const dropped = discardHand(state, player);
        log(
          state,
          `${player} discarded their hand: ${dropped.map((id) => CARD_DB[id].name).join(', ') || 'no cards'}.`,
        );
        draw(state, player, 7);
      },
    },
    // "Put an Energy attached to your opponent's Active Pokémon on top of their deck."
    'Team Star Grunt': {
      unavailable: (state, player) =>
        state.players[other(player)].active?.energyCards.length
          ? null
          : "Your opponent's Active Pokémon has no Energy",
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt:
            "Choose an Energy attached to your opponent's Active Pokémon to put on top of their deck.",
          options: energyOptions(
            state,
            other(player),
            (_, holder) => holder === state.players[other(player)].active,
          ),
          min: 1,
          max: 1,
          handler: 'energyOnDeck',
        }),
    },

    // ---- Items ----
    // "Look at the top 5 cards of your deck and attach up to 2 Basic [L] Energy cards you find there to your Benched [L]
    // Pokémon in any way you like. Shuffle the other cards back into your deck."
    'Electric Generator': {
      unavailable: (state, player) =>
        needsDeck(state, player) ??
        (state.players[player].bench.some((pokemon) =>
          heldTargetFits({ targetType: 'Lightning' }, pokemon),
        )
          ? null
          : 'You have no Benched [L] Pokémon'),
      play: (state, player, source) => {
        const looked = state.players[player].deck.splice(0, 5);
        log(state, `${player} looked at the top ${looked.length} cards of their deck.`);
        state.pendingAttach = {
          player,
          source,
          cards: looked,
          filter: basic('Lightning'),
          count: 'any',
          limit: 2,
          leftover: 'shuffle',
          used: [],
          optional: true,
          benchOnly: true,
          targetType: 'Lightning',
        };
      },
    },
    // "Search your deck for a Basic Pokémon and put it onto your Bench."
    'Nest Ball': search(
      { filter: { supertype: 'Pokemon', subtype: 'Basic' }, max: 1, destination: 'bench' },
      {
        unavailable: (state, player) =>
          state.players[player].bench.length >= state.players[player].benchLimit
            ? 'Your Bench is full'
            : needsDeck(state, player),
      },
    ),
    'Pal Pad': shuffleBack(isSupporter, 2, 'Supporter cards'),
    // "Heal 30 damage from each Pokémon (both yours and your opponent's)."
    'Picnic Basket': healEach(30, () => true, 'No Pokémon is damaged', true),
  },

  stadiums: {
    // "Once during each player's turn, that player may flip a coin. If heads, that player searches their deck for a Pokémon,
    // reveals it, and puts it into their hand."
    Mesagoza: {
      unavailable: needsDeck,
      use: (state, player) => {
        if (flipCoinLogged(state) === 'tails') return;
        beginSearch(
          state,
          deckSearch(player, 'Mesagoza', {
            filter: { supertype: 'Pokemon' },
            max: 1,
            destination: 'hand',
            reveal: true,
          }),
        );
      },
    },
  },

  choices: {
    shuffleBackThenDraw: {
      resolve: (state, choice, picks) => {
        const side = state.players[choice.player];
        const indices = picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []));
        const cards = indices.map((index) => side.discard[index]);
        side.discard = side.discard.filter((_, index) => !indices.includes(index));
        side.deck = shuffle([...side.deck, ...cards], state);
        log(
          state,
          `${choice.player} shuffled ${cards.map((id) => CARD_DB[id].name).join(', ')} from their discard pile into their deck.`,
        );
        const count = Number(choice.data?.draw ?? 0);
        if (cards.length > 0 && count > 0) draw(state, choice.player, count);
      },
      bot: takeBest,
    },

    energyOnDeck: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'energy') return;
        const pokemon = optionPokemon(state, pick);
        const [cardId] = pokemon?.energyCards.splice(pick.index, 1) ?? [];
        if (!pokemon || !cardId) return;
        state.players[pick.owner].deck.unshift(cardId);
        log(
          state,
          `${choice.player} put ${CARD_DB[cardId].name} from ${pokemon.card.name} on top of ${pick.owner}'s deck.`,
        );
      },
    },
  },
};

function basicsInPlay(state: GameState, player: PlayerId) {
  return pokemonOptions(state, player, (pokemon) => !!pokemon.card.subtypes?.includes('Basic'));
}
