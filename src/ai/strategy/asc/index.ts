import type { DeckStrategy } from '../types';
import { charizardPidgeot } from './charizardPidgeot';
import { dragapultDusknoir } from './dragapultDusknoir';
import { froslassMunkidori } from './froslassMunkidori';
import { gardevoir } from './gardevoir';
import { gholdengoLunatone } from './gholdengoLunatone';
import { grimmsnarlFroslass } from './grimmsnarlFroslass';
import { joltikBox } from './joltikBox';
import { megaAbsolBox } from './megaAbsolBox';
import { nsZoroark } from './nsZoroark';
import { ragingBoltOgerpon } from './ragingBoltOgerpon';

/** The plans of the ASC format's ten decks (`src/opponents/decks/asc/`). */
export const ASC_STRATEGIES: DeckStrategy[] = [
  charizardPidgeot,
  dragapultDusknoir,
  froslassMunkidori,
  gardevoir,
  gholdengoLunatone,
  grimmsnarlFroslass,
  joltikBox,
  megaAbsolBox,
  nsZoroark,
  ragingBoltOgerpon,
];

/**
 * The ASC decks whose bot isn't tuned yet: the site doesn't call them "Custom AI" (owner, 2027-01-01). Once a deck is tuned,
 * delete its line here and it gets the badge.
 */
export const UNTUNED: string[] = [
  'Charizard Pidgeot',
  'Dragapult Dusknoir',
  'Froslass Munkidori',
  'Gardevoir',
  'Gholdengo Lunatone',
  'Grimmsnarl Froslass',
  'Joltik Box',
  'Mega Absol Box',
  "N's Zoroark",
  'Raging Bolt Ogerpon',
];
