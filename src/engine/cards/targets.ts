import { CARD_DB } from '../../cards/data';
import { optionPokemon, pokemonOptions } from '../choice';
import { chosenHitDamage, computeAttackDamage, dealAttackDamage, remainingHp } from '../damage';
import {
  type AttackContext,
  type AttackEffect,
  type ChosenDamage,
  CHOICE_HANDLERS,
  attackTargetChoice,
  dealChosenDamage,
  discardAllEnergy,
  newActiveScore,
  noteAttackDiscard,
  placeCounterChoice,
  placeDamageCounters,
  startChoice,
  switchOwnChoice,
  weakestFirst,
} from '../effects';
import {
  discardStadium,
  flipCoinLogged,
  healDamage,
  inPlay,
  log,
  other,
  removeFromPlay,
  stadiumName,
} from '../helpers';
import { usedAttackLastTurn } from '../lasting';
import {
  abilityOffReason,
  attackEffectsPreventedReason,
  damagePreventedReason,
  effectiveHp,
  energyFrom,
  countersLocked,
  energyOn,
  isEnergyType,
  ownerOf,
} from '../passives';
import { shuffle } from '../rng';
import type { EnergyType, GameState, PendingChoice, PlayerId, PokemonInPlay } from '../types';
import { afflict } from './conditions';
import { bonusIf, morePerEach, perEach } from './damageScaling';
import { discardOwn } from './energyDiscard';
import type { EffectModule } from './registry';

/**
 * Batch P2 (the rest of the group) adds, on top of P1's pieces:
 *  - `hitEach`: damage to each Pokémon of a set (their Pokémon, their Bench, both Benches, only some), through
 *    `dealChosenDamage` like the picked targets, and damage to 1 of your own Benched Pokémon,
 *  - placing damage counters until a Pokémon's remaining HP is N, and multiplying the counters on Pokémon,
 *  - moving damage counters (Strange Hacking one at a time, or all of them from 1 Benched Pokémon),
 *  - shuffling the opponent's Benched Pokémon and everything attached into their deck.
 *
 * Batch P1 (part 1 of the chosen-target / Bench / damage-counter attacks), the cards whose mechanism already exists:
 *  - switching this Pokémon with a Benched one (`switchOwnChoice`),
 *  - damage to Pokémon the attacker's player picks ("also does 30 damage to 1 of your opponent's Benched Pokémon"),
 *    which goes through `dealAttackDamage` (Juggernaut Horn's record) with no Weakness or Resistance on the Bench,
 *  - damage scaled by damage counters or by Pokémon in play, and conditional bonuses on damage counters,
 *  - placing damage counters, and discarding Energy before such damage.
 */

type Step = (ctx: AttackContext) => void;
const both =
  (...steps: Step[]): Step =>
  (ctx) => {
    for (const step of steps) step(ctx);
  };

// ---- Switching this Pokémon ----

/** "Switch this Pokémon with 1 of your Benched Pokémon." */
const switchSelf: Step = ({ state, player, attack }) => switchOwnChoice(state, player, attack.name);

/** "You may switch this Pokémon with 1 of your Benched Pokémon": picking nothing keeps it Active (the bot does). */
const maySwitchSelf: Step = ({ state, player, attack }) =>
  startChoice(state, {
    player,
    source: attack.name,
    prompt: 'You may choose a Benched Pokémon to switch with this Pokémon.',
    options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
    min: 0,
    max: 1,
    handler: 'switchOwn',
  });

// ---- Damage to Pokémon the player picks ----

type Damage = number | ((state: GameState, attacker: PokemonInPlay) => number);

interface TargetOptions {
  /** Only these Pokémon may be picked (the same test describes the attack to the bot). */
  only?: (pokemon: PokemonInPlay) => boolean;
  /** "This damage isn't affected by Weakness or Resistance." */
  noWeakness?: boolean;
  /** "...or by any effects on those Pokémon" (Twin Shotels). */
  ignoreEffects?: boolean;
}

/**
 * Ask for `count` different Pokémon of the opponent (Benched ones only with `from: 'bench'`) to take `damage` each.
 * Nothing is asked when the damage is 0 or there is nobody to pick; with as many Pokémon as picks, all are hit.
 */
function askTargets(
  ctx: AttackContext,
  damage: Damage,
  count: number,
  from: ChosenDamage['from'],
  { only, noWeakness, ignoreEffects }: TargetOptions,
): void {
  const { state, player, opponent, attacker, attack } = ctx;
  const amount = typeof damage === 'function' ? damage(state, attacker) : damage;
  if (amount <= 0) return;
  const options = pokemonOptions(
    state,
    opponent,
    (pokemon, slot) => (from === 'any' || slot !== 'active') && (only?.(pokemon) ?? true),
  );
  const n = Math.min(count, options.length);
  if (n === 0) return;
  const base = attackTargetChoice(state, player, opponent, attack.name, amount);
  const whom = `${n === 1 ? '1' : n} of your opponent's ${from === 'bench' ? 'Benched ' : ''}Pokémon`;
  startChoice(state, {
    ...base,
    prompt: `Choose ${whom} to take ${amount} damage${n === 1 ? '' : ' each'}. (No Weakness or Resistance for Benched Pokémon.)`,
    options,
    min: n,
    max: n,
    // Several: each pick is dealt with by the same code as one (Kyurem's Trifrost).
    handler: n === 1 ? 'attackTarget' : 'trifrost',
    data: {
      ...base.data,
      ...(noWeakness ? { noWeakness: 1 } : {}),
      ...(ignoreEffects ? { ignoreEffects: 1 } : {}),
    },
  });
}

/**
 * An attack that does `damage` to `count` Pokémon of the opponent's the player picks. `chosen` describes it to the bot,
 * `hit` asks. Add `hit` to an attack's `after` (after what it discards), `chosen` to the effect.
 */
function targets(
  damage: Damage,
  count: number,
  from: ChosenDamage['from'],
  options: TargetOptions = {},
): { chosen: ChosenDamage; hit: Step } {
  return {
    chosen: {
      damage,
      count,
      from,
      ...(options.only ? { only: options.only } : {}),
      ...(options.noWeakness ? { noWeakness: true } : {}),
    },
    hit: (ctx) => askTargets(ctx, damage, count, from, options),
  };
}

/** "This attack (also) does `damage` to `count` of your opponent's Pokémon / Benched Pokémon." */
export const hits = (
  damage: Damage,
  count: number,
  from: ChosenDamage['from'],
  options?: TargetOptions,
  first?: Step,
): AttackEffect => {
  const { chosen, hit } = targets(damage, count, from, options);
  return { chosen, after: first ? both(first, hit) : hit };
};

const hasCounters = (pokemon: PokemonInPlay): boolean => pokemon.damageCounters > 0;
const deckOf = (state: GameState, attacker: PokemonInPlay): string[] => {
  const owner = ownerOf(state, attacker);
  return owner ? state.players[owner].deck : [];
};
const energyCount = (state: GameState, attacker: PokemonInPlay, type?: EnergyType): number =>
  energyOn(state, attacker).filter((energy) => type === undefined || isEnergyType(energy, type))
    .length;

/** "Discard all [R] Energy from this Pokémon." */
const discardAllOfType =
  (type: EnergyType): Step =>
  ({ state, player, attacker }) => {
    const gone = attacker.energyCards.filter((id) =>
      energyFrom(state, attacker, id).some((energy) => isEnergyType(energy, type)),
    );
    attacker.energyCards = attacker.energyCards.filter((id) => !gone.includes(id));
    state.players[player].discard.push(...gone);
    noteAttackDiscard(state, attacker, gone);
    log(state, `${player} discarded ${gone.length} [${type}] Energy from ${attacker.card.name}.`);
  };
