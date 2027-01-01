import { isAnimationBusy, resetAnimationQueue, setAnimationsEnabled, waitForAnimations } from '../ui/animationQueue';
import { create } from 'zustand';
import {
  applyAction,
  createInitialState,
  type Action,
  type NewGameOptions,
} from '../engine/actions';
import { requestBotAction } from '../ai/botClient';
import { actingPlayer, runBotPromotions, runBotSearch, runBotSetup } from '../ai/bot';
import { CARD_DB, isMainGameCard } from '../cards/data';
import { MAX_COPIES } from '../cards/deckRules';
import type { GameState, PlayerId } from '../engine/types';
import { viewFrom, type ReplayTimeline } from '../ui/replaySession';
import {
  GAME_SLOTS,
  clearSavedGame,
  positionOf,
  readSavedGame,
  rebuildGame,
  slotOf,
  slotOfKey,
  tellAbandoned,
  writeSavedGame,
  type GameSlot,
  type SavedGame,
} from './savedGame';

export type View = 'play' | 'decks' | 'board' | 'history' | 'tournament';


const STORAGE_KEY = 'ptcg.savedDecks.v1';
const HISTORY_LIMIT = 100;

export interface SavedDeck {
  id: string;
  name: string;
  cards: string[];
}

/** The tournament game a battle is: its result counts only while the bracket still waits for that very game. */
export interface MatchRef {
  /** The tournament's seed. */
  tournament: number;
  round: number;
  index: number;
  /** Games of the match played before this one. */
  game: number;
  bestOf: number;
  /** The round's name, for the match history. */
  stage?: string;
  /** The player's time at the start of this game, in ms (src/tournament/clock.ts). Absent: no clock. */
  clock?: number;
}

export interface BattleDecks {
  player: string[];
  bot: string[];
  botName?: string;
  playerName?: string;
  /** The player's own deck's name: only the match history uses it (the log, replay and bot get `playerName`). */
  savedDeckName?: string;
  match?: MatchRef;
  /** The Journey rival's id (src/journey/rivals.ts): set only for a battle of Journey Mode. */
  journey?: string;
}

interface DeckSnapshot {
  name: string;
  cards: string[];
}

/** A recorded game being watched on the board (read-only): the position shown and the side it is seen from. */
export interface ReplaySession {
  timeline: ReplayTimeline;
  /** The position shown: the game after this many actions. */
  step: number;
  side: PlayerId;
}

