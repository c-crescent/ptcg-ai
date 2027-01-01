import { CARD_DB } from '../cards/data';
import {
  hasRuleBox,
  hasTag,
  inPlay,
  isBasicEnergyOfType,
  isBasicPokemon,
  other,
  setHealBlocker,
  stadiumName,
} from './helpers';
import {
  allAttackPrevention,
  attackCostIncrease,
  exAttackPrevention,
  hasNoWeakness,
  lastingDamagePrevention,
  retreatCostIncrease,
} from './lasting';
import {
  gravityGemstoneAddition,
  hpToolBonus,
  braveryCharmBonus,
  hpToolBonusCynthia,
  rescueBoardReduction,
  retreatToolReduction,
  toolAttackCost,
  toolDamageBonus,
  toolsActive,
  workingTools,
} from './tools';
import type {
  Attack,
  CardDef,
  EnergyType,
  GameState,
  PendingAttach,
  PlayerId,
  PokemonInPlay,
  ProvidedEnergy,
} from './types';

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
 *  - Wild Growth (Meganium): your Basic [G] Energy each provide [G][G]; it doesn't stack.
 *  - Abilities switched off (abilitiesOffReason): passive Abilities stop too.
 */

export const isStage2 = (card: CardDef): boolean => (card.subtypes ?? []).includes('Stage 2');
export { hasRuleBox };
export const isTera = (card: CardDef): boolean => hasTag(card, 'Tera');

/** Future Pokemon: the "Iron ..." ones (the card data doesn't mark them; Future Miraidon aren't told apart). */
export const isFuture = (card: CardDef): boolean => card.name.startsWith('Iron ');

/** Initialization (Iron Thorns ex) works while it is in either Active Spot. */
const initializing = (state: GameState): boolean =>
  Object.values(state.players).some(
    // (Midnight Fluttering switches it off. Iron Thorns ex is a Future Pokémon, so it never asks about itself.)
    ({ active }) => active !== null && abilityWorking(state, active, 'Initialization'),
  );

/**
 * Why this Pokemon in play has no Abilities right now, or null when they work.
 *  - Legendary Pyroduct: Evolution Pokemon.
 *  - Team Rocket's Watchtower: [C] Pokemon.
 *  - Initialization: Pokemon with a Rule Box, except Future Pokemon (Iron Thorns ex is one itself).
 */
export function abilitiesOffReason(state: GameState, pokemon: PokemonInPlay): string | null {
  return stadiumOffReason(state, pokemon) ?? abilitiesLockedByAbility(state, pokemon);
}

function stadiumOffReason(state: GameState, pokemon: PokemonInPlay): string | null {
  const stadium = stadiumName(state);
  if (pokemon.card.evolvesFrom && stadium === 'Legendary Pyroduct') {
    return 'Evolution Pokémon have no Abilities (Legendary Pyroduct)';
  }
  if (pokemon.card.type === 'Colorless' && stadium === "Team Rocket's Watchtower") {
    return "Colorless Pokémon have no Abilities (Team Rocket's Watchtower)";
  }
  if (hasRuleBox(pokemon.card) && !isFuture(pokemon.card) && initializing(state)) {
    return 'Pokémon with a Rule Box have no Abilities (Initialization)';
  }
  return null;
}

/**
 * Abilities that prevent the effects of the opponent's Abilities on their own Pokémon. They take precedence over
 * Midnight Fluttering (official ruling for Hide 'n' Sneak: see rulings.md).
 */
const ABILITY_SHIELDS = ["Hide 'n' Sneak", 'Luminous Wing'];

/** Why the effects of the opponent's Abilities on this Pokémon are prevented, or null. */
export const abilityShield = (state: GameState, target: PokemonInPlay): string | null =>
  ABILITY_SHIELDS.find((name) => abilityWorking(state, target, name)) ?? null;

/**
 * Midnight Fluttering (Flutter Mane): while it is Active, the opponent's Active Pokémon has no Abilities (its own
 * Midnight Fluttering is the exception). Sticky Bind (Gastrodon): while it is on a Bench, Benched Stage 2 Pokémon of both
 * players have no Abilities. Mischievous Lock (Klefki): while it is Active, no Basic Pokémon in play has an Ability.
 */
function abilitiesLockedByAbility(state: GameState, pokemon: PokemonInPlay): string | null {
  if (!state.players) return null;
  const owner = ownerOf(state, pokemon);
  if (!owner) return null;
  const locker = mischievousLock(state);
  if (
    locker &&
    isBasicPokemon(pokemon.card) &&
    !hasAbility(pokemon, 'Mischievous Lock') &&
    // (An Ability shield stops only the opponent's Abilities.)
    (locker === owner || !ABILITY_SHIELDS.some((name) => hasAbility(pokemon, name)))
  ) {
    return 'Basic Pokémon have no Abilities (Mischievous Lock)';
  }
  const foe = state.players[other(owner)].active;
  if (
    foe &&
    state.players[owner].active === pokemon &&
    !hasAbility(pokemon, 'Midnight Fluttering') &&
    !ABILITY_SHIELDS.some((name) => hasAbility(pokemon, name)) &&
    abilityWorking(state, foe, 'Midnight Fluttering')
  ) {
    return 'No Abilities (Midnight Fluttering)';
  }
  if (
    isStage2(pokemon.card) &&
    state.players[owner].bench.includes(pokemon) &&
    (['player', 'bot'] as const).some((id) =>
      state.players[id].bench.some((benched) => abilityWorking(state, benched, 'Sticky Bind')),
    )
  ) {
    return 'Benched Stage 2 Pokémon have no Abilities (Sticky Bind)';
  }
  return null;
}

/**
 * Whose Active Klefki's Mischievous Lock is at work, or null. Against Midnight Fluttering the Lock wins (see
 * rulings.md), so this looks only at what a Stadium switches off: asking about Abilities here would go round in circles.
 */
function mischievousLock(state: GameState): PlayerId | null {
  for (const id of ['player', 'bot'] as const) {
    const active = state.players[id].active;
    if (
      active &&
      hasAbility(active, 'Mischievous Lock') &&
      stadiumOffReason(state, active) === null
    )
      return id;
  }
  return null;
}

export const abilitiesActive = (state: GameState, pokemon: PokemonInPlay): boolean =>
  abilitiesOffReason(state, pokemon) === null;

type Ability = NonNullable<CardDef['abilities']>[number];

/** An Ability whose user Knocks itself Out (Cursed Blast, Overvolt Discharge). */
const knocksOutItsUser = (ability: Ability): boolean =>
  /If you use this Ability, this Pokémon is Knocked Out/.test(ability.effect);

/**
 * Why this one Ability of a Pokemon in play is gone, or null: all of its Abilities are off, or Damp
 * (Psyduck, anywhere in play on either side) takes away those that Knock Out their user.
 */
export function abilityOffReason(
  state: GameState,
  pokemon: PokemonInPlay,
  ability: Ability,
): string | null {
  const off = abilitiesOffReason(state, pokemon);
  if (off) return off;
  if (
    knocksOutItsUser(ability) &&
    (['player', 'bot'] as const).some((id) => hasPassive(state, id, 'Damp'))
  ) {
    return 'No Pokémon has an Ability that Knocks itself Out (Damp)';
  }
  return null;
}

// (These are asked of every Pokemon in play many times per bot decision: plain loops, no arrays made.)
const hasAbility = (pokemon: PokemonInPlay, name: string): boolean => {
  const abilities = pokemon.card.abilities;
  if (!abilities) return false;
  for (let i = 0; i < abilities.length; i += 1) if (abilities[i].name === name) return true;
  return false;
};