const discardEverything: Step = ({ state, player, attacker }) =>
  discardAllEnergy(state, player, attacker);

/** Choice handlers of this module. */
const COUNTER_HIT = 'perCounterHit';
const SPREAD_COUNTER = 'spreadCounter';

/** "N damage to 1 of your opponent's Pokémon for each damage counter on that Pokémon" (the target decides the damage). */
const perCounterHit =
  (per: number, from: ChosenDamage['from']): Step =>
  ({ state, player, opponent, attack }) => {
    const options = pokemonOptions(
      state,
      opponent,
      (_, slot) => from === 'any' || slot !== 'active',
    );
    const base = attackTargetChoice(state, player, opponent, attack.name, 0);
    startChoice(state, {
      ...base,
      prompt: `Choose 1 of your opponent's ${from === 'bench' ? 'Benched ' : ''}Pokémon to take ${per} damage for each damage counter on it. (No Weakness or Resistance for Benched Pokémon.)`,
      options,
      handler: COUNTER_HIT,
      data: { ...base.data, per },
    });
  };

// ---- Damage counters ----

const eachOf = (
  state: GameState,
  owner: PlayerId,
): { pokemon: PokemonInPlay; slot: 'active' | number }[] => {
  const side = state.players[owner];
  return [
    ...(side.active ? [{ pokemon: side.active, slot: 'active' as const }] : []),
    ...side.bench.map((pokemon, slot) => ({ pokemon, slot })),
  ];
};

/** "Put N damage counters on each of <those Pokémon>" (counters, not damage: no Weakness; effect prevention applies). */
const counterEach =
  (
    count: number,
    test: (pokemon: PokemonInPlay, state: GameState) => boolean,
    sides: 'theirs' | 'both',
  ): Step =>
  ({ state, player, opponent, attacker, attack }) => {
    for (const owner of sides === 'both' ? [player, opponent] : [opponent]) {
      for (const { pokemon, slot } of eachOf(state, owner)) {
        if (test(pokemon, state))
          placeDamageCounters(state, player, owner, slot, pokemon, count, attacker, attack.name);
      }
    }
  };

/** "Put N damage counters on 1 of your opponent's Pokémon." */
const counterOnOne =
  (count: number | ((ctx: AttackContext) => number)): Step =>
  (ctx) => {
    const { state, player, opponent, attack } = ctx;
    const n = typeof count === 'function' ? count(ctx) : count;
    if (n <= 0) return;
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose 1 of your opponent's Pokémon to put ${n} damage counters on.`,
      options: pokemonOptions(state, opponent),
      min: 1,
      max: 1,
      handler: 'placeCounters',
      data: { count: n },
    });
  };

/** Ask for one damage counter on any of the opponent's Pokémon, `left` times. */
function spreadCounter(state: GameState, player: PlayerId, source: string, left: number): void {
  startChoice(state, {
    player,
    source,
    prompt: `Place a damage counter on one of your opponent's Pokémon (${left} left).`,
    options: pokemonOptions(state, other(player)),
    min: 1,
    max: 1,
    handler: SPREAD_COUNTER,
    data: { left },
  });
}

/** "Put N damage counters on your opponent's Pokémon in any way you like": one at a time. */
export const counterSpread =
  (count: number): Step =>
  ({ state, player, attack }) =>
    spreadCounter(state, player, attack.name, count);

// ---- Counting ----

const counters = (pokemon: PokemonInPlay): number => pokemon.damageCounters;
const sum = (pokemon: PokemonInPlay[], value: (pokemon: PokemonInPlay) => number): number =>
  pokemon.reduce((total, one) => total + value(one), 0);
export const selfCounters = ({ attacker }: AttackContext): number => attacker.damageCounters;
export const defenderCounters = ({ defender }: AttackContext): number => defender.damageCounters;
const theirCounters = ({ state, opponent }: AttackContext): number =>
  sum(inPlay(state, opponent), counters);
const own = ({ state, player }: AttackContext): PokemonInPlay[] => inPlay(state, player);
const ownBench = ({ state, player }: AttackContext): PokemonInPlay[] => state.players[player].bench;
export const theirBench = ({ state, opponent }: AttackContext): PokemonInPlay[] =>
  state.players[opponent].bench;
const benchCount = (ctx: AttackContext): number => ownBench(ctx).length;
const bothBenches = (ctx: AttackContext): number => ownBench(ctx).length + theirBench(ctx).length;
const benchedHurt = (ctx: AttackContext): boolean => ownBench(ctx).some(hasCounters);
export const defenderHurt = ({ defender }: AttackContext): boolean => defender.damageCounters > 0;
const selfHurt = ({ attacker }: AttackContext): boolean => attacker.damageCounters > 0;
const isEx = (pokemon: PokemonInPlay): boolean => (pokemon.card.tags ?? []).includes('ex');
const isPokemonV = (pokemon: PokemonInPlay): boolean =>
  /( V| VMAX| VSTAR)$/.test(pokemon.card.name);
const isDrifty = (pokemon: PokemonInPlay): boolean =>
  pokemon.card.name === 'Drifloon' || pokemon.card.name === 'Drifblim';

/** "This attack does N damage for each Pokémon like this, and also N to each of them": Everyone Explode Now. */
function hurtOwn(
  ctx: AttackContext,
  amount: number,
  test: (pokemon: PokemonInPlay) => boolean,
): void {
  const { state, player, attack } = ctx;
  for (const pokemon of own(ctx).filter(test)) {
    // A Benched Pokémon takes the reductions that apply to it; the Active one hurting itself takes none.
    const { damage, berries } = chosenHitDamage(
      state,
      ctx.attacker,
      pokemon,
      amount,
      pokemon !== state.players[player].active,
      true,
    );
    dealAttackDamage(state, player, pokemon, damage, berries, true);
    log(state, `${attack.name} did ${damage} damage to ${player}'s ${pokemon.card.name}.`);
  }
}

/** The Pokémon with the Ability, either player's (Law of the Underworld). */
/** A Pokémon with an Ability that works right now (Abilities turned off by Legendary Pyroduct and the like don't count). */
const hasWorkingAbility = (pokemon: PokemonInPlay, state: GameState): boolean =>
  (pokemon.card.abilities ?? []).some(
    (ability) => abilityOffReason(state, pokemon, ability) === null,
  );

/** Re-Brew: the Basic [G] Energy cards in the discard pile. */
const grassInDiscard = (state: GameState, player: PlayerId): string[] =>
  state.players[player].discard.filter((id) => {
    const card = CARD_DB[id];
    return (
      card?.supertype === 'Energy' &&
      (card.subtypes ?? []).includes('Basic') &&
      card.provides === 'Grass'
    );
  });

const reBrew: AttackEffect = {
  after: (ctx) => {
    const { state, player } = ctx;
    const cards = grassInDiscard(state, player);
    const count = 2 * cards.length;
    const side = state.players[player];
    if (cards.length > 0) {
      for (const id of cards) side.discard.splice(side.discard.indexOf(id), 1);
      side.deck = shuffle([...side.deck, ...cards], state);
      log(
        state,
        `${player} shuffled ${cards.length} Basic [G] Energy from their discard pile into their deck.`,
      );
    }
    counterOnOne(count)(ctx);
  },
};

