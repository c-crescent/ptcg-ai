import type { DeckStrategy } from './types';

/**
 * What each opponent deck adds to the general strategy. Filled in as the instructions are given; a deck with
 * no board and no main attacker plays plainly. For each:
 *  - board: the ideal board, most important first, e.g. [{ card: 'Alakazam', count: 2 }]
 *  - attackers: main and secondary
 *  - liabilities: only to replace the worked-out ones (see types.ts)
 */
export const DECK_STRATEGIES: DeckStrategy[] = [
  {
    deck: 'Alakazam Dudunsparce',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Basic Box',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Dragapult',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Hydrapple',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Mega Excadrill',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Mega Lopunny',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Mega Lucario',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Mega Rayquaza',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'N Zoroark',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Slowking',
    board: [],
    attackers: { main: [], secondary: [] },
  },
];

export const strategyFor = (deck: string): DeckStrategy | undefined =>
  DECK_STRATEGIES.find((strategy) => strategy.deck === deck);
