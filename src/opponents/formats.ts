import { ASC_DECKS, OPPONENT_DECKS, type OpponentDeck } from './index';

/** The main game's formats: the current one, and the one before it, last played at Regional Orlando 2026. */
export type Format = 'delta-reign' | 'asc';

export const FORMATS: { id: Format; name: string; title: string }[] = [
  {
    id: 'delta-reign',
    name: 'Delta Reign',
    title: 'The current format: your own decks and every bot deck',
  },
  {
    id: 'asc',
    name: 'ASC',
    title:
      'The format up to Ascended Heroes: both players use one of ten decks from Regional Orlando 2026',
  },
];

/** The bot decks of a format. In ASC the player picks from them too: it has no deck building (owner, 2027-01-01). */
export const decksOf = (format: Format): OpponentDeck[] =>
  format === 'asc' ? ASC_DECKS : OPPONENT_DECKS;

/** The format a game against this bot deck was played in. */
export const formatOf = (botDeckName: string): Format =>
  ASC_DECKS.some((deck) => deck.name === botDeckName) ? 'asc' : 'delta-reign';
