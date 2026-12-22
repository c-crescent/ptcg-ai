import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAction, createInitialState } from '../engine/actions';
import { runBotSetup } from '../ai/bot';
import { OPPONENT_DECKS } from '../opponents';
import { champion, createTournament, playerMatch, recordResult } from '../tournament/bracket';
import { useTournamentStore } from '../tournament/tournamentStore';
import { buildTimeline } from '../ui/replaySession';
import { playBotAction, useGameStore } from './gameStore';

const KEY = 'ptcg.savedDecks.v1';
const [mine, theirs] = OPPONENT_DECKS;
const POOL = OPPONENT_DECKS.slice(0, 9);

let stored: Map<string, string>;
let full = false;
const names = () => (JSON.parse(stored.get(KEY) ?? '[]') as { name: string }[]).map((d) => d.name);
const game = () => useGameStore.getState();
const cup = () => useTournamentStore.getState();

beforeEach(() => {
  stored = new Map();
  full = false;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error('QuotaExceededError');
      stored.set(key, value);
    },
    removeItem: (key: string) => stored.delete(key),
  });
});

// Test files share the stores (vite.config.ts, isolate: false), so they are left as they were found.
const before = { game: useGameStore.getState(), cup: useTournamentStore.getState() };
afterEach(() => {
  useTournamentStore.setState(before.cup, true);
  useGameStore.setState(before.game, true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('saved decks', () => {
  it('keeps a deck another tab saved, when saving and when deleting', () => {
    game().createDeck('A', mine.cards);
    const other = { id: 'other-tab', name: 'Other tab', cards: theirs.cards };
    stored.set(KEY, JSON.stringify([...JSON.parse(stored.get(KEY)!), other]));
    const b = game().createDeck('B', mine.cards)!;
    expect(names()).toEqual(['A', 'Other tab', 'B']);
    stored.set(KEY, JSON.stringify([...JSON.parse(stored.get(KEY)!), { ...other, id: 'x', name: 'X' }]));
    game().deleteDeck(b);
    expect(names()).toEqual(['A', 'Other tab', 'X']);
    expect(game().savedDecks.map((d) => d.name)).toEqual(names());
  });

  it('says when a deck could not be stored, keeps it for the session and stores it with the next save', () => {
    game().newDeck();
    game().importDeckCards(mine.cards);
    full = true;
    game().saveDeck();
    expect(game().decksNotSaved).toBe(true);
    expect(game().savedDecks).toHaveLength(1);
    expect(game().deckBaseline.cards).toEqual([]); // still counts as changed, so Save works again
    full = false;
    game().createDeck('Next', theirs.cards);
    expect(game().decksNotSaved).toBe(false);
    expect(names()).toEqual(['New Deck', 'Next']);
  });
});

describe("the bot's turn", () => {
  it('ends when the engine refuses its action, instead of asking for the same action for ever', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    let state = createInitialState(1, { playerDeck: mine.cards, botDeck: theirs.cards });
    state = applyAction(state, { type: 'ChooseFirst', player: state.setup!.coinWinner, first: 'bot' });
    state = runBotSetup(runBotSetup(state, 'player'), 'bot');
    const illegal = { type: 'Attack', player: 'bot', attackIndex: 0 } as const; // the first turn has no attack
    expect(applyAction(state, illegal)).toBe(state);
    expect(playBotAction(state, illegal)?.turn).toBe('player');
    // During the setup it can't end its turn either; a finished game takes no action at all.
    const setup = createInitialState(1);
    const conceded = playBotAction(setup, illegal)!;
    expect(conceded.winner).toBe('player');
    expect(playBotAction(conceded, illegal)).toBeNull();
    errors.mockRestore();
  });
});

describe('tournament', () => {
  it('does not take the end of a watched replay for the result of the open match', () => {
    cup().start(mine, POOL);
    cup().playNext();
    const options = { playerDeck: mine.cards, botDeck: theirs.cards };
    const concede = { type: 'Concede', player: 'bot' } as const;
    expect(applyAction(createInitialState(1, options), concede).winner).toBe('player');
    game().startReplay(buildTimeline({ seed: 1, options, actions: [concede] }), 'player');
    game().setReplayStep(1);
    expect(game().state.winner).toBe('player');
    game().exitReplay();
    expect(cup().finished).toBeNull();
    expect(playerMatch(cup().tournament!)).not.toBeNull();
  });

  it('plays the other matches when the page was closed before they were', () => {
    vi.useFakeTimers();
    // The player has won, and one of the other three matches is still open.
    let t = createTournament(mine, POOL, 5);
    const own = playerMatch(t)!.index;
    const me = t.entrants.find((e) => e.isPlayer)!.id;
    const open = own === 3 ? 2 : 3;
    t.rounds[0].forEach((m, i) => {
      if (i !== open) t = recordResult(t, 0, i, i === own ? me : m.a);
    });
    expect(playerMatch(t)).toBeNull();
    useTournamentStore.setState({ tournament: t });
    cup().resume();
    expect(cup().simulating).toBe(true);
    vi.runAllTimers();
    expect(cup().simulating).toBe(false);
    expect(playerMatch(cup().tournament!)?.round).toBe(1);
    expect(champion(cup().tournament!)).toBeNull();
    // Nothing is owed now: the player's own match is next.
    cup().resume();
    expect(cup().simulating).toBe(false);
  }, 20_000);
});
