import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState } from '../engine/actions';
import { OPPONENT_DECKS } from '../opponents';
import { actingPlayer, chooseAction, runBotSearch, runBotSetup } from './bot';

const deck = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

describe('the KO planner and a Stadium that Knocks out your own Active', () => {
  // Seed 4003 reached a turn where the Typhlosion player held Gravity Mountain (-30 HP on Stage 2 Pokemon) while their
  // damaged Stage 2 Active stood: playing it Knocks that Active Out, which used to crash the planner.
  it('plays the game through without throwing', () => {
    const options = {
      playerDeck: deck("Ethan's Typhlosion"),
      botDeck: deck('Mega Lopunny'),
      deckNames: { player: "Ethan's Typhlosion", bot: 'Mega Lopunny' },
    };
    const none = () => {};
    let state = runBotSetup(createInitialState(4003, options), 'bot', none);
    for (let step = 0; step < 3000 && state.phase !== 'game-over'; step += 1) {
      const who = actingPlayer(state);
      if (state.phase === 'setup') {
        state = runBotSetup(runBotSetup(state, who, none), 'bot', none);
        continue;
      }
      const next = applyAction(state, chooseAction(state, who));
      if (next === state) break;
      state = runBotSearch(next, 'bot', none);
    }
    expect(state.phase).toBe('game-over');
  });
});
