import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  apply,
  basicEnergyOf,
  isBasicPokemon,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';

const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;
const grass = basicEnergyOf('Grass')!.id;
const darkness = basicEnergyOf('Darkness')!.id;

/** A card whose retreat cost we control. */
const withRetreat = (cost: number): CardDef => ({
  ...CARD_LIST.find((card) => isBasicPokemon(card) && (card.attacks?.length ?? 0) > 0)!,
  retreat: cost,
});
const benchCard = CARD_LIST.find((card) => isBasicPokemon(card))!;

/** The player's turn 3 with an Active that has `energy` attached and a retreat cost of `cost`. */
function scenario(cost: number, energy: string[], benchSize = 2): GameState {
  let state = advanceTo(mainState('player'), 3);
  state = withActive(state, 'player', makeMon(withRetreat(cost), { energyCards: energy }));
  return withBench(
    state,
    'player',
    Array.from({ length: benchSize }, () => makeMon(benchCard)),
  );
}

const retreat = (state: GameState, benchIndex: number, discardEnergy?: number[]) =>
  apply(state, { type: 'Retreat', player: 'player', benchIndex, discardEnergy });

describe('retreating with a chosen Energy payment', () => {
  it('discards exactly the Energy cards the player picked and keeps the rest', () => {
    const state = scenario(2, [fire, water, grass, darkness]);
    const after = retreat(state, 1, [1, 3]); // pay with Water and Darkness
    expect(after.players.player.discard).toEqual(expect.arrayContaining([water, darkness]));
    expect(after.players.player.discard.filter((id) => id === fire || id === grass)).toHaveLength(
      0,
    );
    // The old Active went to the Bench keeping Fire and Grass, in their original order.
    const benched = after.players.player.bench[after.players.player.bench.length - 1];
    expect(benched.energyCards).toEqual([fire, grass]);
    expect(after.turnFlags.retreated).toBe(true);
  });

  it('switches in the Benched Pokemon that was chosen', () => {
    let state = scenario(1, [fire, water]);
    state = withBench(state, 'player', [
      makeMon(benchCard),
      makeMon(CARD_LIST.find((card) => isBasicPokemon(card) && card.id !== benchCard.id)!),
    ]);
    const chosen = state.players.player.bench[1].instanceId;
    const after = retreat(state, 1, [0]);
    expect(after.players.player.active!.instanceId).toBe(chosen);
    expect(after.players.player.bench).toHaveLength(2);
  });

  it('without a choice, pays with the first Energy attached (what the bot does)', () => {
    const after = retreat(scenario(2, [fire, water, grass]), 0);
    expect(after.players.player.discard).toEqual(expect.arrayContaining([fire, water]));
    expect(after.players.player.bench[after.players.player.bench.length - 1].energyCards).toEqual([
      grass,
    ]);
  });

  it('is free when the retreat cost is 0 (and needs no Energy choice)', () => {
    const state = scenario(0, [fire]);
    const after = retreat(state, 0, []);
    expect(after).not.toBe(state);
    expect(after.players.player.discard).not.toContain(fire);
    expect(after.players.player.bench[after.players.player.bench.length - 1].energyCards).toEqual([
      fire,
    ]);
  });

  it('rejects a payment of the wrong size, duplicates, or Energy that is not there', () => {
    const state = scenario(2, [fire, water, grass]);
    expect(retreat(state, 0, [0])).toBe(state); // too few
    expect(retreat(state, 0, [0, 1, 2])).toBe(state); // too many
    expect(retreat(state, 0, [1, 1])).toBe(state); // the same card twice
    expect(retreat(state, 0, [0, 3])).toBe(state); // out of range
    expect(retreat(state, 0, [-1, 0])).toBe(state);
    expect(retreat(state, 0, [0.5, 1])).toBe(state);
    const free = scenario(0, [fire]);
    expect(retreat(free, 0, [0])).toBe(free); // cost 0 means no Energy may be named
  });

  it('still obeys the other retreat rules', () => {
    // Not enough Energy for the cost.
    const poor = scenario(3, [fire, water]);
    expect(retreat(poor, 0, [0, 1])).toBe(poor);
    // Only once per turn.
    const once = retreat(scenario(1, [fire, water]), 0, [0]);
    expect(retreat(once, 0, [0])).toBe(once);
    // Asleep Pokemon cannot retreat.
    const asleep = withActive(
      scenario(1, [fire]),
      'player',
      makeMon(withRetreat(1), { energyCards: [fire], status: ['Asleep'] }),
    );
    expect(retreat(asleep, 0, [0])).toBe(asleep);
    // Nothing to switch with.
    const lonely = scenario(1, [fire], 0);
    expect(retreat(lonely, 0, [0])).toBe(lonely);
  });

  it('clears Special Conditions on the retreating Pokemon', () => {
    let state = scenario(1, [fire]);
    state = withActive(
      state,
      'player',
      makeMon(withRetreat(1), { energyCards: [fire], status: ['Poisoned', 'Confused'] }),
    );
    const after = retreat(state, 0, [0]);
    expect(after.players.player.bench[after.players.player.bench.length - 1].status).toEqual([]);
  });
});
