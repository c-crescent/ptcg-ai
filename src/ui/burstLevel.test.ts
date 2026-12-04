import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { burstLevel, burstMs } from './burstLevel';

describe('impact burst strength', () => {
  it('goes up one step every 100 damage and stops at 300', () => {
    expect([10, 99, 100, 199, 200, 299, 300, 600].map(burstLevel)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
  });

  it('lasts longer the stronger it is, counting the last shock ring', () => {
    expect([60, 160, 260, 330].map(burstMs)).toEqual([450, 550, 810, 1120]);
  });
});
