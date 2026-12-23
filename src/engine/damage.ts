import {
  allAttackPrevention,
  attackPenalty,
  attackBoost,
  damageReduction,
  exAttackPrevention,
  extraDamageTaken,
  lastingDamagePrevention,
} from './lasting';
import { berryNames, discardTools, toolReduction, workingTools } from './tools';
import {
  abilityDamagePrevention,
  abilityWorking,
  armorReduction,
  damageBonus,
  effectiveHp,
  hasEnergyType,
  jawPenalty,
  stadiumDamagePrevention,
  typesOf,
  weaknessFactorOf,
  weaknessOf,
} from './passives';
import { flipCoinLogged, log } from './helpers';
import type { Attack, GameState, PlayerId, PokemonInPlay } from './types';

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
 *   base -> bonuses and penalties -> weakness -> resistance -> reductions.
 */
export function computeAttackDamage(
  attack: Attack,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
  state: GameState,
): number {
  return attackDamageDetail(attack, attacker, defender, state).damage;
}

/** The damage, and the defender's Berries that took 60 off while the damage was still above 0 (they are used up). */
export function attackDamageDetail(
  attack: Attack,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
  state: GameState,
): { damage: number; berries: string[] } {
  const none = { damage: 0, berries: [] as string[] };
  if (attack.damage <= 0) return none;
  // Azure Seas (Walking Wake ex): its attacks aren't affected by any effects on the Defending Pokémon.
  if (abilityWorking(state, attacker, 'Azure Seas') && !attack.ignoreDefenderEffects) {
    attack = { ...attack, ignoreDefenderEffects: true };
  }
  if (!attack.ignoreDefenderEffects) {
    // Abilities that prevent the damage (Crustle, Mighty Shell, ...) are effects on the Defending Pokémon too (owner
    // decision, 2026-12-23), then Acerola's Mischief: nothing an opposing Pokemon ex's attack does to this Pokemon.
    if (
      abilityDamagePrevention(state, defender, attacker) ||
      exAttackPrevention(state, defender, attacker) ||
      allAttackPrevention(state, defender) ||
      lastingDamagePrevention(state, defender, attacker)
    )
      return none;
  }

  let berries: string[] = [];
  // A Stadium is not an effect on the Defending Pokemon: Neutralization Zone also stops attacks that ignore those.
  if (stadiumDamagePrevention(state, defender, attacker)) return none;
  let dmg = attack.damage + damageBonus(state, attacker, defender);
  // Echoed Voice, Mochi Rush, Rowdy Hammer: a lasting boost on the attacker (it only reaches the Active Pokemon, as this does).
  dmg += attackBoost(state, attacker, attack);
  // Growl on the attacker. An attack can't do less than nothing, and then there is no Weakness to apply.
  dmg = Math.max(0, dmg - attackPenalty(state, attacker) - jawPenalty(state, attacker));
  if (dmg === 0) return none;

  if (
    !attack.ignoreWeakness &&
    typesOf(state, attacker).includes(weaknessOf(state, defender, attack.ignoreDefenderEffects)!)
  ) {
    dmg *= weaknessFactorOf(state);
  }

  if (
    !attack.ignoreResistance &&
    defender.card.resistance &&
    typesOf(state, attacker).includes(defender.card.resistance)
  ) {
    dmg += RESISTANCE_AMOUNT;
  }

  if (dmg > 0) {
    // Screech, Pouncing Trap: "takes more damage from attacks (after applying Weakness and Resistance)".
    if (!attack.ignoreDefenderEffects) dmg += extraDamageTaken(state, defender);
    // "Takes 30 less damage from attacks (after applying Weakness and Resistance)": a lasting effect.
    if (!attack.ignoreDefenderEffects) dmg -= damageReduction(state, defender);
    dmg -= armorReduction(state, attacker, defender, false, attack.ignoreDefenderEffects);
    // Berries, Sacred Charm, ...: a Tool's effect on the Defending Pokémon too (official ruling on Shred: rulings.md).
    if (!attack.ignoreDefenderEffects) {
      berries = dmg > 0 ? berryNames(state, attacker, defender) : [];
      dmg -= toolReduction(state, attacker, defender);
    }
  }

  return { damage: Math.max(0, dmg), berries };
}

