import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, retreatUnavailableReason, type Action } from './actions';
import { ATTACK_EFFECTS, botChoicePicks } from './effects';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';
import { eachRow } from '../eachRow';

const water = basicEnergyOf('Water')!.id;
const fire = basicEnergyOf('Fire')!.id;
const grass = basicEnergyOf('Grass')!.id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
};
const ogerpon = cardNamed('Wellspring Mask Ogerpon ex', 'Torrential Pump');
const attackIndex = (name: string) => ogerpon.attacks!.findIndex((a) => a.name === name);

function game(energyCards = [water, fire, fire, fire], benchHp = [990, 990]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon(ogerpon, { energyCards }));
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', makeMon(plain));
  return withBench(
    state,
    'bot',
    benchHp.map((hp) => makeMon({ ...plain, hp })),
  );
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const use = (state: GameState, name: string) =>
  act(state, { type: 'Attack', player: 'player', attackIndex: attackIndex(name) });
const answer = (state: GameState, picks: number[]) =>
  act(state, { type: 'ResolveChoice', player: 'player', picks });
const refused = (state: GameState, picks: number[]) =>
  expect(applyAction(state, { type: 'ResolveChoice', player: 'player', picks })).toBe(state);

describe('Wellspring Mask Ogerpon ex', () => {
  it("Sob: the Defending Pokémon can't retreat on their next turn", () => {
    const done = use(game(), 'Sob');
    expect(done.players.bot.active!.damageCounters).toBe(2);
    expect(retreatUnavailableReason(done, 'bot', 0)).toContain("Can't retreat");
  });

  it('Torrential Pump: shuffle 3 chosen Energy, then 120 to a Benched Pokémon', () => {
    const asked = use(game(), 'Torrential Pump');
    expect(asked.players.bot.active!.damageCounters).toBe(10); // the damage comes first
    refused(asked, [0, 1]); // not enough
    refused(asked, [0, 1, 2, 3]); // more than needed
    const deck = asked.players.player.deck.length;
    const paid = answer(asked, [1, 2, 3]);
    expect(paid.players.player.active!.energyCards).toEqual([water]);
    expect(paid.players.player.deck).toHaveLength(deck + 3);
    const done = answer(paid, [1]);
    expect(done.players.bot.bench.map((p) => p.damageCounters)).toEqual([0, 12]);
    expect(done.turn).toBe('bot');
  });

  it('may be skipped', () => {
    const done = answer(use(game(), 'Torrential Pump'), []);
    expect(done.players.player.active!.energyCards).toHaveLength(4);
    expect(done.players.bot.bench.every((p) => p.damageCounters === 0)).toBe(true);
    expect(done.turn).toBe('bot');
  });

  it('with only 1 or 2 Energy attached, all of it is what pays', () =>
    eachRow([1, 2], (count) => {
      // No card built yet lets it attack with fewer than 3, so the effect is run by itself.
      const state = game([water, fire].slice(0, count));
      const attacker = state.players.player.active!;
      ATTACK_EFFECTS['Wellspring Mask Ogerpon ex|Torrential Pump'].after!({
        state,
        player: 'player',
        opponent: 'bot',
        attacker,
        defender: state.players.bot.active!,
        attack: ogerpon.attacks![attackIndex('Torrential Pump')],
      });
      const picks = Array.from({ length: count }, (_, index) => index);
      // With one card the "choice" is still optional, so it waits either way.
      expect(state.pendingChoice).toMatchObject({ min: 0, energyCost: count });
      expect(answer(state, picks).players.player.active!.energyCards).toEqual([]);
    }));

  it('with no Energy attached, nothing is asked', () => {
    const state = game([]);
    ATTACK_EFFECTS['Wellspring Mask Ogerpon ex|Torrential Pump'].after!({
      state,
      player: 'player',
      opponent: 'bot',
      attacker: state.players.player.active!,
      defender: state.players.bot.active!,
      attack: ogerpon.attacks![attackIndex('Torrential Pump')],
    });
    expect(state.pendingChoice).toBeNull();
  });

  it('a Grass Energy doubled by Wild Growth counts as two', () => {
    const state = game([water, grass, grass]);
    state.players.player.bench = [makeMon(cardNamed('Meganium'))];
    const asked = use(state, 'Torrential Pump');
    const paid = answer(asked, [0, 1]); // Water 1 + Grass 2
    expect(paid.players.player.active!.energyCards).toEqual([grass]);
  });

  it('a prevented Bench target takes nothing, and a Knock Out takes a Prize', () => {
    const state = game(undefined, [100]);
    const done = answer(use(state, 'Torrential Pump'), [0, 1, 2]);
    expect(done.players.bot.bench).toHaveLength(0);
    expect(done.players.player.prizes).toHaveLength(5);
  });

  it('the bot pays only for a Knock Out, and picks that Pokémon', () => {
    const nothing = use(game(), 'Torrential Pump');
    expect(botChoicePicks(nothing, nothing.pendingChoice!)).toEqual([]);
    const asked = use(game(undefined, [990, 100]), 'Torrential Pump');
    const paid = answer(asked, botChoicePicks(asked, asked.pendingChoice!));
    expect(botChoicePicks(paid, paid.pendingChoice!)).toEqual([1]);
  });
});
