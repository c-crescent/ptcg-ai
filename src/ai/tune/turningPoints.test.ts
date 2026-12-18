import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { eachRow } from '../../eachRow';
import { replayMoves, optionsFor } from './gameReplay';
import { PUZZLES } from '../puzzles/puzzles';
import { boardChance, winChance } from '../evalModel';
import weights from '../evalWeights.json';
import {
  lossCause,
  turningPoints,
  winCurve,
  type CurvePoint,
  type WinCurve,
} from './turningPoints';

/** A curve from win chances at the start of the subject's turns (the last one is the end). */
const curve = (chances: number[], firstAttack = 2): WinCurve => ({
  points: chances.map((chance, k): CurvePoint => ({
    move: 10 * k,
    turn: 2 * k + 1,
    chance,
    mine: k,
    theirs: 2 * k,
  })),
  firstAttack,
});

const logit = (p: number) => Math.log(p / (1 - p));

describe('turning points', () => {
  it('picks the turns with the biggest fall, and skips small ones', () => {
    const points = turningPoints(curve([0.5, 0.55, 0.2, 0.15, 0]), 2);
    expect(points.map((p) => [p.move, +p.drop.toFixed(2)])).toEqual([
      [10, 0.35],
      [30, 0.15],
    ]);
    expect(points[0].took).toEqual({ mine: 1, theirs: 2 });
    expect(turningPoints(curve([0.5, 0.45, 0.4]))).toEqual([]);
  });
  it('sorts a lost game into the first cause that fits', () => {
    eachRow(
      [
        [[0.5, 0.4, 0], 2, 'deckout', 'deckOut'],
        [[0.5, 0.4, 0], 2, 'benchout', 'benchOut'],
        [[0.7, 0.4, 0], 0, 'prizes', 'noAttack'],
        [[0.5, 0.65, 0], 4, 'prizes', 'noAttack'],
        [[0.5, 0.65, 0.2, 0], 2, 'prizes', 'threwLead'],
        [[0.45, 0.3, 0.9], 2, 'prizes', 'neverAhead'],
        [[0.45, 0.55, 0.3, 0], 3, 'prizes', 'close'],
      ] as const,
      (chances, first, ended, cause) =>
        expect(lossCause(curve([...chances], first), ended)).toBe(cause),
    );
  });
  it("scores a recorded game at the start of each of the subject's turns, with whose turn it is left out", () => {
    const puzzle = PUZZLES.find((p) => p.decks && p.moves.length > 40)!;
    const options = optionsFor(puzzle.decks!);
    const seat = puzzle.moves.find((m) => m.type === 'EndTurn')!.player;
    const { points } = winCurve(puzzle.seed, options, puzzle.moves, seat);
    expect(points.length).toBeGreaterThan(2);
    expect(points.at(-1)!.move).toBe(puzzle.moves.length);
    for (const point of points.slice(0, -1)) {
      const state = replayMoves(puzzle.seed, options, puzzle.moves, point.move);
      expect(state.turn).toBe(seat);
      expect(point.chance).toBeCloseTo(boardChance(state, seat), 9);
      // At the start of its own turn, the side to move gets exactly the toMove weight on top.
      const toMove = weights.w[weights.names.indexOf('toMove')];
      expect(logit(winChance(state, seat)) - logit(point.chance)).toBeCloseTo(toMove, 6);
    }
  });
});
