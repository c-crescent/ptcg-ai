import {
  allAttackPrevention,
  attackPenalty,
  basicDamagePrevention,
  damageReduction,
  exAttackPrevention,
} from './lasting';
import { armorReduction, damageBonus, effectiveHp, jawPenalty, weaknessOf } from './passives';
import { query } from './query';
import type { Attack, GameState, PokemonInPlay } from './types';

export const WEAKNESS_FACTOR = 2;
export const RESISTANCE_AMOUNT = -30;

export function damageOf(pokemon: PokemonInPlay): number {
  return pokemon.damageCounters * 10;
}

/** HP left. Give the game state to count what is in play (Gravity Mountain's -30 HP, ...). */
export function remainingHp(pokemon: PokemonInPlay, state?: GameState): number {
  const hp = state ? effectiveHp(state, pokemon) : (pokemon.card.hp ?? 0);
  return hp - damageOf(pokemon);
}

export function isKnockedOut(pokemon: PokemonInPlay, state?: GameState): boolean {
  return remainingHp(pokemon, state) <= 0;
}

/**
 * Effective attack damage, following the rules order:
 *   base -> before-weakness hooks -> weakness -> resistance -> after-weakness hooks
 *   -> prevention.
 */
export function computeAttackDamage(
  attack: Attack,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
  state: GameState,
): number {
  if (attack.damage <= 0) return 0;
  // Acerola's Mischief: nothing an opposing Pokemon ex's attack does to this Pokemon.
  if (!attack.ignoreDefenderEffects) {
    if (
      exAttackPrevention(state, defender, attacker) ||
      allAttackPrevention(state, defender) ||
      basicDamagePrevention(state, defender, attacker)
    )
      return 0;
  }

  const ctx = { state, attacker, defender, attack };
  let dmg = query('attackDamageBeforeWeakness', attack.damage, ctx);
  dmg += damageBonus(state, attacker, defender);
  // Growl on the attacker. An attack can't do less than nothing, and then there is no Weakness to apply.
  dmg = Math.max(0, dmg - attackPenalty(state, attacker) - jawPenalty(state, attacker));
  if (dmg === 0) return 0;

  if (
    !attack.ignoreWeakness &&
    attacker.card.type !== undefined &&
    attacker.card.type === weaknessOf(state, defender)
  ) {
    dmg *= query('weaknessFactor', WEAKNESS_FACTOR, ctx);
  }

  if (
    !attack.ignoreResistance &&
    defender.card.resistance &&
    attacker.card.type === defender.card.resistance
  ) {
    dmg += query('resistanceFactor', RESISTANCE_AMOUNT, ctx);
  }

  if (dmg > 0) {
    dmg = query('attackDamageAfterWeakness', dmg, ctx);
    if (query('canDamageBePrevented', true, ctx)) {
      dmg -= query('preventedDamages', 0, ctx);
    }
    // "Takes 30 less damage from attacks (after applying Weakness and Resistance)": a lasting effect.
    if (!attack.ignoreDefenderEffects) dmg -= damageReduction(state, defender);
    dmg -= armorReduction(state, attacker, defender);
  }

  return Math.max(0, dmg);
}
