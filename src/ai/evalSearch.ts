import { applyAction, type Action } from '../engine/actions';
import type { GameState, PlayerId } from '../engine/types';
import { evaluate } from './evalModel';
import { actingPlayer, greedyAction } from './bot';
import { candidateMoves, determinize } from './rollout';

/**
 * Like rollout.ts, but each candidate is played out only to the end of my own turn (the greedy bot finishes it) and
 * the position then gets the learned score of evalModel.ts. A few guesses at my own draws and flips, the same for every candidate.
 */
const GUESSES = 4;
const STEP_CAP = 100;

function turnEndValue(state: GameState, me: PlayerId, first: Action, seed: number): number {
  let s = determinize(state, me, seed);
  let action: Action | null = first;
  for (let i = 0; i < STEP_CAP && s.phase !== 'game-over'; i += 1) {
    const next = applyAction(s, action ?? greedyAction(s, actingPlayer(s)));
    action = null;
    if (next === s) break; // rejected: judge the position as it stands
    s = next;
    if (s.turn !== me && s.phase === 'main' && !s.pendingChoice && !s.pendingSearch) break;
  }
  return s.phase === 'game-over' ? (s.winner === me ? 10 : s.winner ? -10 : 0) : evaluate(s, me);
}

/** The searched move, or null to leave the decision to the greedy bot. */
export function evalSearchAction(state: GameState, me: PlayerId, greedy: Action): Action | null {
  if (state.phase !== 'main' || state.turn !== me || actingPlayer(state) !== me) return null;
  if (state.pendingChoice || state.pendingSearch || state.pendingAttach || state.pendingConfirm)
    return null;
  const candidates = candidateMoves(state, me, greedy);
  if (!candidates) return null;
  let best = greedy;
  let bestValue = -Infinity;
  for (const c of candidates) {
    let sum = 0;
    for (let i = 0; i < GUESSES; i += 1)
      sum += turnEndValue(state, me, c, state.rngState + i * 7919 + 1);
    if (sum / GUESSES > bestValue + 1e-9) [best, bestValue] = [c, sum / GUESSES];
  }
  return best;
}
