import { create } from 'zustand';
import { MAX_COPIES } from '../cards/deckRules';
import { CARD_DB } from '../cards/data';
import type { CardDef } from '../engine/types';
import {
  clearSavedGame,
  readSavedGame,
  type SavedGame,
  slotOfKey,
  writeSavedGame,
} from '../store/savedGame';
import { finishBattle, takePrize } from './chapter';
import { PACK_PRICE, type Gained, gainCards, openPack } from './packs';
import { isBasicEnergyCard, journeyCard } from './pool';
import {
  type Backup,
  type JourneyDeck,
  type JourneySave,
  SAVE_KEY,
  newSave,
  readSave,
  setUnreadableAside,
  writeSave,
} from './save';

/** Journey Mode's state: the save (collection, coins, packs, decks) and the deck open in its builder. */

const HISTORY_LIMIT = 50;
const NEW_DECK = 'New Deck';

interface DeckDraft {
  deck: string[];
  deckName: string;
  currentDeckId: string | null;
  deckBaseline: { name: string; cards: string[] };
  deckHistory: string[][];
}

interface JourneyStore extends DeckDraft {
  save: JourneySave | null;
  /** Something is stored that can't be read: starting anew sets it aside. */
  unreadable: boolean;
  /** The browser refused the last change: it is only in this tab. */
  notSaved: boolean;
  start: () => void;
  restore: (backup: Backup) => void;
  /** The battle left before its end, as it is stored. */
  unfinished: SavedGame | null;
  /** Look again what is stored: after the board was left. */
  readUnfinished: () => void;
  discardUnfinished: () => void;
  chooseBattleDeck: (id: string) => void;
  endBattle: (battle: Parameters<typeof finishBattle>[1]) => void;
  /** Put the first result away, with the card chosen when it has one to choose. */
  closeResult: (cardId?: string) => void;
  /** Take in what another tab stored. */
  reload: () => void;
  /** Open a pack of a set (a pack the player has, else one bought now): its cards, or null without either. */
  openPackOf: (set: string) => Gained[] | null;

  addCard: (cardId: string) => void;
  removeCard: (cardId: string) => void;
  clearDeck: () => void;
  importDeckCards: (cards: string[]) => void;
  setDeckName: (name: string) => void;
  saveDeck: () => void;
  undoDeck: () => void;
  loadDeck: (id: string) => void;
  deleteDeck: (id: string) => void;
  newDeck: () => void;
  createDeck: (name: string, cards: string[]) => string | null;
}

const draftOf = (deck?: JourneyDeck): DeckDraft => ({
  deck: [...(deck?.cards ?? [])],
  deckName: deck?.name ?? NEW_DECK,
  currentDeckId: deck?.id ?? null,
  deckBaseline: { name: deck?.name ?? NEW_DECK, cards: [...(deck?.cards ?? [])] },
  deckHistory: [],
});

