import { applyAction, type Action } from '../../engine/actions';
import type { PlayerId } from '../../engine/types';
import { actingPlayer, chooseAction } from '../bot';
import { keepWhy, takeWhy } from '../why';
import {
  actionText,
  describeMove,
  matchesMove,
  optionsFor,
  replayMoves,
  type MovePattern,
  type StartOptions,
} from '../tune/gameReplay';

/**
 * Puzzles: positions from real games where the bot misplayed, with the move it should (or shouldn't) make. One file
 * per deck (`<deck>.json`, an array), written by `node scripts/puzzle.mjs save` from a digest lead, a self-play trace
 * or an exported game log. `puzzles.test.ts` checks every puzzle that isn't `open`; `node scripts/puzzle.mjs run`
 * reports all of them with what the bot plays and why.
 *
 * Unlike a win rate, a puzzle is exact: a fix is kept when it solves its puzzle and breaks none of the others.
 * A new puzzle is `open` (the bot still gets it wrong); drop `open` once a fix solves it.
 */
export interface Puzzle {
  /** Unique across the files, e.g. `dragapult-boss-no-attack`. */
  id: string;
  /** The misplay, in words. */
  note: string;
  /** The deck of the side to move (the file it is in). */
  deck: string;
  seed: number;
  /** The decks by seat, by name (src/opponents/decks). */
  decks?: Record<PlayerId, string>;
  /** Or the whole start options (a custom deck from an exported log). */
  options?: StartOptions;
  /** The moves of the game up to the position. */
  moves: Action[];
  /** `move`: the bot's next move is judged; `turn`: every move it makes until its turn ends. */
  scope: 'move' | 'turn';
  /** A move that must be made (in `turn`: at least once). */
  expect?: MovePattern;
  /** A move that must not be made. */
  avoid?: MovePattern;
  /** Not solved yet: reported, not tested. */
  open?: boolean;
  /** When it was added (YYYY-MM-DD). */
  added?: string;
  /** Where it came from (a run label and game, or a log file). */
  source?: string;
}

const files = import.meta.glob<Puzzle[]>('./*.json', { eager: true, import: 'default' });

export const PUZZLES: Puzzle[] = Object.values(files).flat();

export interface Solution {
  solved: boolean;
  /** Whose move it was. */
  player: PlayerId;
  /** The bot's moves, in card names, each with why it made it when `explain` is on. */
  played: string[];
  /** Why it failed (an `expect` never made, an `avoid` made). */
  problem?: string;
}

export function solve(puzzle: Puzzle, explain = false): Solution {
  const options = puzzle.options ?? optionsFor(puzzle.decks!);
  let state = replayMoves(puzzle.seed, options, puzzle.moves);
  const player = actingPlayer(state);
  const turn = state.turnNumber;
  const played: string[] = [];
  let found = false;
  let avoided: string | null = null;
  keepWhy(explain);
  try {
    for (let step = 0; step < 200 && state.phase !== 'game-over'; step += 1) {
      const who = actingPlayer(state);
      if (puzzle.scope === 'turn' && state.turnNumber !== turn && state.phase === 'main') break;
      takeWhy();
      const action = chooseAction(state, who);
      const why = takeWhy();
      if (who === player) {
        const desc = describeMove(state, action);
        const text = actionText(state, action);
        played.push(explain && why ? `${text}   (why: ${why})` : text);
        if (puzzle.expect && matchesMove(desc, puzzle.expect)) found = true;
        if (puzzle.avoid && !avoided && matchesMove(desc, puzzle.avoid)) avoided = text;
      }
      if (puzzle.scope === 'move') break;
      const next = applyAction(state, action);
      if (next === state) break;
      state = next;
    }
  } finally {
    keepWhy(false);
  }
  const problem =
    puzzle.expect && !found
      ? `expected ${JSON.stringify(puzzle.expect)}`
      : avoided
        ? `made ${avoided}, to avoid ${JSON.stringify(puzzle.avoid)}`
        : undefined;
  return { solved: !problem, player, played, problem };
}
