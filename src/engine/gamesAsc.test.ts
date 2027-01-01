import { SETTLED_ASC_DECKS } from '../opponents';
import { describe, it } from '../testGroup';
import { playBotGame } from './testUtils';

describe('bot-vs-bot games with the ASC decks and their plans', () => {
  // Five games: every deck once. Catches an effect that leaves the bot with a question it can't answer.
  it('always finish without a rejected action', () => {
    for (let number = 0; number < SETTLED_ASC_DECKS.length; number += 2) {
      const [deck, other] = SETTLED_ASC_DECKS.slice(number, number + 2);
      playBotGame(
        201 + number,
        {
          playerDeck: deck.cards,
          botDeck: other.cards,
          deckNames: { player: deck.name, bot: other.name },
        },
        `${deck.name} vs ${other.name}`,
      );
    }
  });
});
