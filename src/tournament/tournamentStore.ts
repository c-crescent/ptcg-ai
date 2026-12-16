import { create } from 'zustand';
import { useGameStore } from '../store/gameStore';
import {
  champion, createTournament, firstChooser, playerMatch, recordGame, simulateAll, simulateGameRound, simulateRound, standing,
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

  abandon: () => {
    save(null);
    set({ tournament: null, active: null, finished: null, simulating: false });
  },

  clearFinished: () => set({ finished: null }),
}));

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
  // The rest is bot-vs-bot play with no board; let the banner show first. While the player's series is open, the
  // other matches play one game each, so every series moves along together; once it is decided they play out.
  setTimeout(() => {
    const t = useTournamentStore.getState().tournament;
    if (!t) return;
    const done = !decided ? simulateGameRound(t) : standing(t) === 'playing' ? simulateRound(t) : simulateAll(t);
    save(done);
    useTournamentStore.setState({ tournament: done, simulating: false });
  }, 50);
});

export { champion };