// ---- Batch P2: damage to each of a set ----

type Scope = 'theirs' | 'theirBench' | 'ownBench' | 'bothBenches';

interface EachOptions {
  /** "This attack's damage isn't affected by Weakness or Resistance." */
  noWeakness?: boolean;
  /** Only the Pokémon that pass (the same test describes the attack to the bot). */
  only?: (pokemon: PokemonInPlay) => boolean;
  /** "For each of your opponent's Pokémon, flip a coin. If heads, ...": a flip for each Pokémon. */
  coin?: boolean;
}

/**
 * "This attack (also) does `damage` to each of <a set of Pokémon>": `theirs` (the Active and the Benched ones of the
 * opponent), `theirBench`, `ownBench` or `bothBenches`. Each hit goes through `dealChosenDamage`: Weakness and
 * Resistance only for the opponent's Active Pokémon (and not with `noWeakness`), and what prevents damage to a
 * Pokémon is checked for each. The Defending Pokémon is hit by `performAttack` when the attack has printed damage;
 * with `theirs` the attack has none and hits it here. `then` runs after the damage (a Special Condition, discarding
 * the Stadium).
 */
export function hitEach(
  damage: Damage,
  scope: Scope,
  options: EachOptions = {},
  then?: Step,
): AttackEffect {
  const test = options.only ?? (() => true);
  const reachable = scope === 'theirs' || scope === 'theirBench' || scope === 'bothBenches';
  return {
    // The bot counts what the opponent's side takes; a coin flip can't be counted.
    ...(reachable && !options.coin
      ? {
          chosen: {
            damage,
            count: Infinity,
            from: scope === 'theirs' ? 'any' : 'bench',
            only: test,
            ...(options.noWeakness ? { noWeakness: true } : {}),
          },
        }
      : {}),
    after: (ctx) => {
      const { state, player, opponent, attacker, attack } = ctx;
      const amount = typeof damage === 'function' ? damage(state, attacker) : damage;
      if (amount > 0) {
        const bench = (owner: PlayerId) =>
          state.players[owner].bench.map((pokemon, slot) => ({ owner, pokemon, slot }));
        const targets = [
          ...(scope === 'theirs'
            ? eachOf(state, opponent).map((one) => ({ ...one, owner: opponent }))
            : []),
          ...(scope === 'theirBench' || scope === 'bothBenches' ? bench(opponent) : []),
          ...(scope === 'ownBench' || scope === 'bothBenches' ? bench(player) : []),
        ].filter((target) => options.coin || test(target.pokemon));
        for (const { owner, pokemon, slot } of targets) {
          if (options.coin && flipCoinLogged(state) !== 'heads') continue;
          dealChosenDamage(state, player, owner, slot, pokemon, {
            damage: amount,
            attack: attack.name,
            noWeakness: options.noWeakness,
            source: attack.name,
          });
        }
      }
      then?.(ctx);
    },
  };
}

/** "This attack also does N damage to 1 of your Benched Pokémon": the attacker's player picks (the bot hurts itself least). */
const ownBenchHit =
  (damage: number): Step =>
  ({ state, player, attack }) => {
    const options = pokemonOptions(state, player, (_, slot) => slot !== 'active');
    if (options.length === 0) return;
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose 1 of your Benched Pokémon to take ${damage} damage. (No Weakness or Resistance for Benched Pokémon.)`,
      options,
      min: 1,
      max: 1,
      handler: 'ownBenchHit',
      data: { damage, attack: attack.name },
    });
  };

/** "Discard that Stadium." (Ground Crasher; the card says which one, the only one in play.) */
const discardStadiumInPlay: Step = ({ state, attack }) => {
  if (state.stadium === null) return;
  log(state, `${attack.name}: ${CARD_DB[state.stadium]?.name ?? 'the Stadium'} was discarded.`);
  discardStadium(state);
};

const prizesTaken = (state: GameState, attacker: PokemonInPlay): number => {
  const owner = ownerOf(state, attacker);
  return owner ? 6 - state.players[other(owner)].prizes.length : 0;
};

// ---- Batch P2: damage counters until a Pokémon's remaining HP is N, and multiplying counters ----

/** Damage counters it takes to bring a Pokémon down to N HP remaining (0 when it is there already). */
const countersTo = (state: GameState, pokemon: PokemonInPlay, hp: number): number =>
  Math.max(0, Math.ceil((remainingHp(pokemon, state) - hp) / 10));

/** "Place damage counters on <the Defending Pokémon / each of your opponent's Benched Pokémon> until its remaining HP is N." */
const counterDownTo =
  (hp: number, which: 'active' | 'bench'): Step =>
  ({ state, player, opponent, attacker, attack }) => {
    const side = state.players[opponent];
    const list =
      which === 'active'
        ? side.active
          ? [{ pokemon: side.active, slot: 'active' as const }]
          : []
        : side.bench.map((pokemon, slot) => ({ pokemon, slot }));
    for (const { pokemon, slot } of list) {
      const count = countersTo(state, pokemon, hp);
      if (count > 0)
        placeDamageCounters(state, player, opponent, slot, pokemon, count, attacker, attack.name);
    }
  };

/** Add (times - 1) times a Pokémon's counters: "double" / "quadruple" the number of damage counters on it. */
function multiplyCounters(
  state: GameState,
  player: PlayerId,
  owner: PlayerId,
  slot: 'active' | number,
  pokemon: PokemonInPlay,
  times: number,
  source: string,
): void {
  const more = (times - 1) * pokemon.damageCounters;
  if (more > 0)
    placeDamageCounters(
      state,
      player,
      owner,
      slot,
      pokemon,
      more,
      state.players[player].active,
      source,
    );
}

/** "Double the number of damage counters on each of your opponent's Pokémon." */
const doubleEach: Step = ({ state, player, opponent, attack }) => {
  for (const { pokemon, slot } of eachOf(state, opponent))
    multiplyCounters(state, player, opponent, slot, pokemon, 2, attack.name);
};

/** Pokémon with the Ability named "Hide 'n' Sneak" in a player's discard pile (the cards, not working Abilities). */
const HIDE_N_SNEAK = "Hide 'n' Sneak";
const hideNSneakInDiscard = (state: GameState, player: PlayerId): number =>
  state.players[player].discard.filter(
    (id) =>
      CARD_DB[id]?.supertype === 'Pokemon' &&
      (CARD_DB[id].abilities ?? []).some((ability) => ability.name === HIDE_N_SNEAK),
  ).length;

/** "If you have N or more Pokémon that have the Hide 'n' Sneak Ability in your discard pile, <step>." */
const ifHideNSneak =
  (count: number, step: Step): Step =>
  (ctx) => {
    if (hideNSneakInDiscard(ctx.state, ctx.player) >= count) step(ctx);
  };

/** Spiritual End: choose 2 of the opponent's Pokémon (fewer if they have fewer) and quadruple their counters. */
const quadrupleTwo: Step = ({ state, player, opponent, attack }) => {
  const options = pokemonOptions(state, opponent);
  const n = Math.min(2, options.length);
  if (n === 0) return;
  startChoice(state, {
    player,
    source: attack.name,
    prompt: `Choose ${n === 1 ? '1' : n} of your opponent's Pokémon to quadruple the damage counters on.`,
    options,
    min: n,
    max: n,
    handler: 'quadruple',
  });
};

