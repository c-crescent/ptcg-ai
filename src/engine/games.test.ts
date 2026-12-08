import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { parseDeckList } from '../cards/decklist';
import { OPPONENT_DECKS } from '../opponents';
import { playBotGame } from './testUtils';
import sampleDeck from '../../docs/test-decks/sample.txt?raw';

// Every new bot choice must give a legal answer: these play whole games and fail on any rejected action.
// The deck plans are played by `gamesPlans*.test.ts`, and stand-in plans by `plan.test.ts`.

describe('bot-vs-bot games without deck plans (the generic bot)', () => {
  it('always finish without a rejected action, and use evolution', () => {
    const sample = parseDeckList(sampleDeck);
    let evolutions = 0;
    OPPONENT_DECKS.forEach((deck, number) => {
      // Every third deck (the plan tests play the others), the sample deck on alternate sides.
      if (number % 3 !== 0) return;
      for (const seed of [1 + (number % 2)]) {
        const [playerDeck, botDeck] = seed === 1 ? [sample, deck.cards] : [deck.cards, sample];
        evolutions += playBotGame(
          seed * 7 + number,
          { playerDeck, botDeck },
          `sample / ${deck.name} seed ${seed}`,
        );
      }
    });
    expect(evolutions).toBeGreaterThan(0);
  });
});
