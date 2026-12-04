import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { searchChoices } from '../search';
import { CARD_LIST } from '../../cards/data';
import { advanceTo, basicEnergyOf, cardNamed, mainState } from '../testUtils';
import type { CardDef, GameState } from '../types';

const basic = (c: CardDef) => (c.subtypes ?? []).includes('Basic');
const pokemon = (test: (c: CardDef) => boolean): CardDef =>
  CARD_LIST.find((c) => c.supertype === 'Pokemon' && test(c))!;
const supporter = CARD_LIST.find((c) => c.subtypes?.includes('Supporter'))!.id;
const item = CARD_LIST.find((c) => c.subtypes?.includes('Item'))!.id;
const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;
const fighting = basicEnergyOf('Fighting')!.id;
const fireMon = pokemon((c) => basic(c) && c.type === 'Fire').id;
const waterMon = pokemon((c) => basic(c) && c.type === 'Water').id;
const fightMon = pokemon((c) => basic(c) && c.type === 'Fighting').id;
const special = CARD_LIST.find(
  (c) => c.supertype === 'Energy' && c.subtypes?.includes('Special'),
)!.id;

function setup(
  name: string,
  { discard = [] as string[], hand = [] as string[], deck = [] as string[] } = {},
) {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  const player = state.players.player;
  player.hand = [id, ...hand];
  player.discard = discard;
  player.deck = deck;
  return { state, id };
}
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: 'player', picks });
const offered = (state: GameState) =>
  state.pendingChoice!.options.map((o) => ('cardId' in o ? o.cardId : o.kind));
const reason = (name: string, options?: Parameters<typeof setup>[1]) => {
  const { state, id } = setup(name, options);
  return trainerUnavailableReason(state, 'player', id);
};

describe('Max Rod', () => {
  const discard = [fireMon, item, fire, special, supporter, waterMon, water];
  it('offers Pokémon and Basic Energy only, up to 5', () => {
    const { state, id } = setup('Max Rod', { discard });
    const choosing = play(state, id);
    expect(offered(choosing)).toEqual([fireMon, fire, waterMon, water]);
    expect(choosing.pendingChoice).toMatchObject({ min: 1, max: 5 });
    const done = choose(choosing, [0, 1, 2]);
    expect(done.players.player.hand).toEqual([fireMon, fire, waterMon]);
  });
  it('needs a Pokémon or Basic Energy in the discard pile', () => {
    expect(reason('Max Rod', { discard: [item, special] })).toMatch(/No Pokémon/);
    expect(reason('Max Rod', { discard })).toBeNull();
  });
});

describe('Miracle Headset', () => {
  it('up to 2 Supporters', () => {
    const { state, id } = setup('Miracle Headset', {
      discard: [supporter, item, supporter, supporter],
    });
    const choosing = play(state, id);
    expect(offered(choosing)).toEqual([supporter, supporter, supporter]);
    expect(choosing.pendingChoice).toMatchObject({ max: 2 });
    expect(choose(choosing, [0, 2]).players.player.hand).toEqual([supporter, supporter]);
    expect(reason('Miracle Headset', { discard: [item] })).toMatch(/No Supporter/);
  });
});

describe('Tarragon', () => {
  it('[F] Pokémon and Basic [F] Energy, up to 4', () => {
    const { state, id } = setup('Tarragon', {
      discard: [fightMon, fireMon, fighting, fire, fighting],
    });
    const choosing = play(state, id);
    expect(offered(choosing)).toEqual([fightMon, fighting, fighting]);
    expect(choosing.pendingChoice).toMatchObject({ max: 4 });
  });
});

describe('Great Haul Net', () => {
  const discard = [waterMon, fireMon, water, water, fire, waterMon, water, water, waterMon];
  const asked = () => {
    const { state, id } = setup('Great Haul Net', { discard });
    return play(state, id);
  };

  it('offers both halves when both have cards, as 1 or both', () => {
    const choosing = asked();
    expect(choosing.pendingChoice).toMatchObject({ min: 1, max: 2 });
    expect(choosing.pendingChoice!.options).toHaveLength(2);
  });

  it('both halves: up to 3 [W] Pokémon, then up to 3 Basic [W] Energy, shuffled into the deck', () => {
    let state = choose(asked(), [0, 1]);
    expect(offered(state)).toEqual([waterMon, waterMon, waterMon]);
    state = choose(state, [0, 1]);
    expect(offered(state)).toEqual([water, water, water, water]);
    expect(state.players.player.deck).toHaveLength(2);
    state = choose(state, [0, 1, 2]);
    expect(state.players.player.deck).toHaveLength(5);
    expect(state.players.player.discard).toEqual(expect.arrayContaining([fireMon, fire]));
    expect(state.players.player.hand).toEqual([]);
    expect(state.pendingChoice).toBeNull();
  });

  it('just the second half', () => {
    const state = choose(asked(), [1]);
    expect(offered(state)).toEqual([water, water, water, water]);
    expect(choose(state, [0]).players.player.deck).toHaveLength(1);
  });

  it('a half with nothing to move is not offered', () => {
    const { state, id } = setup('Great Haul Net', { discard: [water, fireMon] });
    const choosing = play(state, id);
    expect(offered(choosing)).toEqual(['mode']);
    expect(offered(choose(choosing, [0]))).toEqual([water]);
  });

  it("can't be played with nothing to shuffle", () => {
    expect(reason('Great Haul Net', { discard: [fire, fireMon] })).toMatch(/No \[W\]/);
  });

  it('the bot answers every question', () => {
    let state = asked();
    for (let i = 0; i < 3; i += 1) {
      const next = applyAction(state, chooseAction(state, 'player'));
      expect(next).not.toBe(state);
      state = next;
    }
    expect(state.pendingChoice).toBeNull();
  });
});

describe('Perrin', () => {
  const hand = [fireMon, waterMon, item];
  it('needs a Pokémon in hand', () => {
    expect(reason('Perrin', { hand: [item] })).toMatch(/no Pokémon/);
    expect(reason('Perrin', { hand })).toBeNull();
  });

  it('puts up to 2 Pokémon into the deck, then finds as many Pokémon', () => {
    const { state, id } = setup('Perrin', { hand, deck: [fightMon, fire, fightMon] });
    const choosing = play(state, id);
    expect(offered(choosing)).toEqual([fireMon, waterMon]);
    const looking = choose(choosing, [0, 1]);
    expect(looking.players.player.hand).toEqual([item]);
    expect(looking.players.player.deck).toHaveLength(5);
    expect(looking.pendingSearch).toMatchObject({ min: 0, max: 2 });
    const found = searchChoices(looking, looking.pendingSearch!).filter((c) => c.valid);
    expect(found.length).toBe(4); // two [F] Pokémon and the two returned
    const done = applyAction(looking, {
      type: 'ResolveSearch',
      player: 'player',
      picks: [found[0].index, found[1].index],
    });
    expect(done.players.player.hand).toHaveLength(3);
  });

  it('returning nothing finds nothing', () => {
    const { state, id } = setup('Perrin', { hand, deck: [fightMon] });
    const done = choose(play(state, id), []);
    expect(done.pendingSearch).toBeNull();
    expect(done.players.player.hand).toEqual(hand);
  });

  it('a choice put to the bot has a legal answer', () => {
    const { state, id } = setup('Perrin', { hand, deck: [fightMon] });
    const choosing = play(state, id);
    expect(applyAction(choosing, chooseAction(choosing, 'player'))).not.toBe(choosing);
  });
});
