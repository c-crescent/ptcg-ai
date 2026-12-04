import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { allowlist, entryId, scanMissing } from '../../scripts/missing-effects.mjs';

// Every card with rules text needs engine code. `scripts/missing-effects.allow.json` lists the cards still to
// build; building one means removing it from the list (`node scripts/missing-effects.mjs --write`).
describe('card effect coverage', () => {
  const missing = scanMissing().map(entryId);
  const allowed = new Set(allowlist());

  it('every card in the pool has code or is on the allowlist', () => {
    expect(missing.filter((id) => !allowed.has(id))).toEqual([]);
  });

  it('the allowlist holds only cards that still have no code', () => {
    const still = new Set(missing);
    expect([...allowed].filter((id) => !still.has(id))).toEqual([]);
  });
});
