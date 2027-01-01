import { CARD_DB } from '../../cards/data';
import { remainingHp } from '../damage';
import { type AttackContext, recoil } from '../effects';
import { discardStadium, hasTag, inPlay, isAncient, isBasicPokemon, log } from '../helpers';
import { energyOn, isFuture, isTera, retreatCostOf } from '../passives';
import { shuffle } from '../rng';
import type { PlayerId, PokemonInPlay } from '../types';
import { knockOutByAttack } from './coinFlips';
import type { EffectModule } from './registry';

/**
 * Batch H: attacks whose damage depends on the board ("120 more damage if the Defending Pokémon is affected by a
 * Special Condition", "30 damage for each of your Pokémon in play", "70 more with 4 or fewer Prize cards left").
 * `damage` only reads the game: whatever an attack does besides (discarding the Stadium, recoil) is in `after`.
 */

const TOTAL_PRIZES = 6;

const own = ({ state, player }: AttackContext) => state.players[player];
const theirs = ({ state, opponent }: AttackContext) => state.players[opponent];
export const taken = (prizes: string[]): number => TOTAL_PRIZES - prizes.length;
const hasSubtype = (pokemon: PokemonInPlay, subtype: string): boolean =>
  (pokemon.card.subtypes ?? []).includes(subtype);
const isEx = (pokemon: PokemonInPlay): boolean => hasTag(pokemon.card, 'ex');
const isPokemonV = (pokemon: PokemonInPlay): boolean =>
  /( V| VMAX| VSTAR)$/.test(pokemon.card.name);
const isEvolution = (pokemon: PokemonInPlay): boolean =>
  hasSubtype(pokemon, 'Stage 1') || hasSubtype(pokemon, 'Stage 2');
/** "For each Energy" counts the Energy provided, not the cards (Ignition Energy on an Evolution Pokémon is 3). */
export const defendingEnergy = (ctx: AttackContext): number =>
  energyOn(ctx.state, ctx.defender).length;
const stadiumInPlay = ({ state }: AttackContext): boolean => state.stadium !== null;
const benched = (ctx: AttackContext, player: PlayerId = ctx.player): PokemonInPlay[] =>
  ctx.state.players[player].bench;

/** "If <test>, this attack does <amount> more damage." (printed `N+`; the amount is stated in the card text) */
export const bonusIf =
  (amount: number, test: (ctx: AttackContext) => boolean) =>
  (ctx: AttackContext): number =>
    ctx.attack.damage + (test(ctx) ? amount : 0);

/** "This attack does <per> damage for each <thing>." (printed `N×`) */
export const perEach =
  (per: number, count: (ctx: AttackContext) => number) =>
  (ctx: AttackContext): number =>
    per * count(ctx);

/** "This attack does <per> more damage for each <thing>." (printed `N+`) */
export const morePerEach =
  (per: number, count: (ctx: AttackContext) => number) =>
  (ctx: AttackContext): number =>
    ctx.attack.damage + per * count(ctx);

/** "If <test>, this attack does nothing." */
const onlyIf =
  (test: (ctx: AttackContext) => boolean) =>
  (ctx: AttackContext): number =>
    test(ctx) ? ctx.attack.damage : 0;

const conditions = (ctx: AttackContext): number => ctx.defender.status.length;
const defenderAffected = (ctx: AttackContext): boolean => conditions(ctx) > 0;
const defenderIs = (test: (pokemon: PokemonInPlay) => boolean) => (ctx: AttackContext) =>
  test(ctx.defender);
const ownInPlay = (ctx: AttackContext): PokemonInPlay[] => inPlay(ctx.state, ctx.player);
export const countOwn = (test: (pokemon: PokemonInPlay) => boolean) => (ctx: AttackContext) =>
  ownInPlay(ctx).filter(test).length;
export const countBench = (test: (pokemon: PokemonInPlay) => boolean) => (ctx: AttackContext) =>
  benched(ctx).filter(test).length;
const anyBench = (test: (pokemon: PokemonInPlay) => boolean) => (ctx: AttackContext) =>
  benched(ctx).some(test);
export const colorlessInRetreat = ({ state, opponent, defender }: AttackContext): number =>
  retreatCostOf(state, opponent, defender).cost;
const movedToActive = ({ state, attacker }: AttackContext): boolean =>
  attacker.movedActiveTurn === state.turnNumber;
const energyInPlay = (ctx: AttackContext): number =>
  ownInPlay(ctx).reduce((sum, pokemon) => sum + energyOn(ctx.state, pokemon).length, 0);
const nameOf = (id: string): string => CARD_DB[id]?.name ?? '';

