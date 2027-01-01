import { hasTag, inPlay } from './helpers';
import { isFuture } from './passives';
import type {
  Attack,
  DamageSource,
  EnergyType,
  GameState,
  HandLock,
  PlayerId,
  PokemonEffect,
  PokemonInPlay,
  SideEffect,
} from './types';

/**
 * Attack effects that last until a later turn. They are stored on the Pokemon (`PokemonInPlay.effects`)
 * with the turn numbers they are in force for, and read from here wherever the rules look at them:
 * damage (reduction), attacking and retreating. They end by themselves when their last turn is over
 * (`pruneEffects`, run whenever a turn starts) and early when the Pokemon moves to the Bench or
 * evolves (`clearStatus` in status.ts).
 */

/** A PokemonEffect without its turns (Omit does not distribute over a union, so spell it out). */
export type EffectWithoutTurns = PokemonEffect extends infer E
  ? E extends PokemonEffect
    ? Omit<E, 'from' | 'until'>
    : never
  : never;

/** Give a Pokemon an effect. `inTurns` is how many turns from now it starts, and `lastsTurns` how long it lasts. */
export function addEffect(
  state: GameState,
  pokemon: PokemonInPlay,
  effect: EffectWithoutTurns & { inTurns: number; lastsTurns?: number; keeps?: boolean },
): void {
  const { inTurns, lastsTurns = 1, ...rest } = effect;
  const from = state.turnNumber + inTurns;
  const added = { ...rest, from, until: from + lastsTurns - 1 } as PokemonEffect;
  pokemon.effects = [...(pokemon.effects ?? []), added];
}

/** A SideEffect without its turns. */
type SideEffectWithoutTurns = SideEffect extends infer E
  ? E extends SideEffect
    ? Omit<E, 'from' | 'until'>
    : never
  : never;

/** Give a side an effect that covers all its Pokemon, new ones included. `inTurns` as in `addEffect`. */
export function addSideEffect(
  state: GameState,
  effect: SideEffectWithoutTurns & { inTurns: number; lastsTurns?: number },
): void {
  const { inTurns, lastsTurns = 1, ...rest } = effect;
  const from = state.turnNumber + inTurns;
  (state.sideEffects ??= []).push({ ...rest, from, until: from + lastsTurns - 1 } as SideEffect);
}

/** The side effects of `player` in force right now. */
function activeSideEffects(state: GameState, player: PlayerId): SideEffect[] {
  return (state.sideEffects ?? []).filter(
    (effect) =>
      effect.player === player &&
      effect.from <= state.turnNumber &&
      state.turnNumber <= effect.until,
  );
}

/** Why this player can't play this kind of card from their hand right now (`handLock` side effects), or null. */
export function handLockReason(state: GameState, player: PlayerId, lock: HandLock): string | null {
  const effect = activeSideEffects(state, player).find(
    (entry) => entry.kind === 'handLock' && entry.lock === lock,
  );
  if (!effect) return null;
  const what =
    lock === 'evolve'
      ? "Can't evolve Pokémon from the hand"
      : lock === 'trainerFlip'
        ? 'Trainer cards need heads'
        : `Can't play ${lock} cards`;
  return `${what} (${effect.source})`;
}

/** Whether Energy can be attached from its owner's hand to this Pokemon right now (Cursed Roots). */
export function energyFromHandBlocked(state: GameState, pokemon: PokemonInPlay): boolean {
  return activeEffects(state, pokemon).some((entry) => entry.kind === 'noEnergyFromHand');
}

/** Whose Pokemon this is (null when it is not in play). */
function ownerOfPokemon(state: GameState, pokemon: PokemonInPlay): PlayerId | null {
  if (!state.players) return null;
  return (['player', 'bot'] as const).find((id) => inPlay(state, id).includes(pokemon)) ?? null;
}

/** The effects of this Pokemon that are in force right now. */
export function activeEffects(state: GameState, pokemon: PokemonInPlay): PokemonEffect[] {
  return (pokemon.effects ?? []).filter(
    (effect) => effect.from <= state.turnNumber && state.turnNumber <= effect.until,
  );
}

/**
 * Why attacks by this Pokemon do no damage and have no effect on `target`: Acerola's Mischief protects
 * it from the opponent's Pokemon ex. Null when nothing protects it.
 */