/**
 * Damage an attack's own effect does to a Pokémon it picked or covers ("also does 30 damage to 1 of your opponent's
 * Benched Pokémon"), where Weakness and Resistance are not applied (the Active Pokémon's go through
 * `attackDamageDetail`). With `reduce` (a Benched Pokémon, either player's) every other reduction that applies to the
 * target counts: lasting effects, Protective Armor, Full Metal Lab, Granite Cave, Berries, Sacred Charm, Custom Vest,
 * Thick Scale. With `ownSide` (an attack hurting its own player's Bench) only those whose text doesn't say "from your
 * opponent's Pokémon" do (owner decision, 2026-12-23): lasting effects, Exoskeleton and Diamond Coat. Growl and
 * Intimidating Jaw on the attacker count anywhere. Without `reduce` (an Active Pokémon hurting itself) only those two do.
 */
export function chosenHitDamage(
  state: GameState,
  attacker: PokemonInPlay | null,
  target: PokemonInPlay,
  base: number,
  reduce: boolean,
  ownSide = false,
): { damage: number; berries: string[] } {
  const before = Math.max(
    0,
    base -
      (attacker ? attackPenalty(state, attacker) + jawPenalty(state, attacker) : 0) -
      (reduce
        ? damageReduction(state, target) + armorReduction(state, attacker, target, ownSide)
        : 0),
  );
  return {
    damage: Math.max(0, before - (reduce && !ownSide ? toolReduction(state, attacker, target) : 0)),
    berries: reduce && !ownSide && before > 0 ? berryNames(state, attacker, target) : [],
  };
}

/**
 * Put attack damage on a Pokémon the Tools get a say in:
 *  - Survival Brace: a Pokémon at full HP that the damage would Knock Out is left with 10 HP, and the Brace is discarded.
 *  - Berries: discarded once they have reduced damage (`berries`).
 */
export function dealAttackDamage(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  damage: number,
  berries: string[],
  /** Damage from an attack of its own player's Pokémon: Survival Brace says "from your opponent's Pokémon". */
  ownSide = false,
): void {
  const before = pokemon.damageCounters;
  const standing = before * 10 < effectiveHp(state, pokemon);
  putAttackDamage(state, owner, pokemon, damage, berries, ownSide);
  if (standing && pokemon.damageCounters * 10 >= effectiveHp(state, pokemon))
    pokemon.fatalDamage = true;
  noteDamageTaken(state, pokemon, (pokemon.damageCounters - before) * 10);
}

/** Remember the damage from attacks a Pokemon took this turn (Juggernaut Horn reads it on the next one). */
function noteDamageTaken(state: GameState, pokemon: PokemonInPlay, amount: number): void {
  if (amount <= 0) return;
  const taken = pokemon.attackDamageTaken;
  pokemon.attackDamageTaken = {
    turn: state.turnNumber,
    amount: (taken?.turn === state.turnNumber ? taken.amount : 0) + amount,
  };
}

function putAttackDamage(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  damage: number,
  berries: string[],
  ownSide: boolean,
): void {
  // Smooth Coat (Cinccino ex), Adrena-Pheromone (Fezandipiti, with [D] Energy): flip a coin, heads prevents the damage.
  const coat =
    abilityWorking(state, pokemon, 'Smooth Coat') ||
    (abilityWorking(state, pokemon, 'Adrena-Pheromone') &&
      hasEnergyType(state, pokemon, 'Darkness'));
  if (damage > 0 && coat && flipCoinLogged(state) === 'heads') {
    log(state, `${pokemon.card.name}: the damage was prevented.`);
    return;
  }
  discardTools(state, owner, pokemon, berries);
  const hp = effectiveHp(state, pokemon);
  if (
    !ownSide &&
    damage > 0 &&
    pokemon.damageCounters === 0 &&
    damage >= hp &&
    workingTools(state, pokemon).includes('Survival Brace')
  ) {
    pokemon.damageCounters = (hp - 10) / 10;
    discardTools(state, owner, pokemon, ['Survival Brace']);
    log(state, `${pokemon.card.name} hung on with 10 HP (Survival Brace).`);
    return;
  }
  // Resolute Heart (Pikachu ex): at full HP, damage that would Knock it Out leaves it with 10 HP.
  if (
    damage > 0 &&
    pokemon.damageCounters === 0 &&
    damage >= hp &&
    abilityWorking(state, pokemon, 'Resolute Heart')
  ) {
    pokemon.damageCounters = (hp - 10) / 10;
    log(state, `${pokemon.card.name} hung on with 10 HP (Resolute Heart).`);
    return;
  }
  pokemon.damageCounters += Math.round(damage / 10);
}
