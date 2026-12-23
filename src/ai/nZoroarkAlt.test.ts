import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CARD_DB } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import { setSwitches } from './exp';
import { strategyFor } from './strategy/decks';
import { nZoroark } from './strategy/nZoroark';
import { nZoroarkAlt } from './strategy/nZoroarkAlt';
import { deckProblems } from './strategy/validate';

describe("N's Zoroark, the alternative plan", () => {
  let before: string[];
  beforeEach(() => {
    before = setSwitches([]);
  });
  afterEach(() => {
    setSwitches(before);
  });

  it('is played only with its switch on, and by no other deck', () => {
    expect(strategyFor('N Zoroark')).toBe(nZoroark);
    setSwitches(['zoroAltPlan']);
    expect(strategyFor('N Zoroark')).toBe(nZoroarkAlt);
    expect(strategyFor('Dragapult')?.deck).toBe('Dragapult');
  });

  it("names only the deck's cards", () => {
    const deck = OPPONENT_DECKS.find((d) => d.name === 'N Zoroark')!;
    const names = deck.cards.map((id) => CARD_DB[id].name);
    expect(deckProblems(nZoroarkAlt, names)).toEqual([]);
  });
});
