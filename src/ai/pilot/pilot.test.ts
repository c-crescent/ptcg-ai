import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState } from '../../engine/types';
import { actingPlayer, chooseAction, greedyAction, runBotSetup } from '../bot';
import { OPPONENT_DECKS } from '../../opponents';
import { setSwitches } from '../exp';
import { asLiveGame } from '../rollout';
import { gameDecks, optionsFor } from '../tune/gameReplay';
import { keepWhy, takeWhy } from '../why';
import { expand } from './expand';
import { loadPilot, TRAINED, withPilot } from './lead';
import { deal } from './search';

function begin(seed: number): GameState {
  let state = createInitialState(seed, optionsFor(gameDecks('Dragapult', 'Mega Lucario', 0)));
  state = applyAction(state, {
    type: 'ChooseFirst',
    player: state.setup!.coinWinner,
    first: 'player',
  });
  return runBotSetup(runBotSetup(state, 'player'), 'bot');
}

describe('the self-taught pilot', () => {
  it('lists each legal move once, with ending the turn', () => {
    const steps = expand(begin(3), 'player');
    const moves = steps.map(({ action }) => JSON.stringify(action));
    expect(new Set(moves).size).toBe(moves.length);
    expect(steps.some(({ action }) => action.type === 'EndTurn')).toBe(true);
  });

  it('deals only the cards it cannot see again', () => {
    const state = begin(3);
    const dealt = deal(state, 'player', 77);
    const cards = (s: GameState, p: 'player' | 'bot') =>
      [...s.players[p].hand, ...s.players[p].deck, ...s.players[p].prizes].sort();
    expect(dealt.players.player.hand).toEqual(state.players.player.hand);
    expect(dealt.players.bot.active).toEqual(state.players.bot.active);
    expect(dealt.players.bot.hand).toHaveLength(state.players.bot.hand.length);
    expect(dealt.players.bot.hand).not.toEqual(state.players.bot.hand);
    for (const p of ['player', 'bot'] as const) expect(cards(dealt, p)).toEqual(cards(state, p));
  });

  it('plays legal moves, and other ones than the plan', () => {
    let state = begin(8000);
    let changed = 0;
    while (state.phase !== 'game-over' && state.turnNumber <= 3) {
      const who = actingPlayer(state);
      const action = withPilot(() => chooseAction(state, who));
      if (JSON.stringify(chooseAction(state, who)) !== JSON.stringify(action)) changed += 1;
      const next = applyAction(state, action);
      expect(next, JSON.stringify(action)).not.toBe(state);
      state = next;
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('leaves the move to the plan when there is no time', () => {
    const state = begin(8000);
    const now = (s: GameState) => asLiveGame(0, () => chooseAction(s, actingPlayer(s)));
    const unknown = { ...state, deckNames: { ...state.deckNames, player: 'Dragapult (New)' } };
    expect(now(state)).toEqual(chooseAction(state, 'player'));
    // (A game saved while the deck was on trial plays on as the deck it became.)
    expect(now(unknown)).toEqual(now(state));
  });

  it('leaves out the reply look-ahead, which the plan alone keeps', () => {
    const before = setSwitches(['replyLookahead']);
    try {
      keepWhy(true);
      const asks = (choose: () => unknown) => {
        takeWhy();
        choose();
        return takeWhy() ?? '';
      };
      let state = begin(8000);
      // (Up to a move the look-ahead is asked about, and the pilot has nothing better for.)
      for (;;) {
        expect(state.phase).not.toBe('game-over');
        const who = actingPlayer(state);
        const plain = () => chooseAction(state, who);
        if (who === 'player' && asks(plain).includes('look-ahead')) {
          const why = asks(() => withPilot(plain));
          expect(why).not.toContain('look-ahead');
          if (!why.includes('pilot:')) break;
        }
        state = applyAction(state, greedyAction(state, who));
      }
    } finally {
      keepWhy(false);
      setSwitches(before);
    }
  });

  it('has a net for decks that exist, loaded from the start outside the browser', () => {
    for (const deck of ['Alakazam Dudunsparce', 'Dragapult']) {
      expect(OPPONENT_DECKS.some((d) => d.name === deck)).toBe(true);
      expect(loadPilot(deck)).toBeNull();
      expect(Object.keys(TRAINED)).toContain(deck);
    }
  });
});
