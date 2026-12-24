/**
 * The match history in the browser's IndexedDB: the summaries in one store, the recordings (about 9 KB a game) in
 * another, so opening the history doesn't read every recording. Every call rejects when the browser has no storage.
 */
import type { ReplayData } from '../ui/replaySession';
import type { GameRecord, GameSummary } from './gameRecord';

const GAMES = 'games';
const REPLAYS = 'replays';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ptcg-history', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(GAMES, { keyPath: 'id' });
      request.result.createObjectStore(REPLAYS);
    };
    request.onsuccess = () => {
      // The browser can close it (site data cleared): the next call opens it again.
      request.result.onclose = () => (opening = null);
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

/** Runs `work` in a transaction over both stores; resolves once it is stored. */
async function run<T>(
  mode: IDBTransactionMode,
  work: (games: IDBObjectStore, replays: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([GAMES, REPLAYS], mode);
    const request = work(transaction.objectStore(GAMES), transaction.objectStore(REPLAYS));
    transaction.oncomplete = () => resolve(request?.result as T);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const loadGames = (): Promise<GameSummary[]> =>
  run<GameSummary[]>('readonly', (games) => games.getAll());

export const loadReplay = (id: string): Promise<ReplayData | undefined> =>
  run<ReplayData | undefined>('readonly', (_, replays) => replays.get(id));

/** Stores games; one already stored (the same id) is replaced by itself. */
export const saveGames = (records: readonly GameRecord[]): Promise<void> =>
  run<void>('readwrite', (games, replays) => {
    for (const { replay, ...summary } of records) {
      games.put(summary);
      replays.put(replay, summary.id);
    }
  });

export const deleteGame = (id: string): Promise<void> =>
  run<void>('readwrite', (games, replays) => {
    games.delete(id);
    replays.delete(id);
  });
