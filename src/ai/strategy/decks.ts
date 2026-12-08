import { alakazam } from './alakazam';
import { basicBox } from './basicBox';
import { dragapult } from './dragapult';
import { garchomp } from './garchomp';
import { megaExcadrill } from './megaExcadrill';
import { megaLucario } from './megaLucario';
import { megaRayquaza } from './megaRayquaza';
import { nZoroark } from './nZoroark';
import { rocketHonchkrow } from './rocketHonchkrow';
import type { DeckStrategy } from './types';

/**
 * What each opponent deck adds to the general strategy. Filled in as the instructions are given; a deck with
 * no board and no main attacker plays plainly. For each:
 *  - board: the ideal board, most important first, e.g. [{ card: 'Alakazam', count: 2 }]
 *  - attackers: main and secondary
 *  - liabilities: only to replace the worked-out ones (see types.ts)
 */
export const DECK_STRATEGIES: DeckStrategy[] = [
  alakazam,
  basicBox,
  garchomp,
  dragapult,
  {
    deck: "Ethan's Typhlosion",
    board: [],
    attackers: { main: [], secondary: [] },
  },
  {
    deck: 'Hydrapple',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  megaExcadrill,
  {
    deck: 'Mega Lopunny',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  megaLucario,
  megaRayquaza,
  nZoroark,
  rocketHonchkrow,
  {
    deck: 'Slowking',
    board: [],
    attackers: { main: [], secondary: [] },
  },
];

export const strategyFor = (deck: string): DeckStrategy | undefined =>
  DECK_STRATEGIES.find((strategy) => strategy.deck === deck);

/** True when the deck has its own plan, not one of the empty placeholders above that play the general strategy. */
export const hasCustomPlan = (deck: string): boolean => {
  const strategy = strategyFor(deck);
  return (
    strategy !== undefined &&
    ((strategy.board?.length ?? 0) > 0 || (strategy.attackers?.main.length ?? 0) > 0)
  );
};
