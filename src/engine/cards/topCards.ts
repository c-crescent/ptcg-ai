import { startChoice, deckSearch } from '../effects';
import { log } from '../helpers';
import { shuffle } from '../rng';
import { beginSearch } from '../search';
import type { CardFilter, GameState, PendingSearch, PlayerId } from '../types';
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

const DECK_MODES = ['Put them back in any order', 'Shuffle them and put them on the bottom'];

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

    'Deduction Kit': {
      unavailable: needsDeck,
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Look at the top 3 cards of your deck. Choose 1.',
          options: DECK_MODES.map((label) => ({ kind: 'mode' as const, label })),
          min: 1,
          max: 1,
          handler: 'deductionKit',
        }),
    },
  },

  choices: {
    deductionKit: {
      resolve: (state, choice, [pick]) => {
        const player = choice.player;
        const owner = state.players[player];
        if (pick.kind === 'mode' && pick.label === DECK_MODES[1]) {
          const looked = owner.deck.splice(0, 3);
          owner.deck.push(...shuffle(looked, state));
          log(
            state,
            `${player} shuffled the top ${looked.length} cards and put them on the bottom of their deck.`,
          );
          return;
        }
        // "Put them back in any order": the first one chosen goes on top.
        const count = Math.min(3, owner.deck.length);
        if (count < 2) return;
        const reorder: PendingSearch = {
          ...deckSearch(player, choice.source, {
            filter: {},
            min: count,
            max: count,
            destination: 'top',
            rest: 'keep',
            then: choice.then,
          }),
          scope: { kind: 'top', count },
        };
        beginSearch(state, reorder);
      },
    },
  },
};
