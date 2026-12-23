import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { handOrder } from './handOrder';

describe('hand order', () => {
  it('starts in the order the cards came', () => {
    expect(handOrder([], ['a', 'b', 'a', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('keeps a stack in place when its first copy is played', () => {
    expect(handOrder(['a', 'b', 'c'], ['b', 'a', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('closes the gap when the last copy is played, and puts new cards at the end', () => {
    expect(handOrder(['a', 'b', 'c'], ['b', 'c'])).toEqual(['b', 'c']);
    expect(handOrder(['a', 'b'], ['d', 'b', 'a', 'c'])).toEqual(['a', 'b', 'd', 'c']);
  });
});