/** Undulating Slice: the counters put on this Pokémon, from the question before the attack to the damage. */
const sliceCounters = new WeakMap<PokemonInPlay, number>();
const SLICE_MAX = 9;

/** How many counters the bot puts on: as few as Knock Out the Defending Pokémon without Knocking Out itself, else none. */
function botSlice(ctx: AttackContext): number {
  const { state, attacker, defender, attack } = ctx;
  const safe = Math.min(SLICE_MAX, remainingHp(attacker, state) / 10 - 1);
  for (let counters = 1; counters <= safe; counters += 1) {
    const damage = computeAttackDamage(
      { ...attack, damage: 20 * counters },
      attacker,
      defender,
      state,
    );
    if (damage >= remainingHp(defender, state)) return counters;
  }
  return 0;
}

const undulatingSlice: AttackEffect = {
  picks: (ctx) => ({
    prompt: 'How many damage counters (up to 9) to put on this Pokémon? 20 damage for each.',
    options: Array.from({ length: SLICE_MAX + 1 }, (_, count) => ({
      kind: 'mode' as const,
      label: `${count}`,
    })),
    min: 1,
    max: 1,
    bot: [botSlice(ctx)],
  }),
  before: ({ state, player, attacker, attack, picks }) => {
    const count = picks?.[0] ?? 0;
    sliceCounters.set(attacker, count);
    if (count > 0)
      placeDamageCounters(state, player, player, 'active', attacker, count, attacker, attack.name);
  },
  // While the bot only estimates the attack, it counts what it would put.
  damage: (ctx) => 20 * (sliceCounters.get(ctx.attacker) ?? botSlice(ctx)),
  after: ({ attacker }) => {
    sliceCounters.delete(attacker);
  },
};

// ---- Batch P2: moving damage counters ----

/** The opponent's Pokémon an effect of this attack can touch (nothing that stops an attack's effects on it). */
const touchable = (ctx: AttackContext, pokemon: PokemonInPlay): boolean =>
  attackEffectsPreventedReason(ctx.state, ctx.player, ctx.opponent, pokemon, ctx.attacker) === null;

/** Whether Battle Cage stops counters an attack of `player`'s moves onto this Pokémon. */
const caged = (state: GameState, player: PlayerId, to: PokemonInPlay): boolean =>
  stadiumName(state) === 'Battle Cage' && state.players[other(player)].bench.includes(to);

/**
 * Move `count` damage counters from one Pokémon to another with an attack of `player`'s. Battle Cage keeps them off
 * the opponent's Bench: they still leave the Pokémon they were on and are discarded (official ruling: see rulings.md).
 */
function moveCounters(
  state: GameState,
  player: PlayerId,
  from: PokemonInPlay,
  to: PokemonInPlay,
  count: number,
  source: string,
): void {
  const moved = Math.min(count, from.damageCounters);
  if (moved <= 0) return;
  if (countersLocked(state)) {
    log(state, `${source}: damage counters can't be moved (Watchful Eye).`);
    return;
  }
  from.damageCounters -= moved;
  if (caged(state, player, to)) {
    log(
      state,
      `${source}: ${moved} damage counters left ${from.card.name}; those on ${to.card.name} were prevented (Battle Cage).`,
    );
    return;
  }
  to.damageCounters += moved;
  log(state, `${source} moved ${moved} damage counters from ${from.card.name} to ${to.card.name}.`);
}

/**
 * The bot's plan for Strange Hacking on `owner`'s Pokémon: the Pokémon it can Knock Out by moving counters onto it
 * from others (the most Prizes first), and the Pokémon to take a counter from. Null when none can be Knocked Out.
 */
function hackPlan(
  state: GameState,
  owner: PlayerId,
  allowed: (pokemon: PokemonInPlay) => boolean,
  not?: PokemonInPlay,
): { from: PokemonInPlay; to: PokemonInPlay } | null {
  const all = inPlay(state, owner).filter(
    (pokemon) => allowed(pokemon) && remainingHp(pokemon, state) > 0,
  );
  const targets = all
    .filter((pokemon) => pokemon !== not && !caged(state, other(owner), pokemon))
    .sort((a, b) => (b.card.prizeValue ?? 1) - (a.card.prizeValue ?? 1));
  for (const to of targets) {
    const sources = all.filter((pokemon) => pokemon !== to && pokemon.damageCounters > 0);
    const available = sources.reduce((total, pokemon) => total + pokemon.damageCounters, 0);
    const needed = Math.ceil(remainingHp(to, state) / 10);
    if (available >= needed) {
      const from = sources.sort((a, b) => b.damageCounters - a.damageCounters)[0];
      return { from, to };
    }
  }
  return null;
}

/** Strange Hacking, one counter at a time: from which of their Pokémon (none: finished), then to which other one. */
function askHackFrom(ctx: AttackContext): void {
  const { state, player, opponent, attack } = ctx;
  const allowed = (pokemon: PokemonInPlay) => touchable(ctx, pokemon);
  const sources = pokemonOptions(
    state,
    opponent,
    (pokemon) =>
      pokemon.damageCounters > 0 &&
      allowed(pokemon) &&
      inPlay(state, opponent).some((other) => other !== pokemon && allowed(other)),
  );
  if (sources.length === 0) return;
  startChoice(state, {
    player,
    source: attack.name,
    prompt:
      "Choose one of your opponent's Pokémon to move a damage counter from (none to finish moving counters).",
    options: sources,
    min: 0,
    max: 1,
    handler: 'hackFrom',
  });
}

/** "Move all damage counters from 1 of your Benched <Pokémon> to <your opponent's Pokémon>." */
const moveAllCounters =
  (from: (pokemon: PokemonInPlay) => boolean, to: 'any' | 'active'): Step =>
  (ctx) => {
    const { state, player, attack } = ctx;
    const options = pokemonOptions(
      state,
      player,
      (pokemon, slot) => slot !== 'active' && pokemon.damageCounters > 0 && from(pokemon),
    );
    if (options.length === 0) return;
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose 1 of your Benched Pokémon to move all damage counters from${to === 'active' ? " to your opponent's Active Pokémon" : ''}.`,
      options,
      min: 1,
      max: 1,
      handler: 'counterSource',
      data: { to },
    });
  };

/** The bot's pick of where counters go: a Pokémon they Knock Out (the most Prizes), else the one with the least HP left. */
function counterTargetBot(state: GameState, choice: PendingChoice, count: number): number[] {
  const score = (index: number): number => {
    const target = optionPokemon(state, choice.options[index]);
    if (!target) return -Infinity;
    if (caged(state, choice.player, target)) return -1e6;
    const left = remainingHp(target, state);
    return (count * 10 >= left ? 1000 * (target.card.prizeValue ?? 1) : 0) - left;
  };
  const order = choice.options.map((_, index) => index).sort((a, b) => score(b) - score(a));
  return order.slice(0, choice.min);
}

// ---- Batch P2: shuffling the opponent's Benched Pokémon into their deck ----

/** Shuffle each of these Benched Pokémon and all attached cards into their owner's deck (unless an effect stops it). */
export function shuffleAway(ctx: AttackContext, pokemon: PokemonInPlay[]): void {
  const { state, opponent, attack } = ctx;
  for (const one of pokemon) {
    if (!touchable(ctx, one)) {
      log(state, `${attack.name}: its effect on ${one.card.name} was prevented.`);
      continue;
    }
    removeFromPlay(state, opponent, one, 'deck');
  }
}

/** Slowing Perfume, Angelite: choose `count` of the opponent's Benched Pokémon (all of them with fewer) to shuffle away. */
const shuffleChosen =
  (count: number): Step =>
  ({ state, player, opponent, attack }) => {
    const options = pokemonOptions(state, opponent, (_, slot) => slot !== 'active');
    const n = Math.min(count, options.length);
    if (n === 0) return;
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose ${n === 1 ? '1' : n} of your opponent's Benched Pokémon to shuffle into their deck with all attached cards.`,
      options,
      min: n,
      max: n,
      handler: 'shuffleBenched',
    });
  };

