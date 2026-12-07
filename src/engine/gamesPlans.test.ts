import { describe, it } from '../testGroup';
import { playPlanGames } from './testUtils';

// Whole games are the slow part of the suite, so the opponent decks are split over two files.

describe('bot-vs-bot games with the even-numbered opponent decks and their plans', () => {
  // Catches an effect that leaves the bot with a question it can't answer.
  it('always finish without a rejected action', () => playPlanGames(0));
});
