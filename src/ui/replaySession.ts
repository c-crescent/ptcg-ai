/**
 * Replays: a game recorded by the store (its seed, how it was created and every accepted action) is played back
 * into a list of positions, one per action, so the board can show any moment of it. Pure; the store holds the
 * position being viewed and the board draws it.
 */
import { applyAction, createInitialState, type Action, type NewGameOptions } from '../engine/actions';
import type { GameState, PlayerId } from '../engine/types';
import { splitLogByTurn } from './historyLog';

export interface ReplayData {
  seed: number;
  options: NewGameOptions;
  actions: Action[];
}

export interface ReplayTimeline {
  data: ReplayData;
  /** `states[k]` is the game after the first k actions (`states[0]` is the game as created). */
  states: GameState[];
  /** The log's turn number (0 = setup) at each position. */
  turnAt: number[];
  /** The first position of each turn: `turnStarts[t]` is where turn t begins (setup is turn 0). */
  turnStarts: number[];
  /** Set when an action was rejected: the engine has changed since the game was recorded. The timeline stops there. */
  divergedAt: number | null;
}

/**
 * The recording out of what the player gave: an exported log (its `Replay:` line) or the recording's JSON itself.
 * Throws an Error whose message can be shown to the player.
 */
export function parseReplay(text: string): ReplayData {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Nothing to read: paste a log or choose a file.');
  const line = trimmed.split('\n').find((l) => l.startsWith('Replay: '));
  const json = line ? line.slice('Replay: '.length) : trimmed.startsWith('{') ? trimmed : null;
  if (json === null) {
    throw new Error(
      'This log has no "Replay:" line. Only logs exported from the board after replays were recorded can be played back.',
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('The replay data is damaged (it is not valid JSON).');
  }
  const data = parsed as Partial<ReplayData> | null;
  if (
    !data ||
    typeof data.seed !== 'number' ||
    !Array.isArray(data.actions) ||
    data.actions.some((a) => !a || typeof (a as Action).type !== 'string')
  ) {
    throw new Error('The replay data is incomplete: it needs a seed and a list of actions.');
  }
  return { seed: data.seed, options: data.options ?? {}, actions: data.actions };
}

/** Plays the whole recording, keeping the game after every action. */
export function buildTimeline(data: ReplayData): ReplayTimeline {
  const states: GameState[] = [createInitialState(data.seed, data.options)];
  let divergedAt: number | null = null;
  for (let index = 0; index < data.actions.length; index += 1) {
    const before = states[index];
    const after = applyAction(before, data.actions[index]);
    if (after === before) {
      divergedAt = index;
      break;
    }
    states.push(after);
  }
  const turnAt = states.map((state) => splitLogByTurn(state.log).length - 1);
  const turnStarts: number[] = [];
  turnAt.forEach((turn, step) => {
    while (turnStarts.length <= turn) turnStarts.push(step);
  });
  return { data, states, turnAt, turnStarts, divergedAt };
}

/** The position `direction` turns away: the start of the turn (or, going back from mid-turn, of this one). */
export function turnJump(timeline: ReplayTimeline, step: number, direction: 1 | -1): number {
  const turn = timeline.turnAt[step];
  if (direction === 1) {
    const next = timeline.turnStarts[turn + 1];
    return next ?? timeline.states.length - 1;
  }
  const start = timeline.turnStarts[turn];
  return step > start ? start : (timeline.turnStarts[turn - 1] ?? 0);
}

/** The log lines the action leading to this position added. */
export function stepLines(timeline: ReplayTimeline, step: number): string[] {
  if (step === 0) return [];
  return timeline.states[step].log.slice(timeline.states[step - 1].log.length);
}

const other = (id: string) => (id === 'player' ? 'bot' : id === 'bot' ? 'player' : id);

/** A log line with the two players' names swapped. */
export const flipLine = (line: string): string =>
  // ("Each player" means both of them.)
  line.replace(/(?<!\bEach )\b(player|bot)\b/g, (word) => other(word));

/**
 * The game seen from the other side: the two players swap places everywhere (their state, whose turn it is, who
 * owns what, who a pending question is for, the log's wording), so the board, which always draws "player" at the
 * bottom, shows the other player's side as theirs, with their hand face up and the rest hidden.
 */
export function flipState(state: GameState): GameState {
  const flip = (value: unknown, key?: string): unknown => {
    if (typeof value === 'string') return other(value);
    if (Array.isArray(value)) return value.map((item) => flip(item));
    if (value && typeof value === 'object') {
      // Card definitions hold no players.
      if (key === 'card') return value;
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [other(k), flip(v, k)] as const),
      );
    }
    return value;
  };
  // Only the fields that are players or hold them; strings elsewhere (card ids, names) must stay as they are.
  const { log, ...rest } = state;
  const flipped = Object.fromEntries(
    Object.entries(rest).map(([k, v]) => [k, FLIP_FIELDS.has(k) ? flip(v, k) : v] as const),
  ) as unknown as GameState;
  flipped.log = log.map(flipLine);
  return flipped;
}

/** The GameState fields that are, or contain, a player id. */
const FLIP_FIELDS: ReadonlySet<string> = new Set([
  'lastAttack',
  'knockedOutNames',
  'attackLog',
  'deckNames',
  'deckLists',
  'handShuffles',
  'handDiscards',
  'lastPlayed',
  'lastAbility',
  'players',
  'turn',
  'winner',
  'stadiumOwner',
  'firstPlayer',
  'setup',
  'knockedOutTurn',
  'pendingPromotions',
  'promotionResume',
  'pendingSearch',
  'pendingChoice',
  'choiceQueue',
  'pendingAttach',
  'pendingConfirm',
  'playZone',
]);

/** The game as seen from `side`. */
export function viewFrom(state: GameState, side: PlayerId): GameState {
  return side === 'player' ? state : flipState(state);
}
