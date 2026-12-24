import { create } from 'zustand';
import BotWorker from '../ai/bot.worker?worker';
import type { OwedGameRequest } from '../ai/bot.worker';
import { currentReplay, useGameStore, type MatchRef } from '../store/gameStore';
import {
  bestOfIn, champion, clockFor, createSwiss, createTournament, drop, firstChooser, owedGame, playerMatch, recordGame, recordOwed,
  recordResult, roundName, simulateGame,
  type BestOf, type OwedGame, type PoolDeck, type Tournament,
} from './bracket';
import { resetClock, useMatchClock } from './clock';

const KEY = 'ptcg.tournament.v1';

function load(): Tournament | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Tournament) : null;
  } catch {
    return null;
  }
}

function save(t: Tournament | null) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the bracket just lasts for this session
  }
}

/** The game the player's next match waits for. */
function nextGame(t: Tournament | null): MatchRef | null {
  const next = t && playerMatch(t);
  if (!t || !next) return null;
  const [a, b] = next.match.wins ?? [0, 0];
  return {
    tournament: t.seed,
    round: next.round,
    index: next.index,
    game: a + b,
    bestOf: bestOfIn(t, next.round),
    stage: roundName(t, next.round),
    clock: clockFor(t, next.round, next.match),
  };
}

/** Whether a battle is that game: any other one (an ordinary battle, a game already counted) is not. */
export function isNextGame(t: Tournament | null, match: MatchRef | undefined): boolean {
  const next = nextGame(t);
  return (
    next !== null &&
    match !== undefined &&
    (['tournament', 'round', 'index', 'game'] as const).every((key) => next[key] === match[key])
  );
}

interface TournamentStore {
  tournament: Tournament | null;
  /** The match the board just finished: shown by the game-end banner. */
  finished: { round: number; index: number; won: boolean } | null;
  /** Other matches of the round are being played. */
  simulating: boolean;
  /** The 8-deck knockout. */
  start: (player: PoolDeck, pool: PoolDeck[], bestOf?: BestOf) => void;
  startSwiss: (player: PoolDeck, pool: PoolDeck[], options: { players: number; bestOf: BestOf; clock: boolean }) => void;
  /** Plays the player's next match on the board. */
  playNext: () => void;
  /** Puts the match's unfinished game back on the board. */
  resumeGame: () => void;
  /** Gives the match's unfinished game up as a loss: a Swiss event has no second try at a game. */
  forfeitGame: () => void;
  /** Leaves a Swiss event, which is then played to its end. */
  drop: () => void;
  /** Plays the other matches that are owed (the page may have been closed on them). */
  resume: () => void;
  abandon: () => void;
  clearFinished: () => void;
}

export const useTournamentStore = create<TournamentStore>((set, get) => ({
  tournament: load(),
  finished: null,
  simulating: false,

  start: (player, pool, bestOf = 1) => begin(createTournament(player, pool, newSeed(), bestOf)),

  startSwiss: (player, pool, options) => begin(createSwiss(player, pool, newSeed(), options)),

  playNext: () => {
    const t = get().tournament;
    const next = t && playerMatch(t);
    if (!t || !next) return;
    const me = t.entrants.find((e) => e.isPlayer)!;
    const opp = t.entrants[next.match.a === me.id ? next.match.b : next.match.a];
    resetClock();
    // In a match's later games the loser of the last one chooses who goes first, in place of the coin flip.
    useGameStore.getState().startBattle(me.cards, opp.cards, opp.name, me.name, firstChooser(next.match, me.id), undefined, nextGame(t)!);
    set({ finished: null });
  },

  resumeGame: () => {
    const { unfinished, resumeGame } = useGameStore.getState();
    if (isNextGame(get().tournament, unfinished.match?.decks.match) && resumeGame('match')) set({ finished: null });
  },

  forfeitGame: () => {
    const game = useGameStore.getState();
    if (!isNextGame(get().tournament, game.unfinished.match?.decks.match)) return;
    // (Played to its end on the board, so the history and the event see an ordinary concession.)
    if (!game.resumeGame('match')) return game.discardGame('match');
    game.dispatch({ type: 'Concede', player: 'player' });
    game.setView('tournament');
    set({ finished: null });
  },

  drop: () => {
    const t = get().tournament;
    if (!t?.swiss) return;
    commit(t.seed, drop);
    useGameStore.getState().discardGame('match');
    set({ finished: null });
    playOthers();
  },

  resume: () => playOthers(),

  abandon: () => {
    stopOthers();
    save(null);
    useGameStore.getState().discardGame('match');
    set({ tournament: null, finished: null, simulating: false });
  },

  clearFinished: () => set({ finished: null }),
}));

