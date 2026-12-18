import { applyAction, createInitialState, type Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { boardChance } from '../evalModel';
import type { StartOptions } from './gameReplay';

/**
 * Turning points: where a lost game was lost, by the learned eval (src/ai/evalModel.ts, `boardChance`: the win chance
 * with whose turn it is left out, so 50% is an even board), for every lost game, flagged or not. The misplay counters only see the misplays they know; this sees every turn after which the subject's win
 * chance fell. Each of the subject's turns is scored from the start of that turn to the start of its next one (the
 * opponent's reply included), so both ends have the same player to move and a turn that left an attacker open shows
 * up when it is Knocked Out. A turning point is a lead to read, not a misplay: a good opponent's turn also drops it.
 *
 * Also sorts each lost game into one cause (`lossCause`), so the digest can say where the losses come from.
 */

/** The subject's win chance at the start of one of its own turns. */
export interface CurvePoint {
  /** The first move of the turn. */
  move: number;
  turn: number;
  chance: number;
  /** Prizes taken so far, by the subject and by the opponent. */
  mine: number;
  theirs: number;
}

export interface WinCurve {
  /** The start of each of the subject's turns, then the game's end. */
  points: CurvePoint[];
  /** The subject's own turn (1 = its first) on which it first attacked (0: never). */
  firstAttack: number;
}

/** A turn of the subject after which its win chance fell. */
export interface TurningPoint {
  move: number;
  turn: number;
  from: number;
  to: number;
  drop: number;
  /** Prizes each side took between the start of this turn and the start of the next. */
  took: { mine: number; theirs: number };
}

const prizes = (s: GameState, p: PlayerId) => 6 - s.players[p].prizes.length;

/** Plays a recorded game back and scores the start of each of `seat`'s turns, and the end. */
export function winCurve(
  seed: number,
  options: StartOptions,
  moves: Action[],
  seat: PlayerId,
): WinCurve {
  const other: PlayerId = seat === 'player' ? 'bot' : 'player';
  const point = (s: GameState, move: number): CurvePoint => ({
    move,
    turn: s.turnNumber,
    chance: boardChance(s, seat),
    mine: prizes(s, seat),
    theirs: prizes(s, other),
  });
  const points: CurvePoint[] = [];
  let firstAttack = 0;
  let own = 0;
  let turnKey = '';
  let state = createInitialState(seed, options);
  for (let m = 0; m < moves.length; m += 1) {
    const key = `${state.turn}:${state.turnNumber}`;
    if (state.phase === 'main' && key !== turnKey) {
      turnKey = key;
      if (state.turn === seat) {
        own += 1;
        points.push(point(state, m));
      }
    }
    const action = moves[m];
    if (action.type === 'Attack' && action.player === seat && !firstAttack) firstAttack = own;
    state = applyAction(state, action);
  }
  points.push(point(state, moves.length));
  return { points, firstAttack };
}

/** The subject's turns that lowered its win chance most, biggest drop first. */
export function turningPoints(curve: WinCurve, count = 2, minDrop = 0.1): TurningPoint[] {
  const out: TurningPoint[] = [];
  for (let k = 0; k + 1 < curve.points.length; k += 1) {
    const a = curve.points[k];
    const b = curve.points[k + 1];
    const drop = a.chance - b.chance;
    if (drop < minDrop) continue;
    out.push({
      move: a.move,
      turn: a.turn,
      from: a.chance,
      to: b.chance,
      drop,
      took: { mine: b.mine - a.mine, theirs: b.theirs - a.theirs },
    });
  }
  return out.sort((x, y) => y.drop - x.drop || x.move - y.move).slice(0, count);
}

export const CAUSES = {
  deckOut: 'drew from an empty deck',
  benchOut: 'no Pokemon left to promote',
  noAttack: 'no attack before its own turn 4 (a slow start or a bricked hand)',
  threwLead: 'was at 60%+ at the start of a turn, then lost',
  neverAhead: 'never above 50% at the start of a turn',
  close: 'about even, then lost the Prize race',
} as const;

export type LossCause = keyof typeof CAUSES;

/** One cause for a lost game, the first that fits in the order of CAUSES. `ended` is the game record's. */
export function lossCause(curve: WinCurve, ended: string): LossCause {
  if (ended === 'deckout') return 'deckOut';
  if (ended === 'benchout') return 'benchOut';
  if (curve.firstAttack === 0 || curve.firstAttack > 3) return 'noAttack';
  // (The end point is the lost position, not the start of a turn.)
  const starts = curve.points.slice(0, -1).map((p) => p.chance);
  if (starts.some((c) => c >= 0.6)) return 'threwLead';
  if (starts.every((c) => c <= 0.5)) return 'neverAhead';
  return 'close';
}
