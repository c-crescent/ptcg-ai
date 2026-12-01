import { hasTag, inPlay, isBasicPokemon, stadiumName } from './helpers';
import { exAttackPrevention } from './lasting';
import { hpToolBonus, retreatToolReduction } from './tools';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from './types';

/**
 * Passive modifiers: effects that are simply "in effect" while a card is in play (a Stadium, a
 * Pokemon's passive Ability, a rule of the game). They are computed from the game state whenever they
 * are needed, never stored, so they start and stop on their own when the card that causes them
 * arrives or leaves (e.g. a Stadium replaced by another).
 *
 *  - Gravity Mountain: each Stage 2 Pokemon in play has -30 HP.
 *  - Skyliner (Latias ex): your Basic Pokemon in play have no Retreat Cost.
 *  - Flower Curtain (Shaymin): all damage from the opponent's attacks to your Benched Pokemon that
 *    have no Rule Box is prevented.
 *  - Emperor's Stance (Empoleon ex): the effects of the opponent's attacks on it are prevented.
 *  - Tera rule (rulebook p.27): attack damage to a Tera Pokemon on the Bench is prevented.
 *  - Legendary Pyroduct: Evolution Pokemon have no Abilities, so their passive Abilities stop too.
 */

export const isStage2 = (card: CardDef): boolean => (card.subtypes ?? []).includes('Stage 2');
export const isTera = (card: CardDef): boolean => hasTag(card, 'Tera');

/** Pokemon ex, Mega Evolution Pokemon ex, V, VSTAR, VMAX, GX and EX have a Rule Box. */
export function hasRuleBox(card: CardDef): boolean {
  if (hasTag(card, 'ex') || hasTag(card, 'Mega') || hasTag(card, 'Tera')) return true;
  return /( V| VMAX| VSTAR| V-UNION| GX| EX|-GX|-EX)$/.test(card.name);
}

/** Whether this Pokemon's Abilities work: Legendary Pyroduct switches off those of Evolution Pokemon. */
export function abilitiesActive(state: GameState, pokemon: PokemonInPlay): boolean {
  return !(pokemon.card.evolvesFrom && stadiumName(state) === 'Legendary Pyroduct');
}

const hasAbility = (pokemon: PokemonInPlay, name: string): boolean =>
  (pokemon.card.abilities ?? []).some((ability) => ability.name === name);

/** Whether `owner` has a Pokemon in play whose passive Ability `name` is working. */
const hasPassive = (state: GameState, owner: PlayerId, name: string): boolean =>
  inPlay(state, owner).some(
    (pokemon) => hasAbility(pokemon, name) && abilitiesActive(state, pokemon),
  );

export interface Modifier {
  amount: number;
  source: string;
}

/** Changes to a Pokemon's maximum HP from what is in play. */
export function hpModifiers(state: GameState, pokemon: PokemonInPlay): Modifier[] {
  const modifiers: Modifier[] = [];
  if (stadiumName(state) === 'Gravity Mountain' && isStage2(pokemon.card)) {
    modifiers.push({ amount: -30, source: 'Gravity Mountain' });
  }
  const cape = hpToolBonus(state, pokemon);
  if (cape > 0) modifiers.push({ amount: cape, source: "Hero's Cape" });
  return modifiers;
}

/** A Pokemon's maximum HP right now. */
export function effectiveHp(state: GameState, pokemon: PokemonInPlay): number {
  const base = pokemon.card.hp ?? 0;
  return hpModifiers(state, pokemon).reduce((hp, modifier) => hp + modifier.amount, base);
}

/** The Energy it costs `owner`'s Pokemon to retreat right now, and what changed it (if anything). */
export function retreatCostOf(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
): { cost: number; source: string | null } {
  const printed = pokemon.card.retreat ?? 0;
  if (isBasicPokemon(pokemon.card) && hasPassive(state, owner, 'Skyliner')) {
    return { cost: 0, source: printed > 0 ? 'Skyliner' : null };
  }
  const balloon = retreatToolReduction(state, pokemon);
  if (balloon > 0 && printed > 0) {
    return { cost: Math.max(0, printed - balloon), source: 'Air Balloon' };
  }
  return { cost: printed, source: null };
}

/**
 * Why the damage an attack by `attackerOwner` would do to this Pokemon is prevented (so none is
 * done), or null when it is not. Only attack damage is covered; Weakness and Resistance for the
 * Active Pokemon are handled by the damage calculation.
 */
export function damagePreventedReason(
  state: GameState,
  attackerOwner: PlayerId,
  targetOwner: PlayerId,
  slot: 'active' | number,
  target: PokemonInPlay,
  /** The attacking Pokemon, when known (Acerola's Mischief protects against Pokemon ex only). */
  attacker?: PokemonInPlay | null,
): string | null {
  if (attackerOwner !== targetOwner) {
    const protectedBy = exAttackPrevention(state, target, attacker);
    if (protectedBy) return protectedBy;
  }
  if (slot === 'active') return null;
  // Tera: damage to it on the Bench is prevented, whoever attacks.
  if (isTera(target.card)) return `${target.card.name} is a Tera Pokémon on the Bench`;
  // Flower Curtain: the opponent's attacks do no damage to Benched Pokemon without a Rule Box.
  if (
    attackerOwner !== targetOwner &&
    !hasRuleBox(target.card) &&
    hasPassive(state, targetOwner, 'Flower Curtain')
  ) {
    return 'Flower Curtain';
  }
  return null;
}

/**
 * Why the effects of an attack by `attackerOwner` (Special Conditions, switching, discarding, ...) are
 * prevented on this Pokemon, or null. Damage is not an effect and is not covered.
 */
export function attackEffectsPreventedReason(
  state: GameState,
  attackerOwner: PlayerId,
  targetOwner: PlayerId,
  target: PokemonInPlay,
  attacker?: PokemonInPlay | null,
): string | null {
  if (attackerOwner !== targetOwner) {
    const protectedBy = exAttackPrevention(state, target, attacker);
    if (protectedBy) return protectedBy;
  }
  if (
    attackerOwner !== targetOwner &&
    hasAbility(target, "Emperor's Stance") &&
    abilitiesActive(state, target)
  ) {
    return "Emperor's Stance";
  }
  return null;
}
