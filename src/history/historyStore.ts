import { create } from 'zustand';
import { version } from '../../package.json';
import type { GameState } from '../engine/types';
import { currentReplay, useGameStore, type Replay } from '../store/gameStore';
import { useTournamentStore } from '../tournament/tournamentStore';
import type { ReplayData } from '../ui/replaySession';
import { endReason, gameResult, listKey, type GameRecord, type GameSummary } from './gameRecord';
import { deleteGame, loadGames, loadReplay, saveGames } from './historyDb';

interface HistoryStore {
  /** Newest first. */
  games: GameSummary[];
  /** The stored games have been read (or can't be). */
  loaded: boolean;
  /** The browser refused to store or read games: the ones listed last until the page closes. */
  notStored: boolean;
  /** Reads the stored games (again: another tab may have added some). */
  load: () => Promise<void>;
  /** Adds games, leaving out those already there. Returns how many were new. */
  add: (records: readonly GameRecord[]) => Promise<number>;
  remove: (id: string) => Promise<void>;
  replayOf: (id: string) => Promise<ReplayData | undefined>;
  /** Every game with its recording, for the export. */
  records: () => Promise<GameRecord[]>;
}

/** Recordings the browser wouldn't store: kept for this session. */
const unstored = new Map<string, GameRecord>();

const newestFirst = (games: GameSummary[]): GameSummary[] =>
  games.sort((a, b) => b.date.localeCompare(a.date));

function summaryOf(record: GameRecord): GameSummary {
  const summary: GameSummary & { replay?: ReplayData } = { ...record };
  delete summary.replay;
  return summary;
}

export const useHistoryStore = create<HistoryStore>((set, get) => ({
  games: [],
  loaded: false,
  notStored: false,

  load: async () => {
    try {
      const stored = await loadGames();
      set({ games: newestFirst([...stored, ...[...unstored.values()].map(summaryOf)]), loaded: true });
    } catch {
      set({ loaded: true, notStored: true });
    }
  },

  add: async (records) => {
    // (Read first: the list may not be loaded yet, or another tab may have added games.)
    await get().load();
    const known = new Set(get().games.map((game) => game.id));
    const added = [...new Map(records.map((record) => [record.id, record])).values()].filter(
      (record) => !known.has(record.id),
    );
    if (added.length === 0) return 0;
    try {
      await saveGames(added);
      set({ notStored: false });
    } catch {
      for (const record of added) unstored.set(record.id, record);
      set({ notStored: true });
    }
    set({ games: newestFirst([...get().games, ...added.map(summaryOf)]) });
    return added.length;
  },

  remove: async (id) => {
    if (!unstored.delete(id)) await deleteGame(id);
    set({ games: get().games.filter((game) => game.id !== id) });
  },

  replayOf: async (id) => unstored.get(id)?.replay ?? (await loadReplay(id)),

  records: async () => {
    const records: GameRecord[] = [];
    for (const game of get().games) {
      const replay = await get().replayOf(game.id);
      if (replay) records.push({ ...game, replay });
    }
    return records;
  },
}));

type Battle = NonNullable<ReturnType<typeof useGameStore.getState>['battleDecks']>;

/** The game on the board, followed until it ends or another takes its place. */
interface LiveGame {
  battle: Battle;
  replay: Replay;
  state: GameState;
  peeked: boolean;
  tournament?: GameSummary['tournament'];
  saved: boolean;
}
let live: LiveGame | null = null;

function newId(): string {
  // (randomUUID only exists on https and localhost.)
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `game-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function recordOf(game: LiveGame): GameRecord {
  const { state, battle, replay } = game;
  return {
    id: newId(),
    date: new Date().toISOString(),
    result: gameResult(state),
    reason: endReason(state, replay),
    turns: state.turnNumber,
    wentFirst: state.firstPlayer === 'player',
    deck: { name: battle.playerName ?? battle.savedDeckName ?? 'Custom deck', list: listKey(battle.player) },
    opponent: { name: battle.botName ?? 'Unknown deck', list: listKey(battle.bot) },
    prizesLeft: { me: state.players.player.prizes.length, opponent: state.players.bot.prizes.length },
    ...(game.tournament ? { tournament: game.tournament } : {}),
    peeked: game.peeked,
    tiebreaker: Boolean(state.tiebreaker),
    version,
    // (A copy: the store keeps adding to the recording of a game still being played.)
    replay: { ...replay, actions: [...replay.actions] },
  };
}

/** Saves each game played on the board when it ends, or as unfinished when another game or a replay replaces it. */
useGameStore.subscribe((store) => {
  const { state, battleDecks, replaySession } = store;
  if (live && (live.replay.seed !== state.seed || live.battle !== battleDecks)) {
    if (!live.saved && live.state.phase !== 'setup') void useHistoryStore.getState().add([recordOf(live)]);
    live = null;
  }
  const replay = currentReplay();
  if (!battleDecks || replaySession || replay.seed !== state.seed) return;
  live ??= { battle: battleDecks, replay, state, peeked: false, saved: false };
  live.state = state;
  if (live.saved) return;
  live.peeked ||= store.showBotHand;
  // (Read while the match is on: the tournament closes it as soon as the game ends.)
  const { active, tournament } = useTournamentStore.getState();
  if (active && tournament && active.battle === battleDecks) {
    live.tournament = { round: active.round, bestOf: tournament.bestOf ?? 1 };
  }
  if (state.phase === 'game-over') {
    live.saved = true;
    void useHistoryStore.getState().add([recordOf(live)]);
  }
});
