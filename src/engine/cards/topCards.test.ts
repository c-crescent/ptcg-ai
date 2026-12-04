import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { searchChoices } from '../search';
import { CARD_LIST } from '../../cards/data';
import { advanceTo, basicEnergyOf, cardNamed, mainState, makeMon, withActive } from '../testUtils';
import type { CardDef, GameState } from '../types';
import { eachRow } from '../../eachRow';

const basic = (c: CardDef) => (c.subtypes ?? []).includes('Basic');
const pokemon = (test: (c: CardDef) => boolean): CardDef =>
  CARD_LIST.find((c) => c.supertype === 'Pokemon' && test(c))!;
const trainerOf = (subtype: string): CardDef =>
  CARD_LIST.find((c) => c.supertype === 'Trainer' && c.subtypes?.includes(subtype))!;

const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;
const grass = basicEnergyOf('Grass')!.id;
const mon = pokemon((c) => basic(c) && c.type === 'Fire' && !c.tags?.length).id;
const dark = pokemon((c) => basic(c) && c.type === 'Darkness').id;
const darkEvolved = pokemon((c) => !basic(c) && c.type === 'Darkness').id;
const supporter = trainerOf('Supporter').id;
const item = trainerOf('Item').id;

function setup(
  name: string,
  { hand = [] as string[], deck = [] as string[], turn = 4 } = {},
): { state: GameState; id: string } {
  const state = structuredClone(advanceTo(mainState('bot'), turn));
  const id = cardNamed(name).id;
  state.players.player.hand = [id, ...hand];
  state.players.player.deck = deck;
  state.players.player.bench = [];
  state.players.player.discard = [];
  return { state, id };
}
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const take = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
const valid = (state: GameState) =>
  searchChoices(state, state.pendingSearch!)
    .filter((c) => c.valid)
    .map((c) => c.index);
const window = (state: GameState) => searchChoices(state, state.pendingSearch!).length;
const reason = (name: string, options?: Parameters<typeof setup>[1]) => {
  const { state, id } = setup(name, options);
  return trainerUnavailableReason(state, 'player', id);
};
const sorted = (ids: string[]) => [...ids].sort();

describe('Roto-Stick', () => {
  const deck = [mon, supporter, fire, supporter, item, supporter, supporter];
  it('looks only at the top 4 and takes any number of Supporters', () => {
    const { state, id } = setup('Roto-Stick', { deck });
    const looking = play(state, id);
    expect(window(looking)).toBe(4);
    expect(valid(looking)).toEqual([1, 3]);
    const done = take(looking, [1, 3]);
    expect(done.players.player.hand).toEqual([supporter, supporter]);
    expect(done.players.player.deck).toHaveLength(5);
  });
  it('may take none', () => {
    const { state, id } = setup('Roto-Stick', { deck });
    expect(take(play(state, id), []).players.player.hand).toEqual([]);
  });
});

describe('Drayton', () => {
  it('a Pokémon and a Trainer from the top 7, not two Pokémon', () => {
    const deck = [mon, mon, item, fire, fire, fire, fire, supporter];
    const { state, id } = setup('Drayton', { deck });
    const looking = play(state, id);
    expect(window(looking)).toBe(7);
    expect(valid(looking)).toEqual([0, 1, 2]);
    expect(take(looking, [0, 1])).toBe(looking);
    expect(take(looking, [0, 2]).players.player.hand).toEqual([mon, item]);
  });
});

describe("Explorer's Guidance", () => {
  it('puts exactly 2 of the top 6 into the hand and discards the other 4', () => {
    const deck = [fire, water, grass, mon, supporter, item, grass];
    const { state, id } = setup("Explorer's Guidance", { deck });
    const looking = play(state, id);
    expect(take(looking, [0])).toBe(looking); // two, not one
    const done = take(looking, [1, 4]);
    expect(done.players.player.hand).toEqual([water, supporter]);
    expect(done.players.player.discard).toHaveLength(5); // the 4 cards and Explorer's Guidance
    expect(done.players.player.discard).toEqual(expect.arrayContaining([fire, grass, mon, item]));
    expect(done.players.player.deck).toEqual([grass]); // the 7th card was not looked at
  });
});