/** Whether this Pokemon has the Ability `name` and it is working (Dopey Face, Durable Body). */
export const abilityWorking = (state: GameState, pokemon: PokemonInPlay, name: string): boolean =>
  hasAbility(pokemon, name) && abilitiesActive(state, pokemon);

/** Whether `owner` has a Pokemon in play whose passive Ability `name` is working. */
const hasPassive = (state: GameState, owner: PlayerId, name: string): boolean => {
  const { active, bench } = state.players[owner];
  if (active && hasAbility(active, name) && abilitiesActive(state, active)) return true;
  for (let i = 0; i < bench.length; i += 1) {
    const pokemon = bench[i];
    if (hasAbility(pokemon, name) && abilitiesActive(state, pokemon)) return true;
  }
  return false;
};

/** What one Energy card attached to this Pokemon provides right now: one entry for each Energy. */
export function energyFrom(
  state: GameState,
  pokemon: PokemonInPlay,
  cardId: string,
): ProvidedEnergy[] {
  const card = CARD_DB[cardId];
  const type = card?.provides ?? 'Colorless';
  switch (card?.name) {
    // Ignition Energy: [C], or [C][C][C] on an Evolution Pokemon.
    case 'Ignition Energy':
      return pokemon.card.evolvesFrom ? ['Colorless', 'Colorless', 'Colorless'] : ['Colorless'];
    // Legacy Energy: every type, 1 at a time.
    case 'Legacy Energy':
      return ['Any'];
    // Luminous Energy: every type, 1 at a time; [C] while the Pokemon has any other Special Energy attached.
    case 'Luminous Energy': {
      const special = pokemon.energyCards.filter((id) =>
        CARD_DB[id]?.subtypes?.includes('Special'),
      ).length;
      const attached = pokemon.energyCards.includes(cardId) ? 1 : 0;
      return special > attached ? ['Colorless'] : ['Any'];
    }
    // Neo Upper Energy: [C], or 2 of every type on a Stage 2 Pokemon.
    case 'Neo Upper Energy':
      return (pokemon.card.subtypes ?? []).includes('Stage 2') ? ['Any', 'Any'] : ['Colorless'];
    // Team Rocket's Energy: 2 in any combination of [P] and [D].
    case "Team Rocket's Energy":
      return ['PsychicOrDarkness', 'PsychicOrDarkness'];
  }
  // Prism Energy: every type, one at a time, but only while on a Basic Pokemon.
  if (card?.name === 'Prism Energy' && isBasicPokemon(pokemon.card)) return ['Any'];
  if (!isBasicEnergyOfType(cardId, 'Grass')) return [type];
  const owner = ownerOf(state, pokemon);
  return owner && hasPassive(state, owner, 'Wild Growth') ? [type, type] : [type];
}

/**
 * The Energy attached to a Pokemon, which is what costs and "for each Energy" count. It can be more than the
 * number of Energy cards.
 */
/** Whether one provided Energy counts as this type. */
export const isEnergyType = (energy: ProvidedEnergy, type: EnergyType): boolean =>
  energy === type ||
  energy === 'Any' ||
  (energy === 'PsychicOrDarkness' && (type === 'Psychic' || type === 'Darkness'));

/** Whether one of the Energy attached to this Pokemon counts as this type. */
export const hasEnergyType = (
  state: GameState,
  pokemon: PokemonInPlay,
  type: EnergyType,
): boolean => energyOn(state, pokemon).some((energy) => isEnergyType(energy, type));

export function energyOn(state: GameState, pokemon: PokemonInPlay): ProvidedEnergy[] {
  const out: ProvidedEnergy[] = [];
  for (const cardId of pokemon.energyCards) out.push(...energyFrom(state, pokemon, cardId));
  return out;
}

/**
 * Whether giving up these attached Energy cards (positions in `energyCards`) pays an Energy cost (retreating,
 * Torrential Pump): they provide at least that much, and every one of them is needed (a card providing two may
 * overpay).
 */
export function paysEnergyCost(
  state: GameState,
  pokemon: PokemonInPlay,
  cards: number[],
  cost: number,
): boolean {
  if (new Set(cards).size !== cards.length) return false;
  if (!cards.every((index) => pokemon.energyCards[index] !== undefined)) return false;
  const sizes = cards.map((index) => energyFrom(state, pokemon, pokemon.energyCards[index]).length);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return total >= cost && sizes.every((size) => total - size < cost);
}

/** The cards that pay an Energy cost when none were chosen: the first ones attached, without any not needed. */
export function defaultEnergyPayment(
  state: GameState,
  pokemon: PokemonInPlay,
  cost: number,
): number[] {
  const size = (index: number) => energyFrom(state, pokemon, pokemon.energyCards[index]).length;
  const chosen: number[] = [];
  let total = 0;
  for (let index = 0; index < pokemon.energyCards.length && total < cost; index += 1) {
    chosen.push(index);
    total += size(index);
  }
  return chosen.filter((index) => {
    if (total - size(index) < cost) return true;
    total -= size(index);
    return false;
  });
}

/** An attack the Active Pokemon can declare: where it is printed and how its effect is looked up. */
export interface DeclaredAttack {
  attack: Attack;
  source: PokemonInPlay;
  /** The Bench slot of the Pokemon it is borrowed from; undefined for its own attacks. */
  benchSource?: number;
  index: number;
  /** The Tool that gives the attack (its name keys the attack's effect); undefined for a printed attack. */
  tool?: string;
}

/** Which Pokémon a Tool's attack is for (Core Memory: only a Mega Zygarde ex; the Cap: anyone). */
const TOOL_ATTACK_HOLDERS: Record<string, (pokemon: PokemonInPlay) => boolean> = {
  'Core Memory': (pokemon) => pokemon.card.name === 'Mega Zygarde ex',
  'Mega Rayquaza Cap': () => true,
  'Technical Machine: Devolution': () => true,
  'Technical Machine: Evolution': () => true,
  'Technical Machine: Turbo Energize': () => true,
};

/**
 * The attacks the working Tools on this Pokémon give it, and with Relicanth's Memory Dive the attacks of its previous
 * Evolutions (keyed by that card's name), numbered after its printed ones.
 */
export function toolAttacks(state: GameState, pokemon: PokemonInPlay): DeclaredAttack[] {
  const printed = pokemon.card.attacks?.length ?? 0;
  const seen = new Set<string>();
  const given: DeclaredAttack[] = toolsActive(state)
    ? pokemon.tools.flatMap((id) => {
        const { name: tool, grantedAttack: attack } = CARD_DB[id];
        if (!attack || seen.has(tool) || !TOOL_ATTACK_HOLDERS[tool]?.(pokemon)) return [];
        seen.add(tool);
        return [{ attack, source: pokemon, index: printed + seen.size - 1, tool }];
      })
    : [];
  const owner = pokemon.evolvedFrom.length > 0 && state.players ? ownerOf(state, pokemon) : null;
  if (!owner || !hasPassive(state, owner, 'Memory Dive')) return given;
  const earlier = new Set<string>();
  const dived = pokemon.evolvedFrom.flatMap((id) => {
    const previous = CARD_DB[id];
    if (!previous || earlier.has(previous.name)) return [];
    earlier.add(previous.name);
    return (previous.attacks ?? []).map((attack) => ({ attack, previous: previous.name }));
  });
  return [
    ...given,
    ...dived.map(({ attack, previous }, at) => ({
      attack,
      source: pokemon,
      index: printed + given.length + at,
      tool: previous,
    })),
  ];
}