const newId = (): string =>
  `deck-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** How many copies of a card the player can put into a deck. */
export const ownedOf =
  (save: JourneySave | null) =>
  (card: CardDef): number =>
    isBasicEnergyCard(card) ? Infinity : (save?.owned[card.id] ?? 0);

export const useJourneyStore = create<JourneyStore>((set, get) => {
  const first = readSave();

  /** Change the save and store it, starting from what is stored now: another tab may have changed it. */
  const change = (edit: (save: JourneySave) => JourneySave): void => {
    const { save: mine, notSaved } = get();
    const before = (notSaved ? null : readSave().save) ?? mine;
    if (!before) return;
    const save = edit(before);
    set({ save, notSaved: !writeSave(save) });
  };
  /** The unfinished battle belongs to the Journey it was played in. */
  const putUnfinished = (game: SavedGame | null): void => {
    const before = readSavedGame('journey');
    if (before) clearSavedGame('journey', before.replay.seed);
    if (game) writeSavedGame({ ...game, openedAt: Date.now() });
    set({ unfinished: readSavedGame('journey') });
  };
  const begin = (save: JourneySave): void =>
    set({ save, unreadable: false, notSaved: !writeSave(save), ...draftOf(save.decks[0]) });
  const edited = (current: DeckDraft, deck: string[]): Partial<DeckDraft> => ({
    deck,
    deckHistory: [...current.deckHistory.slice(-(HISTORY_LIMIT - 1)), current.deck],
  });

  return {
    save: first.save,
    unreadable: first.unreadable,
    notSaved: false,
    ...draftOf(first.save?.decks[0]),

    start: () => {
      if (get().unreadable) setUnreadableAside();
      putUnfinished(null);
      begin(newSave());
    },
    restore: ({ save, game }) => {
      if (get().unreadable) setUnreadableAside();
      putUnfinished(game);
      begin(save);
    },
    reload: () => {
      const { save, unreadable } = readSave();
      set({ save, unreadable, notSaved: false });
    },

    unfinished: readSavedGame('journey'),
    readUnfinished: () => set({ unfinished: readSavedGame('journey') }),
    discardUnfinished: () => putUnfinished(null),
    chooseBattleDeck: (id) => change((save) => ({ ...save, battleDeck: id })),
    endBattle: (battle) => change((save) => finishBattle(save, battle)),
    closeResult: (cardId) =>
      change((save) => {
        if (cardId) return takePrize(save, cardId);
        return save.results[0]?.choose ? save : { ...save, results: save.results.slice(1) };
      }),

    openPackOf: (setCode) => {
      let gained: Gained[] | null = null;
      change((save) => {
        const held = save.packs[setCode] ?? 0;
        if (held <= 0 && save.coins < PACK_PRICE) return save;
        const result = gainCards(save.owned, openPack(setCode));
        gained = result.gained;
        return {
          ...save,
          owned: result.owned,
          coins: save.coins + result.coins - (held > 0 ? 0 : PACK_PRICE),
          packs: { ...save.packs, [setCode]: Math.max(0, held - 1) },
        };
      });
      return gained;
    },

    addCard: (cardId) =>
      set((current) => {
        const card = journeyCard(cardId);
        if (!card) return current;
        const copies = current.deck.filter((id) => id === cardId).length;
        const named = current.deck.filter((id) => CARD_DB[id]?.name === card.name).length;
        if (copies >= ownedOf(current.save)(card)) return current;
        if (!isBasicEnergyCard(card) && named >= MAX_COPIES) return current;
        return edited(current, [...current.deck, cardId]);
      }),
    removeCard: (cardId) =>
      set((current) => {
        const index = current.deck.lastIndexOf(cardId);
        if (index < 0) return current;
        return edited(
          current,
          current.deck.filter((_, i) => i !== index),
        );
      }),
    clearDeck: () => set((current) => (current.deck.length === 0 ? current : edited(current, []))),
    // (Cards the player doesn't own come in too, and the builder marks them.)
    importDeckCards: (cards) =>
      set((current) => {
        const known = cards.filter((id) => journeyCard(id));
        return known.length === 0 ? current : edited(current, known);
      }),
    setDeckName: (name) => set({ deckName: name }),
    undoDeck: () =>
      set((current) => {
        const deck = current.deckHistory.at(-1);
        return deck ? { deck, deckHistory: current.deckHistory.slice(0, -1) } : current;
      }),

    saveDeck: () => {
      const { currentDeckId, deckName, deck } = get();
      const saved = {
        id: currentDeckId ?? newId(),
        name: deckName.trim() || NEW_DECK,
        cards: [...deck],
      };
      change((save) => ({
        ...save,
        decks: save.decks.some((one) => one.id === saved.id)
          ? save.decks.map((one) => (one.id === saved.id ? saved : one))
          : [...save.decks, saved],
      }));
      // Not stored: the deck still counts as changed, so Save can be tried again.
      set(get().notSaved ? { currentDeckId: saved.id, deckName: saved.name } : draftOf(saved));
    },
    loadDeck: (id) => {
      const deck = get().save?.decks.find((one) => one.id === id);
      if (deck) set(draftOf(deck));
    },
    deleteDeck: (id) => {
      change((save) => ({ ...save, decks: save.decks.filter((one) => one.id !== id) }));
      if (get().currentDeckId === id) set(draftOf(get().save?.decks[0]));
    },
    newDeck: () => set(draftOf()),
    createDeck: (name, cards) => {
      const deck = { id: newId(), name: name.trim() || NEW_DECK, cards: [...cards] };
      change((save) => ({ ...save, decks: [...save.decks, deck] }));
      return deck.id;
    },
  };
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === SAVE_KEY || event.key === null) useJourneyStore.getState().reload();
    if (event.key === null || slotOfKey(event.key) === 'journey')
      useJourneyStore.getState().readUnfinished();
  });
}