/** Discard the Stadium in play (the attack's own effect, after its damage). */
function discardTheStadium({ state, attack }: AttackContext): void {
  if (state.stadium === null) return;
  log(state, `${attack.name}: ${nameOf(state.stadium)} was discarded.`);
  discardStadium(state);
}

/** Bug Out: the Pokémon with the Bug Out attack found among the bottom 7 cards (set by `before`, read by `damage`). */
const bugsFound = new WeakMap<PokemonInPlay, number>();

const hasBugOut = (cardId: string): boolean =>
  (CARD_DB[cardId]?.attacks ?? []).some((attack) => attack.name === 'Bug Out');

/** "Reveal the bottom 7 cards of your deck ... Then, shuffle any revealed Pokémon back into your deck. Discard the other cards." */
function bugOutReveal(ctx: AttackContext): void {
  const { state, attacker, attack } = ctx;
  const side = own(ctx);
  const revealed = side.deck.splice(Math.max(0, side.deck.length - 7));
  const pokemon = revealed.filter((id) => CARD_DB[id]?.supertype === 'Pokemon');
  const others = revealed.filter((id) => CARD_DB[id]?.supertype !== 'Pokemon');
  bugsFound.set(attacker, revealed.filter(hasBugOut).length);
  log(state, `${attack.name} revealed: ${revealed.map(nameOf).join(', ') || 'nothing'}.`);
  side.deck.push(...pokemon);
  side.deck = shuffle(side.deck, state);
  side.discard.push(...others);
}

const bugOutEffect = {
  before: bugOutReveal,
  damage: ({ attacker }: AttackContext): number => 50 * (bugsFound.get(attacker) ?? 0),
  after: ({ attacker }: AttackContext): void => {
    bugsFound.delete(attacker);
  },
};

