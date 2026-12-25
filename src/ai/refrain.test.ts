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
/** Worth 3 Prizes, with 80 HP left like the Riolu: one card is 50, two are 100. */
const hurtMega = () => makeMon(cardNamed('Mega Kangaskhan ex'), { damageCounters: 22 });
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
    const state = board(hurtMega(), hand);
    expect(refrainDump(state, 'bot', END, toActive)).toMatchObject({
      type: 'PlayBasicToBench',
      cardId: id('Buneary'),
    });
    // The owner: a 1-Prize Pokemon falls anyway, so the hand stays, unless it is the last Prize they need.
    const small = board(riolu(), hand);
    expect(refrainDump(small, 'bot', END, toActive)).toBeNull();
    const { player } = small.players;
    const last = {
      ...small,
      players: { ...small.players, player: { ...player, prizes: player.prizes.slice(0, 1) } },
    };
    expect(refrainDump(last, 'bot', END, toActive)).toMatchObject({ type: 'PlayBasicToBench' });
    expect(playTurn(state).players.bot.hand.length).toBeLessThanOrEqual(1);
    // Too many cards to bring under: nothing is thrown away for nothing.
    const stuck = board(hurtMega(), [id('Buneary'), id("Boss's Orders"), id("Boss's Orders")]);
    expect(refrainDump(stuck, 'bot', END, toActive)).toBeNull();
    // No hand attack in their list.
    expect(refrainDump(noFroslass(hurtMega(), hand), 'bot', END, toActive)).toBeNull();
  });

  it("plays any deck's hand down with any card that can go", () => {
    const hand = [id('Night Stretcher'), id('Area Zero Underdepths'), id('Latias ex')];
    const box = (cards: string[]): GameState => ({
      ...board(hurtMega(), cards),
      deckNames: { bot: 'Mega Excadrill' },
    });
    expect(refrainDump(box(hand), 'bot', END, toActive)).toMatchObject({
      cardId: id('Area Zero Underdepths'),
    });
    // Not by a Pokemon ex on the Bench worth as much as the Active: that is an easier target.
    const kangaskhan = box([id('Mega Kangaskhan ex'), id("Boss's Orders")]);
    expect(refrainDump(kangaskhan, 'bot', END, toActive)).toBeNull();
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
