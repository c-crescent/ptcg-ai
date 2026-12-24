import { applyAction, createInitialState, type Action } from '../../engine/actions';
import { takeWhy } from '../why';
import { actionText, boardText, gameDecks, optionsFor, seating } from './gameReplay';
import { scanGame, type MisplayKind } from './misplays';
import { playTraced } from './record';

/**
 * One self-play game of a deck with the misplay checks run on it, for scripts/deck-checks.mjs: every flag of the deck
 * under test, won or lost, with its whole turn to read.
 */

export interface CheckedFlag {
  deck: string;
  opp: string;
  seed: number;
  game: number;
  move: number;
  turn: number;
  kind: MisplayKind;
  detail: string;
  /** The board at the start of the turn and its moves, with the bot's reasons. */
  text: string;
}

export { KINDS } from './misplays';

export function checkGame(
  deck: string,
  opp: string,
  game: number,
  seed: number,
): { flags: CheckedFlag[]; moves: Action[] } {
  const { trace } = playTraced(deck, opp, game, seed);
  return { flags: readFlags(deck, opp, game, seed, trace), moves: trace.moves };
}

function readFlags(
  deck: string,
  opp: string,
  game: number,
  seed: number,
  trace: { moves: Action[]; why?: Record<number, string> },
): CheckedFlag[] {
  takeWhy();
  const decks = gameDecks(deck, opp, game);
  const options = optionsFor(decks);
  const { seat } = seating(game);
  const { flags } = scanGame(seed + game, options, trace.moves, seat);
  if (!flags.length) return [];

  // Every flagged turn as text, in one pass over the game.
  const texts = new Map<number, string>();
  const starts = new Set(flags.map((flag) => flag.turnStart));
  const marks = new Set(flags.map((flag) => flag.move));
  let state = createInitialState(seed + game, options);
  let at = -1;
  let key = '';
  let lines: string[] = [];
  const close = () => {
    if (at >= 0) texts.set(at, lines.join('\n'));
    at = -1;
  };
  trace.moves.forEach((action, m) => {
    const now = `${state.turn}:${state.turnNumber}`;
    if (at >= 0 && state.phase === 'main' && now !== key) close();
    if (starts.has(m)) {
      close();
      at = m;
      key = now;
      lines = [boardText(state, decks), ''];
    }
    if (at >= 0) {
      const why = trace.why?.[m];
      lines.push(
        `${m}. ${decks[action.player]}: ${actionText(state, action)}${marks.has(m) ? '  <-- flagged' : ''}` +
          (why ? `\n     why: ${why}` : ''),
      );
    }
    state = applyAction(state, action);
  });
  close();
  return flags.map(({ kind, move, turn, turnStart, detail }) => ({
    ...{ deck, opp, seed, game, move, turn, kind, detail },
    text: texts.get(turnStart) ?? '',
  }));
}

/**
 * The first turn two builds of the bot played differently in the same game: the board, the moves both made, then what
 * each did for the rest of that turn. Null when the games are the same.
 */
export function firstDifference(
  deck: string,
  opp: string,
  game: number,
  seed: number,
  before: Action[],
  after: Action[],
): { move: number; turn: number; player: string; text: string } | null {
  const same = (m: number) => JSON.stringify(before[m]) === JSON.stringify(after[m]);
  let at = 0;
  while (at < Math.max(before.length, after.length) && same(at)) at += 1;
  if (at >= Math.max(before.length, after.length)) return null;
  const decks = gameDecks(deck, opp, game);
  let state = createInitialState(seed + game, optionsFor(decks));
  let key = '';
  let shared: string[] = [];
  const line = (m: number, action: Action) =>
    `${m}. ${decks[action.player]}: ${actionText(state, action)}`;
  const turnOf = () => `${state.turn}:${state.turnNumber}`;
  const open = () => {
    if (state.phase !== 'main' || turnOf() === key) return;
    key = turnOf();
    shared = [boardText(state, decks), ''];
  };
  for (let m = 0; m < at; m += 1) {
    open();
    shared.push(line(m, before[m]));
    const next = applyAction(state, before[m]);
    if (next === state) throw new Error(`move ${m} is rejected: the engine has changed`);
    state = next;
  }
  open();
  const split = state;
  const player = decks[(after[at] ?? before[at]).player];
  const rest = (moves: Action[]) => {
    state = split;
    const lines: string[] = [];
    for (let m = at; m < moves.length; m += 1) {
      if (state.phase === 'main' && turnOf() !== key) break;
      lines.push(line(m, moves[m]));
      const next = applyAction(state, moves[m]);
      if (next === state) {
        lines.push('   (rejected: the engine has changed)');
        break;
      }
      state = next;
    }
    return lines.join('\n');
  };
  const text = `${shared.join('\n')}\n\n--- before\n${rest(before)}\n\n--- after\n${rest(after)}`;
  return { move: at, turn: split.turnNumber, player, text };
}
