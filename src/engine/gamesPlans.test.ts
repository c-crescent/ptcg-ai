import { describe, it } from '../testGroup';
import { OPPONENT_DECKS } from '../opponents';
import { playBotGame } from './testUtils';

// A file of its own so that it runs in parallel with `games.test.ts` (whole games are the slow part of the suite).

describe('bot-vs-bot games with every opponent deck and its plan', () => {
  // Catches an effect that leaves the bot with a question it can't answer.
  it('always finish without a rejected action', () => {
    OPPONENT_DECKS.forEach((deck, number) => {
      // Each deck plays once, so every deck and plan is played on both sides.
      for (const seed of [1]) {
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