/**
 * Memory Helix (Mew ex): it can use the attacks of its owner's Benched Pokemon. Two identical Benched
 * Pokemon offer their attacks once.
 */
export function borrowedAttacks(state: GameState, pokemon: PokemonInPlay): DeclaredAttack[] {
  const owner = ownerOf(state, pokemon);
  if (!owner || !hasAbility(pokemon, 'Memory Helix') || !abilitiesActive(state, pokemon)) return [];
  const seen = new Set<string>();
  return state.players[owner].bench.flatMap((source, benchSource) => {
    if (source.instanceId === pokemon.instanceId) return [];
    return (source.card.attacks ?? []).flatMap((attack, index) => {
      const key = `${source.card.id}|${index}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ attack, source, benchSource, index }];
    });
  });
}

/** The attack named by a position, and for a borrowed one the Bench slot it comes from; or null. */
export function declaredAttack(
  state: GameState,
  pokemon: PokemonInPlay,
  index: number,
  benchSource?: number,
): DeclaredAttack | null {
  if (benchSource === undefined) {
    const attack = pokemon.card.attacks?.[index];
    if (attack) return { attack, source: pokemon, index };
    return toolAttacks(state, pokemon).find((entry) => entry.index === index) ?? null;
  }
  const owner = ownerOf(state, pokemon);
  const source = owner ? state.players[owner].bench[benchSource] : undefined;
  if (!source) return null;
  // The same card may sit in another slot: the list offers it once.
  const borrowed = borrowedAttacks(state, pokemon).find(
    (entry) => entry.source.card.id === source.card.id && entry.index === index,
  );
  return borrowed ? { ...borrowed, source, benchSource } : null;
}

/** Festival Lead (Dipplin): with Festival Grounds in play, this Pokemon may use an attack it has twice. */
export function canAttackTwice(state: GameState, pokemon: PokemonInPlay): boolean {
  return (
    stadiumName(state) === 'Festival Grounds' &&
    hasAbility(pokemon, 'Festival Lead') &&
    abilitiesActive(state, pokemon)
  );
}

export const BENCH_LIMIT = 5;
/**
 * How many Benched Pokemon this player can have right now. Area Zero Underdepths: 8 for a player who has
 * any Tera Pokemon in play.
 */
export function benchLimitOf(state: GameState, player: PlayerId): number {
  const bigger =
    stadiumName(state) === 'Area Zero Underdepths' &&
    inPlay(state, player).some((pokemon) => isTera(pokemon.card));
  return bigger ? 8 : BENCH_LIMIT;
}

const isPokemonV = (card: CardDef): boolean => / (V|VMAX|VSTAR|V-UNION)$/.test(card.name);

/** The Pokémon's types: Double Type (Carbink [F][P], Scovillain ex [G][R]) gives it two while in play. */
export function typesOf(state: GameState, pokemon: PokemonInPlay): EnergyType[] {
  const printed = pokemon.card.type;
  const both = DOUBLE_TYPES[pokemon.card.name];
  if (both && state.players && abilityWorking(state, pokemon, 'Double Type')) return both;
  return printed ? [printed] : [];
}
const DOUBLE_TYPES: Record<string, EnergyType[]> = {
  Carbink: ['Fighting', 'Psychic'],
  'Scovillain ex': ['Grass', 'Fire'],
};

const isMegaEx = (card: CardDef): boolean =>
  card.name.startsWith('Mega ') && card.name.endsWith(' ex');

/** How many Pokémon of `owner` in play have the Ability `name` working (a bonus given by each one adds up). */
const passiveCount = (state: GameState, owner: PlayerId, name: string): number =>
  inPlay(state, owner).filter((pokemon) => abilityWorking(state, pokemon, name)).length;

/** How many Prize cards `owner` has taken so far. */
export const prizesTaken = (state: GameState, owner: PlayerId): number =>
  PRIZES - state.players[owner].prizes.length;
const PRIZES = 6;

/**
 * Damage added by passive Abilities (and Feraligatr's Torrential Heart) to an attack of `attacker`, whose owner is
 * `owner`, on `defender` the opponent's Active Pokémon. A bonus that says it doesn't stack counts once.
 */
function abilityDamageBonus(
  state: GameState,
  owner: PlayerId | null,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
): number {
  if (!owner) return 0;
  const types = typesOf(state, attacker);
  const own = (name: string): boolean => abilityWorking(state, attacker, name);
  let bonus = 0;
  if (defender.card.evolvesFrom) bonus += 30 * passiveCount(state, owner, 'Primal Knowledge');
  if (attacker.card.name.startsWith("Cynthia's ")) {
    bonus += 30 * passiveCount(state, owner, 'Cheer On to Glory');
  }
  if (own('Compound Eyes') && (defender.card.abilities?.length ?? 0) > 0) bonus += 50;
  if (types.includes('Fighting')) bonus += 30 * passiveCount(state, owner, 'Powerful a-Salt');
  if (attacker.card.name.startsWith("Hop's ") && passiveCount(state, owner, 'Extra Helpings') > 0) {
    bonus += 30;
  }
  if (isFuture(attacker.card) && attacker.card.name !== 'Iron Crown ex') {
    bonus += 20 * passiveCount(state, owner, 'Cobalt Command');
  }
  if (own('Supreme Overlord')) bonus += 30 * prizesTaken(state, other(owner));
  if (types.includes('Grass') || types.includes('Fire'))
    bonus += 20 * passiveCount(state, owner, 'Sunny Day');
  if (own('Adrena-Power') && hasEnergyType(state, attacker, 'Darkness')) bonus += 100;
  bonus += 20 * passiveCount(state, owner, 'Regal Cheer');
  if (isBasicPokemon(attacker.card)) bonus += 30 * passiveCount(state, owner, 'Leadership');
  if (
    own('Excited Power') &&
    inPlay(state, owner).some(
      (pokemon) => isMegaEx(pokemon.card) && pokemon.card.type === 'Darkness',
    )
  ) {
    bonus += 120;
  }
  // Torrential Heart: the Pokémon put 5 damage counters on itself earlier this turn.
  if (state.turn === owner && state.turnFlags?.torrentialHeart?.includes(attacker.instanceId)) {
    bonus += 120;
  }
  return bonus;
}

/**
 * Extra damage an attack by `attacker` does to the opponent's Active Pokemon `defender`, added before
 * Weakness and Resistance: the cards played this turn, Binding Mochi on a Poisoned attacker, Brave Bangle and
 * Victory Cheer.
 */
export function damageBonus(
  state: GameState,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
): number {
  const mochi = attacker.status.includes('Poisoned')
    ? 40 * workingTools(state, attacker).filter((tool) => tool === 'Binding Mochi').length
    : 0;
  const ex = hasTag(defender.card, 'ex');
  // Brave Bangle: +30 against an Active Pokemon ex, on an attacker without a Rule Box.
  const bangle =
    ex && !hasRuleBox(attacker.card)
      ? 30 * workingTools(state, attacker).filter((tool) => tool === 'Brave Bangle').length
      : 0;
  // Victory Cheer (Victini): +10 for your Evolution [R] Pokemon, from each Victini whose Ability works.
  // (A bare state, as the damage calculation's own tests use, has no players to look through.)
  const owner = state.players ? ownerOf(state, attacker) : null;
  const cheer =
    owner && attacker.card.evolvesFrom && attacker.card.type === 'Fire'
      ? 10 *
        inPlay(state, owner).filter(
          (pokemon) => hasAbility(pokemon, 'Victory Cheer') && abilitiesActive(state, pokemon),
        ).length
      : 0;
  // Postwick: Hop's Pokemon (both players') do 30 more to the opponent's Active Pokemon.
  const postwick =
    stadiumName(state) === 'Postwick' && attacker.card.name.startsWith("Hop's ") ? 30 : 0;
  // Voltaic Lightning Energy: +20 from the [L] Pokemon it is attached to (each one attached), also when this attack
  // discards it (rulings.md).
  const spentVoltaic =
    state.spentVoltaic?.instanceId === attacker.instanceId ? state.spentVoltaic.count : 0;
  const voltaic =
    attacker.card.type === 'Lightning'
      ? 20 *
        (spentVoltaic +
          attacker.energyCards.filter((id) => CARD_DB[id]?.name === 'Voltaic Lightning Energy')
            .length)
      : 0;
  const standing =
    mochi +
    bangle +
    cheer +
    voltaic +
    postwick +
    abilityDamageBonus(state, owner, attacker, defender) +
    toolDamageBonus(state, attacker, defender);
  // (A bare state, as the damage calculation's own tests use, has no turn to take boosts from.)
  if (!state.turnFlags?.damageBoosts || owner !== state.turn) return standing;
  return state.turnFlags.damageBoosts.reduce((total, boost) => {
    const applies =
      (!boost.fromType || attacker.card.type === boost.fromType) &&
      (!boost.noRuleBox || !hasRuleBox(attacker.card)) &&
      (boost.against !== 'ex' || ex) &&
      (boost.against !== 'exOrV' || ex || isPokemonV(defender.card));
    return applies ? total + boost.amount : total;
  }, standing);
}

/** An attack of `attacker` damaged the opponent's Active Pokemon (Briar asks whether a Tera one did). */
export function noteActiveHit(
  state: GameState,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
): void {
  if (isTera(attacker.card)) state.turnFlags.teraHit = defender.instanceId;
}

export interface Modifier {
  amount: number;
  source: string;
}

/** Changes to a Pokemon's maximum HP from what is in play. */
export function hpModifiers(state: GameState, pokemon: PokemonInPlay): Modifier[] {
  const modifiers: Modifier[] = [];
  const stadium = stadiumName(state);
  if (stadium === 'Gravity Mountain' && isStage2(pokemon.card)) {
    modifiers.push({ amount: -30, source: 'Gravity Mountain' });
  }
  // Growing Grass Energy: the [G] Pokemon it is attached to gets +20 HP (each one attached).
  const growing = pokemon.energyCards.filter(
    (id) => CARD_DB[id]?.name === 'Growing Grass Energy',
  ).length;
  if (growing > 0 && pokemon.card.type === 'Grass') {
    modifiers.push({ amount: 20 * growing, source: 'Growing Grass Energy' });
  }
  if (stadium === 'Lively Stadium' && isBasicPokemon(pokemon.card)) {
    modifiers.push({ amount: 30, source: 'Lively Stadium' });
  }
  const owner = state.players ? ownerOf(state, pokemon) : null;
  if (owner) {
    if (
      abilityWorking(state, pokemon, 'Scale Up') &&
      energyOn(state, pokemon).filter((provided) => isEnergyType(provided, 'Grass')).length >= 6
    ) {
      modifiers.push({ amount: 250, source: 'Scale Up' });
    }
    if (abilityWorking(state, pokemon, 'Resilient Soul')) {
      const taken = prizesTaken(state, other(owner));
      if (taken > 0) modifiers.push({ amount: 50 * taken, source: 'Resilient Soul' });
    }
    if (hasPassive(state, owner, 'Vibrant Dance')) {
      modifiers.push({ amount: 40, source: 'Vibrant Dance' });
    }
    if (
      abilityWorking(state, pokemon, 'Adrena-Power') &&
      hasEnergyType(state, pokemon, 'Darkness')
    ) {
      modifiers.push({ amount: 100, source: 'Adrena-Power' });
    }
    if (
      abilityWorking(state, pokemon, 'Tyrannically Gutsy') &&
      pokemon.energyCards.some((id) => CARD_DB[id]?.subtypes?.includes('Special'))
    ) {
      modifiers.push({ amount: 150, source: 'Tyrannically Gutsy' });
    }
  }
  const cape = hpToolBonus(state, pokemon);
  if (cape > 0) modifiers.push({ amount: cape, source: "Hero's Cape" });
  const charm = braveryCharmBonus(state, pokemon);
  if (charm > 0) modifiers.push({ amount: charm, source: 'Bravery Charm' });
  const weight = hpToolBonusCynthia(state, pokemon);
  if (weight > 0) modifiers.push({ amount: weight, source: "Cynthia's Power Weight" });
  return modifiers;
}

/** A Pokemon's maximum HP right now. */
export function effectiveHp(state: GameState, pokemon: PokemonInPlay): number {
  const base = pokemon.card.hp ?? 0;
  return hpModifiers(state, pokemon).reduce((hp, modifier) => hp + modifier.amount, base);
}

/** The Ability that gives this Pokémon no Retreat Cost right now (Cottony Carrier, Agile, Punk Out ...), or null. */
function freeRetreatAbility(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
): string | null {
  if (isBasicPokemon(pokemon.card) && hasPassive(state, owner, 'Cottony Carrier')) {
    return 'Cottony Carrier';
  }
  if (hasPassive(state, owner, 'Metal Bridge') && hasEnergyType(state, pokemon, 'Metal')) {
    return 'Metal Bridge';
  }
  const bare = energyOn(state, pokemon).length === 0 && pokemon.energyCards.length === 0;
  for (const name of ['Agile', 'Melt Away']) {
    if (bare && abilityWorking(state, pokemon, name)) return name;
  }
  if (
    abilityWorking(state, pokemon, 'Punk Out') &&
    inPlay(state, other(owner)).some((opposing) => hasTag(opposing.card, 'ex'))
  ) {
    return 'Punk Out';
  }
  return null;
}

/** Big Net, Binding Flame and Trap Territory: the opponent's Active Pokémon's Retreat Cost is [C] more. */
function retreatAbilityIncrease(state: GameState, owner: PlayerId, pokemon: PokemonInPlay): number {
  if (abilityShield(state, pokemon)) return 0;
  const against = other(owner);
  return (
    (pokemon.card.evolvesFrom ? passiveCount(state, against, 'Big Net') : 0) +
    passiveCount(state, against, 'Binding Flame') +
    passiveCount(state, against, 'Trap Territory')
  );
}

/** The Energy it costs `owner`'s Pokemon to retreat right now, and what changed it (if anything). */
export function retreatCostOf(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
): { cost: number; source: string | null } {
  const printed = pokemon.card.retreat ?? 0;
  // N's Castle: N's Pokemon (both players') have no Retreat Cost.
  if (stadiumName(state) === "N's Castle" && pokemon.card.name.startsWith("N's ")) {
    return { cost: 0, source: printed > 0 ? "N's Castle" : null };
  }
  if (isBasicPokemon(pokemon.card) && hasPassive(state, owner, 'Skyliner')) {
    return { cost: 0, source: printed > 0 ? 'Skyliner' : null };
  }
  const free = freeRetreatAbility(state, owner, pokemon);
  if (free) return { cost: 0, source: printed > 0 ? free : null };
  // Magnetic Metal Energy: the [M] Pokemon it is attached to has no Retreat Cost.
  if (
    pokemon.card.type === 'Metal' &&
    pokemon.energyCards.some((id) => CARD_DB[id]?.name === 'Magnetic Metal Energy')
  ) {
    return { cost: 0, source: printed > 0 ? 'Magnetic Metal Energy' : null };
  }
  // Gravity Gemstone makes it [C] more for both Active Pokemon; Air Balloon and Rescue Board take some off.
  // Drum Beating makes it [C] more, in the same way.
  const drum = retreatCostIncrease(state, pokemon);
  const active = pokemon === state.players[owner].active;
  const gem = (active ? gravityGemstoneAddition(state) : 0) + drum.amount;
  const heavier = active ? retreatAbilityIncrease(state, owner, pokemon) : 0;
  const balloon = retreatToolReduction(state, pokemon);
  const remaining = effectiveHp(state, pokemon) - pokemon.damageCounters * 10;
  const board = rescueBoardReduction(state, pokemon, remaining, printed + gem + heavier);
  // Beach Court: the Retreat Cost of each Basic Pokémon in play is [C] less.
  const beach = stadiumName(state) === 'Beach Court' && isBasicPokemon(pokemon.card) ? 1 : 0;
  const cost = Math.max(0, printed + gem + heavier - balloon - board - beach);
  if (cost === printed) return { cost, source: null };
  if (beach > 0 && cost < printed && balloon === 0 && board === 0) {
    return { cost, source: 'Beach Court' };
  }
  return {
    cost,
    source:
      heavier > 0 && balloon === 0 && board === 0 && gem === 0
        ? 'Binding Flame'
        : gem > 0 && balloon === 0 && board === 0
          ? drum.amount > 0
            ? drum.source
            : 'Gravity Gemstone'
          : board > 0 && balloon === 0
            ? 'Rescue Board'
            : balloon > 0
              ? 'Air Balloon'
              : null,
  };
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
    const protectedBy =
      exAttackPrevention(state, target, attacker) ??
      allAttackPrevention(state, target) ??
      lastingDamagePrevention(state, target, attacker) ??
      stadiumDamagePrevention(state, target, attacker) ??
      abilityDamagePrevention(state, target, attacker);
    if (protectedBy) return protectedBy;
  }
  if (slot === 'active') return null;
  // Antique Plume Fossil's Plume Protection: on the Bench, damage from the opponent's attacks is prevented.
  if (attackerOwner !== targetOwner && abilityWorking(state, target, 'Plume Protection')) {
    return 'Plume Protection';
  }
  // Shadowy Darkness Energy: damage from the opponent's attacks to the [D] Pokemon it is on is prevented on the Bench.
  if (
    attackerOwner !== targetOwner &&
    target.card.type === 'Darkness' &&
    target.energyCards.some((id) => CARD_DB[id]?.name === 'Shadowy Darkness Energy')
  ) {
    return 'Shadowy Darkness Energy';
  }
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
    const protectedBy =
      exAttackPrevention(state, target, attacker) ??
      allAttackPrevention(state, target) ??
      abilityEffectPrevention(state, target, attacker);
    if (protectedBy) return protectedBy;
  }
  if (
    attackerOwner !== targetOwner &&
    hasAbility(target, "Emperor's Stance") &&
    abilitiesActive(state, target)
  ) {
    return "Emperor's Stance";
  }
  // Antique Cover Fossil's Protective Cover: all effects of the opponent's attacks on it are prevented.
  if (attackerOwner !== targetOwner && abilityWorking(state, target, 'Protective Cover')) {
    return 'Protective Cover';
  }
  // Mist Energy: the effects of the opponent's attacks on the Pokemon it is attached to are prevented.
  if (
    attackerOwner !== targetOwner &&
    target.energyCards.some((id) => CARD_DB[id]?.name === 'Mist Energy')
  ) {
    return 'Mist Energy';
  }
  // Rocky Fighting Energy: the same for the [F] Pokemon it is attached to.
  if (
    attackerOwner !== targetOwner &&
    target.card.type === 'Fighting' &&
    target.energyCards.some((id) => CARD_DB[id]?.name === 'Rocky Fighting Energy')
  ) {
    return 'Rocky Fighting Energy';
  }
  return null;
}

/**
 * Why `count` damage counters can't be placed on this Pokemon by an effect of `sourceOwner`'s Pokemon (an
 * attack's effect, or an Ability), or null when they can. Counters are not damage, so Weakness, Resistance
 * and damage prevention do not apply, but effect prevention does when an attack places them.
 *
 *  - Battle Cage: no counters on Benched Pokemon (either side's) from attacks and Abilities of the opponent's Pokemon.
 *    Those of a Tool, an Energy card or an Item still land (card text; owner decision, 2026-12-23).
 */
export function countersPreventedReason(
  state: GameState,
  sourceOwner: PlayerId,
  targetOwner: PlayerId,
  slot: 'active' | number,
  target: PokemonInPlay,
  /** The attacking Pokemon when an attack places them (an Ability passes null). */
  attacker: PokemonInPlay | null,
  /** False for the counters of a Tool, an Energy card or an Item, which no Ability placed. */
  byAbility = attacker === null,
): string | null {
  if (sourceOwner === targetOwner) return null;
  const byPokemon = byAbility || attacker !== null;
  if (byPokemon && slot !== 'active' && stadiumName(state) === 'Battle Cage') return 'Battle Cage';
  // Luminous Wing, Hide 'n' Sneak: the effects of the opponent's Pokémon's Abilities on it are prevented.
  if (byAbility) return abilityShield(state, target);
  if (attacker)
    return attackEffectsPreventedReason(state, sourceOwner, targetOwner, target, attacker);
  return null;
}

/** Which player has this Pokemon in play (matched by its instance id), or null. */
export function ownerOf(state: GameState, pokemon: PokemonInPlay): PlayerId | null {
  // (Asked for every modifier of every Pokemon the bot looks at: a plain loop, no arrays or closures made.)
  const instance = pokemon.instanceId;
  for (const id of ['player', 'bot'] as const) {
    const { active, bench } = state.players[id];
    if (active && (active === pokemon || active.instanceId === instance)) return id;
    for (let i = 0; i < bench.length; i += 1) {
      const p = bench[i];
      if (p === pokemon || p.instanceId === instance) return id;
    }
  }
  return null;
}

/**
 * A Pokemon's Weakness right now. Fairy Zone (Lillie's Clefairy ex): the Weakness of each of the
 * opponent's [N] Pokemon in play is now [P].
 */
export function weaknessOf(
  state: GameState,
  pokemon: PokemonInPlay,
  /** An attack that isn't affected by any effects on the Defending Pokemon also ignores "has no Weakness". */
  ignoreEffects = false,
): EnergyType | undefined {
  if (!ignoreEffects && hasNoWeakness(state, pokemon)) return undefined;
  const { weakness, type } = pokemon.card;
  const owner = (weakness || type === 'Dragon') && state.players ? ownerOf(state, pokemon) : null;
  // Blooming Garden (Florges): "Your Pokémon in play have no Weakness."
  if (!ignoreEffects && owner && hasPassive(state, owner, 'Blooming Garden')) return undefined;
  if (pokemon.card.type !== 'Dragon') return pokemon.card.weakness;
  if (owner && hasPassive(state, owner === 'player' ? 'bot' : 'player', 'Fairy Zone')) {
    return 'Psychic';
  }
  return pokemon.card.weakness;
}

/** Plasma Bane (Kyurem): its Trifrost costs [C] while a "Colress" card is in the opponent's discard pile. */
function plasmaBane(state: GameState, pokemon: PokemonInPlay, attack: Attack): boolean {
  if (attack.name !== 'Trifrost' || !hasAbility(pokemon, 'Plasma Bane')) return false;
  const owner = ownerOf(state, pokemon);
  if (!owner || !abilitiesActive(state, pokemon)) return false;
  return state.players[owner === 'player' ? 'bot' : 'player'].discard.some((id) =>
    CARD_DB[id]?.name.includes('Colress'),
  );
}

/**
 * Passive Abilities that make an attack cost less: Seasoned Skill (a [C] less for each Prize card the opponent has taken),
 * Food Prep (a [C] less for each Kofu card in your discard pile), Sniper's Eye and Incarnate Solidarity (ignore all [C]).
 */
function abilityAttackCost(
  state: GameState,
  owner: PlayerId | null,
  pokemon: PokemonInPlay,
  attack: Attack,
  cost: EnergyType[],
): EnergyType[] {
  if (!owner) return cost;
  const own = (name: string): boolean => abilityWorking(state, pokemon, name);
  let less = 0;
  if (own('Seasoned Skill') && attack.name === 'Blood Moon')
    less += prizesTaken(state, other(owner));
  if (own('Food Prep')) {
    less += state.players[owner].discard.filter((id) => CARD_DB[id]?.name.includes('Kofu')).length;
  }
  const result = [...cost];
  for (; less > 0; less -= 1) {
    const at = result.indexOf('Colorless');
    if (at < 0) break;
    result.splice(at, 1);
  }
  const names = new Set(inPlay(state, owner).map((p) => p.card.name));
  const together = ['Tornadus', 'Thundurus', 'Landorus', 'Enamorus'].every((name) =>
    names.has(name),
  );
  const ignoresColorless =
    (own('Incarnate Solidarity') && together) ||
    (own("Sniper's Eye") && state.players[other(owner)].hand.length === 4);
  return ignoresColorless ? result.filter((type) => type !== 'Colorless') : result;
}

/**
 * The Energy an attack costs right now. Plasma Bane replaces Trifrost's cost; then Nighttime Mine: attacks
 * used by each Tera Pokemon (both sides) cost [C] more.
 */
export function attackCostOf(
  state: GameState,
  pokemon: PokemonInPlay,
  attack: Attack,
): EnergyType[] {
  // Gutsy Swing: "If this Pokémon is affected by a Special Condition, ignore all Energy in this attack's cost."
  if (
    pokemon.card.name === 'Conkeldurr' &&
    attack.name === 'Gutsy Swing' &&
    pokemon.status.length > 0
  ) {
    return [];
  }
  let cost: EnergyType[] = plasmaBane(state, pokemon, attack) ? ['Colorless'] : attack.cost;
  // Glistening Bubbles (Azumarill): with any Tera Pokémon in play, Double-Edge costs [P].
  const holder = state.players ? ownerOf(state, pokemon) : null;
  if (
    holder &&
    attack.name === 'Double-Edge' &&
    abilityWorking(state, pokemon, 'Glistening Bubbles') &&
    inPlay(state, holder).some((p) => isTera(p.card))
  ) {
    cost = ['Psychic'];
  }
  if (stadiumName(state) === 'Nighttime Mine' && isTera(pokemon.card)) {
    cost = [...cost, 'Colorless'];
  }
  // Antique Root Fossil's Primal Root: while it is the opponent's Active Pokemon, attacks of Basic Pokemon cost [C] more.
  const owner = state.players ? ownerOf(state, pokemon) : null;
  const facing = owner ? state.players[owner === 'player' ? 'bot' : 'player'].active : null;
  if (facing && isBasicPokemon(pokemon.card) && abilityWorking(state, facing, 'Primal Root')) {
    cost = [...cost, 'Colorless'];
  }
  // Drum Beating: attacks used by the Defending Pokemon cost [C] more.
  const drum = attackCostIncrease(state, pokemon);
  if (drum > 0) cost = [...cost, ...Array<EnergyType>(drum).fill('Colorless')];
  cost = abilityAttackCost(state, owner, pokemon, attack, cost);
  return toolAttackCost(state, owner, pokemon, cost, energyOn(state, pokemon));
}

/**
 * Genesect's ACE Nullifier: while it has a Tool attached, the opponent can't play ACE SPEC cards from
 * their hand. Returns whether `player` is locked out of them.
 */
export function aceSpecLocked(state: GameState, player: PlayerId): boolean {
  return inPlay(state, player === 'player' ? 'bot' : 'player').some(
    (pokemon) =>
      hasAbility(pokemon, 'ACE Nullifier') &&
      pokemon.tools.length > 0 &&
      abilitiesActive(state, pokemon),
  );
}

/**
 * A Pokemon was just put onto `player`'s Bench (from the hand, or by a card effect). Risky Ruins: whenever
 * any player puts a Basic non-[D] Pokemon onto their Bench during their turn, 2 damage counters go on it.
 * Counters from a Stadium are not an effect of an attack or Ability, so Battle Cage does not stop them.
 */
export function onPutOnBench(state: GameState, player: PlayerId, pokemon: PokemonInPlay): void {
  if (state.phase !== 'main' || state.turn !== player) return;
  if (stadiumName(state) !== 'Risky Ruins') return;
  if (!isBasicPokemon(pokemon.card) || pokemon.card.type === 'Darkness') return;
  pokemon.damageCounters += 2;
  state.log.push(`Risky Ruins: ${pokemon.card.name} got 2 damage counters.`);
}

/**
 * Antique Jaw Fossil's Intimidating Jaw: while it is the Active Pokemon, attacks used by the opponent's Active Pokemon
 * do 30 less damage (before Weakness and Resistance).
 */
export function jawPenalty(state: GameState, attacker: PokemonInPlay): number {
  const owner = state.players ? ownerOf(state, attacker) : null;
  if (!owner || state.players[owner].active !== attacker) return 0;
  const facing = state.players[owner === 'player' ? 'bot' : 'player'].active;
  return facing && abilityWorking(state, facing, 'Intimidating Jaw') ? 30 : 0;
}

/**
 * Antique Armor Fossil's Protective Armor: while it is the Active Pokemon, all of its player's Pokemon take 10 less
 * damage from the opponent's attacks (after Weakness and Resistance).
 */
export function armorReduction(
  state: GameState,
  attacker: PokemonInPlay | null,
  defender: PokemonInPlay,
  /** Damage an attack does to its own player's Pokémon. */
  ownSide = false,
  /** The attack's damage isn't affected by effects on the Defending Pokémon: Abilities don't reduce it. */
  ignoreEffects = false,
): number {
  // (A bare state, as the damage calculation's own tests use, has no players.)
  if (!state.players) return 0;
  const owner = ownerOf(state, defender);
  // Everything but Exoskeleton and Diamond Coat says "from (your) opponent's Pokémon" (owner decision, 2026-12-23).
  if (ownSide) return ignoreEffects ? 0 : selfReduction(state, defender);
  if (attacker && owner === ownerOf(state, attacker)) return 0;
  const active = owner ? state.players[owner].active : null;
  const armor = active && abilityWorking(state, active, 'Protective Armor') ? 10 : 0;
  // Full Metal Lab: [M] Pokemon (both players') and Granite Cave: Steven's Pokemon take 30 less.
  const stadium = stadiumName(state);
  const lab = stadium === 'Full Metal Lab' && defender.card.type === 'Metal' ? 30 : 0;
  const cave = stadium === 'Granite Cave' && defender.card.name.startsWith("Steven's ") ? 30 : 0;
  // A Stadium is not an effect on the Defending Pokémon, so its reduction always counts.
  return lab + cave + (ignoreEffects ? 0 : armor + abilityReduction(state, owner, defender));
}

/** Exoskeleton (Kakuna) and Diamond Coat (Mega Diancie ex): less damage from any attack, its own player's too. */
const selfReduction = (state: GameState, defender: PokemonInPlay): number =>
  (abilityWorking(state, defender, 'Exoskeleton') ? 20 : 0) +
  (abilityWorking(state, defender, 'Diamond Coat') ? 30 : 0);

/**
 * Abilities that make Pokémon take less damage from attacks (after Weakness and Resistance), for `owner`'s `defender`:
 * Kakuna 20 and Mega Diancie ex 30 (itself), Aurorus 50 (all its player's Pokémon with [W] Energy), Bouffalant 60
 * (its player's Basic [C] Pokémon while there are 2 Bouffalant in play), Steven's Carbink 30 (Steven's Pokémon, while on the
 * Bench). The effects of Aurorus, Bouffalant and Carbink don't stack.
 */
function abilityReduction(
  state: GameState,
  owner: PlayerId | null,
  defender: PokemonInPlay,
): number {
  let less = selfReduction(state, defender);
  if (!owner) return less;
  const mine = inPlay(state, owner);
  if (
    hasEnergyType(state, defender, 'Water') &&
    mine.some((found) => abilityWorking(state, found, 'Tundra Wall'))
  ) {
    less += 50;
  }
  if (
    isBasicPokemon(defender.card) &&
    defender.card.type === 'Colorless' &&
    mine.filter((found) => found.card.name === 'Bouffalant').length >= 2 &&
    mine.some((found) => abilityWorking(state, found, 'Curly Wall'))
  ) {
    less += 60;
  }
  if (
    defender.card.name.startsWith("Steven's ") &&
    state.players[owner].bench.some((found) => abilityWorking(state, found, 'Stone Palace'))
  ) {
    less += 30;
  }
  return less;
}

const hasSpecialEnergy = (pokemon: PokemonInPlay): boolean =>
  pokemon.energyCards.some((id) => (CARD_DB[id]?.subtypes ?? []).includes('Special'));

/**
 * Abilities that prevent all damage and the effects of an attack from the opponent's Pokémon: Carracosta (attackers with
 * Special Energy), Milotic ex (Tera attackers), and the Benched Misty's Magikarp, Poltchageist and, for every Benched
 * Pokémon of its player, Rabsca.
 */
function abilityBothPrevention(
  state: GameState,
  target: PokemonInPlay,
  attacker: PokemonInPlay | null | undefined,
): string | null {
  if (!state.players) return null;
  if (attacker && abilityWorking(state, target, 'Mighty Shell') && hasSpecialEnergy(attacker)) {
    return 'Mighty Shell';
  }
  if (attacker && abilityWorking(state, target, 'Sparkling Scales') && isTera(attacker.card)) {
    return 'Sparkling Scales';
  }
  const owner = ownerOf(state, target);
  if (!owner || !state.players[owner].bench.includes(target)) return null;
  for (const name of ['So Submerged', 'Storehouse Hideaway']) {
    if (abilityWorking(state, target, name)) return name;
  }
  if (inPlay(state, owner).some((found) => abilityWorking(state, found, 'Spherical Shield'))) {
    return 'Spherical Shield';
  }
  return null;
}

/**
 * Why an opposing attacker's damage to this Pokémon is prevented by an Ability: the ones above, and Crustle and Sylveon
 * (ex attackers), Farigiraf ex (Basic ex), Cornerstone Mask Ogerpon ex (attackers with an Ability), and Bastiodon on the
 * Bench (attackers with 2 or less Energy, for all of its player's Pokémon).
 */
export function abilityDamagePrevention(
  state: GameState,
  target: PokemonInPlay,
  attacker: PokemonInPlay | null | undefined,
): string | null {
  const both = abilityBothPrevention(state, target, attacker);
  if (both || !attacker || !state.players) return both;
  const ex = hasTag(attacker.card, 'ex');
  for (const name of ['Mysterious Rock Inn', 'Safeguard']) {
    if (ex && abilityWorking(state, target, name)) return name;
  }
  if (ex && isBasicPokemon(attacker.card) && abilityWorking(state, target, 'Armor Tail')) {
    return 'Armor Tail';
  }
  if (
    (attacker.card.abilities ?? []).length > 0 &&
    abilityWorking(state, target, 'Cornerstone Stance')
  ) {
    return 'Cornerstone Stance';
  }
  if (
    typesOf(state, attacker).includes('Fire') &&
    abilityWorking(state, target, 'Well-Baked Body')
  ) {
    return 'Well-Baked Body';
  }
  const owner = ownerOf(state, target);
  if (
    owner &&
    energyOn(state, attacker).length <= 2 &&
    state.players[owner].bench.some((found) => abilityWorking(state, found, 'Ancient Bulwark'))
  ) {
    return 'Ancient Bulwark';
  }
  return null;
}

/**
 * Why the effects of an opposing attack on this Pokémon are prevented by an Ability: the "damage and effects" ones above,
 * Skeledirge's Unaware (itself) and Team Rocket's Articuno's Repelling Veil (its player's Basic Team Rocket's Pokémon).
 */
export function abilityEffectPrevention(
  state: GameState,
  target: PokemonInPlay,
  attacker: PokemonInPlay | null | undefined,
): string | null {
  const both = abilityBothPrevention(state, target, attacker);
  if (both || !state.players) return both;
  if (abilityWorking(state, target, 'Unaware')) return 'Unaware';
  if (abilityWorking(state, target, "Hide 'n' Sneak")) return "Hide 'n' Sneak";
  const owner = ownerOf(state, target);
  if (
    owner &&
    isBasicPokemon(target.card) &&
    target.card.name.startsWith("Team Rocket's ") &&
    inPlay(state, owner).some((found) => abilityWorking(state, found, 'Repelling Veil'))
  ) {
    return 'Repelling Veil';
  }
  return null;
}

/**
 * Neutralization Zone: damage to Pokemon without a Rule Box from the opponent's Pokemon ex and Pokemon V is
 * prevented, whoever played the Stadium. Returns the reason, or null.
 */
export function stadiumDamagePrevention(
  state: GameState,
  target: PokemonInPlay,
  attacker: PokemonInPlay | null | undefined,
): string | null {
  if (stadiumName(state) !== 'Neutralization Zone' || !attacker) return null;
  const rulebox = hasTag(attacker.card, 'ex') || isPokemonV(attacker.card);
  return rulebox && !hasRuleBox(target.card) ? 'Neutralization Zone' : null;
}

/**
 * Antique Sail Fossil's Protective Sail: the effects of a Supporter the opponent plays from their hand are prevented
 * on it. True while such a Supporter is being played and this Pokemon is that player's opponent's.
 */
export function sailShielded(state: GameState, pokemon: PokemonInPlay): boolean {
  const zone = state.playZone;
  if (!zone) return false;
  const card = CARD_DB[zone.cardId];
  if (card?.supertype !== 'Trainer') return false;
  const kinds = card.subtypes ?? [];
  // Protective Sail: Supporters. Snow Camouflage (Cetitan ex): Items and Supporters.
  const shield =
    (kinds.includes('Supporter') && abilityWorking(state, pokemon, 'Protective Sail')) ||
    ((kinds.includes('Supporter') || kinds.includes('Item')) &&
      abilityWorking(state, pokemon, 'Snow Camouflage'));
  if (!shield) return false;
  const owner = ownerOf(state, pokemon);
  return owner !== null && owner !== zone.player;
}

/**
 * Whether a Pokémon may get a card held by an effect that attaches Energy (`PendingAttach`) or found by a search that
 * does (`PendingSearch`): the type, the type list, the Tera / Future rule and the name prefix each narrow it.
 */
export function heldTargetFits(
  held: Pick<PendingAttach, 'targetType' | 'targetTypes' | 'targetRule' | 'targetPrefix'>,
  pokemon: PokemonInPlay,
): boolean {
  if (held.targetType && pokemon.card.type !== held.targetType) return false;
  if (held.targetTypes && !held.targetTypes.some((type) => pokemon.card.type === type))
    return false;
  if (held.targetPrefix && !pokemon.card.name.startsWith(held.targetPrefix)) return false;
  if (held.targetRule === 'future' && !isFuture(pokemon.card)) return false;
  if (held.targetRule === 'tera' && !isTera(pokemon.card)) return false;
  if (held.targetRule === 'basic' && !isBasicPokemon(pokemon.card)) return false;
  return true;
}

/**
 * Mentally Calm (Milotic): "Your opponent's Pokémon in play and all attached cards can't be put into your opponent's
 * hand." True when an effect may not put this Pokémon, or a card attached to it, into its owner's hand.
 */
export function handReturnBlocked(state: GameState, pokemon: PokemonInPlay): boolean {
  const owner = ownerOf(state, pokemon);
  if (!owner) return false;
  return inPlay(state, other(owner)).some((found) => abilityWorking(state, found, 'Mentally Calm'));
}

/**
 * Life-Locked (Yveltal): "Your opponent's Active Pokémon can't be healed." Registered with `healDamage`, so every heal
 * in the engine meets it.
 */
setHealBlocker((state, pokemon) => {
  const owner = ownerOf(state, pokemon);
  if (!owner || state.players[owner].active?.instanceId !== pokemon.instanceId) return false;
  if (abilityShield(state, pokemon)) return false;
  return inPlay(state, other(owner)).some((found) => abilityWorking(state, found, 'Life-Locked'));
});

/** Watchful Eye (Patrat): damage counters on every Pokémon, both players', can't be moved to other Pokémon. */
export function countersLocked(state: GameState): boolean {
  return (['player', 'bot'] as const).some((id) =>
    inPlay(state, id).some((pokemon) => abilityWorking(state, pokemon, 'Watchful Eye')),
  );
}

/**
 * The factor Weakness multiplies damage by: 2, or 3 for both Active Pokémon while a player has Illumise (Supereffective
 * Pheromones) and Volbeat in play.
 */
export function weaknessFactorOf(state: GameState): number {
  if (!state.players) return 2;
  const pheromones = (['player', 'bot'] as const).some(
    (id) =>
      hasPassive(state, id, 'Supereffective Pheromones') &&
      inPlay(state, id).some((pokemon) => pokemon.card.name === 'Volbeat'),
  );
  return pheromones ? 3 : 2;
}

/** Why this Active Pokémon of `owner` can't attack because of its own Ability (Restricted Activation ...), or null. */
export function attackLockReason(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
): string | null {
  if (
    abilityWorking(state, pokemon, 'Restricted Activation') &&
    state.players[owner].hand.length < 10
  ) {
    return "Can't attack unless you have 10 or more cards in hand (Restricted Activation)";
  }
  if (
    abilityWorking(state, pokemon, 'Born to Slack') &&
    !inPlay(state, other(owner)).some(
      (opposing) => hasTag(opposing.card, 'ex') || isPokemonV(opposing.card),
    )
  ) {
    return "Can't attack while your opponent has no Pokémon ex or Pokémon V in play (Born to Slack)";
  }
  if (
    abilityWorking(state, pokemon, 'Power Saver') &&
    inPlay(state, owner).filter((p) => p.card.name.startsWith("Team Rocket's ")).length < 4
  ) {
    return "Can't attack unless you have 4 or more Team Rocket's Pokémon in play (Power Saver)";
  }
  return null;
}

/**
 * Why `player` can't play this card from their hand because of the opponent's Active Pokémon (Oceanic Curse: Items and
 * Tools; Daunting Gaze: Items; Potent Glare: Pokémon with an Ability, except Team Rocket's Pokémon), or null.
 */
export function playLockReason(state: GameState, player: PlayerId, card: CardDef): string | null {
  const facing = state.players[other(player)].active;
  if (!facing) return null;
  const kind = card.supertype === 'Trainer' ? trainerKindOf(card) : null;
  if (kind === 'Item' || kind === 'Tool') {
    if (abilityWorking(state, facing, 'Oceanic Curse'))
      return "Can't play Items or Tools (Oceanic Curse)";
  }
  if (kind === 'Item' && abilityWorking(state, facing, 'Daunting Gaze')) {
    return "Can't play Items (Daunting Gaze)";
  }
  if (
    card.supertype === 'Pokemon' &&
    (card.abilities?.length ?? 0) > 0 &&
    !card.name.startsWith("Team Rocket's ") &&
    abilityWorking(state, facing, 'Potent Glare')
  ) {
    return "Can't play Pokémon with an Ability (Potent Glare)";
  }
  return null;
}

const trainerKindOf = (card: CardDef): 'Item' | 'Tool' | 'Other' => {
  const subtypes = card.subtypes ?? [];
  if (subtypes.includes('Supporter') || subtypes.includes('Stadium')) return 'Other';
  return subtypes.includes('Tool') ? 'Tool' : 'Item';
};

/**
 * Whether this Pokémon may be evolved from the hand even on its owner's first turn or the turn it was played:
 * Boosted Evolution (Eevee, while Active) and Fighting Roar (Luxio, while the opponent's Active is a Pokémon ex).
 */
export function evolvesEarly(state: GameState, owner: PlayerId, pokemon: PokemonInPlay): boolean {
  if (abilityWorking(state, pokemon, 'Boosted Evolution')) {
    return state.players[owner].active === pokemon;
  }
  // Adaptive Evolution (Scatterbug, Spewpa): during its player's first turn or the turn it is played, wherever it is.
  if (abilityWorking(state, pokemon, 'Adaptive Evolution')) return true;
  const foe = state.players[other(owner)].active;
  return abilityWorking(state, pokemon, 'Fighting Roar') && !!foe && hasTag(foe.card, 'ex');
}

/** Rainbow DNA (Eevee ex): it can evolve into any Pokémon ex that evolves from Eevee. */
export function rainbowDna(state: GameState, pokemon: PokemonInPlay, card: CardDef): boolean {
  return (
    card.evolvesFrom === 'Eevee' &&
    hasTag(card, 'ex') &&
    abilityWorking(state, pokemon, 'Rainbow DNA')
  );
}

/** Debut Performance (Meloetta ex): it can attack during its owner's first turn. */
export const attacksFirstTurn = (state: GameState, pokemon: PokemonInPlay): boolean =>
  abilityWorking(state, pokemon, 'Debut Performance');

/**
 * The damage the next Pokémon Checkup's Freezing Shrouds put on this Pokémon: 10 for each Froslass in play, either
 * side's, on a Pokémon with an Ability that isn't a Froslass (see `checkupCounters`).
 */
export function shroudDamage(state: GameState, pokemon: PokemonInPlay): number {
  if (pokemon.card.name === 'Froslass' || !pokemon.card.abilities?.length) return 0;
  return (
    10 *
    [...inPlay(state, 'player'), ...inPlay(state, 'bot')].filter((found) =>
      abilityWorking(state, found, 'Freezing Shroud'),
    ).length
  );
}