/** Expelling Tornado: choose 3 of the opponent's Benched Pokémon to keep; the others are shuffled away. */
const keepThree: Step = ({ state, player, opponent, attack }) => {
  const options = pokemonOptions(state, opponent, (_, slot) => slot !== 'active');
  // With 3 or fewer there is nothing left that wasn't chosen.
  if (options.length <= 3) return;
  startChoice(state, {
    player,
    source: attack.name,
    prompt:
      "Choose 3 of your opponent's Benched Pokémon to keep. The others are shuffled into their deck with all attached cards.",
    options,
    min: 3,
    max: 3,
    handler: 'keepBenched',
  });
};

/** The attack context a choice's handler needs to apply an attack's effect it asked about first. */
function contextOf(state: GameState, choice: PendingChoice): AttackContext | null {
  const attacker = state.players[choice.player].active;
  const opponent = other(choice.player);
  const defender = state.players[opponent].active;
  if (!attacker) return null;
  return {
    state,
    player: choice.player,
    opponent,
    attacker,
    defender: defender ?? attacker,
    attack: { name: choice.source, cost: [], damage: 0 },
  };
}

/** How dangerous a Benched Pokémon is (the bot shuffles the highest away). */
const threat = (state: GameState, pokemon: PokemonInPlay): number => newActiveScore(state, pokemon);

