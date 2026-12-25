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
import { refrainDump, roomInHand, safeHand } from './refrain';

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

  it('plays the hand down before the turn ends', () => {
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
  });

  it("plays Basic Box's hand down with any card that can go", () => {
    const hand = [id('Night Stretcher'), id('Area Zero Underdepths'), id('Latias ex')];
    const plain = board(riolu(), hand);
    expect(refrainDump(plain, 'bot', END, toActive)).toBeNull();
    const box = (cards: string[]): GameState => ({
      ...board(riolu(), cards),
      deckNames: { bot: 'Basic Box' },
    });
    expect(refrainDump(box(hand), 'bot', END, toActive)).toMatchObject({
      cardId: id('Area Zero Underdepths'),
    });
    // Too many cards that can't go.
    const boss = Array<string>(3).fill(id("Boss's Orders"));
    expect(refrainDump(box([...hand, ...boss]), 'bot', END, toActive)).toBeNull();
  });

  it("plays Mega Rayquaza's hand down with Judge, and searches no more than is safe", () => {
    const boss = id("Boss's Orders");
    const kangaskhan = () => makeMon(cardNamed('Mega Kangaskhan ex'));
    const rayquaza = (hand: string[]): GameState => ({
      ...board(kangaskhan(), hand),
      deckNames: { bot: 'Mega Rayquaza' },
    });
    // 300 HP: five cards are 250, six are 300.
    expect(safeHand(rayquaza([]), 'bot', kangaskhan())).toBe(5);
    const full = [id('Judge'), ...Array<string>(8).fill(boss)];
    expect(refrainDump(rayquaza(full), 'bot', END, toActive)).toMatchObject({
      cardId: id('Judge'),
    });
    // Not for a deck without `playsHandDown`.
    const excadrill = { ...rayquaza(full), deckNames: { bot: 'Mega Excadrill' } };
    expect(refrainDump(excadrill, 'bot', END, toActive)).toBeNull();
    // Mega Lucario's only for an Active worth 2 or more Prizes (the 1-Prize Riolu above keeps its Items).
    const pads = [id('Premium Power Pro'), ...Array<string>(5).fill(boss)];
    expect(refrainDump(board(kangaskhan(), pads), 'bot', END, toActive)).toMatchObject({
      cardId: id('Premium Power Pro'),
    });
    // Talon Hunt's search: one more card fits, or it no longer matters.
    expect(roomInHand(rayquaza(Array<string>(4).fill(boss)), 'bot')).toBe(1);
    expect(roomInHand(rayquaza(full), 'bot')).toBeNull();
    // The Prizes of its Knock Out count: three more cards make this hand unsafe whatever it finds.
    const held = rayquaza(Array<string>(3).fill(boss));
    const { player } = held.players;
    const fallen = { ...player, active: { ...player.active!, damageCounters: 99 } };
    expect(roomInHand(held, 'bot')).toBe(2);
    expect(roomInHand({ ...held, players: { ...held.players, player: fallen } }, 'bot')).toBeNull();
    expect(roomInHand(noFroslass(kangaskhan(), [boss]), 'bot')).toBeNull();
  });
});
