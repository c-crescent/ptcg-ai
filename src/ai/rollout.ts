import { applyAction, type Action } from '../engine/actions';
import { cloneState } from '../engine/clone';
import { mulberry32Step, shuffle } from '../engine/rng';
import type { GameState, PlayerId } from '../engine/types';
import { other } from '../engine/helpers';
import { actingPlayer, greedyAction } from './bot';

/**
 * Determinized Monte Carlo for the end-of-turn decision: with an Attack available, try the greedy move and each
 * Attack (or passing) by playing the greedy bot on both sides through the opponent's next turn, on a guess at the
 * hidden cards. The same guesses for every candidate, so the comparison is paired. Greedy keeps ties.
 */
const ROLLOUTS = 6;
const STEP_CAP = 300;
let searching = false; // the rollouts call greedyAction, never this, but a guard keeps a future caller honest

const prizesTaken = (s: GameState, p: PlayerId) => 6 - s.players[p].prizes.length;

function score(s: GameState, me: PlayerId): number {
  if (s.phase === 'game-over') return s.winner === me ? 10 : s.winner ? -10 : 0;
  return prizesTaken(s, me) - prizesTaken(s, other(me));
}

/** A state consistent with what `me` can see: the cards they can't see are dealt again. */
export function determinize(state: GameState, me: PlayerId, seed: number): GameState {
  const s = cloneState(state);
  s.rngState = seed;
  const opp = s.players[other(me)];
  const mine = s.players[me];
  const redeal = (pool: string[], parts: string[][]) => {
    const cards = shuffle(pool, s);
    let at = 0;
    for (const part of parts) {
      part.splice(0, part.length, ...cards.slice(at, at + part.length));
      at += part.length;
    }
  };
  redeal([...opp.hand, ...opp.deck, ...opp.prizes], [opp.hand, opp.deck, opp.prizes]);
  redeal([...mine.deck, ...mine.prizes], [mine.deck, mine.prizes]);
  return s;
}

function rollout(state: GameState, me: PlayerId, first: Action, seed: number): number {
  let s = determinize(state, me, seed);
  const stop = s.turnNumber + 2;
  let action: Action | null = first;
  for (let i = 0; i < STEP_CAP && s.phase !== 'game-over'; i += 1) {
    action ??= greedyAction(s, actingPlayer(s));
    const next = applyAction(s, action);
    action = null;
    if (next === s) break; // rejected: judge the position as it stands
    s = next;
    if (s.turnNumber >= stop && s.phase === 'main' && !s.pendingChoice && !s.pendingSearch) break;
  }
  return score(s, me);
}

/** The greedy move, each Attack and passing (those the engine accepts), or null when no Attack is possible. */
export function candidateMoves(state: GameState, me: PlayerId, greedy: Action): Action[] | null {
  const attacks = (state.players[me].active?.card.attacks ?? []).map((_, attackIndex): Action => ({
    type: 'Attack',
    player: me,
    attackIndex,
  }));
  const candidates = [greedy, ...attacks, { type: 'EndTurn', player: me } as Action].filter(
    (a, i, all) =>
      all.findIndex((b) => JSON.stringify(b) === JSON.stringify(a)) === i &&
      (i === 0 || applyAction(state, a) !== state),
  );
  return candidates.length < 2 || !attacks.some((a) => applyAction(state, a) !== state)
    ? null
    : candidates;
}

/** The searched move, or null to leave the decision to the greedy bot. */
export function searchAction(state: GameState, me: PlayerId, greedy: Action): Action | null {
  if (searching || state.phase !== 'main' || state.turn !== me || actingPlayer(state) !== me)
    return null;
  if (state.pendingChoice || state.pendingSearch || state.pendingAttach || state.pendingConfirm)
    return null;
  const candidates = candidateMoves(state, me, greedy);
  if (!candidates) return null;
  searching = true;
  try {
    const [base] = mulberry32Step(state.rngState);
    const seeds = Array.from({ length: ROLLOUTS }, (_, i) => Math.floor(base * 2 ** 31) + i * 7919);
    let best = greedy;
    let bestScore = -Infinity;
    for (const c of candidates) {
      const mean = seeds.reduce((sum, seed) => sum + rollout(state, me, c, seed), 0) / ROLLOUTS;
      if (mean > bestScore + 1e-9) [best, bestScore] = [c, mean];
    }
    return best;
  } finally {
    searching = false;
  }
}
