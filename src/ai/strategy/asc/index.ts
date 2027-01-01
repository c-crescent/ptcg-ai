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