const newSeed = (): number => (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;

function begin(t: Tournament) {
  stopOthers();
  save(t);
  useGameStore.getState().discardGame('match');
  useTournamentStore.setState({ tournament: t, finished: null, simulating: false });
  if (t.swiss) playOthers();
}

/**
 * Changes the tournament with this seed, if it is still the one being played. The change is made to the stored one, so a
 * result another tab has just saved is kept.
 */
function commit(seed: number, change: (t: Tournament) => Tournament): Tournament | null {
  const mine = useTournamentStore.getState().tournament;
  if (mine?.seed !== seed) return null;
  const stored = load();
  const next = change(stored?.seed === seed ? stored : mine);
  save(next);
  useTournamentStore.setState({ tournament: next });
  return next;
}

/** The other matches' own worker, kept from game to game. `blocked`: it can't be started, so they are played here. */
let worker: Worker | null = null;
let blocked = false;
/** The game being played, to notice that its answer is no longer wanted. */
let playing: OwedGame | null = null;

function stopOthers() {
  worker?.terminate();
  worker = null;
  playing = null;
}

/** Whether the player is in the middle of a game: one played here would freeze the page. */
function onBoard(): boolean {
  const { view, state, battleDecks } = useGameStore.getState();
  return view === 'board' && battleDecks !== null && state.phase !== 'game-over';
}

/**
 * Plays the games the other matches owe, one after another, in a worker, so the page doesn't freeze. Each result is saved
 * by itself: the player's own result can come in between, and a closed page loses at most the game being played.
 */
function playOthers() {
  const { tournament, simulating } = useTournamentStore.getState();
  if (playing) return;
  const owed = tournament && owedGame(tournament);
  if (!owed || (blocked && onBoard())) {
    if (!owed) stopOthers();
    if (simulating) useTournamentStore.setState({ simulating: false });
    return;
  }
  playing = owed;
  if (!simulating) useTournamentStore.setState({ simulating: true });
  const finish = (winner: number) => {
    if (playing !== owed) return;
    playing = null;
    commit(tournament.seed, (t) => recordOwed(t, owed, winner));
    playOthers();
  };
  const playHere = () => {
    if (playing !== owed) return;
    if (blocked && onBoard()) {
      playing = null;
      playOthers();
      return;
    }
    // (After a moment, for the page to show the last result first.)
    setTimeout(() => {
      if (playing === owed) finish(simulateGame(owed.a, owed.b, owed.seed, owed.chooser));
    }, 50);
  };
  if (blocked) return playHere();
  try {
    worker ??= new BotWorker();
    worker.onmessage = (event: MessageEvent<number>) => finish(event.data);
    worker.onerror = () => {
      blocked = true;
      worker?.terminate();
      worker = null;
      playHere();
    };
    const request: OwedGameRequest = { owed };
    worker.postMessage(request);
  } catch {
    blocked = true;
    playHere();
  }
}

/** Records the player's result when the match's game ends, then plays the other matches on. */
useGameStore.subscribe((game) => {
  const { state, battleDecks } = game;
  if (state.phase !== 'game-over' || !state.winner || state.tie) return;
  const { tournament } = useTournamentStore.getState();
  const active = battleDecks?.match;
  if (!active || !tournament || !isNextGame(tournament, active)) return;
  const me = tournament.entrants.find((e) => e.isPlayer)!;
  const won = state.winner === 'player';
  const match = tournament.rounds[active.round][active.index];
  const opponent = match.a === me.id ? match.b : match.a;
  const winner = won ? me.id : opponent;
  // Out of time: the match is lost, whatever its score.
  const actions = currentReplay().actions;
  const last = actions[actions.length - 1];
  const outOfTime = last?.type === 'Concede' && last.reason === 'time';
  const clock = active.clock === undefined ? undefined : (useMatchClock.getState().left ?? active.clock);
  commit(tournament.seed, (t) => {
    if (!isNextGame(t, active)) return t;
    const recorded = recordGame(t, active.round, active.index, winner, clock);
    return outOfTime ? recordResult(recorded, active.round, active.index, winner) : recorded;
  });
  useTournamentStore.setState({ finished: { round: active.round, index: active.index, won } });
  playOthers();
});

// Another tab changed the tournament: carry on from there, or this tab's next save would undo it.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    useTournamentStore.setState({ tournament: load() });
  });
}

export { champion };