interface GameStore {
  state: GameState;
  /** Set while the board shows a replay instead of a game: nothing the board does changes the game then. */
  replaySession: ReplaySession | null;
  /** The replay steps forward by itself (it starts that way). */
  replayPlaying: boolean;
  setReplayPlaying: (on: boolean) => void;
  /**
   * The history log's panel (open, and its tab in a replay). Kept here because a replay's jumps redraw the whole
   * board, which must not close it.
   */
  logOpen: boolean;
  setLogOpen: (open: boolean) => void;
  logTab: 'history' | 'actions';
  setLogTab: (tab: 'history' | 'actions') => void;
  /** Show a recorded game on the board, from `side`'s seat, at its start. */
  startReplay: (timeline: ReplayTimeline, side: PlayerId) => void;
  /** Show the position after `step` actions. */
  setReplayStep: (step: number) => void;
  /** Look at the same recording from the other side. */
  flipReplaySide: () => void;
  exitReplay: () => void;
  busy: boolean;
  /** Board animations and the bot's pauses between actions (the menu's "No animations" turns both off). */
  animations: boolean;
  setAnimations: (on: boolean) => void;
  /** Testing aid: show the bot's hand face up on the board and its Prize cards (the menu's "Show bot's hand and Prizes"). */
  showBotHand: boolean;
  setShowBotHand: (on: boolean) => void;
  view: View;
  deck: string[];
  deckName: string;
  deckBaseline: DeckSnapshot;
  deckHistory: string[][];
  savedDecks: SavedDeck[];
  /** The last change to the saved decks could not be stored (storage full or blocked). */
  decksNotSaved: boolean;
  dismissDecksNotSaved: () => void;
  /** The decks of the current battle, kept so a tiebreaker game can use the same ones. */
  battleDecks: BattleDecks | null;
  /** The games not finished yet, as stored after their last action: the player can resume or discard them. */
  unfinished: Record<GameSlot, SavedGame | null>;
  /** Puts an unfinished game back on the board where it was left. False when it can't be rebuilt. */
  resumeGame: (slot: GameSlot) => boolean;
  /** Gives an unfinished game up for good. */
  discardGame: (slot: GameSlot) => void;
  currentDeckId: string | null;
  setView: (view: View) => void;
  setDeckName: (name: string) => void;
  dispatch: (action: Action) => void;
  endTurn: () => Promise<void>;
  /** Plays the bot's turn(s) until it is the player's turn again. */
  runBotTurns: () => Promise<void>;
  /** After a Knock Out the bot chooses its replacement Active (after the same pause as its other actions). */
  resolveBotPromotions: () => Promise<void>;
  startGame: () => void;
  /** `botName` is the opponent deck's, so the bot knows its strategy. */
  /** `playerName` is set when the player borrows a bot deck, so the log and replay name it. */
  /** `savedDeckName`: the name of the player's own deck, for the match history. */
  /** `firstChooser`: who chooses who goes first in place of the coin flip (the loser of a match's previous game). */
  /** `match`: the tournament game this is. The unfinished game of the same kind, if any, is given up. */
  startBattle: (playerCards: string[], botCards: string[], botName?: string, playerName?: string, firstChooser?: PlayerId, savedDeckName?: string, match?: MatchRef, journey?: string) => void;
  /** Both players won at once: play a new game where the first Prize taken wins (rulebook p.21). */
  startTiebreaker: () => void;
  /** Start a new game with the same two decks (from the board's menu). */
  playAgain: () => void;
  addCard: (cardId: string) => void;
  removeCard: (cardId: string) => void;
  clearDeck: () => void;
  importDeckCards: (cards: string[]) => void;
  createDeck: (name: string, cards: string[]) => string | null;
  undoDeck: () => void;
  saveDeck: () => void;
  loadDeck: (id: string) => void;
  deleteDeck: (id: string) => void;
  newDeck: () => void;
}

function newSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function newId(): string {
  // (randomUUID only exists on https and localhost.)
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The decks in the browser's storage, or null when it can't be read. */
function readSavedDecks(): SavedDeck[] | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  try {
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedDeck =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Array.isArray(item.cards),
    );
  } catch {
    return [];
  }
}

/** Decks whose last save failed: they are only in this tab. */
const unsaved = new Set<string>();

/**
 * Changes the saved decks. The change is made to the stored list as it is now, not to this tab's copy, so decks saved
 * in another tab are kept. When storage is full or blocked the change lasts for this session, and `decksNotSaved`
 * tells the player.
 */
function changeSavedDecks(
  mine: SavedDeck[],
  change: (decks: SavedDeck[]) => SavedDeck[],
): { savedDecks: SavedDeck[]; decksNotSaved: boolean } {
  const stored = readSavedDecks();
  const before = stored
    ? [
        ...stored.filter((deck) => !unsaved.has(deck.id)),
        ...mine.filter((deck) => unsaved.has(deck.id)),
      ]
    : mine;
  const savedDecks = change(before);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedDecks));
    unsaved.clear();
    return { savedDecks, decksNotSaved: false };
  } catch {
    for (const deck of savedDecks) if (!before.includes(deck)) unsaved.add(deck.id);
    return { savedDecks, decksNotSaved: true };
  }
}

function isDeckDirty(name: string, cards: string[], baseline: DeckSnapshot): boolean {
  return (
    name !== baseline.name ||
    cards.length !== baseline.cards.length ||
    cards.some((id, index) => id !== baseline.cards[index])
  );
}

function pushHistory(history: string[][], deck: string[]): string[][] {
  return [...history.slice(-(HISTORY_LIMIT - 1)), deck];
}

/**
 * Another player in the bot's seat, with a mind of its own for everything it is asked (Journey Mode's bot). Without one it
 * is the main game's bot.
 */
export interface Opponent {
  /** Its next step of the setup, or null when it has none to take. */
  setup: (state: GameState) => Action | null;
  /** Its next action: a move of its turn, an answer or a promotion. */
  choose: (state: GameState) => Promise<Action>;
}
let opponent: Opponent | null = null;
export const setOpponent = (player: Opponent | null): void => {
  opponent = player;
};