export const effects: EffectModule = {
  attacks: {
    // ---- A: switch this Pokémon with a Benched one ----
    'Accelgor|Poisonous Ploy': { after: both(afflict('Confused', 'Poisoned'), switchSelf) },
    'Salazzle ex|Dire Nails': { after: both(afflict('Burned', 'Poisoned'), switchSelf) },
    'Croconaw|Reverse Thrust': { after: switchSelf },
    'Feebas|Leap Out': { after: switchSelf },
    'Mega Zeraora ex|Zepto Turn': { after: switchSelf },
    'Ninjask|U-turn': { after: switchSelf },
    'Spewpa|Wander About': { after: switchSelf },
    'Flygon ex|Reversing Storm': { after: maySwitchSelf },
    'Mega Latias ex|Strafe': { after: maySwitchSelf },
    'Noivern ex|Strafe': { after: maySwitchSelf },

    // ---- C: "also does N damage to 1 of your opponent's Benched Pokémon" ----
    // "If this Pokémon has at least 2 extra Energy attached (in addition to this attack's cost [P][P][P])"
    'Deoxys|Psyspear': hits(
      (state, attacker) => (energyCount(state, attacker) >= 5 ? 120 : 0),
      1,
      'bench',
    ),
    'Excadrill ex|Piercing Drill': hits(60, 1, 'bench', { only: hasCounters }),
    'Meowscarada ex|Magical Bullet': hits(120, 1, 'bench', { only: hasCounters }),
    'Farigiraf ex|Dirty Beam': hits(30, 1, 'bench'),
    'Glaceon ex|Frost Bullet': hits(30, 1, 'bench'),
    "Hop's Zacian ex|Insta-Strike": hits(30, 1, 'bench'),
    "Marnie's Grimmsnarl ex|Shadow Bullet": hits(30, 1, 'bench'),
    'Lucario|Aura Sphere': hits(60, 1, 'bench'),
    'Mega Starmie ex|Jetting Blow': hits(50, 1, 'bench'),
    'Prinplup|Targeted Dive': hits(70, 1, 'bench'),

    // ---- D / Y: damage to several Pokémon the player picks ----
    "Cynthia's Milotic|Aqua Split": hits(30, 2, 'bench'),
    'Hydreigon ex|Obsidian': hits(130, 2, 'bench'),
    // "If there are 3 or fewer cards in your deck"
    'Wo-Chien|Hazardous Greed': hits(
      (state, attacker) => (deckOf(state, attacker).length <= 3 ? 120 : 0),
      2,
      'bench',
    ),
    'Electivire ex|Dual Bolt': hits(50, 2, 'any'),
    'Mega Eelektross ex|Split Bomb': hits(60, 2, 'any'),
    // "Choose 1 of your opponent's Pokémon 6 times": the same one may be chosen again; 20 each, no Weakness or Resistance.
    'Arboliva ex|Oil Salvo': {
      after: ({ state, player, opponent, attack }) =>
        oilSalvo(state, player, opponent, attack.name, 6),
    },

    // ---- AA / J: one Pokémon of the opponent's ----
    'Cinderace ex|Garnet Volley': hits(180, 1, 'any'),
    'Vikavolt|Quick Dive': hits(50, 1, 'any'),
    'Raging Bolt|Thunderburst Storm': hits(
      (state, attacker) => 30 * energyCount(state, attacker),
      1,
      'any',
    ),
    'Seaking|Hydro Jet': hits(
      (state, attacker) => 30 * energyCount(state, attacker, 'Water'),
      1,
      'any',
    ),

    // ---- M: discard Energy, then damage ----
    'Ambipom|Dual Tail': hits(60, 2, 'any', undefined, discardOwn(2)),
    'Armarouge|Crimson Blaster': hits(180, 1, 'bench', undefined, discardAllOfType('Fire')),
    'Blaziken|Inferno Kick Flurry': hits(120, 1, 'bench', undefined, discardOwn(2)),
    'Cramorant|Spit Shot': hits(120, 1, 'any', undefined, discardEverything),
    'Dartrix|Feather Shot': hits(90, 1, 'any', undefined, discardEverything),
    'Greninja ex|Mirage Barrage': hits(120, 2, 'any', undefined, discardOwn(2)),
    'Mega Charizard Y ex|Explosion Y': hits(280, 1, 'any', undefined, discardOwn(3)),
    'Spectrier|Phantasmal Barrage': { after: both(discardEverything, counterOnOne(12)) },

    // ---- G: scaled by damage counters ----
    'Azelf|Neurokinesis': { damage: morePerEach(10, theirCounters) },
    'Trevenant|Overwhelming Pain': { damage: morePerEach(10, theirCounters) },
    'Bloodmoon Ursaluna|Mad Bite': { damage: morePerEach(30, defenderCounters) },
    'Brute Bonnet|Relentless Punches': { damage: morePerEach(50, defenderCounters) },
    'Girafarig|Psychic Assault': { damage: morePerEach(10, defenderCounters) },
    'Lycanroc|Clamping Fangs': { damage: morePerEach(40, defenderCounters) },
    'Galarian Obstagoon|Scarring Shout': { damage: perEach(70, defenderCounters) },
    'Glalie|Damage Beat': { damage: perEach(20, defenderCounters) },
    'Shedinja|Damage Beat': { damage: perEach(20, defenderCounters) },
    'Liepard|Follow-Up Claw': { damage: perEach(20, defenderCounters) },
    'Duraludon|Raging Hammer': { damage: morePerEach(10, selfCounters) },
    'Scovillain ex|Spicy Rage': { damage: morePerEach(70, selfCounters) },
    'Feebas|Flail': { damage: perEach(10, selfCounters) },
    'Hearthflame Mask Ogerpon ex|Wrathful Hearth': { damage: perEach(20, selfCounters) },
    'Tyrunt|Get Angry': { damage: perEach(20, selfCounters) },
    // "10 less damage for each damage counter on this Pokémon"
    'Mega Pyroar ex|Fiery Big Bang': {
      damage: ({ attacker, attack }) => Math.max(0, attack.damage - 10 * attacker.damageCounters),
    },
    // "damage counters on all of your Benched Cynthia's Pokémon"; not affected by Weakness
    "Cynthia's Spiritomb|Raging Curse": {
      damage: perEach(10, (ctx) =>
        sum(
          ownBench(ctx).filter((pokemon) => pokemon.card.name.startsWith("Cynthia's ")),
          counters,
        ),
      ),
      ignoreWeakness: true,
    },
    'Raticate|Retaliatory Incisors': {
      damage: perEach(40, (ctx) =>
        sum(
          ownBench(ctx).filter((pokemon) => pokemon.card.name === 'Rattata'),
          counters,
        ),
      ),
    },
    // 30 (Greninja ex) or 20 (Team Rocket's Sneasel, Benched only) for each damage counter on the Pokémon picked
    'Greninja ex|Stealthy Slash': { after: perCounterHit(30, 'any') },
    "Team Rocket's Sneasel|Strike the Sleeper": { after: perCounterHit(20, 'bench') },

    // ---- H: scaled by Pokémon ----
    'Aggron|Angry Slam': { damage: perEach(50, (ctx) => own(ctx).filter(hasCounters).length) },
    'Armarouge|Flame Legion': {
      damage: morePerEach(
        40,
        (ctx) =>
          ownBench(ctx).filter((pokemon) =>
            energyOn(ctx.state, pokemon).some((energy) => isEnergyType(energy, 'Fire')),
          ).length,
      ),
    },
    'Gourgeist ex|Horrifying Rondo': {
      damage: morePerEach(50, (ctx) => ownBench(ctx).filter(hasCounters).length),
    },
    'Drifblim|Everyone Explode Now': {
      damage: perEach(50, (ctx) => own(ctx).filter(isDrifty).length),
      // "30 damage to each of your Drifloon and Drifblim" (this Pokémon too), no Weakness or Resistance
      after: (ctx) => hurtOwn(ctx, 30, isDrifty),
    },
    'Gengar|Mind Jack': { damage: morePerEach(30, (ctx) => theirBench(ctx).length) },
    'Zoroark|Mind Jack': { damage: perEach(30, (ctx) => theirBench(ctx).length) },
    'Zeraora|Combat Thunder': { damage: morePerEach(20, (ctx) => theirBench(ctx).length) },
    'Igglybuff|Bouncy Circle': {
      damage: perEach(
        30,
        (ctx) => ownBench(ctx).filter((p) => effectiveHp(ctx.state, p) === 30).length,
      ),
    },
    'Relicanth|Fossil Beatdown': {
      damage: morePerEach(
        30,
        (ctx) => ownBench(ctx).filter((p) => p.card.name.includes('Antique')).length,
      ),
    },
    'Skeledirge|Torcherto': { damage: morePerEach(20, bothBenches) },
    'Toucannon|Feather Rondo': { damage: morePerEach(20, bothBenches) },
    'Tapu Koko ex|Linked Lightning': { damage: morePerEach(20, benchCount) },
    // "If you go second, you can't use this attack during your first turn": turn 2 is the second player's first.
    'Terapagos ex|Unified Beatdown': {
      unavailable: (state) =>
        state.turnNumber === 2
          ? "You can't use this attack during your first turn when you go second"
          : null,
      damage: perEach(30, benchCount),
    },
    'Zoroark|Illusory Hijacking': {
      damage: perEach(
        60,
        ({ state, opponent }) =>
          inPlay(state, opponent).filter((pokemon) => isEx(pokemon) || isPokemonV(pokemon)).length,
      ),
    },

    // ---- I: a bonus for damage counters ----
    "Arven's Mabosstiff ex|Vigorous Tackle": { damage: bonusIf(120, (ctx) => !selfHurt(ctx)) },
    'Chi-Yu|Whirling Envy': {
      damage: bonusIf(90, (ctx) => ctx.attacker.damageCounters >= 2),
      ignoreWeakness: true,
    },
    'Hawlucha|Vengeful Kick': { damage: bonusIf(60, benchedHurt) },
    'Hisuian Arcanine|Proud Fangs': { damage: bonusIf(90, benchedHurt) },
    'Mega Darkrai ex|Dusk Raid': { damage: bonusIf(110, benchedHurt) },
    'Marowak|Bone Vengeance': {
      damage: bonusIf(120, (ctx) =>
        ownBench(ctx).some((pokemon) => pokemon.card.name === 'Cubone' && hasCounters(pokemon)),
      ),
    },
    'Mega Feraligatr ex|Mortal Crunch': { damage: bonusIf(200, defenderHurt) },
    'Mega Golisopod ex|Finishing Blow': { damage: bonusIf(160, defenderHurt) },
    'Miraidon ex|Repulsion Bolt': { damage: bonusIf(100, defenderHurt) },
    'Umbreon ex|Lunatic Claw': { damage: bonusIf(140, defenderHurt) },
    // "If your opponent's Active Pokémon already has any damage counters on it, this attack's base damage is 30."
    'Mega Mawile ex|Huge Bite': {
      damage: (ctx) => (defenderHurt(ctx) ? 30 : ctx.attack.damage),
    },
    'Mega Sharpedo ex|Hungry Jaws': { damage: bonusIf(150, selfHurt) },
    'Stunfisk ex|Flopping Trap': { damage: bonusIf(100, selfHurt) },

    // ---- K: put damage counters ----
    'Cofagrigus|Law of the Underworld': { after: counterEach(6, hasWorkingAbility, 'both') },
    'Uxie|Painful Memories': { after: counterEach(2, () => true, 'theirs') },
    'Yveltal|Corrosive Winds': { after: counterEach(2, hasCounters, 'theirs') },
    'Poltchageist|Furtive Drop': {
      counters: () => 1,
      after: ({ state, player, opponent, attacker, defender, attack }) => {
        placeDamageCounters(state, player, opponent, 'active', defender, 1, attacker, attack.name);
      },
    },
    'Flutter Mane|Hex Hurl': {
      after: ({ state, player, opponent, attack }) =>
        placeCounterChoice(state, player, opponent, attack.name, 2),
    },
    'Sinistcha|Cursed Drop': { after: counterSpread(4) },
    'Gengar ex|Chaotic Pain': { after: counterOnOne(13) },
    'Swirlix|Sneaky Placement': { after: counterOnOne(2) },
    'Yamask|Ominous Eyes': { after: counterOnOne(3) },
    'Sinistcha ex|Re-Brew': reBrew,

    // ================= Batch P2 =================

    // ---- E: damage to each of a set ----
    'Emolga|Sky Wave': hitEach(10, 'bothBenches'),
    // "100 damage to each of your opponent's Pokémon ex and Pokémon V", no Weakness or Resistance.
    'Flygon ex|Sonic Peridot': hitEach(100, 'theirs', {
      noWeakness: true,
      only: (pokemon) => isEx(pokemon) || isPokemonV(pokemon),
    }),
    'Frosmoth|Chilling Wings': hitEach(20, 'theirs', {}, afflict('Asleep')),
    // "each Benched Pokémon that has any damage counters on it (both yours and your opponent's)"
    'Hippowdon|Super Sandstorm': hitEach(40, 'bothBenches', { only: hasCounters }),
    // "10 damage ... for each Prize card your opponent has taken"
    'Kyurem ex|Blizzard Burst': hitEach(
      (state, attacker) => 10 * prizesTaken(state, attacker),
      'theirBench',
    ),
    'Mega Zygarde ex|Nullifying Zero': hitEach(150, 'theirs', { coin: true }),
    "N's Vanilluxe|Blizzard": hitEach(10, 'theirBench'),
    'Salamence ex|Wide Blast': hitEach(50, 'theirBench'),
    "Team Rocket's Arbok|Spinning Tail": hitEach(30, 'theirs'),
    // "If a Stadium is in play, this attack also does 30 damage to each of your opponent's Benched Pokémon, and discard
    // that Stadium."
    'Ting-Lu|Ground Crasher': hitEach(
      (state) => (state.stadium === null ? 0 : 30),
      'theirBench',
      {},
      discardStadiumInPlay,
    ),
    'Vaporeon ex|Severe Squall': hitEach(60, 'theirs', { noWeakness: true, only: isEx }),

    // ---- F: damage to your own Benched Pokémon ----
    'Centiskorch|Billowing Heat Wave': hitEach(30, 'ownBench'),
    'Diggersby|Earthquake': hitEach(30, 'ownBench'),
    'Girafarig|Dual Headbutt': { after: ownBenchHit(10) },

    // ---- X: damage counters until the remaining HP is N ----
    'Hisuian Zoroark|Swirling Resentment': {
      counters: ({ state, defender }) => countersTo(state, defender, 50),
      after: counterDownTo(50, 'active'),
    },
    'Scolipede|Dastardly Jab': {
      counters: ({ state, defender }) => countersTo(state, defender, 10),
      after: counterDownTo(10, 'active'),
    },
    'Palossand ex|Barite Jail': { after: counterDownTo(100, 'bench') },

    // ---- L: multiply damage counters, or put them on this Pokémon for damage ----
    "N's Vanilluxe|Snow Coating": { after: doubleEach },
    'Spiritomb|Spiritual End': { after: ifHideNSneak(13, quadrupleTwo) },
    'Walking Wake|Undulating Slice': undulatingSlice,
    'Sinistcha|Matcha Spin': {
      after: ifHideNSneak(
        6,
        counterEach(4, () => true, 'theirs'),
      ),
    },

    // ---- O: move damage counters ----
    'Alakazam|Strange Hacking': { after: both(afflict('Confused'), askHackFrom) },
    'Cofagrigus|Extended Damagriiigus': { after: moveAllCounters(() => true, 'any') },
    'Ninetales|Nine-Tailed Transfer': { after: moveAllCounters(() => true, 'active') },
    "Team Rocket's Wobbuffet|Rocket Mirror": {
      after: moveAllCounters((pokemon) => pokemon.card.name.startsWith("Team Rocket's "), 'active'),
    },

    // ---- V: shuffle the opponent's Benched Pokémon into their deck ----
    // "You can use this attack only if you go second, and only during your first turn": turn 2.
    'Illumise|Slowing Perfume': {
      unavailable: (state) =>
        state.turnNumber === 2 ? null : 'Only if you go second, during your first turn',
      after: shuffleChosen(1),
    },
    'Shiftry|Expelling Tornado': { after: keepThree },
    'Sylveon ex|Angelite': {
      unavailable: (state, player) =>
        usedAttackLastTurn(state, player, 'Angelite')
          ? 'A Pokémon of yours used Angelite during your last turn'
          : null,
      after: shuffleChosen(2),
    },

    // ---- Z: self-damage per damage counter ----
    // "This Pokémon also does 10 damage to itself for each damage counter on it."
    'Palafin|Vanguard Punch': {
      after: (ctx) => {
        const amount = 10 * ctx.attacker.damageCounters;
        if (amount > 0) hurtOwn(ctx, amount, (pokemon) => pokemon === ctx.attacker);
      },
    },

    // ---- R: heal ----
    // "Heal 100 damage from each of your Benched Pokémon."
    'Leafeon ex|Moss Agate': {
      after: (ctx) => {
        for (const pokemon of ownBench(ctx)) {
          const healed = healDamage(ctx.state, pokemon, 100);
          if (healed > 0) log(ctx.state, `${pokemon.card.name} was healed of ${healed} damage.`);
        }
      },
    },
  },

  choices: {
    // Damage per damage counter on the Pokémon picked (Stealthy Slash, Strike the Sleeper).
    [COUNTER_HIT]: {
      resolve: (state, choice, [pick]) => {
        const target = pick && optionPokemon(state, pick);
        if (!target) return;
        const damage = Number(choice.data?.per ?? 0) * target.damageCounters;
        CHOICE_HANDLERS.attackTarget.resolve(
          state,
          { ...choice, data: { ...choice.data, damage } },
          [pick],
        );
      },
      // The Pokémon it Knocks Out (the most Prizes first), else the one that takes the most.
      bot: (state, choice) => {
        const score = (index: number): number => {
          const target = optionPokemon(state, choice.options[index]);
          if (!target) return -1;
          const damage = Number(choice.data?.per ?? 0) * target.damageCounters;
          const knockOut = damage > 0 && damage >= remainingHp(target, state);
          return (knockOut ? 1000 * (target.card.prizeValue ?? 1) : 0) + damage;
        };
        const best = choice.options.map((_, index) => index).sort((a, b) => score(b) - score(a));
        return best.slice(0, choice.min);
      },
    },
    // One damage counter on any of the opponent's Pokémon, and the next one (Cursed Drop).
    [SPREAD_COUNTER]: {
      resolve: (state, choice, [pick]) => {
        const target = pick && optionPokemon(state, pick);
        if (!target || pick.kind !== 'pokemon') return;
        placeDamageCounters(
          state,
          choice.player,
          other(choice.player),
          pick.slot,
          target,
          1,
          state.players[choice.player].active,
          choice.source,
        );
        const left = Number(choice.data?.left) - 1;
        if (left > 0) spreadCounter(state, choice.player, choice.source, left);
      },
      bot: weakestFirst,
    },
    // ---- Batch P2 ----
    // Damage to 1 of your own Benched Pokémon: the one that is hurt least (an effect that prevents it, no Knock Out).
    ownBenchHit: {
      resolve: (state, choice, picks) => CHOICE_HANDLERS.attackTarget.resolve(state, choice, picks),
      bot: (state, choice) => {
        const damage = Number(choice.data?.damage ?? 0);
        const cost = (index: number): number => {
          const option = choice.options[index];
          const pokemon = optionPokemon(state, option);
          if (!pokemon || option.kind !== 'pokemon') return Infinity;
          if (damagePreventedReason(state, choice.player, option.owner, option.slot, pokemon, null))
            return 0;
          const knockOut = damage >= remainingHp(pokemon, state);
          return (knockOut ? 1000 * (pokemon.card.prizeValue ?? 1) : 0) + 1 + damage / 100;
        };
        const order = choice.options.map((_, index) => index).sort((a, b) => cost(a) - cost(b));
        return order.slice(0, choice.min);
      },
    },
    // Spiritual End: the counters on each Pokémon picked are quadrupled.
    quadruple: {
      resolve: (state, choice, picks) => {
        for (const pick of picks) {
          const pokemon = optionPokemon(state, pick);
          if (pokemon && pick.kind === 'pokemon')
            multiplyCounters(
              state,
              choice.player,
              pick.owner,
              pick.slot,
              pokemon,
              4,
              choice.source,
            );
        }
      },
      // The two it Knocks Out (the most Prizes first), else the two that gain the most.
      bot: (state, choice) => {
        const score = (index: number): number => {
          const pokemon = optionPokemon(state, choice.options[index]);
          if (!pokemon) return -1;
          const more = 30 * pokemon.damageCounters;
          const knockOut = more > 0 && more >= remainingHp(pokemon, state);
          return (knockOut ? 1000 * (pokemon.card.prizeValue ?? 1) : 0) + more;
        };
        const order = choice.options.map((_, index) => index).sort((a, b) => score(b) - score(a));
        return order.slice(0, choice.min);
      },
    },
    // Strange Hacking: a Pokémon to take a counter from (none: done), then the other Pokémon that gets it.
    hackFrom: {
      resolve: (state, choice, [pick]) => {
        const ctx = contextOf(state, choice);
        if (!ctx || !pick || pick.kind !== 'pokemon') return;
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: "Choose which of your opponent's other Pokémon gets the damage counter.",
          options: pokemonOptions(
            state,
            ctx.opponent,
            (pokemon, slot) => slot !== pick.slot && touchable(ctx, pokemon),
          ),
          min: 1,
          max: 1,
          handler: 'hackTo',
          data: { from: String(pick.slot) },
          then: choice.then,
        });
      },
      bot: (state, choice) => {
        const ctx = contextOf(state, choice);
        const plan = ctx && hackPlan(state, ctx.opponent, (pokemon) => touchable(ctx, pokemon));
        const index = plan
          ? choice.options.findIndex((option) => optionPokemon(state, option) === plan.from)
          : -1;
        return index < 0 ? [] : [index];
      },
    },
    hackTo: {
      resolve: (state, choice, [pick]) => {
        const ctx = contextOf(state, choice);
        if (!ctx) return;
        const raw = String(choice.data?.from);
        const side = state.players[ctx.opponent];
        const from = raw === 'active' ? side.active : side.bench[Number(raw)];
        const to = optionPokemon(state, pick);
        if (!from || !to) return;
        moveCounters(state, choice.player, from, to, 1, choice.source);
        // Another counter, if the player wants one.
        askHackFrom(ctx);
      },
      bot: (state, choice) => {
        const ctx = contextOf(state, choice);
        const plan = ctx && hackPlan(state, ctx.opponent, (pokemon) => touchable(ctx, pokemon));
        const index = plan
          ? choice.options.findIndex((option) => optionPokemon(state, option) === plan.to)
          : -1;
        return index < 0 ? weakestFirst(state, choice) : [index];
      },
    },
    // Extended Damagriiigus, Nine-Tailed Transfer, Rocket Mirror: the Benched Pokémon the counters come from.
    counterSource: {
      resolve: (state, choice, [pick]) => {
        const ctx = contextOf(state, choice);
        const from = pick && optionPokemon(state, pick);
        if (!ctx || !from) return;
        if (choice.data?.to === 'active') {
          // To the Defending Pokémon: an effect that stops the attack's effects on it stops this.
          if (!touchable(ctx, ctx.defender)) {
            log(state, `${choice.source}: its effect on ${ctx.defender.card.name} was prevented.`);
            return;
          }
          moveCounters(
            state,
            choice.player,
            from,
            ctx.defender,
            from.damageCounters,
            choice.source,
          );
          return;
        }
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: `Choose 1 of your opponent's Pokémon to move ${from.damageCounters} damage counters to.`,
          options: pokemonOptions(state, ctx.opponent, (pokemon) => touchable(ctx, pokemon)),
          min: 1,
          max: 1,
          handler: 'counterDest',
          data: { from: String(pick.kind === 'pokemon' ? pick.slot : 0) },
          then: choice.then,
        });
      },
      // The Pokémon with the most damage counters (healing it, and the most to move).
      bot: (state, choice) => {
        const counts = choice.options.map(
          (option) => optionPokemon(state, option)?.damageCounters ?? -1,
        );
        return [counts.indexOf(Math.max(...counts))];
      },
    },
    counterDest: {
      resolve: (state, choice, [pick]) => {
        const from = state.players[choice.player].bench[Number(choice.data?.from)];
        const to = pick && optionPokemon(state, pick);
        if (from && to)
          moveCounters(state, choice.player, from, to, from.damageCounters, choice.source);
      },
      bot: (state, choice) => {
        const from = state.players[choice.player].bench[Number(choice.data?.from)];
        return counterTargetBot(state, choice, from?.damageCounters ?? 0);
      },
    },
    // Slowing Perfume, Angelite: the Benched Pokémon shuffled away (the bot's best threat, not one that is protected).
    shuffleBenched: {
      resolve: (state, choice, picks) => {
        const ctx = contextOf(state, choice);
        if (!ctx) return;
        shuffleAway(
          ctx,
          picks.flatMap((pick) => optionPokemon(state, pick) ?? []),
        );
      },
      bot: (state, choice) => {
        const ctx = contextOf(state, choice);
        const score = (index: number): number => {
          const pokemon = optionPokemon(state, choice.options[index]);
          if (!pokemon) return -Infinity;
          return (ctx && !touchable(ctx, pokemon) ? -10000 : 0) + threat(state, pokemon);
        };
        const order = choice.options.map((_, index) => index).sort((a, b) => score(b) - score(a));
        return order.slice(0, choice.min);
      },
    },
    // Expelling Tornado: the 3 that stay; every other Benched Pokémon is shuffled away.
    keepBenched: {
      resolve: (state, choice, picks) => {
        const ctx = contextOf(state, choice);
        if (!ctx) return;
        const kept = picks.flatMap((pick) => optionPokemon(state, pick) ?? []);
        shuffleAway(
          ctx,
          state.players[ctx.opponent].bench.filter((pokemon) => !kept.includes(pokemon)),
        );
      },
      // Keep the 3 that matter least, so the best ones are shuffled away.
      bot: (state, choice) => {
        const score = (index: number): number => {
          const pokemon = optionPokemon(state, choice.options[index]);
          return pokemon ? threat(state, pokemon) : Infinity;
        };
        const order = choice.options.map((_, index) => index).sort((a, b) => score(a) - score(b));
        return order.slice(0, choice.min);
      },
    },

    // One of Oil Salvo's picks: 20 damage, then the next pick.
    oilSalvo: {
      resolve: (state, choice, [pick]) => {
        CHOICE_HANDLERS.attackTarget.resolve(state, choice, [pick]);
        const left = Number(choice.data?.left) - 1;
        if (left > 0) oilSalvo(state, choice.player, other(choice.player), choice.source, left);
      },
      bot: (state, choice) => CHOICE_HANDLERS.attackTarget.bot!(state, choice),
    },
  },
};

/** Oil Salvo: one pick of `left` (20 damage, no Weakness or Resistance), asked again until none are left. */
function oilSalvo(
  state: GameState,
  player: PlayerId,
  opponent: PlayerId,
  source: string,
  left: number,
): void {
  const base = attackTargetChoice(state, player, opponent, source, 20);
  startChoice(state, {
    ...base,
    prompt: `Choose 1 of your opponent's Pokémon to take 20 damage (${left} left). (No Weakness or Resistance.)`,
    handler: 'oilSalvo',
    data: { ...base.data, left, noWeakness: 1 },
  });
}