export const effects: EffectModule = {
  attacks: {
    // ---- the Defending Pokémon is affected by a Special Condition ----
    'Amoonguss|Dangerous Reaction': { damage: bonusIf(120, defenderAffected) },
    'Walking Wake ex|Catharsis Roar': { damage: bonusIf(120, defenderAffected) },
    'Cradily|Miasma Wind': { damage: perEach(100, conditions) },
    "Team Rocket's Muk|Hazardous Venom": { damage: perEach(100, conditions) },
    // "If your opponent's Active Pokémon is affected by a Special Condition, it is Knocked Out."
    'Mega Darkrai ex|Abyss Eye': {
      after: (ctx) => {
        if (defenderAffected(ctx)) knockOutByAttack(ctx, ctx.defender);
      },
    },

    // ---- what the Defending Pokémon is ----
    'Bronzor|Mirror Attack': {
      damage: bonusIf(
        30,
        defenderIs((p) => p.card.type === 'Psychic'),
      ),
    },
    'Enamorus|Rising Heart': { damage: bonusIf(100, defenderIs(isEx)) },
    'Eternatus|Dyna-Blast': { damage: bonusIf(80, defenderIs(isEx)) },
    "Marnie's Purrloin|Pointy Nails": { damage: bonusIf(40, defenderIs(isEx)) },
    'Miraidon ex|Hadron Spark': { damage: bonusIf(120, defenderIs(isEx)) },
    'Galvantula ex|Charged Web': {
      damage: bonusIf(
        110,
        defenderIs((p) => isEx(p) || isPokemonV(p)),
      ),
    },
    'Haxorus|Cross-Cut': { damage: bonusIf(80, defenderIs(isEvolution)) },
    // "If your opponent's Active Pokémon is a Basic Pokémon, it is Knocked Out."
    'Haxorus|Axe Blast': {
      after: (ctx) => {
        if (isBasicPokemon(ctx.defender.card)) knockOutByAttack(ctx, ctx.defender);
      },
    },
    'Paldean Tauros|Spirited Tackle': {
      damage: bonusIf(
        90,
        defenderIs((p) => hasSubtype(p, 'Stage 1')),
      ),
    },
    'Regirock ex|Giant Rock': {
      damage: bonusIf(
        140,
        defenderIs((p) => hasSubtype(p, 'Stage 2')),
      ),
    },
    'Regigigas|Jewel Breaker': {
      damage: bonusIf(
        230,
        defenderIs((p) => isTera(p.card)),
      ),
    },
    'Slither Wing|Iron Smasher': {
      damage: bonusIf(120, (ctx) => inPlay(ctx.state, ctx.opponent).some((p) => isFuture(p.card))),
    },
    // "for each Energy attached to your opponent's Active Pokémon" (cards, not units of Energy)
    'Alakazam|Psychic': { damage: morePerEach(50, defendingEnergy) },
    'Beheeyem|Psychic': { damage: morePerEach(30, defendingEnergy) },
    'Rabsca|Psychic': { damage: morePerEach(30, defendingEnergy) },
    // "[C] in your opponent's Active Pokémon's Retreat Cost"
    'Ariados|String Bind': { damage: morePerEach(30, colorlessInRetreat) },
    'Mega Chandelure ex|Phantom Maze': { damage: morePerEach(50, colorlessInRetreat) },

    // ---- your own Pokémon ----
    'Beedrill ex|Rumbling Bees': {
      damage: perEach(
        110,
        countOwn((p) => p.card.name === 'Beedrill' || p.card.name === 'Beedrill ex'),
      ),
    },
    'Beheeyem|Cosmic Beatdown': {
      damage: perEach(
        20,
        countOwn(() => true),
      ),
    },
    "Erika's Victreebel|Flower Garden Rondo": {
      damage: perEach(
        40,
        countOwn((p) => p.card.name.startsWith("Erika's ")),
      ),
    },
    'Farigiraf|One-derful Rumble': {
      damage: perEach(
        40,
        countOwn((p) => hasSubtype(p, 'Stage 1')),
      ),
    },
    'Koraidon|Primordial Beatdown': {
      damage: perEach(
        30,
        countOwn((p) => isAncient(p.card)),
      ),
    },
    "Team Rocket's Spidops|Rocket Rush": {
      damage: perEach(
        30,
        countOwn((p) => p.card.name.startsWith("Team Rocket's ")),
      ),
    },
    'Mamoswine ex|Rumbling March': {
      damage: morePerEach(
        40,
        countBench((p) => hasSubtype(p, 'Stage 2')),
      ),
    },
    'Vikavolt|Circuit Cannon': {
      damage: morePerEach(
        80,
        countBench((p) => p.card.name === 'Charjabug'),
      ),
    },
    'Dhelmise|Steel Anchor': {
      damage: bonusIf(
        80,
        anyBench((p) => p.card.type === 'Metal'),
      ),
    },
    'Ho-Oh|Shining Blaze': {
      damage: bonusIf(
        100,
        anyBench((p) => isTera(p.card)),
      ),
    },
    'Sableye|Cocky Claw': {
      damage: bonusIf(
        70,
        anyBench((p) => hasSubtype(p, 'Stage 2') && p.card.type === 'Darkness'),
      ),
    },
    'Volbeat|Coordinated Strike': {
      damage: bonusIf(
        60,
        anyBench((p) => p.card.name === 'Illumise'),
      ),
    },
    // "If any of your Pokémon in play are the same type as any of your opponent's Pokémon in play"
    'Enamorus|Love Resonance': {
      damage: bonusIf(120, (ctx) => {
        const types = new Set(inPlay(ctx.state, ctx.opponent).map((p) => p.card.type));
        return ownInPlay(ctx).some((p) => p.card.type !== undefined && types.has(p.card.type));
      }),
    },
    // "If you have 3 or more Energy in play, this attack does 70 more damage. Not affected by Weakness."
    'Sandy Shocks|Magnetic Burst': {
      damage: bonusIf(70, (ctx) => energyInPlay(ctx) >= 3),
      ignoreWeakness: true,
    },

    // ---- Prize cards ----
    'Carbink|Counter Jewel': { damage: bonusIf(100, (ctx) => theirs(ctx).prizes.length <= 2) },
    'Gouging Fire|Blazing Charge': { damage: bonusIf(70, (ctx) => theirs(ctx).prizes.length <= 4) },
    'Zacian|Limit Break': { damage: bonusIf(90, (ctx) => theirs(ctx).prizes.length <= 3) },
    'Steelix|Welcoming Tail': { damage: bonusIf(200, (ctx) => own(ctx).prizes.length === 6) },
    "Hop's Cramorant|Fickle Spitting": {
      damage: onlyIf((ctx) => [3, 4].includes(theirs(ctx).prizes.length)),
    },
    'Durant ex|Vengeful Crush': {
      damage: morePerEach(30, (ctx) => taken(theirs(ctx).prizes)),
    },
    'Luxray|Incessant Onslaught': { damage: perEach(70, (ctx) => taken(own(ctx).prizes)) },
    'Mega Mawile ex|Gobble Down': { damage: perEach(80, (ctx) => taken(own(ctx).prizes)) },
    'Okidogi|Settle the Score': {
      damage: morePerEach(60, ({ state, opponent }) =>
        (state.prizeLog ?? [])
          .filter((entry) => entry.player === opponent && entry.turn === state.turnNumber - 1)
          .reduce((sum, entry) => sum + entry.count, 0),
      ),
    },
    'Zekrom ex|Voltage Burst': {
      damage: morePerEach(50, (ctx) => taken(theirs(ctx).prizes)),
      after: recoil(30),
    },
    // "If you use this attack when you have exactly 1 Prize card remaining, you win this game."
    "N's Sigilyph|Victory Symbol": {
      after: ({ state, player, attack }) => {
        if (state.players[player].prizes.length !== 1 || state.phase === 'game-over') return;
        log(state, `${attack.name}: ${player} had exactly 1 Prize card left and wins the game.`);
        state.winner = player;
        state.phase = 'game-over';
      },
    },
    // "If your opponent's Pokémon is Knocked Out by damage from this attack, take 1 more Prize card."
    'Unown|Mysterious Signal': {
      after: ({ defender }) => {
        if (defender.fatalDamage) defender.extraPrizes = (defender.extraPrizes ?? 0) + 1;
      },
    },

    // ---- Stadiums ----
    'Chi-Yu|Ground Melter': { damage: bonusIf(60, stadiumInPlay), after: discardTheStadium },
    'Mamoswine|Wreck': { damage: bonusIf(120, stadiumInPlay), after: discardTheStadium },
    'Mega Hawlucha ex|Somersault Dive': {
      damage: bonusIf(140, stadiumInPlay),
      after: discardTheStadium,
    },
    'Vivillon|Blow Through': { damage: bonusIf(60, stadiumInPlay) },
    'Groudon|Brutal Lands': {
      damage: bonusIf(
        170,
        ({ state }) => state.stadium !== null && nameOf(state.stadium).includes('Legendary'),
      ),
    },
    // "Discard a Stadium in play. If you can't, this attack does nothing."
    'Eternatus|World Ender': { damage: onlyIf(stadiumInPlay), after: discardTheStadium },
    // "You may discard a Stadium in play. If you do, this attack does 140 more damage."
    'Cetitan ex|Crushing Press': {
      addon: {
        prompt: 'Discard the Stadium in play to do 140 more damage?',
        available: stadiumInPlay,
        pay: () => undefined,
      },
      damage: ({ attack, addon, state }) =>
        attack.damage + (addon === true && state.stadium !== null ? 140 : 0),
      after: (ctx) => {
        if (ctx.addon === true) discardTheStadium(ctx);
      },
    },

    // ---- this Pokémon's own state ----
    'Gholdengo|Strike It Rich': {
      damage: bonusIf(
        90,
        ({ state, attacker }) =>
          attacker.turnPlayed === state.turnNumber &&
          nameOf(attacker.evolvedFrom[attacker.evolvedFrom.length - 1] ?? '') === 'Gimmighoul',
      ),
    },
    'Keldeo ex|Gale Thrust': { damage: bonusIf(90, movedToActive) },
    'Rayquaza|Breakthrough Assault': { damage: bonusIf(90, movedToActive) },
    'Revavroom ex|Accelerator Flash': { damage: bonusIf(120, movedToActive) },
    'Lurantis ex|Lively Cutter': {
      damage: bonusIf(200, ({ state, attacker }) => attacker.healedTurn === state.turnNumber),
    },
    'Weavile|Retaliatory Claw': {
      damage: bonusIf(170, ({ state, attacker }) => remainingHp(attacker, state) <= 50),
    },
    // "If 1 of your other Ancient Pokémon used an attack during your last turn, this attack does 150 more damage."
    'Koraidon|Unrelenting Onslaught': {
      damage: bonusIf(150, ({ state, attacker, player }) =>
        inPlay(state, player).some(
          (p) => p !== attacker && isAncient(p.card) && p.attackedTurn === state.turnNumber - 2,
        ),
      ),
    },
    // "You may do 30 more damage. If you do, this Pokémon also does 30 damage to itself."
    'Gurdurr|Superpower': {
      addon: {
        prompt: 'Do 30 more damage, and 30 damage to this Pokémon?',
        available: () => true,
        pay: () => undefined,
      },
      damage: ({ attack, addon }) => attack.damage + (addon === true ? 30 : 0),
      after: (ctx) => {
        if (ctx.addon === true) recoil(30)(ctx);
      },
    },
    // Conkeldurr's cost is handled in attackCostOf (passives.ts); the damage is printed.
    'Conkeldurr|Gutsy Swing': {},

    // ---- Bug Out ----
    'Combee|Bug Out': bugOutEffect,
    'Masquerain|Bug Out': bugOutEffect,
    'Sizzlipede|Bug Out': bugOutEffect,
    'Spinarak|Bug Out': bugOutEffect,
  },
};