export function exAttackPrevention(
  state: GameState,
  target: PokemonInPlay,
  attacker: PokemonInPlay | null | undefined,
): string | null {
  if (!attacker || !hasTag(attacker.card, 'ex')) return null;
  const effect = activeEffects(state, target).find((entry) => entry.kind === 'preventFromEx');
  return effect ? effect.source : null;
}

/** Why all attacks do nothing to this Pokemon right now (Dunsparce's Dig), or null. */
export function allAttackPrevention(state: GameState, target: PokemonInPlay): string | null {
  const effect = activeEffects(state, target).find((entry) => entry.kind === 'preventAll');
  return effect ? effect.source : null;
}

/** Whether an attacker is of the kind a `preventDamageFrom` effect names. */
function attackerIs(from: DamageSource, attacker: PokemonInPlay): boolean {
  const card = attacker.card;
  switch (from) {
    case 'basic':
      return (card.subtypes ?? []).includes('Basic');
    case 'basicNonColorless':
      return (card.subtypes ?? []).includes('Basic') && card.type !== 'Colorless';
    case 'evolution':
      return !!card.evolvesFrom || (card.subtypes ?? []).some((type) => /^(Stage|MEGA)/.test(type));
    case 'ex':
      return hasTag(card, 'ex');
    case 'ability':
      return (card.abilities ?? []).length > 0;
  }
}

/** Future Pokemon: the "Iron ..." ones (`isFuture`) and Miraidon, which is one too. */
const isFuturePokemon = (pokemon: PokemonInPlay): boolean =>
  isFuture(pokemon.card) || pokemon.card.name.startsWith('Miraidon');

/**
 * Why damage from attacks by this attacker is prevented right now (Coated Attack, Flashing Barrier, Shell Smack,
 * C.O.D.E.: Protect, ...), or null. Effects of the attack are not: only damage. An effect on another Pokemon of the
 * target's owner protects it when it is a `futureOnly` one and the target is a Future Pokemon.
 */
export function lastingDamagePrevention(
  state: GameState,
  target: PokemonInPlay,
  attacker: PokemonInPlay | null | undefined,
): string | null {
  const own = activeEffects(state, target).find(
    (entry) =>
      entry.kind === 'preventDamage' ||
      (entry.kind === 'preventDamageFrom' &&
        !entry.futureOnly &&
        !!attacker &&
        attackerIs(entry.by, attacker)),
  );
  if (own) return own.source;
  if (!attacker || !isFuturePokemon(target)) return null;
  const owner = ownerOfPokemon(state, target);
  if (!owner) return null;
  for (const carrier of inPlay(state, owner)) {
    for (const entry of activeEffects(state, carrier)) {
      if (entry.kind !== 'preventDamageFrom' || !entry.futureOnly) continue;
      if (entry.whileActive && carrier !== state.players[owner].active) continue;
      if (attackerIs(entry.by, attacker)) return entry.source;
    }
  }
  return null;
}

/** How much more damage attacks do to this Pokemon right now (after Weakness and Resistance). */
export function extraDamageTaken(state: GameState, pokemon: PokemonInPlay): number {
  return activeEffects(state, pokemon).reduce(
    (total, effect) => (effect.kind === 'extraDamageTaken' ? total + effect.amount : total),
    0,
  );
}

/** Whether an effect (Metal Defender) takes this Pokemon's Weakness away right now. */
export function hasNoWeakness(state: GameState, pokemon: PokemonInPlay): boolean {
  return activeEffects(state, pokemon).some((effect) => effect.kind === 'noWeakness');
}

/** How much more damage this attacker's attack does right now (before Weakness and Resistance). */
export function attackBoost(state: GameState, attacker: PokemonInPlay, attack: Attack): number {
  return activeEffects(state, attacker).reduce(
    (total, effect) =>
      effect.kind === 'attackBoost' && (!effect.attack || effect.attack === attack.name)
        ? total + effect.amount
        : total,
    0,
  );
}

/** How many [C] more this Pokemon's attacks cost right now (Drum Beating). */
export function attackCostIncrease(state: GameState, pokemon: PokemonInPlay): number {
  return activeEffects(state, pokemon).reduce(
    (total, effect) => (effect.kind === 'attackCostUp' ? total + effect.amount : total),
    0,
  );
}

