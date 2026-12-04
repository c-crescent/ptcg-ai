import { CARD_DB } from '../../cards/data';
import { deckSearch, startChoice } from '../effects';
import { log, other } from '../helpers';
import { beginSearch } from '../search';
import type { GameState, PlayerId } from '../types';
import { newPokemon } from './discardPile';
import type { EffectModule } from './registry';

/**
 * Batch B3: Trainers that look at the opponent's hand or deck (Eri, Energy Swatter, Accompanying Flute) and Dusk
 * Ball, which looks at the bottom of the player's own deck.
 */

const kindOf = (cardId: string) => CARD_DB[cardId];
const isItem = (cardId: string) =>
  kindOf(cardId)?.supertype === 'Trainer' && (kindOf(cardId).subtypes ?? []).includes('Item');
const isEnergy = (cardId: string) => kindOf(cardId)?.supertype === 'Energy';

/** The positions in the opponent's hand of the cards that pass `test`. */
const handPositions = (state: GameState, opponent: PlayerId, test: (cardId: string) => boolean) =>
  state.players[opponent].hand.flatMap((cardId, index) => (test(cardId) ? [index] : []));

/** "Your opponent reveals their hand": every card is named in the log. */
export function revealHand(state: GameState, opponent: PlayerId): void {
  const names = state.players[opponent].hand.map((id) => kindOf(id).name);
  log(
    state,
    `${opponent} revealed their hand: ${names.length > 0 ? names.join(', ') : 'no cards'}.`,
  );
}

/**
 * Choose among the cards of the revealed hand that pass `test`. The options are the cards' names (`data.at` keeps
 * where each is in the hand), and `data.to` says where the chosen ones go.
 */
export function chooseFromHand(
  state: GameState,
  player: PlayerId,
  source: string,
  opponent: PlayerId,
  test: (cardId: string) => boolean,
  {
    max,
    to,
    prompt,
    min = 1,
  }: { max: number; to: 'discard' | 'bottom' | 'bench'; prompt: string; min?: number },
): void {
  revealHand(state, opponent);
  const at = handPositions(state, opponent, test);
  startChoice(state, {
    player,
    source,
    prompt,
    options: at.map((index) => ({
      kind: 'mode' as const,
      label: kindOf(state.players[opponent].hand[index]).name,
    })),
    min: Math.min(min, at.length),
    max,
    handler: 'takeFromOpponentHand',
    data: { opponent, to, at: at.join(',') },
  });
}

export const effects: EffectModule = {
  trainers: {
    // "... you discard up to 2 Item cards you find there."
    Eri: {
      unavailable: (state, player) =>
        handPositions(state, other(player), isItem).length > 0
          ? null
          : 'Your opponent has no Item cards in their hand',
      play: (state, player, source) =>
        chooseFromHand(state, player, source, other(player), isItem, {
          max: 2,
          to: 'discard',
          prompt: "Choose up to 2 Item cards in your opponent's hand to discard.",
        }),
    },

    // "... you choose an Energy card you find there and put it on the bottom of their deck."
    'Energy Swatter': {
      unavailable: (state, player) =>
        handPositions(state, other(player), isEnergy).length > 0
          ? null
          : 'Your opponent has no Energy cards in their hand',
      play: (state, player, source) =>
        chooseFromHand(state, player, source, other(player), isEnergy, {
          max: 1,
          to: 'bottom',
          prompt:
            "Choose an Energy card in your opponent's hand to put on the bottom of their deck.",
        }),
    },

    // The opponent's top 5: any number of Basic Pokémon go onto their Bench, the rest is shuffled into their deck.
    'Accompanying Flute': {
      unavailable: (state, player) => {
        const opponent = state.players[other(player)];
        if (opponent.deck.length === 0) return "Your opponent's deck is empty";
        return opponent.bench.length >= opponent.benchLimit
          ? "Your opponent's Bench is full"
          : null;
      },
      play: (state, player, source) =>
        beginSearch(state, {
          ...deckSearch(player, source, {
            filter: { supertype: 'Pokemon', subtype: 'Basic' },
            max: 5,
            destination: 'bench',
            reveal: true,
          }),
          scope: { kind: 'top', count: 5 },
          deckOwner: other(player),
        }),
    },

    // The 7 cards at the bottom: 1 Pokémon to the hand, the rest back (on top), then the deck is shuffled.
    'Dusk Ball': {
      unavailable: (state, player) =>
        state.players[player].deck.length > 0 ? null : 'Your deck is empty',
      play: (state, player, source) =>
        beginSearch(state, {
          ...deckSearch(player, source, {
            filter: { supertype: 'Pokemon' },
            max: 1,
            destination: 'hand',
            reveal: true,
          }),
          scope: { kind: 'bottom', count: 7 },
        }),
    },
  },

  choices: {
    takeFromOpponentHand: {
      resolve: (state, choice, picks) => {
        const opponent = choice.data?.opponent as PlayerId;
        const at = String(choice.data?.at ?? '')
          .split(',')
          .map(Number);
        const side = state.players[opponent];
        const chosen = picks.flatMap((pick) =>
          pick.kind === 'mode' ? [at[choice.options.indexOf(pick)]] : [],
        );
        const room = side.benchLimit - side.bench.length;
        const cards = chosen
          .map((index) => side.hand[index])
          .slice(0, choice.data?.to === 'bench' ? Math.max(room, 0) : undefined);
        const taken = chosen.slice(0, cards.length);
        side.hand = side.hand.filter((_, index) => !taken.includes(index));
        if (choice.data?.to === 'bottom') side.deck.push(...cards);
        else if (choice.data?.to === 'bench') {
          for (const id of cards) side.bench.push(newPokemon(kindOf(id), state));
        } else side.discard.push(...cards);
        log(
          state,
          `${choice.player} ${choice.data?.to === 'bottom' ? 'put on the bottom of the deck' : choice.data?.to === 'bench' ? 'put onto the Bench' : 'discarded'} ${cards
            .map((id) => kindOf(id).name)
            .join(', ')} from ${opponent}'s hand.`,
        );
      },
      // The first ones offered.
      bot: (_state, choice) => choice.options.slice(0, choice.max).map((_, index) => index),
    },
  },
};
