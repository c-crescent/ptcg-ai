import { alakazam } from './alakazam';
import { basicBox } from './basicBox';
import { crustle } from './crustle';
import { dhelmise } from './dhelmise';
import { dragapult } from './dragapult';
import { ethansTyphlosion } from './ethansTyphlosion';
import { festivalLead } from './festivalLead';
import { garchomp } from './garchomp';
import { hydrappleMeganium } from './hydrappleMeganium';
import { megaExcadrill } from './megaExcadrill';
import { megaLopunny } from './megaLopunny';
import { megaLucario } from './megaLucario';
import { megaRayquaza } from './megaRayquaza';
import { megaSharpedo } from './megaSharpedo';
import { megaVenusaur } from './megaVenusaur';
import { exp } from '../exp';
import { nZoroark } from './nZoroark';
import { nZoroarkAlt } from './nZoroarkAlt';
import { rocketHonchkrow } from './rocketHonchkrow';
import { slowking } from './slowking';
import { starmieFroslass } from './starmieFroslass';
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
  crustle,
  dhelmise,
  dragapult,
  festivalLead,
  ethansTyphlosion,
  {
    deck: 'Mega Garchomp Z',
    board: [],
    attackers: { main: [], secondary: [] },
  },
  hydrappleMeganium,
  megaExcadrill,
  megaLopunny,
  megaLucario,
  megaRayquaza,
  megaSharpedo,
  megaVenusaur,
  nZoroark,
  rocketHonchkrow,
  slowking,
  starmieFroslass,
];

export const strategyFor = (deck: string): DeckStrategy | undefined =>
  // N's Zoroark plays its alternative plan (nZoroarkAlt.ts), worked out from scratch
  deck === nZoroarkAlt.deck && exp('zoroAltPlan')
    ? nZoroarkAlt
    : DECK_STRATEGIES.find((strategy) => strategy.deck === deck);

/** True when the deck has its own plan, not one of the empty placeholders above that play the general strategy. */
export const hasCustomPlan = (deck: string): boolean => {
  const strategy = strategyFor(deck);
  return (
    strategy !== undefined &&
    ((strategy.board?.length ?? 0) > 0 || (strategy.attackers?.main.length ?? 0) > 0)
  );
};