/** How many [C] more this Pokemon's Retreat Cost is right now, and the attack that did it (Drum Beating). */
export function retreatCostIncrease(
  state: GameState,
  pokemon: PokemonInPlay,
): { amount: number; source: string | null } {
  let amount = 0;
  let source: string | null = null;
  for (const effect of activeEffects(state, pokemon)) {
    if (effect.kind !== 'retreatCostUp') continue;
    amount += effect.amount;
    source = effect.source;
  }
  return { amount, source };
}

/** Sand Attack: whether this Pokemon must flip a coin to attack right now (tails: the attack doesn't happen). */
export function attackCoinGate(state: GameState, pokemon: PokemonInPlay): string | null {
  const effect = activeEffects(state, pokemon).find((entry) => entry.kind === 'attackCoinGate');
  return effect ? effect.source : null;
}

/**
 * "If any of your Pokemon [whose name starts with `prefix`] were Knocked Out by damage from an attack during your
 * opponent's last turn" (Retaliate, Avenging Edge, Rallying Horn): read for `player`, whose opponent had the turn before.
 */
export function knockedOutByAttackLastTurn(
  state: GameState,
  player: PlayerId,
  prefix = '',
  type?: EnergyType,
): boolean {
  return (state.knockedOutNames ?? []).some(
    (gone) =>
      gone.player === player &&
      gone.byAttack === true &&
      gone.turn === state.turnNumber - 1 &&
      gone.name.startsWith(prefix) &&
      (type === undefined || gone.type === type),
  );
}

/** How much damage from attacks this Pokemon took during the previous turn (Juggernaut Horn). */
export function damageTakenLastTurn(state: GameState, pokemon: PokemonInPlay): number {
  const taken = pokemon.attackDamageTaken;
  return taken && taken.turn === state.turnNumber - 1 ? taken.amount : 0;
}

/** Whether `player` used the attack of this name during their previous turn (Chaos Crawler). */
export function usedAttackLastTurn(state: GameState, player: PlayerId, name: string): boolean {
  return (state.attackLog ?? []).some(
    (entry) =>
      entry.player === player && entry.name === name && entry.turn === state.turnNumber - 2,
  );
}

/** How much less damage attacks do to this Pokemon right now (after Weakness and Resistance). */
export function damageReduction(state: GameState, pokemon: PokemonInPlay): number {
  const owner = ownerOfPokemon(state, pokemon);
  const side = owner
    ? activeSideEffects(state, owner).reduce(
        (total, effect) =>
          effect.kind === 'typeReduction' && pokemon.card.type === effect.type
            ? total + effect.amount
            : total,
        0,
      )
    : 0;
  return (
    side +
    activeEffects(state, pokemon).reduce(
      (total, effect) => (effect.kind === 'damageReduction' ? total + effect.amount : total),
      0,
    )
  );
}

/** Why this Pokemon can't attack because of an attack effect, or null. */
export function attackBlock(state: GameState, pokemon: PokemonInPlay): string | null {
  const effect = activeEffects(state, pokemon).find((entry) => entry.kind === 'cantAttack');
  return effect ? `Can't attack (${effect.source})` : null;
}

/** Why this Pokemon can't use the attack of this name right now, or null. */
export function namedAttackBlock(
  state: GameState,
  pokemon: PokemonInPlay,
  attack: string,
): string | null {
  const blocked = activeEffects(state, pokemon).some(
    (entry) => entry.kind === 'cantUseAttack' && entry.attack === attack,
  );
  return blocked ? `Can't use ${attack} this turn` : null;
}

/** How much less damage attacks used by this Pokemon do right now (Growl). */
export function attackPenalty(state: GameState, pokemon: PokemonInPlay): number {
  return activeEffects(state, pokemon).reduce(
    (total, effect) => (effect.kind === 'weakened' ? total + effect.amount : total),
    0,
  );
}

/** Why this Pokemon can't retreat because of an attack effect, or null. */
export function retreatBlock(state: GameState, pokemon: PokemonInPlay): string | null {
  const effect = activeEffects(state, pokemon).find((entry) => entry.kind === 'cantRetreat');
  if (effect) return `Can't retreat (${effect.source})`;
  const owner = ownerOfPokemon(state, pokemon);
  const side = owner
    ? activeSideEffects(state, owner).find((entry) => entry.kind === 'poisonedCantRetreat')
    : undefined;
  return side && pokemon.status.includes('Poisoned') ? `Can't retreat (${side.source})` : null;
}

