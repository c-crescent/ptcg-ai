import { expect, it as vitestIt } from 'vitest';
import { eachRow } from '../../eachRow';
import { it } from '../../testGroup';
import { env } from '../tune/harness';
import { PUZZLES, solve } from './puzzles';

/** Every solved puzzle stays solved (see puzzles.ts). One test for all of them, to keep the count low. */
it('puzzles: the bot plays every closed puzzle right', () => {
  const ids = PUZZLES.map((p) => p.id);
  expect(
    ids.filter((id, i) => ids.indexOf(id) !== i),
    'duplicate puzzle ids',
  ).toEqual([]);
  // (By id: a failing row is named in the message, and a puzzle's moves are too long to print.)
  eachRow(
    PUZZLES.filter((p) => !p.open).map((p) => p.id),
    (id) => {
      const puzzle = PUZZLES.find((p) => p.id === id)!;
      const result = solve(puzzle);
      expect(result.problem, `${puzzle.id}: played ${result.played.join(', ')}`).toBeUndefined();
    },
  );
});

// `node scripts/puzzle.mjs run [--id <id>]`: every puzzle, open ones too, with what the bot plays and why.
vitestIt.skipIf(!env.PUZZLES_REPORT)('puzzles report', () => {
  const only = env.PUZZLE_ID;
  const lines: string[] = [];
  let solved = 0;
  const shown = PUZZLES.filter((p) => !only || p.id === only);
  for (const puzzle of shown) {
    const result = solve(puzzle, true);
    if (result.solved) solved += 1;
    const status = result.solved
      ? puzzle.open
        ? 'SOLVED (still marked open: drop `open`)'
        : 'ok'
      : puzzle.open
        ? 'open'
        : 'FAILS';
    lines.push(
      `${status.padEnd(6)} ${puzzle.id} (${puzzle.deck}, ${puzzle.scope}): ${puzzle.note}`,
    );
    if (!result.solved || only) {
      if (result.problem) lines.push(`       ${result.problem}`);
      for (const move of result.played) lines.push(`       - ${move}`);
    }
  }
  lines.push(`${solved} of ${shown.length} solved`);
  for (const line of lines) console.log(`PUZZLE ${line}`);
});
