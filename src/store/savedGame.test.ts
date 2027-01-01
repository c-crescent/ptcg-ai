import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actingPlayer, chooseAction, chooseSetupAction } from '../ai/bot';
import { createInitialState } from '../engine/actions';
import { useHistoryStore } from '../history/historyStore';
import { SETTLED_DECKS } from '../opponents';
import { playerMatch } from '../tournament/bracket';
import { useTournamentStore } from '../tournament/tournamentStore';
import { buildTimeline } from '../ui/replaySession';
import { currentReplay, useGameStore } from './gameStore';
import { readSavedGame, rebuildGame } from './savedGame';

const [mine, theirs] = SETTLED_DECKS;
const game = () => useGameStore.getState();
const cup = () => useTournamentStore.getState();
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const KEY = 'ptcg.game.v1';

// Test files share the stores (vite.config.ts, isolate: false), so they are left as they were found.
const before = { game: game(), cup: cup(), history: useHistoryStore.getState() };
let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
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

/** The page as it is after a reload: nothing left but what is stored. */
function reload(): void {
  useGameStore.setState({
    ...before.game,
    animations: false,
    state: createInitialState(1),
    unfinished: { battle: readSavedGame('battle'), match: readSavedGame('match'), journey: readSavedGame('journey') },
  });
}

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
/** Plays until `done`, in a new game when one ends first: the games are random, and some are over in two turns. */
async function playGames(start: () => void, done: () => boolean): Promise<void> {
  for (let games = 0; games < 20; games += 1) {
    start();
    await play(() => over() || done());
    if (!over()) return;
  }
  expect.unreachable('20 games ended too early');
}
const position = () => JSON.stringify(game().state);

describe('the unfinished game', () => {
  it('can be rebuilt exactly after every action of a game, and is gone when the game is over', async () => {
    const seen = { setup: 0, choice: 0, promotion: 0, botTurn: 0 };
    const stop = useGameStore.subscribe(({ state }, previous) => {
      if (state === previous.state || state.phase === 'game-over') return;
      expect(JSON.stringify(rebuildGame(readSavedGame('battle')!))).toBe(JSON.stringify(state));
      if (state.phase === 'setup') seen.setup += 1;
      if (state.pendingSearch || state.pendingChoice) seen.choice += 1;
      if (state.phase === 'promotion') seen.promotion += 1;
      if (state.phase === 'main' && state.turn === 'bot') seen.botTurn += 1;
    });
    await playGames(
      () => game().startBattle(mine.cards, theirs.cards, theirs.name),
      () => !game().busy && Math.min(...Object.values(seen)) > 0,
    );
    stop();
    game().dispatch({ type: 'Concede', player: 'player' });
    expect(stored.has(KEY)).toBe(false);
    expect(game().unfinished.battle).toBeNull();
  }, 60_000);

  it('goes on after a reload, in the middle of the bot turn too, and is one game in the history', async () => {
    // (The page closes between two of the bot's actions: what was stored then is what the reload finds.)
    let left = '';
    let kept = '';
    const stop = useGameStore.subscribe(({ state }, previous) => {
      const midTurn = state.turn === 'bot' && previous.state.turn === 'bot' && state.phase === 'main';
      if (left || !midTurn || state === previous.state || state.turnNumber < 3) return;
      left = JSON.stringify(state);
      kept = stored.get(KEY)!;
    });
    await playGames(
      () => {
        left = '';
        game().startBattle(mine.cards, theirs.cards, theirs.name, undefined, undefined, 'My deck');
        game().setShowBotHand(true);
      },
      () => left !== '' && !game().busy,
    );
    stop();
    const id = currentReplay().id;
    stored.set(KEY, kept);
    reload();
    game().setShowBotHand(false);
    expect(position()).not.toBe(left);
    expect(game().resumeGame('battle')).toBe(true);
    expect(position()).toBe(left);
    await play(() => !game().busy); // the bot plays on
    expect(position()).not.toBe(left);
    game().dispatch({ type: 'Concede', player: 'player' });
    await settled();
    const games = useHistoryStore.getState().games.filter((g) => g.id === id);
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ deck: { name: 'My deck' }, peeked: true });
    expect(games[0].result).toBe('loss');
  }, 60_000);

  it('is not lost to a watched replay, and a new battle takes its place', async () => {
    game().startBattle(mine.cards, theirs.cards, theirs.name);
    const { seed, id } = currentReplay();
    await play(() => game().state.phase === 'main' && !game().busy);
    game().startReplay(buildTimeline({ seed: 5, options: {}, actions: [] }), 'player');
    game().exitReplay();
    expect(game().resumeGame('battle')).toBe(true);
    expect(game().state.seed).toBe(seed);
    game().playAgain();
    await settled();
    expect(game().unfinished.battle?.replay.seed).toBe(game().state.seed);
    expect(useHistoryStore.getState().games.find((g) => g.id === id)?.result).toBe('unfinished');
  });

  it('is refused when the rules now play it out differently', () => {
    game().startBattle(mine.cards, theirs.cards);
    const saved = readSavedGame('battle')!;
    expect(rebuildGame(saved)).not.toBeNull();
    expect(rebuildGame({ ...saved, position: 'other' })).toBeNull();
    const refused = { type: 'EndTurn', player: 'player' } as const; // still in the setup
    expect(rebuildGame({ ...saved, replay: { ...saved.replay, actions: [refused] } })).toBeNull();
    stored.set(KEY, '{"seed":1}');
    expect(readSavedGame('battle')).toBeNull();
  });

  it('is the one another tab started later, until this tab resumes or starts one', () => {
    game().startBattle(mine.cards, theirs.cards);
    const other = { ...readSavedGame('battle')!, openedAt: Date.now() + 60_000 };
    other.replay.seed = 99;
    stored.set(KEY, JSON.stringify(other));
    const { state, dispatch } = game();
    dispatch(chooseSetupAction(state, 'player')!);
    expect(readSavedGame('battle')?.replay.seed).toBe(99);
    dispatch({ type: 'Concede', player: 'player' });
    expect(readSavedGame('battle')?.replay.seed).toBe(99);
    game().startBattle(mine.cards, theirs.cards);
    expect(readSavedGame('battle')?.replay.seed).toBe(game().state.seed);
  });
});

describe('an unfinished tournament game', () => {
  it('still counts after a reload, whatever else was played, and only once', async () => {
    cup().start(mine, SETTLED_DECKS.slice(0, 9), 3);
    cup().playNext();
    const seed = game().state.seed;
    reload();
    game().startBattle(mine.cards, theirs.cards);
    game().dispatch({ type: 'Concede', player: 'bot' });
    expect(cup().finished).toBeNull();
    cup().resumeGame();
    expect(game().state.seed).toBe(seed);
    game().dispatch({ type: 'Concede', player: 'player' });
    expect(cup().finished?.won).toBe(false);
    const { match } = playerMatch(cup().tournament!)!;
    expect((match.wins![0] ?? 0) + match.wins![1]).toBe(1);
    expect(game().unfinished.match).toBeNull();
    await settled();
  });

  it('goes with its tournament', () => {
    cup().start(mine, SETTLED_DECKS.slice(0, 9));
    cup().playNext();
    expect(game().unfinished.match).not.toBeNull();
    cup().abandon();
    expect(game().unfinished.match).toBeNull();
    expect(game().battleDecks).toBeNull();
  });
});
