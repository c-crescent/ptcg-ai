import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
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
import { bestLine } from './koPlan';

const FIRE = basicEnergyOf('Fire')!.id;

describe('the KO planner and a Stadium that Knocks out your own Active', () => {
  // Gravity Mountain takes 30 HP off every Stage 2 Pokemon. The planner tries each Stadium in hand before a retreat, and
  // used to crash when the Stadium Knocked its own Active Out.
  it('plans the turn without throwing', () => {
    const typhlosion = (damageCounters: number) =>
      makeMon(cardNamed("Ethan's Typhlosion"), { energyCards: [FIRE, FIRE, FIRE], damageCounters });
    const mountain = cardNamed('Gravity Mountain').id;
    let state = advanceTo(mainState('player'), 4);
    state = withActive(state, 'bot', typhlosion(15));
    state = withBench(state, 'bot', [typhlosion(0)]);
    state = withHand(state, 'bot', [mountain]);
    state = withActive(state, 'player', makeMon(cardNamed('Mega Lopunny ex')));
    state = withBench(state, 'player', [makeMon(cardNamed('Dunsparce'))]);
    // The position is the one meant: playing the Stadium Knocks Out the bot's own Active.
    const placed = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: mountain });
    expect(placed.phase).toBe('promotion');
    expect(() => bestLine(state, 'bot')).not.toThrow();
  });
});
