import { flipCoinLogged, hasTag, inPlay, isBasicPokemon, log, other } from './helpers';
import { placeDamageCounters } from './effects';
import { CARD_DB } from '../cards/data';
import { abilityShield, abilityWorking, effectiveHp, ownerOf } from './passives';
import type { GameState, PlayerId, PokemonInPlay } from './types';

/**
 * Batch R: Abilities that act when a Pokémon is Knocked Out by damage from an attack (Prize cards, a coin flip that
 * Knocks the attacker Out). The rules in `actions.ts` call these; nothing else does.
 */

/** Whether any of `owner`'s Pokémon has this Ability working ("doesn't stack": one is enough). */
const anyWorking = (state: GameState, owner: PlayerId, name: string): boolean =>
  inPlay(state, owner).some((pokemon) => abilityWorking(state, pokemon, name));

/**
 * The Attacking Pokémon of `owner`: the one using the attack being resolved, wherever it is now (it may have switched
 * itself out), or null when it left play. With no attack going on (the bot planning), the Active Pokémon.
 */
function attackerOf(state: GameState, owner: PlayerId): PokemonInPlay | null {
  const { attacking } = state;
  if (!attacking) return state.players[owner].active;
  return inPlay(state, owner).find((found) => found.instanceId === attacking.instanceId) ?? null;
}

/** Whether the Attacking Pokémon is a Pokémon ex, also when it has left play. */
function attackedByEx(state: GameState, owner: PlayerId): boolean {
  const gone = state.attacking && CARD_DB[state.attacking.cardId];
  const card = attackerOf(state, owner)?.card ?? gone;
  return !!card && hasTag(card, 'ex');
}

/** The Knock Out Abilities of `victim` that work, asked while it is still in play. */
export const knockOutAbilities = (state: GameState, victim: PokemonInPlay): string[] =>
  ['Fainting Spell', 'Exploding Needles'].filter((name) => abilityWorking(state, victim, name));

/**
 * Prize cards the opponent takes fewer for `victim` Knocked Out by damage from an attack:
 *  - Shadowy Concealment (Mega Gengar ex): 1 fewer for a [D] Pokémon of its owner's, when an ex attacked.
 *  - Oh No You Don't (Munkidori ex): 1 fewer for itself, with a Pecharunt ex in play.
 *  - Fragile Husk (Shedinja): none at all when an ex attacked.
 */
export function abilityPrizeReduction(
  state: GameState,
  victim: PokemonInPlay,
  given?: PlayerId,
): number {
  const owner = given ?? ownerOf(state, victim);
  if (!owner) return 0;
  const byEx = attackedByEx(state, other(owner));
  if (byEx && abilityWorking(state, victim, 'Fragile Husk')) return 99;
  let fewer = 0;
  if (byEx && victim.card.type === 'Darkness' && anyWorking(state, owner, 'Shadowy Concealment')) {
    fewer += 1;
  }
  if (
    abilityWorking(state, victim, "Oh No You Don't") &&
    inPlay(state, owner).some((pokemon) => pokemon.card.name === 'Pecharunt ex')
  ) {
    fewer += 1;
  }
  return fewer;
}

/**
 * Prize cards the taker gets on top of the usual ones:
 *  - Greedy Eater (Hydreigon ex): 1 more when its attack's damage Knocked Out a Basic Pokémon.
 *  - Wonder Kiss (Togekiss): a coin flip for 1 more when the opponent's Active Pokémon is Knocked Out (any cause;
 *    one flip even with several Togekiss).
 */
export function abilityExtraPrizes(
  state: GameState,
  taker: PlayerId,
  victim: PokemonInPlay,
  byDamage: boolean,
  wasActive: boolean,
): number {
  let more = 0;
  const attacker = attackerOf(state, taker);
  if (
    byDamage &&
    attacker &&
    isBasicPokemon(victim.card) &&
    abilityWorking(state, attacker, 'Greedy Eater')
  ) {
    log(state, `Greedy Eater: ${taker} takes 1 more Prize card.`);
    more += 1;
  }
  if (wasActive && anyWorking(state, taker, 'Wonder Kiss') && flipCoinLogged(state) === 'heads') {
    log(state, `Wonder Kiss: ${taker} takes 1 more Prize card.`);
    more += 1;
  }
  return more;
}

/** Fainting Spell (Gengar ex): when it is Knocked Out by damage from an attack, a coin flip Knocks the attacker Out. */
export function faintingSpell(state: GameState, attackerOwner: PlayerId): void {
  const attacker = attackerOf(state, attackerOwner);
  if (!attacker) return;
  if (flipCoinLogged(state) !== 'heads') return;
  const shield = abilityShield(state, attacker);
  if (shield) {
    log(state, `Fainting Spell: its effect on ${attacker.card.name} was prevented (${shield}).`);
    return;
  }
  attacker.damageCounters = Math.max(
    attacker.damageCounters,
    Math.ceil(effectiveHp(state, attacker) / 10),
  );
  attacker.knockedOutByEffect = true;
  log(state, `Fainting Spell: ${attacker.card.name} is Knocked Out.`);
}

/**
 * Exploding Needles (Maractus): when it is Knocked Out in the Active Spot by damage from an attack, 6 damage counters on
 * the Attacking Pokémon.
 */
export function explodingNeedles(state: GameState, attackerOwner: PlayerId): void {
  const attacker = attackerOf(state, attackerOwner);
  if (!attacker) return;
  const side = state.players[attackerOwner];
  placeDamageCounters(
    state,
    other(attackerOwner),
    attackerOwner,
    side.active === attacker ? 'active' : side.bench.indexOf(attacker),
    attacker,
    6,
    null,
    'Exploding Needles',
  );
}
