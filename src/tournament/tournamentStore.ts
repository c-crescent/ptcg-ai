import { create } from 'zustand';
import BotWorker from '../ai/bot.worker?worker';
import type { OthersRequest } from '../ai/bot.worker';
import { useGameStore } from '../store/gameStore';
import {
  champion, createTournament, firstChooser, playerMatch, recordGame, simulateOthers,
  type BestOf, type PoolDeck, type Tournament,
} from './bracket';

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

interface Active {
  round: number;
  index: number;
  /** The battle this match is played in (a tiebreaker keeps it); any other game is not the match. */
  battle: object | null;
}

interface TournamentStore {
  tournament: Tournament | null;
  active: Active | null;
  /** The match the board just finished: shown by the game-end banner. */
  finished: { round: number; index: number; won: boolean } | null;
  /** The other matches of the round are being played out. */
  simulating: boolean;
  start: (player: PoolDeck, pool: PoolDeck[], bestOf?: BestOf) => void;
  /** Plays the player's next match on the board. */
  playNext: () => void;
  /** Plays out matches the page was closed on (the player's result is saved before the others are played). */
  resume: () => void;
  abandon: () => void;
  clearFinished: () => void;
}

export const useTournamentStore = create<TournamentStore>((set, get) => ({
  tournament: load(),
  active: null,
  finished: null,
  simulating: false,

  start: (player, pool, bestOf = 1) => {
    const t = createTournament(player, pool, (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0, bestOf);
    save(t);
    set({ tournament: t, active: null, finished: null, simulating: false });
  },

  playNext: () => {
    const t = get().tournament;
    const next = t && playerMatch(t);
    if (!t || !next || get().simulating) return;
    const me = t.entrants.find((e) => e.isPlayer)!;
    const opp = t.entrants[next.match.a === me.id ? next.match.b : next.match.a];
    // In a match's later games the loser of the last one chooses who goes first, in place of the coin flip.
    useGameStore.getState().startBattle(me.cards, opp.cards, opp.name, me.name, firstChooser(next.match, me.id));
    set({
      active: { round: next.round, index: next.index, battle: useGameStore.getState().battleDecks },
      finished: null,
    });
  },

  resume: () => {
    const t = get().tournament;
    if (t && !get().simulating && !playerMatch(t) && !champion(t)) playOthers(true);
  },

  abandon: () => {
    save(null);
    set({ tournament: null, active: null, finished: null, simulating: false });
  },

  clearFinished: () => set({ finished: null }),
}));

/**
 * Plays the other matches (simulateOthers) in a worker, so the page doesn't freeze, or here when the worker can't.
 * The result is dropped if the tournament has changed in the meantime (abandoned, or played on in another tab).
 */
function playOthers(decided: boolean) {
  const { tournament } = useTournamentStore.getState();
  if (!tournament) return;
  useTournamentStore.setState({ simulating: true });
  const finish = (done: Tournament) => {
    if (useTournamentStore.getState().tournament !== tournament) return;
    save(done);
    useTournamentStore.setState({ tournament: done, simulating: false });
  };
  // (After a moment, for the page to show it first.)
  const playHere = () => setTimeout(() => finish(simulateOthers(tournament, decided)), 50);
  try {
    const worker = new BotWorker();
    worker.onmessage = (event: MessageEvent<Tournament>) => {
      worker.terminate();
      finish(event.data);
    };
    worker.onerror = () => {
      worker.terminate();
      playHere();
    };
    const request: OthersRequest = { tournament, decided };
    worker.postMessage(request);
  } catch {
    playHere();
  }
}

/** Records the player's result when the match's game ends, then plays out the rest of the round. */
useGameStore.subscribe((game) => {
  const { active, tournament } = useTournamentStore.getState();
  const { state } = game;
  if (!active || !tournament || game.battleDecks !== active.battle) return;
  if (state.phase !== 'game-over' || !state.winner || state.tie) return;
  const me = tournament.entrants.find((e) => e.isPlayer)!;
  const won = state.winner === 'player';
  const match = tournament.rounds[active.round][active.index];
  const opponent = match.a === me.id ? match.b : match.a;
  const recorded = recordGame(tournament, active.round, active.index, won ? me.id : opponent);
  save(recorded);
  const decided = recorded.rounds[active.round][active.index].winner !== null;
  useTournamentStore.setState({
    tournament: recorded,
    active: null,
    finished: { round: active.round, index: active.index, won },
    simulating: true,
  });
  playOthers(decided);
});

// Another tab changed the tournament: carry on from there, or this tab's next save would undo it.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    const tournament = load();
    const { active, tournament: old } = useTournamentStore.getState();
    useTournamentStore.setState({
      tournament,
      active: tournament?.seed === old?.seed ? active : null,
      simulating: false,
    });
  });
}

export { champion };
