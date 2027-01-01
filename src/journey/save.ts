import { asSavedGame, type SavedGame } from '../store/savedGame';
import { BATTLE_DECKS } from './battleDecks';
import { gainCards, type Owned } from './packs';
import { SETS, journeyCard } from './pool';
import { RIVALS } from './rivals';

/**
 * The Journey's save: one entry in the browser's storage, apart from everything the main game keeps, and the backup file
 * that holds the same thing.
 */

export const SAVE_KEY = 'ptcg.journey.v1';
const VERSION = 1;
const FILE_KIND = 'ptcg-journey-backup';
export const STARTING_PACKS = 5;

export interface JourneyDeck {
  id: string;
  name: string;
  cards: string[];
}

/** The end of a battle, shown until the player has read it, and for a first win taken a card. */
export interface BattleResult {
  rival: string;
  won: boolean;
  coins: number;
  /** A card of the rival's deck is still to be chosen. */
  choose: boolean;
}

export interface JourneySave {
  version: typeof VERSION;
  startedAt: string;
  coins: number;
  /** Unopened packs, by set. */
  packs: Record<string, number>;
  /** Copies of each card, Basic Energy left out. */
  owned: Owned;
  decks: JourneyDeck[];
  /** Battles won and lost against each rival, by id. */
  rivals: Record<string, { wins: number; losses: number }>;
  /** Results not put away yet, oldest first. */
  results: BattleResult[];
  /** The last game that was paid for. */
  lastGame?: string;
  /** The deck chosen last for a battle. */
  battleDeck?: string;
}

/** A new Journey: both Battle Decks, ready to play and in the collection, and 5 packs. */
export function newSave(now: Date = new Date()): JourneySave {
  const { owned, coins } = gainCards(
    {},
    BATTLE_DECKS.flatMap((deck) => deck.cards),
  );
  return {
    version: VERSION,
    startedAt: now.toISOString(),
    coins,
    packs: { [SETS[0].code]: STARTING_PACKS },
    owned,
    decks: BATTLE_DECKS.map((deck) => ({ ...deck, cards: [...deck.cards] })),
    rivals: {},
    results: [],
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown, most: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(Math.max(Math.floor(value), 0), most)
    : 0;

/** A save read from the storage or a file, without what this version can't use; null when it isn't a save. */
export function parseSave(value: unknown): JourneySave | null {
  if (!isRecord(value) || value.version !== VERSION) return null;
  if (!isRecord(value.owned) || !Array.isArray(value.decks)) return null;
  const packs = isRecord(value.packs) ? value.packs : {};
  const decks = value.decks.flatMap((deck): JourneyDeck[] =>
    isRecord(deck) &&
    typeof deck.id === 'string' &&
    typeof deck.name === 'string' &&
    Array.isArray(deck.cards)
      ? [
          {
            id: deck.id,
            name: deck.name,
            cards: deck.cards.filter(
              (id): id is string => typeof id === 'string' && !!journeyCard(id),
            ),
          },
        ]
      : [],
  );
  const met = isRecord(value.rivals) ? value.rivals : {};
  const results = Array.isArray(value.results) ? value.results : [];
  return {
    version: VERSION,
    startedAt: typeof value.startedAt === 'string' ? value.startedAt : new Date().toISOString(),
    coins: whole(value.coins, 9_999_999),
    packs: Object.fromEntries(SETS.map(({ code }) => [code, whole(packs[code], 9_999)])),
    owned: Object.fromEntries(
      Object.entries(value.owned).flatMap(([id, count]) =>
        journeyCard(id) && whole(count, 4) > 0 ? [[id, whole(count, 4)]] : [],
      ),
    ),
    decks,
    // (Saves from before the rivals came have none of these.)
    rivals: Object.fromEntries(
      RIVALS.flatMap(({ id }) => {
        const record = met[id];
        return isRecord(record)
          ? [[id, { wins: whole(record.wins, 99_999), losses: whole(record.losses, 99_999) }]]
          : [];
      }),
    ),
    results: results.flatMap((one): BattleResult[] =>
      isRecord(one) && RIVALS.some(({ id }) => id === one.rival)
        ? [
            {
              rival: one.rival as string,
              won: one.won === true,
              coins: whole(one.coins, 9_999),
              choose: one.choose === true,
            },
          ]
        : [],
    ),
    ...(typeof value.lastGame === 'string' ? { lastGame: value.lastGame } : {}),
    ...(typeof value.battleDeck === 'string' ? { battleDeck: value.battleDeck } : {}),
  };
}

/** The saved Journey. `unreadable`: something is stored that isn't a save of this version, and must not be lost. */
export function readSave(): { save: JourneySave | null; unreadable: boolean } {
  let raw: string | null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch {
    return { save: null, unreadable: false }; // storage blocked
  }
  if (raw === null) return { save: null, unreadable: false };
  try {
    const save = parseSave(JSON.parse(raw));
    return { save, unreadable: save === null };
  } catch {
    return { save: null, unreadable: true };
  }
}

/** False when the browser refused to store it. */
export function writeSave(save: JourneySave): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** Keep what is stored under another key, before a new Journey takes its place. */
export function setUnreadableAside(): void {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw !== null) localStorage.setItem(`${SAVE_KEY}.unreadable`, raw);
  } catch {
    // Nothing more can be done about it.
  }
}

/** The save and the battle left unfinished, if there is one. */
export interface Backup {
  save: JourneySave;
  game: SavedGame | null;
}

export const backupFile = ({ save, game }: Backup, now: Date = new Date()): string =>
  JSON.stringify(
    { kind: FILE_KIND, savedAt: now.toISOString(), save, ...(game ? { game } : {}) },
    null,
    1,
  );

/** What is in a backup file, or what is wrong with the file. */
export function readBackup(text: string): Backup | string {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return 'This is not a Journey backup file.';
  }
  if (!isRecord(file) || file.kind !== FILE_KIND) return 'This is not a Journey backup file.';
  if (isRecord(file.save) && typeof file.save.version === 'number' && file.save.version > VERSION) {
    return 'This backup was made by a newer version of the game. Reload the page and try again.';
  }
  const save = parseSave(file.save);
  if (!save) return 'This backup file is damaged.';
  const game = asSavedGame(file.game);
  return { save, game: RIVALS.some(({ id }) => id === game?.decks.journey) ? game : null };
}
