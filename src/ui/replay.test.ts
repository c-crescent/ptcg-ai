import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState, type Action } from '../engine/actions';
import type { GameState } from '../engine/types';
import { actingPlayer, chooseAction, runBotSearch, runBotSetup } from '../ai/bot';
import { OPPONENT_DECKS } from '../opponents';
import { exportLogText } from './historyLog';

const deck = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

describe('game replays (the exported Replay: line)', () => {
  it('plays back to the same game, action for action', () => {
    // A game recorded as the store records one: the setup, then every accepted action and the bot's answers.
    const options = {
      playerDeck: deck('Mega Lucario'),
      botDeck: deck('Alakazam Dudunsparce'),
      deckNames: { bot: 'Alakazam Dudunsparce' },
    };
    const actions: Action[] = [];
    const record = (action: Action) => actions.push(action);
    let state: GameState = runBotSetup(createInitialState(4242, options), 'bot', record);
    for (let step = 0; step < 1500 && state.phase !== 'game-over'; step += 1) {
      const who = actingPlayer(state);
      if (state.phase === 'setup' && who === 'player') {
        state = runBotSetup(state, 'player', record);
        continue;
      }
      const action = chooseAction(state, who);
      const next = applyAction(state, action);
      if (next === state) break;
      record(action);
      state = runBotSearch(next, 'bot', record);
    }
    expect(state.turnNumber).toBeGreaterThan(4);

    const text = exportLogText(state.log, { seed: 4242, replay: { seed: 4242, options, actions } });
    const line = text.split('\n').find((l) => l.startsWith('Replay: '))!;
    const replay = JSON.parse(line.slice('Replay: '.length)) as { actions: Action[] };

    let again = createInitialState(4242, options);
    for (const action of replay.actions) {
      const next = applyAction(again, action);
      expect(next).not.toBe(again);
      again = next;
    }
    expect(again.log).toEqual(state.log);
  });
});
