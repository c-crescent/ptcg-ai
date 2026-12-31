import { applyAction, type Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { judge, type Court, type Verdict } from './judge';
import { promote, reveals, sight, think, type Mind, type Thought } from './search';

/** The moves already planned, by the position each is for: a plan holds until a card is seen that nobody knew. */
const planned = new Map<string, Action>();
const MOST_PLANNED = 200;

/** The pilot's move, or null when the question isn't its own (setup, and what a card asks in the opponent's turn). */
export function pilotMove(
  state: GameState,
  me: PlayerId,
  mind: Mind,
  choose: (thought: Thought) => Action = (thought) => thought.action,
): Action | null {
  if (state.phase === 'promotion') return promote(state, me, mind)?.action ?? null;
  if (state.phase !== 'main' || state.turn !== me) return null;
  const known = planned.get(sight(state, me));
  if (known) return known;
  const thought = think(state, me, mind);
  if (!thought) return null;
  const action = choose(thought);
  if (action !== thought.action) return action;
  if (planned.size > MOST_PLANNED) planned.clear();
  let at = state;
  for (const step of thought.line) {
    const next = applyAction(at, step);
    // (Ending the turn is thought through again: the plan may only have run out of moves to look at.)
    if (at !== state && step.type !== 'EndTurn' && step.type !== 'Attack')
      planned.set(sight(at, me), step);
    if (next === at || reveals(at, next) || next.turn !== me || next.phase !== 'main') break;
    at = next;
  }
  return action;
}

/** Positions of lines already judged: the move to make there, or null where the usual play stands. */
const settled = new Map<string, Action | null>();

/**
 * The move of a line that beats the usual one (judge.ts), or null where the usual play stands: the caller makes it. A
 * line is judged once: its moves follow until a card is seen that nobody knew.
 */
export function judgedMove(
  state: GameState,
  me: PlayerId,
  court: Court,
  told?: (verdict: Verdict) => void,
): Action | null {
  if (state.phase !== 'promotion' && (state.phase !== 'main' || state.turn !== me)) return null;
  const next = settled.get(sight(state, me));
  if (next !== undefined) return next;
  const verdict = judge(state, me, court);
  told?.(verdict);
  if (settled.size > MOST_PLANNED) settled.clear();
  let at = state;
  for (const step of verdict.moves) {
    settled.set(sight(at, me), verdict.usual ? null : step);
    at = applyAction(at, step);
  }
  return verdict.usual ? null : (verdict.moves[0] ?? null);
}
