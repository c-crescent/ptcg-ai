import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from '../engine/actions';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState, PokemonInPlay } from '../engine/types';
import { OPPONENT_DECKS } from '../opponents';
import { chooseAction } from './bot';
import { eachRow } from '../eachRow';
import { setSwitches } from './exp';
import { handAfterDraw, refrainDump, refrainHoldsDraw, safeHand } from './refrain';

const WATER = basicEnergyOf('Water')!.id;
const id = (name: string) => cardNamed(name).id;
const list = (deck: string) => OPPONENT_DECKS.find((d) => d.name === deck)!.cards;
const toActive = () => 'active' as const;

/** The bot's turn 2 (Mega Lucario's plan), its Active against their Active Mega Froslass ex with a Water Energy. */
function board(active: PokemonInPlay, hand: string[], theirDeck = 'Mega Lopunny'): GameState {
  let state = advanceTo(mainState('player'), 2);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', []);
  state = withBench(state, 'player', []);
  state = withActive(state, 'player', makeMon(cardNamed('Mega Froslass ex'), { energyCards: [WATER] }));
  return {
    ...state,
    deckNames: { bot: 'Mega Lucario' },
    deckLists: { player: list(theirDeck), bot: list('Mega Lucario') },
  };
}

/** The same against Mega Excadrill's list, with a Riolu as their Active. */
const noFroslass = (active: PokemonInPlay, hand: string[]) =>
  withActive(board(active, hand, 'Mega Excadrill'), 'player', makeMon(cardNamed('Riolu')));

const riolu = () => makeMon(cardNamed('Riolu'));
const END: Action = { type: 'EndTurn', player: 'bot' };

/** Plays the bot's turn up to its last move; the state before it. */
function playTurn(state: GameState): GameState {
  for (let step = 0; step < 40; step++) {
    const action = chooseAction(state, 'bot');
    if (action.type === 'EndTurn' || action.type === 'Attack') return state;
    state = applyAction(state, action);
  }
  throw new Error('the turn did not end');
}

describe('Playing around Resentful Refrain', () => {
  it('reads the safe hand from their hand attack', () => {
    // Riolu has 80 HP: one card is 50, two are 100.
    expect(safeHand(board(riolu(), []), 'bot', riolu())).toBe(1);
    // Against a board and list without a hand attack the hand doesn't matter.
    expect(safeHand(noFroslass(riolu(), []), 'bot', riolu())).toBeNull();
  });

  it('plays the hand down before the turn ends, with the switch on', () => {
    const before = setSwitches(['refrainDump']);
    try {
      const hand = [id('Buneary'), id('Buneary'), id("Boss's Orders")];
      const state = board(riolu(), hand);
      expect(refrainDump(state, 'bot', END, toActive)).toMatchObject({
        type: 'PlayBasicToBench',
        cardId: id('Buneary'),
      });
      expect(playTurn(state).players.bot.hand.length).toBeLessThanOrEqual(1);
      // Too many cards to bring under: nothing is thrown away for nothing.
      const stuck = board(riolu(), [id('Buneary'), id("Boss's Orders"), id("Boss's Orders")]);
      expect(refrainDump(stuck, 'bot', END, toActive)).toBeNull();
      // No hand attack in their list.
      expect(refrainDump(noFroslass(riolu(), hand), 'bot', END, toActive)).toBeNull();
      setSwitches([]);
      expect(refrainDump(state, 'bot', END, toActive)).toBeNull();
      // Switch off, Mega Lucario's plan keeps the Buneary in hand.
      expect(playTurn(state).players.bot.hand.length).toBeGreaterThan(1);
    } finally {
      setSwitches(before);
    }
  });

  it('holds a draw that would leave too many cards, with the switch on', () => {
    const before = setSwitches(['refrainHoldDraw']);
    try {
      const judge = id('Judge');
      // Judge and a Buneary that can go: 1 card left is safe, Judge's 4 are not.
      const state = board(riolu(), [judge, id('Buneary')]);
      expect(refrainHoldsDraw(state, 'bot', judge, toActive)).toBe(true);
      // Already too many to bring under: the draw is no worse.
      const full = board(riolu(), [judge, id("Boss's Orders"), id("Boss's Orders")]);
      expect(refrainHoldsDraw(full, 'bot', judge, toActive)).toBe(false);
      setSwitches([]);
      expect(refrainHoldsDraw(state, 'bot', judge, toActive)).toBe(false);
    } finally {
      setSwitches(before);
    }
  });

  it('reads the hand a draw card leaves', () => {
    const hand = Array(4).fill(id('Buneary'));
    const state = board(riolu(), hand);
    eachRow(
      [
        ['Judge', 4],
        ['Carmine', 5],
        ["Lillie's Determination", 6],
        ['Surfer', 5],
        ["Iris's Fighting Spirit", 6],
        ["Explorer's Guidance", 5],
        ['Gwynn', null],
      ] as [string, number | null][],
      (name, after) => expect(handAfterDraw(state, 'bot', id(name))).toBe(after),
    );
  });
});
