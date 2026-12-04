import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState, type Action } from '../engine/actions';
import type { GameState } from '../engine/types';
import { actingPlayer, chooseAction, runBotSearch, runBotSetup } from '../ai/bot';
import { OPPONENT_DECKS } from '../opponents';
import { useGameStore } from '../store/gameStore';
import { exportLogText } from './historyLog';
import { buildTimeline, flipState, parseReplay, stepLines, turnJump } from './replaySession';

const deck = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** A short bot-vs-bot game recorded the way the store records one. */
function recordGame() {
  const options = {
    playerDeck: deck('Mega Lucario'),
    botDeck: deck('Alakazam Dudunsparce'),
    deckNames: { bot: 'Alakazam Dudunsparce' },
  };
  const actions: Action[] = [];
  const record = (action: Action) => actions.push(action);
  let state: GameState = runBotSetup(createInitialState(77, options), 'bot', record);
  for (let step = 0; step < 400 && state.turnNumber < 6; step += 1) {
    const who = actingPlayer(state);
    if (state.phase === 'setup') {
      state = runBotSetup(runBotSetup(state, who, record), 'bot', record);
      continue;
    }
    const action = chooseAction(state, who);
    const next = applyAction(state, action);
    if (next === state) break;
    record(action);
    state = runBotSearch(next, 'bot', record);
  }
  const text = exportLogText(state.log, { seed: 77, replay: { seed: 77, options, actions } });
  return { text, state };
}

describe('replay sessions', () => {
  const { text, state } = recordGame();
  const timeline = buildTimeline(parseReplay(text));

  it('rebuilds the game and keeps a position per action', () => {
    expect(timeline.divergedAt).toBeNull();
    expect(timeline.states.length).toBe(timeline.data.actions.length + 1);
    expect(timeline.states[timeline.states.length - 1].log).toEqual(state.log);
    const lines = timeline.states.flatMap((_, k) => stepLines(timeline, k));
    expect(lines).toEqual(state.log.slice(timeline.states[0].log.length));
  });

  it('jumps from turn to turn', () => {
    const last = timeline.states.length - 1;
    const second = turnJump(timeline, 0, 1);
    expect(timeline.turnAt[second]).toBe(1);
    expect(timeline.turnAt[second - 1]).toBe(0);
    const next = turnJump(timeline, second, 1);
    expect(timeline.turnAt[next]).toBe(2);
    // back from mid-turn goes to this turn's start, then to the previous turn's
    expect(turnJump(timeline, next + 1, -1)).toBe(next);
    expect(turnJump(timeline, next, -1)).toBe(second);
    expect(turnJump(timeline, 0, -1)).toBe(0);
    expect(turnJump(timeline, last, 1)).toBe(last);
  });

  it('reads the recording from plain JSON too, and refuses other text', () => {
    expect(parseReplay(JSON.stringify(timeline.data)).seed).toBe(77);
    expect(() => parseReplay('PTCG game log\nno replay here')).toThrow(/Replay:/);
    expect(() => parseReplay('')).toThrow();
    expect(() => parseReplay('Replay: {nope')).toThrow(/JSON/);
    expect(() => parseReplay('Replay: {"seed":1}')).toThrow(/incomplete/);
  });

  it('stops where the engine rejects an action', () => {
    const broken = { ...timeline.data, actions: [...timeline.data.actions.slice(0, 5), { type: 'EndTurn', player: 'bot' } as Action] };
    const cut = buildTimeline(broken);
    expect(cut.divergedAt).toBe(5);
    expect(cut.states.length).toBe(6);
  });

  it('flips to the other side and back', () => {
    const mid = timeline.states[Math.floor(timeline.states.length / 2)];
    const flipped = flipState(mid);
    expect(flipped.players.player.hand).toEqual(mid.players.bot.hand);
    expect(flipped.players.player.id).toBe('player');
    expect(flipped.players.bot.active?.instanceId).toBe(mid.players.player.active?.instanceId);
    expect(flipped.turn).toBe(mid.turn === 'player' ? 'bot' : 'player');
    expect(flipState(flipped)).toEqual(mid);
    const turnLine = mid.log.find((l) => /^player's turn\.$/.test(l));
    if (turnLine) expect(flipped.log).toContain("bot's turn.");
  });

  it('is read-only on the board', () => {
    const store = useGameStore.getState();
    store.startReplay(timeline, 'bot');
    store.setReplayStep(10);
    const before = useGameStore.getState().state;
    expect(before).toEqual(flipState(timeline.states[10]));
    useGameStore.getState().dispatch({ type: 'EndTurn', player: 'player' });
    expect(useGameStore.getState().state).toBe(before);
    expect(useGameStore.getState().replaySession?.step).toBe(10);
    useGameStore.getState().setView('play');
    expect(useGameStore.getState().replaySession).toBeNull();
  });
});
