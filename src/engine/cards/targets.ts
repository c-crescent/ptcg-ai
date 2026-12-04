import { CARD_DB } from '../../cards/data';
import { optionPokemon, pokemonOptions } from '../choice';
import { dealAttackDamage, remainingHp } from '../damage';
import {
  type AttackContext,
  type AttackEffect,
  type ChosenDamage,
  CHOICE_HANDLERS,
  attackTargetChoice,
  discardAllEnergy,
  noteAttackDiscard,
  placeCounterChoice,
  placeDamageCounters,
  startChoice,
  switchOwnChoice,
  weakestFirst,
} from '../effects';
import { healDamage, inPlay, log, other } from '../helpers';
import { abilityOffReason, effectiveHp, energyFrom, energyOn, isEnergyType, ownerOf } from '../passives';
import { shuffle } from '../rng';
import type { EnergyType, GameState, PlayerId, PokemonInPlay } from '../types';
import { afflict } from './conditions';
import { bonusIf, morePerEach, perEach } from './damageScaling';
import { discardOwn } from './energyDiscard';
import type { EffectModule } from './registry';

/**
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
  { only, noWeakness }: TargetOptions,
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
    data: { ...base.data, ...(noWeakness ? { noWeakness: 1 } : {}) },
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
    chosen: { damage, count, from, ...(options.only ? { only: options.only } : {}) },
    hit: (ctx) => askTargets(ctx, damage, count, from, options),
  };
}

/** "This attack (also) does `damage` to `count` of your opponent's Pokémon / Benched Pokémon." */
const hits = (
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
  (count: number, test: (pokemon: PokemonInPlay, state: GameState) => boolean, sides: 'theirs' | 'both'): Step =>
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
const counterSpread =
  (count: number): Step =>
  ({ state, player, attack }) =>
    spreadCounter(state, player, attack.name, count);

// ---- Counting ----

const counters = (pokemon: PokemonInPlay): number => pokemon.damageCounters;
const sum = (pokemon: PokemonInPlay[], value: (pokemon: PokemonInPlay) => number): number =>
  pokemon.reduce((total, one) => total + value(one), 0);
const selfCounters = ({ attacker }: AttackContext): number => attacker.damageCounters;
const defenderCounters = ({ defender }: AttackContext): number => defender.damageCounters;
const theirCounters = ({ state, opponent }: AttackContext): number =>
  sum(inPlay(state, opponent), counters);
const own = ({ state, player }: AttackContext): PokemonInPlay[] => inPlay(state, player);
const ownBench = ({ state, player }: AttackContext): PokemonInPlay[] => state.players[player].bench;
const theirBench = ({ state, opponent }: AttackContext): PokemonInPlay[] =>
  state.players[opponent].bench;
const benchCount = (ctx: AttackContext): number => ownBench(ctx).length;
const bothBenches = (ctx: AttackContext): number => ownBench(ctx).length + theirBench(ctx).length;
const benchedHurt = (ctx: AttackContext): boolean => ownBench(ctx).some(hasCounters);
const defenderHurt = ({ defender }: AttackContext): boolean => defender.damageCounters > 0;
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
    dealAttackDamage(state, player, pokemon, amount, []);
    log(state, `${attack.name} did ${amount} damage to ${player}'s ${pokemon.card.name}.`);
  }
}

/** The Pokémon with the Ability, either player's (Law of the Underworld). */
/** A Pokémon with an Ability that works right now (Abilities turned off by Legendary Pyroduct and the like don't count). */
const hasWorkingAbility = (pokemon: PokemonInPlay, state: GameState): boolean =>
  (pokemon.card.abilities ?? []).some((ability) => abilityOffReason(state, pokemon, ability) === null);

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
