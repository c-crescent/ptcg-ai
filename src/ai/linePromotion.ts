import { freshTurnFlags } from '../engine/actions';
import type { GameState, PlayerId } from '../engine/types';
import type { Line } from './koPlan';
import { reachedLines } from './tutorLine';

/**
 * The Benched Pokemon to promote after a Knock Out: the one whose best Knock Out line next turn, with the hand as it is,
 * takes the most Prizes and then gives up the fewest to the reply. Null when none has a line. With `findersForKnockOut` in
 * the plan, also by what they and a tutor Ability find (a Roserade went up with Hilda in hand, which brought the Benched
 * Garchomp ex its Energy: 3 Prizes, Mega Lucario game 0 of seed 11000, turn 12).
 */
export function linePromotion(state: GameState, me: PlayerId): number | null {
  if (state.turn === me) return null;
  const side = state.players[me];
  let best: { index: number; line: Line } | null = null;
  side.bench.forEach((_, index) => {
    const bench = side.bench.slice();
    const [active] = bench.splice(index, 1);
    const next: GameState = {
      ...state,
      phase: 'main',
      turn: me,
      turnNumber: state.turnNumber + 1,
      turnFlags: freshTurnFlags(),
      pendingPromotions: [],
      players: { ...state.players, [me]: { ...side, active, bench } },
    };
    for (const line of reachedLines(next, me)) {
      if (!best || compare(line, best.line) > 0) best = { index, line };
    }
  });
  return (best as { index: number } | null)?.index ?? null;
}

const compare = (a: Line, b: Line): number =>
  Number(a.wins) - Number(b.wins) || a.prizes - b.prizes || b.gives - a.gives || b.cost - a.cost;
