import { ASC_STRATEGIES, UNTUNED } from './asc';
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
  ...ASC_STRATEGIES,
];

/** A game saved against a deck that was on trial then, such as `Dragapult (New)`: the deck it became. */
const settledName = (deck: string): string => deck.replace(/ \(New\)$/, '');

export const strategyFor = (deck: string): DeckStrategy | undefined =>
  // N's Zoroark plays its alternative plan (nZoroarkAlt.ts). Measured: +1.4 ± 1.4, not clearly better
  deck === nZoroarkAlt.deck && exp('zoroAltPlan')
    ? nZoroarkAlt
    : (DECK_STRATEGIES.find((strategy) => strategy.deck === deck) ??
      DECK_STRATEGIES.find((strategy) => strategy.deck === settledName(deck)));

/** True for a deck that tries out a new bot for another deck (`trialOf`): not in tournaments, nor in runs over all decks. */
export const isTrial = (deck: string): boolean =>
  DECK_STRATEGIES.find((s) => s.deck === deck)?.trialOf !== undefined;

/** True for a deck of the ASC format (`src/opponents/decks/asc/`): runs over all decks keep the formats apart. */
export const isAscDeck = (deck: string): boolean => ASC_STRATEGIES.some((s) => s.deck === deck);

/**
 * True when the deck has its own plan, not one of the empty placeholders above that play the general strategy.
 * (Not through strategyFor: that reads a switch, and self-play counts the switches read.)
 */
export const hasCustomPlan = (deck: string): boolean => {
  const strategy = DECK_STRATEGIES.find((s) => s.deck === deck);
  return (
    strategy !== undefined &&
    ((strategy.board?.length ?? 0) > 0 || (strategy.attackers?.main.length ?? 0) > 0)
  );
};

/** True when that plan is tuned too: only then may the site say the deck has its own AI (`UNTUNED` in asc/index.ts). */
export const hasTunedPlan = (deck: string): boolean => hasCustomPlan(deck) && !UNTUNED.includes(deck);

/**
 * Owner rule: never test with a deck that has no custom AI, on either side. Everything that plays test games calls
 * this first (the self-play functions in src/ai/tune/, and the scripts before they start). There is no way to turn
 * it off: a deck is allowed once it has a plan in DECK_STRATEGIES.
 */
export function requireCustomPlans(...decks: string[]): void {
  const without = [...new Set(decks)].filter((deck) => !hasCustomPlan(deck));
  if (without.length > 0)
    throw new Error(
      `no custom AI (own bot plan in src/ai/strategy/decks.ts) for: ${without.join(', ')}. ` +
        'Never test with such a deck, as the deck being tested or as an opponent (see CLAUDE.md).',
    );
}
