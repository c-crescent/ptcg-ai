import { CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import { useGameStore } from '../store/gameStore';
import { DeckBuilder } from './DeckBuilder';

/** The main game's deck builder: every card, and the bots' decks to look at. */
export function DeckView() {
  const store = useGameStore();
  return <DeckBuilder builder={{ ...store, cards: CARD_LIST, botDecks: OPPONENT_DECKS }} />;
}