/**
 * Let the bot make the choices it owes that need no pacing (its hidden setup). Its replacement Active
 * after a Knock Out is paced separately (resolveBotPromotions).
 */
function settle(state: GameState): GameState {
  if (opponent) {
    let current = state;
    for (let guard = 0; guard < 60 && current.phase === 'setup'; guard += 1) {
      const action = opponent.setup(current);
      const next = action ? apply(current, action) : current;
      if (next === current) break;
      current = next;
    }
    return current;
  }
  if (state.phase === 'setup') return runBotSetup(state, 'bot', record);
  // A deck search or choice of the bot's own is answered at once (the pacing is between its actions).
  if (
    state.pendingSearch?.player === 'bot' ||
    state.pendingChoice?.player === 'bot' ||
    state.pendingAttach?.player === 'bot' ||
    state.pendingConfirm?.player === 'bot'
  ) {
    return runBotSearch(state, 'bot', record);
  }
  return state;
}

/**
 * The game being played, as a replay: how it was created and every action applied, in order (both players', the
 * bot's setup, searches and promotions included). Exported with the log, so the exact game can be played back
 * (scripts/replay.mjs). Kept outside the store: it changes with every action and nothing renders it.
 */
export interface Replay {
  /** The game's own id: the match history keeps one record of it, also when it was resumed. */
  id: string;
  seed: number;
  options: NewGameOptions;
  actions: Action[];
  /** The bot's hand and Prizes were shown at some point. */
  peeked?: boolean;
}
let replay: Replay = { id: '', seed: 0, options: {}, actions: [] };
/** When the game on the board was started or resumed (see SavedGame.openedAt). */
let openedAt = 0;
/** ...later than the game in the slot, which this one takes the place of. */
const openSlot = (slot: GameSlot): void => {
  openedAt = Math.max(Date.now(), (readSavedGame(slot)?.openedAt ?? 0) + 1);
};
export const currentReplay = (): Replay => replay;

function record(action: Action): void {
  replay.actions.push(action);
}

/** A new game, recorded from its start. */
function newGame(options: NewGameOptions = {}): GameState {
  const seed = newSeed();
  replay = { id: newId(), seed, options, actions: [] };
  return settle(createInitialState(seed, options));
}

/** An action applied to the game, recorded when the engine accepts it. */
function apply(state: GameState, action: Action): GameState {
  const next = applyAction(state, action);
  if (next !== state) record(action);
  return next;
}

/**
 * The game after the bot's action. If the engine refuses it, asking again would give the same action for ever, so the
 * bot ends its turn instead, or concedes when it can't. Null when none of these is accepted.
 */
export function playBotAction(state: GameState, action: Action): GameState | null {
  for (const tried of [
    action,
    { type: 'EndTurn', player: 'bot' },
    { type: 'Concede', player: 'bot' },
  ] as Action[]) {
    const next = apply(state, tried);
    if (next !== state) return settle(next);
    console.error("The engine refused the bot's action.", tried);
  }
  return null;
}

/**
 * The pause before each of the bot's actions (its turn actions and its choice of a replacement Active),
 * so its play can be followed instead of everything flashing by at once.
 */
export const BOT_ACTION_DELAY_MS = 1000;
/** Bumped whenever a new game starts, so the bot's paced loops from the old game stop quietly. */
let gameGeneration = 0;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** While a replay jumps, the board's animations are off for a moment so it is drawn as it is, not built up. */
let animationsRestore: ReturnType<typeof setTimeout> | null = null;
let animationsWanted = true;

const SHOW_BOT_HAND_KEY = 'ptcg-show-bot-hand';
function loadShowBotHand(): boolean {
  try {
    return localStorage.getItem(SHOW_BOT_HAND_KEY) === 'on';
  } catch {
    return false;
  }
}

const ANIMATIONS_KEY = 'ptcg-animations';
function loadAnimations(): boolean {
  try {
    return localStorage.getItem(ANIMATIONS_KEY) !== 'off';
  } catch {
    return true;
  }
}
/** The page-level class that switches every CSS animation off (see index.css). */
function applyAnimationsClass(on: boolean): void {
  if (typeof document !== 'undefined')
    document.documentElement.classList.toggle('no-animations', !on);
}

