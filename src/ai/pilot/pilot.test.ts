import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState } from '../../engine/types';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { OPPONENT_DECKS, SETTLED_DECKS } from '../../opponents';
import { asLiveGame } from '../rollout';
import { gameDecks, optionsFor } from '../tune/gameReplay';
import { expand } from './expand';
import { deal } from './search';

function begin(seed: number): GameState {
  let state = createInitialState(seed, optionsFor(gameDecks('Dragapult (New)', 'Mega Lucario', 0)));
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
      const action = chooseAction(state, who);
      if (who === 'player') {
        const plain = { ...state, deckNames: { ...state.deckNames, player: 'Dragapult' } };
        if (JSON.stringify(chooseAction(plain, who)) !== JSON.stringify(action)) changed += 1;
      }
      const next = applyAction(state, action);
      expect(next, JSON.stringify(action)).not.toBe(state);
      state = next;
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('leaves the move to the plan when there is no time', () => {
    const state = begin(8000);
    const plain = { ...state, deckNames: { ...state.deckNames, player: 'Dragapult' } };
    const now = (s: GameState) => asLiveGame(0, () => chooseAction(s, actingPlayer(s)));
    expect(now(state)).toEqual(now(plain));
  });

  it('is on trial: the same cards as the old deck, and not in tournaments', () => {
    const cards = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
    for (const old of ['Alakazam Dudunsparce', 'Dragapult']) {
      expect(cards(`${old} (New)`)).toEqual(cards(old));
      expect(SETTLED_DECKS.some((d) => d.name === `${old} (New)`)).toBe(false);
    }
  });
});
