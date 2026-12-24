import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actingPlayer, chooseAction, chooseSetupAction } from '../ai/bot';
import { applyAction, createInitialState } from '../engine/actions';
import { OPPONENT_DECKS } from '../opponents';
import { useGameStore } from '../store/gameStore';
import { useTournamentStore } from '../tournament/tournamentStore';
import { buildTimeline } from '../ui/replaySession';
import { endReason, historyFile, listKey, rates, ratesBy, readHistoryFile, type GameSummary } from './gameRecord';
import { useHistoryStore } from './historyStore';

const [mine, theirs] = OPPONENT_DECKS;
const game = () => useGameStore.getState();
const history = () => useHistoryStore.getState();
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

// Test files share the stores (vite.config.ts, isolate: false), so they are left as they were found.
const before = { game: game(), cup: useTournamentStore.getState(), history: history() };
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.spyOn(console, 'error').mockImplementation(() => {}); // (no worker in Node: the bot says so at every action)
  game().setAnimations(false);
});
afterEach(async () => {
  useTournamentStore.setState(before.cup, true);
  useGameStore.setState(before.game, true);
  await settled();
  useHistoryStore.setState(before.history, true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Plays the game on the board, the player's side with the bot's choices, until `done`. */
async function play(done: () => boolean): Promise<void> {
  for (let i = 0; i < 5000 && !done(); i += 1) {
    const { state, busy, dispatch } = game();
    if (state.phase === 'setup') dispatch(chooseSetupAction(state, 'player')!);
    else if (!busy && actingPlayer(state) === 'player') dispatch(chooseAction(state, 'player'));
    await settled();
  }
  expect(done()).toBe(true);
}
const over = () => game().state.phase === 'game-over' && !game().state.tie;

// (Node has no IndexedDB, so these also check that the history works when the browser stores nothing.)
describe('match history', () => {
  it('keeps a finished game with a recording that plays back to the same end, once', async () => {
    game().startBattle(mine.cards, theirs.cards, theirs.name, undefined, undefined, 'My deck');
    await play(over);
    const end = game().state;
    game().setShowBotHand(true); // after the end: not a game played with the hand shown
    await settled();
    const [saved, ...rest] = history().games.filter((g) => g.result !== 'tie');
    expect(rest).toEqual([]);
    expect(saved).toMatchObject({
      result: end.winner === 'player' ? 'win' : 'loss',
      turns: end.turnNumber,
      wentFirst: end.firstPlayer === 'player',
      deck: { name: 'My deck', list: listKey(mine.cards) },
      opponent: { name: theirs.name },
      peeked: false,
    });
    expect(saved.reason).not.toBeNull();
    expect(history().notStored).toBe(true);
    const timeline = buildTimeline((await history().replayOf(saved.id))!);
    expect(timeline.divergedAt).toBeNull();
    expect(timeline.states[timeline.states.length - 1].log).toEqual(end.log);

    // Export, then import into an empty history, twice.
    const file = historyFile(await history().records());
    for (const { id } of [...history().games]) await history().remove(id);
    expect(history().games).toEqual([]);
    const { games, skipped } = readHistoryFile(file);
    expect(skipped).toBe(0);
    expect(await history().add(games)).toBe(games.length);
    expect(await history().add(games)).toBe(0);
    expect(history().games.map((g) => g.id)).toContain(saved.id);
  }, 60_000);

  it('keeps a game given up as unfinished, with its tournament match, and drops one still in setup', async () => {
    useTournamentStore.getState().start(mine, OPPONENT_DECKS.slice(0, 9), 3);
    useTournamentStore.getState().playNext();
    game().setShowBotHand(true);
    await play(() => game().state.phase !== 'setup' && !game().busy);
    game().startBattle(mine.cards, theirs.cards, theirs.name, mine.name);
    game().startBattle(mine.cards, theirs.cards, theirs.name, mine.name);
    await settled();
    expect(history().games).toEqual([]); // the tournament game can still be resumed
    game().discardGame('match');
    await settled();
    expect(history().games).toHaveLength(1);
    expect(history().games[0]).toMatchObject({
      result: 'unfinished',
      reason: null,
      peeked: true,
      tournament: { round: 0, bestOf: 3 },
    });
  }, 60_000);

  it('knows why a game ended', () => {
    const options = { playerDeck: mine.cards, botDeck: theirs.cards };
    const concede = { type: 'Concede', player: 'bot' } as const;
    const conceded = applyAction(createInitialState(1, options), concede);
    const replay = { seed: 1, options, actions: [] };
    expect(endReason(conceded, { ...replay, actions: [concede] })).toBe('conceded');
    const pokemon = { instanceId: 'x' } as never;
    const ended = (prizes: number, active: boolean, deck: string[] = []) => {
      const state = structuredClone(conceded);
      state.players.player.prizes = Array(prizes).fill(mine.cards[0]);
      state.players.bot.prizes = Array(6).fill(mine.cards[0]);
      state.players.bot.active = active ? pokemon : null;
      state.players.bot.deck = deck;
      return endReason(state, replay);
    };
    expect([ended(0, true), ended(2, false), ended(2, true), ended(1, true, mine.cards)]).toEqual([
      'prizes',
      'no-pokemon',
      'deck-out',
      'effect',
    ]);
  });

  it('counts wins by matchup and by turn order, without ties and unfinished games', () => {
    const row = (opponent: string, result: GameSummary['result'], wentFirst: boolean) =>
      ({ result, wentFirst, deck: { name: 'A', list: '1' }, opponent: { name: opponent, list: '2' } }) as GameSummary;
    const games = [
      row('X', 'win', true),
      row('Y', 'win', true),
      row('Y', 'loss', false),
      row('Y', 'loss', true),
      row('Y', 'tie', true),
      row('Z', 'unfinished', false),
    ];
    expect(rates(games)).toEqual({
      all: { wins: 2, losses: 2 },
      first: { wins: 2, losses: 1 },
      second: { wins: 0, losses: 1 },
    });
    expect(ratesBy(games, 'opponent').map((r) => [r.name, r.rates.all])).toEqual([
      ['Y', { wins: 1, losses: 2 }],
      ['X', { wins: 1, losses: 0 }],
    ]);
    expect(listKey(['a', 'b'])).toBe(listKey(['b', 'a']));
    expect(listKey(['a', 'b'])).not.toBe(listKey(['a', 'c']));
  });

  it('refuses other files and skips damaged games', () => {
    expect(() => readHistoryFile('PTCG game log')).toThrow('not a history file');
    expect(() => readHistoryFile('null')).toThrow('not a history file');
    expect(readHistoryFile('{"format":"ptcg-history","games":[null,{"id":"x"}]}')).toEqual({ games: [], skipped: 2 });
  });
});