describe("Grimsley's Move", () => {
  const deck = [fire, darkEvolved, dark, water, fire, fire, fire, grass];
  it('puts a [D] Basic Pokémon from the top 7 on the Bench, the rest go to the bottom', () => {
    const { state, id } = setup("Grimsley's Move", { deck });
    const looking = play(state, id);
    expect(valid(looking)).toEqual([2]); // an evolved [D] Pokémon can't be benched
    const done = take(looking, [2]);
    expect(done.players.player.bench.map((p) => p.card.id)).toEqual([dark]);
    expect(done.players.player.deck).toHaveLength(7);
    expect(done.players.player.deck[0]).toBe(grass); // the card below the top 7 is now on top
    expect(sorted(done.players.player.deck.slice(1))).toEqual(
      sorted([fire, darkEvolved, water, fire, fire, fire]),
    );
  });
  it("can't be used during your first turn", () => {
    expect(reason("Grimsley's Move", { deck, turn: 2 })).toMatch(/first turn/);
    expect(reason("Grimsley's Move", { deck })).toBeNull();
  });
});

describe('Hassel', () => {
  const deck = [fire, water, grass, mon, supporter, item, fire, water, grass];
  it("only after one of your Pokémon was Knocked Out in your opponent's last turn", () => {
    const { state, id } = setup('Hassel', { deck });
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/Knocked Out/);
    state.knockedOutTurn.player = state.turnNumber - 1;
    expect(trainerUnavailableReason(state, 'player', id)).toBeNull();
    state.knockedOutTurn.player = state.turnNumber - 3;
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/Knocked Out/);
  });
  it('takes up to 3 of the top 8 and shuffles the rest back', () => {
    const { state, id } = setup('Hassel', { deck });
    state.knockedOutTurn.player = state.turnNumber - 1;
    const looking = play(state, id);
    expect(window(looking)).toBe(8);
    expect(take(looking, [0, 1, 2, 3])).toBe(looking);
    const done = take(looking, [4, 5, 7]);
    expect(done.players.player.hand).toEqual([supporter, item, water]);
    expect(done.players.player.deck).toHaveLength(6);
  });
});

describe('Waitress', () => {
  const deck = [mon, supporter, water, item, fire, mon, grass];
  const start = () => {
    const { state, id } = setup('Waitress', { deck });
    return play(withActive(state, 'player', makeMon(cardNamed('Solrock'))), id);
  };
  it('holds the top 6 and attaches one Basic Energy from them', () => {
    const held = start();
    expect(held.pendingAttach?.cards).toHaveLength(6);
    expect(held.players.player.deck).toEqual([grass]);
    const done = applyAction(held, {
      type: 'ResolveAttach',
      player: 'player',
      card: 2,
      target: 'active',
    });
    expect(done.players.player.active!.energyCards).toContain(water);
    expect(done.pendingAttach).toBeNull();
    expect(done.players.player.deck).toHaveLength(6); // 5 others and the 7th card, shuffled
    expect(done.players.player.hand).toEqual([]);
  });
  it("a card that isn't a Basic Energy can't be attached", () => {
    const held = start();
    expect(
      applyAction(held, { type: 'ResolveAttach', player: 'player', card: 0, target: 'active' }),
    ).toBe(held);
  });
  it('the player may attach nothing', () => {
    const done = applyAction(start(), { type: 'FinishAttach', player: 'player' });
    expect(done.players.player.deck).toHaveLength(7);
    expect(done.players.player.active!.energyCards).toEqual([]);
  });
  it('the bot attaches or stops legally', () => {
    const held = start();
    expect(applyAction(held, chooseAction(held, 'player'))).not.toBe(held);
  });
});

describe('Deduction Kit', () => {
  const deck = [fire, water, grass, mon, supporter];
  const asked = () => {
    const { state, id } = setup('Deduction Kit', { deck });
    return play(state, id);
  };
  it('puts the top 3 back in the order chosen', () => {
    const choosing = asked();
    const looking = applyAction(choosing, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(window(looking)).toBe(3);
    expect(take(looking, [0, 1])).toBe(looking); // all 3
    const done = take(looking, [2, 0, 1]);
    expect(done.players.player.deck).toEqual([grass, fire, water, mon, supporter]);
  });
  it('or shuffles them to the bottom', () => {
    const done = applyAction(asked(), { type: 'ResolveChoice', player: 'player', picks: [1] });
    expect(done.players.player.deck.slice(0, 2)).toEqual([mon, supporter]);
    expect(sorted(done.players.player.deck.slice(2))).toEqual(sorted([fire, water, grass]));
  });
  it('the bot answers both questions', () => {
    let state = asked();
    for (let i = 0; i < 2; i += 1) {
      const next = applyAction(state, chooseAction(state, 'player'));
      expect(next).not.toBe(state);
      state = next;
    }
  });
});

describe('every top-of-deck card needs a deck', () => {
  it('is not playable with an empty deck', () =>
    eachRow(
      ['Roto-Stick', 'Drayton', "Explorer's Guidance", 'Waitress', 'Deduction Kit'],
      (name) => {
        expect(reason(name, { deck: [] })).toBe('Your deck is empty');
      },
    ));
});
