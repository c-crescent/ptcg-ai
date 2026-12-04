import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState } from './types';

const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  abilities: undefined,
  tags: undefined,
};
const stadium = cardNamed('Battle Cage').id;

function game(hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon(plain, { energyCards: [fire] }));
  state = withBench(state, 'player', [makeMon(plain, { energyCards: [water, fire] })]);
  state = withActive(state, 'bot', makeMon(plain));
  state = withBench(state, 'bot', [makeMon(plain), makeMon(plain)]);
  return withHand(state, 'player', hand);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const bench = (state: GameState, cardId: string) =>
  act(state, { type: 'PlayBasicToBench', player: 'player', cardId });
const confirm = (state: GameState, yes: boolean) =>
  act(state, { type: 'ResolveConfirm', player: 'player', yes });
const pick = (state: GameState, picks: number[]) =>
  act(state, { type: 'ResolveChoice', player: 'player', picks });

describe('Snow Sink (Chien-Pao)', () => {
  const pao = cardNamed('Chien-Pao', 'Icicle Loop').id;
  const withStadium = (owner: 'player' | 'bot' = 'bot') => {
    const state = game([pao]);
    state.stadium = stadium;
    state.stadiumOwner = owner;
    return state;
  };

  it('may discard the Stadium when benched, to its owner’s pile', () => {
    const asked = bench(withStadium(), pao);
    expect(asked.pendingConfirm!.source).toBe('Snow Sink');
    const done = confirm(asked, true);
    expect(done.stadium).toBeNull();
    expect(done.players.bot.discard).toContain(stadium);
    expect(confirm(asked, false).stadium).toBe(stadium);
  });

  it('is not asked without a Stadium', () => {
    expect(bench(game([pao]), pao).pendingConfirm).toBeNull();
  });

  it("the bot discards only a Stadium that isn't its own", () => {
    expect(chooseAction(bench(withStadium('bot'), pao), 'player')).toMatchObject({ yes: true });
    expect(chooseAction(bench(withStadium('player'), pao), 'player')).toMatchObject({ yes: false });
  });

  it('Area Zero discarded this way cuts the Bench, its player first', () => {
    const state = game([pao]);
    state.stadium = cardNamed('Area Zero Underdepths').id;
    state.stadiumOwner = 'bot';
    state.players.player.active!.card = { ...plain, tags: ['Tera'] };
    state.players.player.bench = Array.from({ length: 6 }, () => makeMon(plain));
    state.players.player.benchLimit = 8;
    const done = confirm(bench(state, pao), true);
    expect(done.pendingChoice).toMatchObject({ player: 'player', handler: 'benchTrim', min: 2 });
  });
});

describe('Heave-Ho Catcher (Hariyama)', () => {
  const hariyama = cardNamed('Hariyama', 'Wild Press');
  const makuhita = cardNamed('Makuhita');
  const evolve = () => {
    const state = game([hariyama.id]);
    state.players.player.bench = [makeMon(makuhita)];
    return act(state, { type: 'Evolve', player: 'player', cardId: hariyama.id, target: 0 });
  };

  it("brings one of the opponent's Benched Pokémon to the Active Spot", () => {
    const asked = confirm(evolve(), true);
    const wanted = asked.players.bot.bench[1].instanceId;
    expect(pick(asked, [1]).players.bot.active!.instanceId).toBe(wanted);
  });
});

describe('Rapid Vernier (Iron Leaves ex)', () => {
  const leaves = cardNamed('Iron Leaves ex', 'Prism Edge').id;

  it('switches in and moves any amount of Energy, one at a time', () => {
    const switched = confirm(bench(game([leaves]), leaves), true);
    expect(switched.players.player.active!.card.name).toBe('Iron Leaves ex');
    expect(switched.pendingChoice!.options).toHaveLength(3);
    let state = pick(switched, [0]);
    state = pick(state, [0]);
    const done = pick(state, []);
    expect(done.pendingChoice).toBeNull();
    expect(done.players.player.active!.energyCards).toHaveLength(2);
    expect(done.players.player.bench.flatMap((p) => p.energyCards)).toHaveLength(1);
  });

  it('may be declined, and the bot declines it', () => {
    const asked = bench(game([leaves]), leaves);
    expect(confirm(asked, false).players.player.active!.card.id).toBe(plain.id);
    expect(chooseAction(asked, 'player')).toMatchObject({ yes: false });
  });
});
