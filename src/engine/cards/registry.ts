import {
  type AbilityImplementation,
  type HandAbilityImplementation,
  type OnPlayAbilityImplementation,
  type StadiumEffectImplementation,
  HAND_ABILITIES,
  IMPLEMENTATIONS,
  ON_PLAY_ABILITIES,
  STADIUM_EFFECTS,
} from '../abilities';
import {
  ATTACK_EFFECTS,
  CHOICE_HANDLERS,
  SEARCH_HOOKS,
  TRAINER_EFFECTS,
  type AttackEffect,
  type ChoiceHandler,
  type TrainerEffect,
} from '../effects';

import type { GameState, PendingSearch, PlayerId } from '../types';
import { effects as attach } from './attach';
import { effects as healing } from './healing';
import { effects as drawHand } from './drawHand';
import { effects as switching } from './switching';
import { effects as discards } from './discards';
import { effects as opponentHand } from './opponentHand';
import { effects as fossils } from './fossils';
import { effects as devolveCards } from './devolve';
import { effects as evolve } from './evolve';
import { effects as recovery } from './recovery';
import { effects as searches } from './searches';
import { effects as topCards } from './topCards';
import { effects as toolAttacks } from './toolAttacks';
import { effects as stadiums } from './stadiums';
import { effects as conditions } from './conditions';
import { effects as coinFlips } from './coinFlips';
import { effects as damageScaling } from './damageScaling';
import { effects as selfEffects } from './selfEffects';
import { effects as discardPile } from './discardPile';
import { effects as drawSearch } from './drawSearch';
import { effects as handAttacks } from './handAttacks';
import { effects as energyCount } from './energyCount';
import { effects as energyDiscard } from './energyDiscard';
import { effects as disruption } from './disruption';
import { effects as lastingAttacks } from './lastingAttacks';
import { effects as targets } from './targets';
import { effects as otherAttacks } from './otherAttacks';
import { effects as triggerAbilities } from './triggerAbilities';
import { effects as drawSearchAbilities } from './drawSearchAbilities';
import { effects as passiveAbilities } from './passiveAbilities';
import { effects as otherAbilities } from './otherAbilities';
import { effects as energyAbilities } from './energyAbilities';
import { effects as counterAbilities } from './counterAbilities';
import { effects as sviAttacks } from './sviAttacks';
import { effects as sviAbilities } from './sviAbilities';
import { effects as sviTrainers } from './sviTrainers';
import { effects as asc } from './asc';

/**
 * Card effects live in small files next to this one (`src/engine/cards/<group>.ts`), one per group of similar
 * effects, so batches of new cards don't all edit `effects.ts`. A file exports `effects: EffectModule`, and is
 * listed in `MODULES` below. Keys are the same as in the original registries (`'Card|Attack'`, `'Trainer name'`,
 * `'Pokemon|Ability'`). A key that already exists is an error: it would silently replace a working effect.
 *
 * Import this file (for its side effect) wherever the registries are read: `actions.ts` and the bot do.
 */
export interface EffectModule {
  attacks?: Record<string, AttackEffect>;
  trainers?: Record<string, TrainerEffect>;
  choices?: Record<string, ChoiceHandler>;
  /** What a search does once its cards are placed (see `PendingSearch.hook`). */
  searchHooks?: Record<
    string,
    (state: GameState, player: PlayerId, taken: string[], search: PendingSearch) => void
  >;
  /** Abilities the player uses from play. */
  abilities?: Record<string, AbilityImplementation>;
  /** Abilities used from the hand. */
  handAbilities?: Record<string, HandAbilityImplementation>;
  /** Abilities offered when the Pokemon is played. */
  onPlayAbilities?: Record<string, OnPlayAbilityImplementation>;
  /** Stadiums the player can use. */
  stadiums?: Record<string, StadiumEffectImplementation>;
}

const MODULES: EffectModule[] = [
  searches,
  topCards,
  recovery,
  attach,
  evolve,
  healing,
  drawHand,
  switching,
  discards,
  opponentHand,
  fossils,
  devolveCards,
  toolAttacks,
  stadiums,
  conditions,
  coinFlips,
  damageScaling,
  selfEffects,
  discardPile,
  drawSearch,
  handAttacks,
  energyCount,
  energyDiscard,
  disruption,
  lastingAttacks,
  targets,
  otherAttacks,
  triggerAbilities,
  drawSearchAbilities,
  passiveAbilities,
  otherAbilities,
  energyAbilities,
  counterAbilities,
  sviAttacks,
  sviAbilities,
  sviTrainers,
  asc,
];

function merge<T>(target: Record<string, T>, entries: Record<string, T> | undefined, kind: string) {
  for (const [key, value] of Object.entries(entries ?? {})) {
    if (key in target) throw new Error(`Duplicate ${kind} effect: ${key}`);
    target[key] = value;
  }
}

/** Add a module's effects to the registries. Done once for `MODULES`; exported for tests. */
export function registerEffects(module: EffectModule): void {
  merge(ATTACK_EFFECTS, module.attacks, 'attack');
  merge(TRAINER_EFFECTS, module.trainers, 'Trainer');
  merge(CHOICE_HANDLERS, module.choices, 'choice');
  merge(SEARCH_HOOKS, module.searchHooks, 'search hook');
  merge(IMPLEMENTATIONS, module.abilities, 'Ability');
  merge(HAND_ABILITIES, module.handAbilities, 'hand Ability');
  merge(ON_PLAY_ABILITIES, module.onPlayAbilities, 'on-play Ability');
  merge(STADIUM_EFFECTS, module.stadiums, 'Stadium');
}

for (const module of MODULES) registerEffects(module);
