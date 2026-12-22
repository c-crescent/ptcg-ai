import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { OPPONENT_DECKS } from '../opponents';
import { CARD_LIST } from './data';
import { checkDeckRules, deckProblem, isAceSpec, isRadiant } from './deckRules';

const aceSpecs = CARD_LIST.filter(isAceSpec);

describe('deck rules', () => {
  it('says why a deck cannot be played: not 60 known cards, or no Basic Pokémon', () => {
    const { cards } = OPPONENT_DECKS[0];
    const energy = CARD_LIST.find((card) => card.supertype === 'Energy')!.id;
    expect(deckProblem(cards)).toBeNull();
    expect(deckProblem(cards.slice(1))).toMatch('59 cards');
    expect(deckProblem([...cards, energy])).toMatch('61 cards');
    expect(deckProblem([...cards.slice(1), 'GONE-1'])).toMatch('59 cards');
    expect(deckProblem(Array(60).fill(energy))).toMatch('no Basic');
  });

  it('finds ACE SPEC cards in the data', () => {
    expect(aceSpecs.length).toBeGreaterThan(1);
  });

  it('accepts a deck with one ACE SPEC', () => {
    expect(checkDeckRules([aceSpecs[0].id]).issues).toEqual([]);
  });

  it('flags two different ACE SPEC cards, and two copies of one', () => {
    const different = checkDeckRules([aceSpecs[0].id, aceSpecs[1].id]);
    expect(different.issues).toEqual(['2 ACE SPEC cards (limit 1)']);
    expect([...different.flaggedIds].sort()).toEqual([aceSpecs[0].id, aceSpecs[1].id].sort());
    expect(checkDeckRules([aceSpecs[0].id, aceSpecs[0].id]).issues).toHaveLength(1);
  });

  it('recognises Radiant Pokémon by name or tag', () => {
    const radiant = { id: 'x', name: 'Radiant Greninja', supertype: 'Pokemon' as const };
    expect(isRadiant(radiant)).toBe(true);
    expect(isRadiant({ ...radiant, name: 'Greninja' })).toBe(false);
    expect(isRadiant({ ...radiant, name: 'Greninja', tags: ['Radiant'] })).toBe(true);
    expect(isRadiant({ ...radiant, supertype: 'Trainer' })).toBe(false);
  });
});
