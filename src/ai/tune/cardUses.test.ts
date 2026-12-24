import { expect } from 'vitest';
import { it } from '../../testGroup';
import { PUZZLES } from '../puzzles/puzzles';
import { cardUses } from './cardUses';
import { seating } from './gameReplay';

it('counts every Energy, Trainer and attack of the deck under test once', () => {
  // (The first half of self-play game 14 against Basic Box, from its puzzle: nothing to play.)
  const { moves, seed } = PUZZLES.find((p) => p.id === 'zoro-box-pp-up')!;
  const [deck, opp, i] = ['N Zoroark', 'Basic Box', 14] as const;
  const text = cardUses([
    { label: 't', head: { deck, opp, seed: seed - i }, traces: [{ i, moves }] },
  ]);
  const rows = text.split('\n').flatMap((line) => {
    const [, times, what] = line.split(' | ').join('|').split('|');
    return Number(times) ? [{ times: Number(times), what }] : [];
  });
  const total = (test: RegExp) =>
    rows.filter((row) => test.test(row.what)).reduce((sum, row) => sum + row.times, 0);
  const made = (type: string) =>
    moves.filter((move) => move.type === type && move.player === seating(i).seat).length;
  expect(made('AttachEnergy')).toBeGreaterThan(0);
  expect(total(/^hand: /)).toBe(made('AttachEnergy'));
  expect(total(/^attack /)).toBe(made('Attack'));
  expect(total(/^retreat /)).toBe(made('Retreat'));
  expect(total(/^promote /)).toBe(made('Promote'));
});