/** Drop the effects whose last turn has passed (called when a new turn starts). */
export function pruneEffects(state: GameState): void {
  if (state.sideEffects?.some((effect) => effect.until < state.turnNumber)) {
    state.sideEffects = state.sideEffects.filter((effect) => effect.until >= state.turnNumber);
  }
  for (const side of Object.values(state.players)) {
    for (const pokemon of side.active ? [side.active, ...side.bench] : side.bench) {
      if (pokemon.effects?.some((effect) => effect.until < state.turnNumber)) {
        pokemon.effects = pokemon.effects.filter((effect) => effect.until >= state.turnNumber);
      }
    }
  }
}

/** Who takes turn number `n`: the first player takes the odd turns. */
function turnOwner(state: GameState, n: number): PlayerId {
  const first = state.firstPlayer ?? 'player';
  return n % 2 === 1 ? first : first === 'player' ? 'bot' : 'player';
}

const DAMAGE_SOURCES: Record<DamageSource, string> = {
  basic: 'Basic Pokémon',
  evolution: 'Evolution Pokémon',
  ex: 'Pokémon ex',
  ability: 'Pokémon with an Ability',
  basicNonColorless: 'Basic non-[C] Pokémon',
};

/** An effect with no end date (Blaze Blitz: until it leaves the Active Spot). */
export const UNTIL_IT_LEAVES = 1_000_000;

/** One line per effect for the Pokemon popup, e.g. "Takes 30 less damage from attacks until the end of your opponent's turn (Protect Charge)". */
export function describeEffects(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
): string[] {
  return (pokemon.effects ?? []).map((effect) => {
    if (effect.kind === 'discardAtEndOfTurn') {
      const whose = turnOwner(state, effect.until) === owner ? 'your' : "your opponent's";
      const next = effect.from > state.turnNumber ? 'next ' : '';
      return `Discarded with all attached cards at the end of ${whose} ${next}turn (${effect.source})`;
    }
    if (effect.until >= UNTIL_IT_LEAVES && effect.kind === 'cantUseAttack') {
      return `Can't use ${effect.attack} until it leaves the Active Spot (${effect.source})`;
    }
    const whose = turnOwner(state, effect.until) === owner ? 'your' : "your opponent's";
    const when = effect.from > state.turnNumber ? 'during' : 'until the end of';
    const turn = effect.from > state.turnNumber ? `${whose} next turn` : `${whose} turn`;
    const what =
      effect.kind === 'damageReduction'
        ? `Takes ${effect.amount} less damage from attacks`
        : effect.kind === 'cantAttack'
          ? "Can't attack"
          : effect.kind === 'cantRetreat'
            ? "Can't retreat"
            : effect.kind === 'cantUseAttack'
              ? `Can't use ${effect.attack}`
              : effect.kind === 'weakened'
                ? `Attacks do ${effect.amount} less damage`
                : effect.kind === 'preventAll'
                  ? 'Damage and effects of attacks are prevented'
                  : effect.kind === 'preventDamageFrom'
                    ? `Damage from attacks by ${DAMAGE_SOURCES[effect.by]} is prevented`
                    : effect.kind === 'preventDamage'
                      ? 'Damage from attacks is prevented'
                      : effect.kind === 'extraDamageTaken'
                        ? `Takes ${effect.amount} more damage from attacks`
                        : effect.kind === 'noWeakness'
                          ? 'Has no Weakness'
                          : effect.kind === 'attackCoinGate'
                            ? 'Needs heads to attack'
                            : effect.kind === 'attackCostUp'
                              ? `Attacks cost [C] x${effect.amount} more`
                              : effect.kind === 'retreatCostUp'
                                ? `Retreat Cost is [C] x${effect.amount} more`
                                : effect.kind === 'attackBoost'
                                  ? `${effect.attack ?? 'Attacks'} do ${effect.amount} more damage`
                                  : 'Damage and effects of attacks by Pokémon ex are prevented';
    return `${what} ${when} ${turn} (${effect.source})`;
  });
}
