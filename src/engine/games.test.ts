import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { parseDeckList } from '../cards/decklist';
import { OPPONENT_DECKS } from '../opponents';
import { playBotGame } from './testUtils';
import sampleDeck from '../../docs/test-decks/sample.txt?raw';

// Every new bot choice must give a legal answer: these play whole games and fail on any rejected action.
// The deck plans are played by `plan.test.ts` (stand-in plans) and `megaLucario.test.ts`.

describe('bot-vs-bot games without deck plans (the generic bot)', () => {
  it('always finish without a rejected action, and use evolution', () => {
    const sample = parseDeckList(sampleDeck);
    let evolutions = 0;
    OPPONENT_DECKS.forEach((deck, number) => {
      // One game per deck, the sample deck on alternate sides.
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

describe('bot-vs-bot games with every opponent deck and its plan', () => {
  // Catches an effect that leaves the bot with a question it can't answer.
  it('always finish without a rejected action', () => {
    OPPONENT_DECKS.forEach((deck, number) => {
      for (const seed of [1, 2]) {
        const other = OPPONENT_DECKS[(number + seed) % OPPONENT_DECKS.length];
        playBotGame(
          seed * 101 + number,
          {
            playerDeck: deck.cards,
            botDeck: other.cards,
            deckNames: { player: deck.name, bot: other.name },
          },
          `${deck.name} vs ${other.name} seed ${seed}`,
        );
      }
    });
  });
});