export const useGameStore = create<GameStore>((set, get) => {
  /**
   * Work out what happens next after any state change: a tied game starts its tiebreaker, a pending
   * bot promotion is made, or the bot takes its turn. Does nothing while the bot is already acting
   * (it calls this again when it finishes).
   */
  /** The pause before a bot action; none at all with animations off. */
  const botPause = async () => {
    if (!get().animations) return;
    await sleep(BOT_ACTION_DELAY_MS);
    // ...and the board's animations from its last action finish before it acts again.
    await waitForAnimations();
  };

  const opponentToMove = (state: GameState) =>
    (state.phase === 'main' || state.phase === 'promotion') && actingPlayer(state) === 'bot';

  /** Plays everything an `Opponent` has to do, until it is the player's turn to act. */
  const runOpponent = async (player: Opponent) => {
    set({ busy: true });
    const generation = gameGeneration;
    while (opponentToMove(get().state)) {
      const { state } = get();
      // (It thinks during the pause. An answer in the middle of an effect comes without one.)
      const answer = player.choose(state);
      const answering =
        state.pendingSearch ?? state.pendingChoice ?? state.pendingAttach ?? state.pendingConfirm;
      if (!answering) await botPause();
      const action = await answer;
      if (generation !== gameGeneration) return; // a new game started: it owns `busy` now
      if (get().state !== state) continue; // it changed while the bot was choosing (a concession)
      const next = playBotAction(state, action);
      if (!next) break;
      set({ state: next });
    }
    set({ busy: false });
    const { state } = get();
    if (!opponentToMove(state)) afterChange();
  };

  const afterChange = () => {
    const { state, busy } = get();
    if (state.tie && state.phase === 'game-over') {
      get().startTiebreaker();
    } else if (busy) {
      return;
    } else if (opponent) {
      if (opponentToMove(state)) void runOpponent(opponent);
    } else if (
      state.phase === 'promotion' &&
      state.pendingPromotions.includes('bot') &&
      // Not while a choice has to be answered first (a Bench being cut down).
      !state.pendingChoice
    ) {
      void get().resolveBotPromotions();
    } else if (state.phase === 'main' && state.turn === 'bot' && actingPlayer(state) === 'bot') {
      // (Not while the player owes an answer in the middle of the bot's turn, e.g. Bounce Back.)
      void get().runBotTurns();
    }
  };

  return {
    state: createInitialState(newSeed()),
    replaySession: null,
    replayPlaying: false,
    logOpen: false,
    setLogOpen: (logOpen) => set({ logOpen }),
    logTab: 'history',
    setLogTab: (logTab) => set({ logTab }),
    busy: false,
    animations: loadAnimations(),
    showBotHand: loadShowBotHand(),
    setShowBotHand: (on) => {
      try {
        localStorage.setItem(SHOW_BOT_HAND_KEY, on ? 'on' : 'off');
      } catch {
        // storage blocked: the choice just lasts for this session
      }
      set({ showBotHand: on });
    },
    setAnimations: (on) => {
      try {
        localStorage.setItem(ANIMATIONS_KEY, on ? 'on' : 'off');
      } catch {
        // storage blocked: the choice just lasts for this session
      }
      applyAnimationsClass(on);
      setAnimationsEnabled(on);
      set({ animations: on });
    },
    view: 'play',
    deck: [],
    deckName: 'New Deck',
    deckBaseline: { name: 'New Deck', cards: [] },
    deckHistory: [],
    savedDecks: readSavedDecks() ?? [],
    decksNotSaved: false,
    dismissDecksNotSaved: () => set({ decksNotSaved: false }),
    battleDecks: null,
    unfinished: {
      battle: readSavedGame('battle'),
      match: readSavedGame('match'),
      journey: readSavedGame('journey'),
    },
    currentDeckId: null,

    setView: (view) => {
      const current = get();
      if (current.view === view) return;
      if (
        current.view === 'decks' &&
        view !== 'decks' &&
        isDeckDirty(current.deckName, current.deck, current.deckBaseline)
      ) {
        const confirmed =
          typeof window === 'undefined' ||
          window.confirm('Discard unsaved deck changes and leave the deck builder?');
        if (!confirmed) return;
      }
      if (view === 'decks') {
        const first = [...current.savedDecks].sort((a, b) => a.name.localeCompare(b.name))[0];
        if (first) {
          set({
            view,
            deck: [...first.cards],
            deckName: first.name,
            currentDeckId: first.id,
            deckBaseline: { name: first.name, cards: [...first.cards] },
            deckHistory: [],
          });
        } else {
          set({
            view,
            deck: [],
            deckName: 'New Deck',
            currentDeckId: null,
            deckBaseline: { name: 'New Deck', cards: [] },
            deckHistory: [],
          });
        }
        return;
      }
      // The replay belongs to the board: going elsewhere ends it (the replay screen itself starts the next one).
      set({ view, ...(view !== 'board' && current.replaySession ? { replaySession: null } : {}) });
    },

    startReplay: (timeline, side) => {
      gameGeneration += 1; // (a bot still paced from a game being played stops quietly)
      resetAnimationQueue();
      set({
        replaySession: { timeline, step: 0, side },
        replayPlaying: true,
        // The board no longer shows the game (it can be resumed): the replay's result must not count as its result.
        battleDecks: null,
        state: viewFrom(timeline.states[0], side),
        view: 'board',
        busy: false,
      });
    },

    setReplayStep: (step) => {
      const session = get().replaySession;
      if (!session) return;
      const last = session.timeline.states.length - 1;
      const to = Math.max(0, Math.min(last, step));
      if (to === session.step) return;
      const next = {
        replaySession: { ...session, step: to },
        state: viewFrom(session.timeline.states[to], session.side),
      };
      // One action forward animates as in a game (once the last one has finished); any other jump, or a step taken
      // while the board is still busy, just shows the position, so animations never pile up.
      if ((to === session.step + 1 && !isAnimationBusy()) || !get().animations) {
        set(next);
        return;
      }
      if (animationsRestore === null) animationsWanted = get().animations;
      else clearTimeout(animationsRestore);
      resetAnimationQueue();
      set({ ...next, animations: false });
      animationsRestore = setTimeout(() => {
        animationsRestore = null;
        set({ animations: animationsWanted });
      }, 150);
    },

    flipReplaySide: () => {
      const session = get().replaySession;
      if (!session) return;
      const side = session.side === 'player' ? 'bot' : 'player';
      const playing = get().replayPlaying;
      get().startReplay(session.timeline, side);
      get().setReplayStep(session.step);
      set({ replayPlaying: playing });
    },

    setReplayPlaying: (on) => set({ replayPlaying: on }),

    exitReplay: () => {
      set({ replaySession: null, replayPlaying: false, logOpen: false, view: 'history' });
    },

    setDeckName: (name) => set({ deckName: name }),

    dispatch: (action) => {
      if (get().replaySession) return; // a replay is only watched
      set((current) => ({ state: settle(apply(current.state, action)) }));
      afterChange();
    },

    startGame: () => {
      gameGeneration += 1;
      resetAnimationQueue();
      set((current) => ({
        replaySession: null,
        logOpen: false,
        state: newGame({ playerDeck: current.deck }),
        battleDecks: null,
        view: 'play',
        busy: false,
      }));
    },

    startBattle: (playerCards, botCards, botName, playerName, firstChooser, savedDeckName, match, journey) => {
      gameGeneration += 1;
      resetAnimationQueue();
      const slot: GameSlot = journey ? 'journey' : match ? 'match' : 'battle';
      const given = get().unfinished[slot];
      openSlot(slot);
      set({
        replaySession: null,
        logOpen: false,
        state: newGame({
          playerDeck: playerCards,
          botDeck: botCards,
          // (The Journey's bot knows its game plan by the rival's id.)
          deckNames: { player: playerName, bot: journey ?? botName },
          ...(firstChooser ? { firstChooser } : {}),
        }),
        battleDecks: { player: playerCards, bot: botCards, botName, playerName, savedDeckName, ...(match ? { match } : {}), ...(journey ? { journey } : {}) },
        view: 'board',
        busy: false,
      });
      if (given) tellAbandoned(given);
    },

    resumeGame: (slot) => {
      const saved = get().unfinished[slot];
      const state = saved && rebuildGame(saved);
      if (!saved || !state) return false;
      gameGeneration += 1;
      resetAnimationQueue();
      openSlot(slot);
      replay = { ...saved.replay, actions: [...saved.replay.actions] };
      set({
        replaySession: null,
        logOpen: false,
        state: settle(state),
        battleDecks: saved.decks,
        view: 'board',
        busy: false,
      });
      afterChange();
      return true;
    },

    discardGame: (slot) => {
      const saved = get().unfinished[slot];
      if (!saved) return;
      const { battleDecks, state } = get();
      if (battleDecks && state.seed === saved.replay.seed) {
        // It is still the game behind the menu: the bot stops playing it.
        gameGeneration += 1;
        set({ battleDecks: null, busy: false });
      }
      clearSavedGame(slot, saved.replay.seed);
      set({ unfinished: { ...get().unfinished, [slot]: null } });
      tellAbandoned(saved);
    },

    playAgain: () => {
      const decks = get().battleDecks;
      if (decks) {
        get().startBattle(decks.player, decks.bot, decks.botName, decks.playerName, undefined, decks.savedDeckName, undefined, decks.journey);
      }
    },

    startTiebreaker: () => {
      const decks = get().battleDecks;
      if (!decks) return;
      gameGeneration += 1;
      resetAnimationQueue();
      set({
        state: newGame({
          playerDeck: decks.player,
          botDeck: decks.bot,
          deckNames: { player: decks.playerName, bot: decks.journey ?? decks.botName },
          tiebreaker: true,
        }),
        busy: false,
      });
    },

    endTurn: async () => {
      if (get().replaySession) return;
      const current = get().state;
      if (current.turn !== 'player' || current.phase !== 'main') return;
      set({ state: settle(apply(current, { type: 'EndTurn', player: 'player' })) });
      afterChange();
    },

    runBotTurns: async () => {
      if (get().busy) return;
      set({ busy: true });
      const generation = gameGeneration;
      let guard = 0;
      while (get().state.turn === 'bot' && get().state.phase === 'main' && guard < 60) {
        guard += 1;
        await botPause(); // a pause before every action, including ending its turn
        if (generation !== gameGeneration) return; // a new game started: it owns `busy` now
        const state = get().state;
        // The game may have moved on during the pause (a concession, ...).
        if (state.turn !== 'bot' || state.phase !== 'main' || actingPlayer(state) !== 'bot') break;
        const action = await requestBotAction(state, 'bot');
        if (generation !== gameGeneration) return;
        if (get().state !== state) continue; // it changed while the bot was choosing (a concession)
        const next = playBotAction(state, action);
        if (!next) {
          set({ busy: false });
          return; // (and not afterChange, which would ask for the same action again)
        }
        set({ state: next });
        if (action.type === 'EndTurn') break;
      }
      set({ busy: false });
      afterChange();
    },

    resolveBotPromotions: async () => {
      if (get().busy) return;
      set({ busy: true });
      const generation = gameGeneration;
      await botPause();
      if (generation !== gameGeneration) return;
      const before = get().state;
      const state = runBotPromotions(before, 'bot', record);
      set({ state, busy: false });
      if (state === before) return; // refused: afterChange would ask for the same promotion again
      afterChange();
    },

    addCard: (cardId) =>
      set((current) => {
        const card = CARD_DB[cardId];
        if (!card || !isMainGameCard(cardId)) return current;
        const isBasicEnergy =
          card.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic');
        const copies = current.deck.filter((id) => CARD_DB[id]?.name === card.name).length;
        if (!isBasicEnergy && copies >= MAX_COPIES) return current;
        return {
          deck: [...current.deck, cardId],
          deckHistory: pushHistory(current.deckHistory, current.deck),
        };
      }),

    removeCard: (cardId) =>
      set((current) => {
        const index = current.deck.lastIndexOf(cardId);
        if (index === -1) return current;
        const deck = current.deck.slice();
        deck.splice(index, 1);
        return { deck, deckHistory: pushHistory(current.deckHistory, current.deck) };
      }),

    clearDeck: () =>
      set((current) => {
        if (current.deck.length === 0) return current;
        return { deck: [], deckHistory: pushHistory(current.deckHistory, current.deck) };
      }),

    importDeckCards: (cards) =>
      set((current) => {
        const valid = cards.filter(isMainGameCard);
        if (valid.length === 0) return current;
        return { deck: valid, deckHistory: pushHistory(current.deckHistory, current.deck) };
      }),

    createDeck: (name, cards) => {
      const valid = cards.filter(isMainGameCard);
      if (valid.length === 0) return null;
      const saved: SavedDeck = {
        id: newId(),
        name: name.trim() || 'Imported Deck',
        cards: valid,
      };
      set(changeSavedDecks(get().savedDecks, (decks) => [...decks, saved]));
      return saved.id;
    },

    undoDeck: () =>
      set((current) => {
        if (current.deckHistory.length === 0) return current;
        const deckHistory = current.deckHistory.slice();
        const deck = deckHistory.pop();
        if (!deck) return current;
        return { deck, deckHistory };
      }),

    saveDeck: () =>
      set((current) => {
        const id = current.currentDeckId ?? newId();
        const name = current.deckName.trim() || 'New Deck';
        const saved: SavedDeck = { id, name, cards: [...current.deck] };
        const result = changeSavedDecks(current.savedDecks, (decks) =>
          decks.some((deck) => deck.id === id)
            ? decks.map((deck) => (deck.id === id ? saved : deck))
            : [...decks, saved],
        );
        // Not stored: the deck still counts as changed, so Save can be tried again.
        if (result.decksNotSaved) return { ...result, currentDeckId: id, deckName: name };
        return {
          ...result,
          currentDeckId: id,
          deckName: name,
          deckBaseline: { name, cards: saved.cards },
          deckHistory: [],
        };
      }),

    loadDeck: (id) =>
      set((current) => {
        const saved = current.savedDecks.find((deck) => deck.id === id);
        if (!saved) return current;
        return {
          deck: [...saved.cards],
          deckName: saved.name,
          currentDeckId: saved.id,
          deckBaseline: { name: saved.name, cards: [...saved.cards] },
          deckHistory: [],
        };
      }),

    deleteDeck: (id) =>
      set((current) => {
        const result = changeSavedDecks(current.savedDecks, (decks) =>
          decks.filter((deck) => deck.id !== id),
        );
        const { savedDecks } = result;
        if (current.currentDeckId !== id) return result;
        const first = [...savedDecks].sort((a, b) => a.name.localeCompare(b.name))[0];
        if (first) {
          return {
            ...result,
            deck: [...first.cards],
            deckName: first.name,
            currentDeckId: first.id,
            deckBaseline: { name: first.name, cards: [...first.cards] },
            deckHistory: [],
          };
        }
        return {
          ...result,
          deck: [],
          deckName: 'New Deck',
          currentDeckId: null,
          deckBaseline: { name: 'New Deck', cards: [] },
          deckHistory: [],
        };
      }),

    newDeck: () =>
      set(() => ({
        deck: [],
        deckName: 'New Deck',
        currentDeckId: null,
        deckBaseline: { name: 'New Deck', cards: [] },
        deckHistory: [],
      })),
  };
});

