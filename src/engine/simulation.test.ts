import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState } from './actions';
import { chooseAction, chooseSetupAction, actingPlayer } from '../ai/bot';

describe('full game simulation', () => {
  it('plays a deterministic game to completion without errors', () => {
    let state = createInitialState(12345);
    let steps = 0;

    // Both sides are bot-driven here, so run the setup for each until the game begins.
    while (state.phase === 'setup' && steps < 200) {
      const action = chooseSetupAction(state, 'player') ?? chooseSetupAction(state, 'bot');
      expect(action).not.toBeNull();
      state = applyAction(state, action!);
      steps += 1;
    }
    expect(state.phase).toBe('main');
    steps = 0;

    while (state.phase !== 'game-over' && steps < 5000) {
      const action = chooseAction(state, actingPlayer(state));
      const next = applyAction(state, action);
      expect(next).not.toBe(state);
      state = next;
      steps += 1;
    }

    expect(state.phase).toBe('game-over');
    expect(state.winner).not.toBeNull();
    expect(steps).toBeLessThan(5000);
  });
});
