import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { botChoicePicks } from './effects';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
};
const ex: CardDef = { ...plain, tags: ['ex'] };

/** The player's turn 4: `name` uses `attackName` against an Active and this Bench. */
function use(
  name: string,
  attackName: string,
  { bench = [makeMon(plain), makeMon(plain)], defender = makeMon(plain) } = {},
) {
  const card = cardNamed(name, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  const energyCards = energyFor(card.attacks![index].cost);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon(card, { energyCards }));
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', defender);
  state = withBench(state, 'bot', bench);
  const done = applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
  expect(done).not.toBe(state);
  return { done, energyCards };
}
const answer = (state: GameState, picks: number[]) => {
  const next = applyAction(state, {
    type: 'ResolveChoice',
    player: state.pendingChoice!.player,
    picks,
  } as Action);
  expect(next).not.toBe(state);
  return next;
};
const damage = (state: GameState) =>
  [state.players.bot.active!, ...state.players.bot.bench].map((p) => p.damageCounters * 10);

describe('Linear Attack (Cacturne)', () => {
  it("does 30 to any one of the opponent's Pokémon, with Weakness only on the Active", () => {
    const grassWeak = () => makeMon({ ...plain, weakness: 'Grass' });
    const options = { defender: grassWeak(), bench: [grassWeak()] };
    const { done } = use('Cacturne', 'Linear Attack', options);
    expect(damage(answer(done, [0]))).toEqual([60, 0]);
    expect(damage(answer(done, [1]))).toEqual([0, 30]);
  });
});

describe('Trifrost (Kyurem)', () => {
  it('discards all Energy and does 110 to 3 chosen Pokémon', () => {
    const { done, energyCards } = use('Kyurem', 'Trifrost', {
      bench: [makeMon(plain), makeMon(plain), makeMon(plain)],
    });
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(done.players.player.discard).toEqual(expect.arrayContaining(energyCards));
    expect(done.pendingChoice).toMatchObject({ min: 3, max: 3 });
    const after = answer(done, [0, 2, 3]);
    expect(damage(after)).toEqual([110, 0, 110, 110]);
    expect(after.turn).toBe('bot');
  });

  it('hits everything when there are fewer than 3, without asking', () => {
    const { done } = use('Kyurem', 'Trifrost', { bench: [makeMon(plain)] });
    expect(done.pendingChoice).toBeNull();
    expect(damage(done)).toEqual([110, 110]);
    expect(done.turn).toBe('bot');
  });

  it('takes every Prize for Pokémon Knocked Out together', () => {
    const weak = () => makeMon({ ...plain, hp: 100 });
    const { done } = use('Kyurem', 'Trifrost', { bench: [weak(), weak(), makeMon(plain)] });
    const after = answer(done, [1, 2, 3]);
    expect(after.players.bot.bench).toHaveLength(1);
    expect(after.players.player.prizes).toHaveLength(4);
  });

  it('Handheld Fan finds no Energy left to move', () => {
    const defender = makeMon(plain, { tools: [cardNamed('Handheld Fan').id] });
    const { done } = use('Kyurem', 'Trifrost', { defender, bench: [makeMon(plain)] });
    expect(done.pendingChoice).toBeNull();
    expect(done.turn).toBe('bot');
  });

  it('the bot picks the weakest', () => {
    const hurt = (counters: number) => makeMon(plain, { damageCounters: counters });
    const bench: PokemonInPlay[] = [hurt(10), hurt(50), hurt(30), hurt(70)];
    const { done } = use('Kyurem', 'Trifrost', { bench });
    expect(botChoicePicks(done, done.pendingChoice!).sort()).toEqual([2, 3, 4]);
  });
});

describe('Thunder Raid (Zeraora)', () => {
  it('discards all Energy and does 210 to a Benched Pokémon ex', () => {
    const { done } = use('Zeraora', 'Thunder Raid', {
      bench: [makeMon(plain), makeMon(ex), makeMon(ex)],
      defender: makeMon(ex),
    });
    expect(done.pendingChoice!.options).toHaveLength(2);
    expect(damage(answer(done, [1]))).toEqual([0, 0, 0, 210]);
  });

  it('still discards the Energy with no Benched Pokémon ex', () => {
    const { done } = use('Zeraora', 'Thunder Raid');
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(done.pendingChoice).toBeNull();
    expect(done.turn).toBe('bot');
  });
});

describe('what the board is told was hit', () => {
  it('records attack damage on the receiver, even one that is Knocked Out at once', () => {
    const frail = makeMon({ ...ex, hp: 10 }); // Thunder Raid reaches Pokémon ex only
    const { done } = use('Zeraora', 'Thunder Raid', { defender: makeMon(plain), bench: [frail] });
    // Only one Benched Pokémon, so it is hit without asking.
    expect(done.players.bot.bench).toHaveLength(0);
    expect(done.attackHits).toEqual([{ instanceId: frail.instanceId, damage: 210 }]);
  });

  it('records the full damage dealt to a Knocked Out Active', () => {
    const frail = makeMon({ ...plain, hp: 10 });
    const { done } = use('Mega Excadrill ex', 'Undermine', { defender: frail });
    expect(done.attackHits).toEqual([{ instanceId: frail.instanceId, damage: 90 }]);
  });
});
