import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { CARD_LIST } from '../../cards/data';
import { searchChoices, searchLimits } from '../search';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from '../testUtils';
import type { CardDef, GameState, PlayerId } from '../types';
import { eachRow } from '../../eachRow';

const base: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
};
const basic = CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!.id;
const stage1 = CARD_LIST.find(
  (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Stage 1'),
)!.id;
const fire = basicEnergyOf('Fire')!.id;
const item = cardNamed('Poké Ball').id;
const item2 = cardNamed('Ultra Ball').id;
const supporter = cardNamed('Judge').id;

function setup(name: string) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', makeMon(base));
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', makeMon(base));
  state = withBench(state, 'bot', []);
  state.players.player.hand = [id];
  state.players.player.deck = Array.from({ length: 20 }, () => fire);
  state.players.bot.deck = Array.from({ length: 20 }, () => fire);
  return { state, id };
}
const play = (state: GameState, id: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId: id });
const choose = (state: GameState, picks: number[], player: PlayerId = 'player') =>
  applyAction(state, { type: 'ResolveChoice', player, picks });
const search = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
const why = (state: GameState, id: string) => trainerUnavailableReason(state, 'player', id);

describe('Eri / Energy Swatter', () => {
  it("Eri reveals the opponent's hand and discards up to 2 Items from it", () => {
    const { state, id } = setup('Eri');
    state.players.bot.hand = [supporter, item, fire, item2, item];
    const asked = play(state, id);
    expect(asked.log.some((line) => line.includes('revealed their hand'))).toBe(true);
    expect(asked.pendingChoice?.options.map((o) => (o.kind === 'mode' ? o.label : ''))).toEqual([
      'Poké Ball',
      'Ultra Ball',
      'Poké Ball',
    ]);
    expect(asked.pendingChoice?.max).toBe(2);
    const done = choose(asked, [1, 2]);
    expect(done.players.bot.hand).toEqual([supporter, item, fire]);
    expect(done.players.bot.discard).toEqual([item2, item]);
  });

  it("Eri needs an Item in the opponent's hand", () => {
    const { state, id } = setup('Eri');
    state.players.bot.hand = [supporter, fire];
    expect(why(state, id)).toMatch(/no Item/);
  });

  it("Energy Swatter puts an Energy from the opponent's hand on the bottom of their deck", () => {
    const { state, id } = setup('Energy Swatter');
    const water = basicEnergyOf('Water')!.id;
    state.players.bot.hand = [supporter, fire, water];
    const done = choose(play(state, id), [1]);
    expect(done.players.bot.hand).toEqual([supporter, fire]);
    expect(done.players.bot.deck.at(-1)).toBe(water);
    expect(done.players.bot.deck).toHaveLength(21);
    state.players.bot.hand = [supporter];
    expect(why(state, id)).toMatch(/no Energy/);
  });
});

describe('Accompanying Flute', () => {
  it("looks at the opponent's top 5 and benches their Basic Pokémon", () => {
    const { state, id } = setup('Accompanying Flute');
    state.players.bot.deck = [basic, fire, stage1, basic, fire, basic, ...Array(10).fill(fire)];
    const asked = play(state, id);
    const looked = asked.pendingSearch!;
    expect(looked.deckOwner).toBe('bot');
    const choices = searchChoices(asked, looked);
    expect(choices.map((c) => c.index)).toEqual([0, 1, 2, 3, 4]);
    expect(choices.filter((c) => c.valid).map((c) => c.index)).toEqual([0, 3]);
    const done = search(asked, [0, 3]);
    expect(done.players.bot.bench).toHaveLength(2);
    expect(done.players.player.bench).toHaveLength(0);
    expect(done.players.bot.deck).toHaveLength(14);
    expect(done.players.player.deck).toHaveLength(20);
  });

  it('may take none, and stops at the free Bench spots', () => {
    const { state, id } = setup('Accompanying Flute');
    state.players.bot.deck = [basic, basic, basic, ...Array(10).fill(fire)];
    state.players.bot.bench = Array.from({ length: 4 }, () => makeMon(base));
    const asked = play(state, id);
    expect(searchLimits(asked, asked.pendingSearch!)).toEqual({ min: 0, max: 1 });
    expect(search(asked, []).players.bot.bench).toHaveLength(4);
    state.players.bot.bench.push(makeMon(base));
    expect(why(state, id)).toMatch(/Bench is full/);
  });
});

describe('Dusk Ball', () => {
  it('takes a Pokémon from the bottom 7 cards, then shuffles the deck', () => {
    const { state, id } = setup('Dusk Ball');
    state.players.player.deck = [basic, ...Array(10).fill(fire), stage1, ...Array(6).fill(fire)];
    const asked = play(state, id);
    const choices = searchChoices(asked, asked.pendingSearch!);
    expect(choices).toHaveLength(7);
    expect(choices.filter((c) => c.valid).map((c) => c.cardId)).toEqual([stage1]);
    const done = search(asked, [11]);
    expect(done.players.player.hand).toEqual([stage1]);
    expect(done.players.player.deck).toHaveLength(17);
  });
});

describe('the bot answers these choices', () => {
  it('Eri and Energy Swatter', () =>
    eachRow(['Eri', 'Energy Swatter'], (name) => {
      const { state, id } = setup(name);
      state.players.bot.hand = [item, fire, item2];
      const asked = play(state, id);
      const done = applyAction(asked, chooseAction(asked, 'player'));
      expect(done).not.toBe(asked);
      expect(done.pendingChoice).toBeFalsy();
    }));
});
