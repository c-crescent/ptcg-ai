import { deckSearch } from '../effects';
import { log } from '../helpers';
import { beginSearch } from '../search';
import type { CardFilter, GameState, PlayerId } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch A2: Trainers that look at the top cards of the deck ("Look at the top N cards of your deck ..."). One
 * search over the top N: what isn't taken is shuffled back, discarded or sent to the bottom, as the card says.
 */

const needsDeck = (state: GameState, player: PlayerId): string | null =>
  state.players[player].deck.length > 0 ? null : 'Your deck is empty';

const POKEMON: CardFilter = { supertype: 'Pokemon' };
const TRAINER: CardFilter = { supertype: 'Trainer' };

type Options = Parameters<typeof deckSearch>[2];

/** A look at the top `count` cards. */
const lookAtTop =
  (count: number, options: Options): ((s: GameState, p: PlayerId, src: string) => void) =>
  (state, player, source) =>
    beginSearch(state, {
      ...deckSearch(player, source, options),
      scope: { kind: 'top', count },
    });

export const effects: EffectModule = {
  trainers: {
    'Roto-Stick': {
      unavailable: needsDeck,
      // "Reveal any number of Supporter cards you find there and put them into your hand."
      play: lookAtTop(4, {
        filter: { supertype: 'Trainer', subtype: 'Supporter' },
        max: 4,
        destination: 'hand',
        reveal: true,
      }),
    },

    Drayton: {
      unavailable: needsDeck,
      // "You may reveal a Pokemon and a Trainer card you find there": one panel, one of each kind.
      play: lookAtTop(7, {
        filter: { anyOf: [POKEMON, TRAINER] },
        max: 2,
        destination: 'hand',
        distinct: 'oneEach',
        reveal: true,
      }),
    },

    "Explorer's Guidance": {
      unavailable: needsDeck,
      // "Put 2 of them into your hand. Discard the other cards." (With fewer than 2, all of them.)
      play: lookAtTop(6, { filter: {}, min: 2, max: 2, destination: 'hand', rest: 'discard' }),
    },

    "Grimsley's Move": {
      unavailable: (state, player) => {
        if (state.turnNumber <= 2) return "Can't be used during your first turn";
        const side = state.players[player];
        return side.bench.length >= side.benchLimit
          ? 'Your Bench is full'
          : needsDeck(state, player);
      },
      // "Put a [D] Pokemon you find there onto your Bench" (only a Basic can be benched); the rest are shuffled
      // and go to the bottom.
      play: lookAtTop(7, {
        filter: { ...POKEMON, type: 'Darkness' },
        max: 1,
        destination: 'bench',
        rest: 'shuffleBottom',
      }),
    },

    Hassel: {
      unavailable: (state, player) =>
        state.knockedOutTurn[player] !== state.turnNumber - 1
          ? "You can use this card only if one of your Pokémon was Knocked Out during your opponent's last turn"
          : needsDeck(state, player),
      play: lookAtTop(8, { filter: {}, max: 3, destination: 'hand' }),
    },

    Waitress: {
      unavailable: needsDeck,
      // "Attach a Basic Energy card you find there to 1 of your Pokemon. Shuffle the other cards back": the 6
      // cards are held while the player chooses (and may stop without one).
      play: (state, player, source) => {
        const owner = state.players[player];
        const looked = owner.deck.splice(0, 6);
        log(state, `${player} looked at the top ${looked.length} cards of their deck (${source}).`);
        state.pendingAttach = {
          player,
          source,
          cards: looked,
          filter: { supertype: 'Energy', subtype: 'Basic' },
          count: 'one',
          leftover: 'shuffle',
          used: [],
          optional: true,
        };
      },
    },

    // "Put them back in any order" (all of them chosen, the first one on top) "or shuffle them and put them on the bottom"
    // (none chosen). One panel, so the cards are seen before deciding.
    'Deduction Kit': {
      unavailable: needsDeck,
      play: (state, player, source) => {
        const count = Math.min(3, state.players[player].deck.length);
        lookAtTop(count, {
          filter: {},
          max: count,
          allOrNothing: true,
          destination: 'top',
          rest: 'shuffleBottom',
        })(state, player, source);
      },
    },
  },
};
