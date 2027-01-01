import { CARD_DB } from '../cards/data';
import { inPlay, isItemPokemon, log, other, stadiumName } from './helpers';
import { abilityShield, abilityWorking, attackEffectsPreventedReason } from './passives';
import type { GameState, PlayerId, PokemonInPlay, StatusCondition } from './types';

/**
 * Asleep, Confused and Paralyzed all rotate the card, so only the most recent of the three can be
 * in effect (rulebook p.16). Burned and Poisoned use markers and stack with them.
 */
const ROTATING: StatusCondition[] = ['Asleep', 'Confused', 'Paralyzed'];

/**
 * Give a Pokemon a Special Condition. Only the Active Pokemon can have them: callers apply this
 * to an Active Pokemon, and moving to the Bench or evolving clears them (see clearStatus).
 */
export function applyStatus(
  pokemon: PokemonInPlay,
  status: StatusCondition,
  /** Poisoned for this many damage counters at each Pokemon Checkup instead of 1 (Poison Fang). */
  poisonCounters?: number,
): void {
  // A new Poison marker replaces the old one, with the amount of the new effect.
  if (status === 'Poisoned')
    pokemon.poisonCounters = poisonCounters && poisonCounters > 1 ? poisonCounters : undefined;
  if (ROTATING.includes(status)) {
    pokemon.status = pokemon.status.filter((current) => !ROTATING.includes(current));
  }
  // A second Burn or Poison marker just replaces the first.
  if (!pokemon.status.includes(status)) pokemon.status.push(status);
}

/**
 * Festival Grounds: a Pokemon with any Energy attached (either side's) recovers from all Special Conditions
 * and can't be affected by any. Bubbly Water Energy does the same for the [W] Pokemon it is attached to.
 * Returns the source of the protection, or null.
 */
function conditionShield(state: GameState, pokemon: PokemonInPlay): string | null {
  // The Antique Fossils: "This card can't be affected by any Special Conditions."
  if (isItemPokemon(pokemon.card)) return pokemon.card.name;
  if (stadiumName(state) === 'Festival Grounds' && pokemon.energyCards.length > 0)
    return 'Festival Grounds';
  if (
    pokemon.card.type === 'Water' &&
    pokemon.energyCards.some((id) => CARD_DB[id]?.name === 'Bubbly Water Energy')
  ) {
    return 'Bubbly Water Energy';
  }
  return null;
}

/** Remove the Special Conditions that Festival Grounds or Bubbly Water Energy don't allow (checked after every action). */
export function recoverUnderFestival(state: GameState): void {
  for (const { active } of Object.values(state.players)) {
    if (!active?.status.length) continue;
    const shield = conditionShield(state, active);
    if (!shield) continue;
    active.status = [];
    log(state, `${active.card.name} recovered from its Special Conditions (${shield}).`);
  }
}

/**
 * The way a card effect gives a player's Pokemon a Special Condition: it only ever lands on their
 * ACTIVE Pokemon (rulebook p.15: a Benched Pokemon can never have one). Returns false if there is
 * no Active Pokemon to affect.
 */
export function inflictStatus(
  state: GameState,
  player: PlayerId,
  status: StatusCondition,
  /** Set when an attack by this player causes it: attack effects can be prevented (Emperor's Stance). */
  attackerOwner?: PlayerId,
  /** With Poisoned: the damage counters at each Pokemon Checkup instead of 1 (Poison Fang 2, Pernicious Poison 16). */
  poisonCounters?: number,
): boolean {
  const active = state.players[player].active;
  if (!active || conditionShield(state, active)) return false;
  // Dopey Face: this Pokemon can't be Confused.
  if (status === 'Confused' && abilityWorking(state, active, 'Dopey Face')) return false;
  // Insomnia (Hoothoot): this Pokémon can't be Asleep.
  if (status === 'Asleep' && abilityWorking(state, active, 'Insomnia')) return false;
  // Electricity Pouches (Pachirisu) and Well-Baked Body (Dachsbun).
  if (status === 'Paralyzed' && abilityWorking(state, active, 'Electricity Pouches')) return false;
  if (status === 'Burned' && abilityWorking(state, active, 'Well-Baked Body')) return false;
  if (
    attackerOwner !== undefined &&
    attackEffectsPreventedReason(
      state,
      attackerOwner,
      player,
      active,
      state.players[attackerOwner].active,
    ) !== null
  ) {
    return false;
  }
  applyStatus(active, status, poisonCounters);
  return true;
}

/** `inflictStatus` by an Ability of the opponent's Pokemon: Hide 'n' Sneak and Luminous Wing prevent it. */
export function inflictByAbility(
  state: GameState,
  player: PlayerId,
  status: StatusCondition,
): boolean {
  const active = state.players[player].active;
  if (active && abilityShield(state, active)) return false;
  return inflictStatus(state, player, status);
}

/**
 * Invariant, enforced after every action: Benched Pokemon never have Special Conditions. Moving to
 * the Bench (retreat, a switch effect, ...) and evolving end them already; this guarantees it
 * whatever path got a Pokemon there.
 */
export function clearBenchStatus(state: GameState): void {
  for (const player of Object.values(state.players)) {
    for (const pokemon of player.bench) clearStatus(pokemon);
  }
}

/**
 * Moving to the Bench or evolving ends the Special Conditions and the lasting effects of attacks
 * (rulebook p.11-12, p.15). Effects of Trainer cards (`keeps`) stay.
 */
export function clearStatus(pokemon: PokemonInPlay, keep: readonly StatusCondition[] = []): void {
  pokemon.status = pokemon.status.filter((status) => keep.includes(status));
  if (!pokemon.status.includes('Poisoned')) delete pokemon.poisonCounters;
  pokemon.effects = (pokemon.effects ?? []).filter((effect) => effect.keeps);
}

/**
 * The Special Conditions that `owner`'s Pokemon keep when they evolve or devolve: Confused under Dizzying Valley, and
 * Poisoned while the opponent has a Muk with Poison Sacs in play.
 */
export function keptWhenEvolving(state: GameState, owner: PlayerId): StatusCondition[] {
  const sacs = inPlay(state, other(owner)).some((found) =>
    abilityWorking(state, found, 'Poison Sacs'),
  );
  return [
    ...(stadiumName(state) === 'Dizzying Valley' ? (['Confused'] as const) : []),
    ...(sacs ? (['Poisoned'] as const) : []),
  ];
}

export function removeStatus(pokemon: PokemonInPlay, status: StatusCondition): void {
  pokemon.status = pokemon.status.filter((current) => current !== status);
  if (status === 'Poisoned') delete pokemon.poisonCounters;
}

/** Asleep and Paralyzed Pokemon can neither attack nor retreat (rulebook p.15-16). */
export function isImmobilized(pokemon: PokemonInPlay): boolean {
  return pokemon.status.includes('Asleep') || pokemon.status.includes('Paralyzed');
}