applyAnimationsClass(useGameStore.getState().animations);
setAnimationsEnabled(useGameStore.getState().animations);

/** Keeps the game on the board in the browser's storage after every action, until it is over. */
useGameStore.subscribe((store, previous) => {
  const { state, battleDecks, showBotHand, unfinished } = store;
  if (!battleDecks || replay.seed !== state.seed) return;
  const over = state.phase === 'game-over';
  const peeking = showBotHand && !replay.peeked && !over;
  if (state === previous.state && battleDecks === previous.battleDecks && !peeking) return;
  if (over && state.tie) return; // its tiebreaker starts at once and takes its place
  if (peeking) replay.peeked = true;
  const slot = slotOf(battleDecks);
  let kept: SavedGame | null;
  if (over) {
    clearSavedGame(slot, replay.seed);
    kept = readSavedGame(slot);
  } else {
    const turn = state.phase === 'setup' ? 0 : state.turnNumber;
    kept = writeSavedGame({ openedAt, replay, decks: battleDecks, turn, position: positionOf(state) });
  }
  useGameStore.setState({ unfinished: { ...unfinished, [slot]: kept } });
});

// Another tab played on, finished or started a game: offer what is stored now.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    const slots = event.key === null ? GAME_SLOTS : [slotOfKey(event.key)];
    for (const slot of slots) {
      if (!slot) continue;
      useGameStore.setState(({ unfinished }) => ({ unfinished: { ...unfinished, [slot]: readSavedGame(slot) } }));
    }
  });
}
