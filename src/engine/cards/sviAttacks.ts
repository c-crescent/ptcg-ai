import { CARD_DB } from '../../cards/data';
import { discardOptions, energyOptions, optionPokemon, pokemonOptions } from '../choice';
import { remainingHp } from '../damage';
import {
  type AttackContext,
  type AttackEffect,
  CHOICE_HANDLERS,
  attackOptions,
  attackTargetChoice,
  cantAttackNextTurn,
  cantRetreatNextTurn,
  copyAttackChoice,
  deckSearch,
  effectEvolveTargets,
  notAgainNextTurn,
  onDefenderNextTurn,
  recoil,
  returnActiveToHand,
  startChoice,
  swapWithActive,
  switchOutDefender,
  switchOwnChoice,
} from '../effects';
import { flipCoinLogged, inPlay, log, other } from '../helpers';
import { knockedOutByAttackLastTurn } from '../lasting';
import { attackEffectsPreventedReason } from '../passives';
import { beginSearch } from '../search';
import { inflictStatus } from '../status';
import type { CardDef, CardFilter, EnergyType, StatusCondition } from '../types';
import { flipHeads, headsMore, knockOutByAttack, perHeads, tailsNothing } from './coinFlips';
import { afflict, afflictSelf, onHeads, poisonWith } from './conditions';
import {
  bonusIf,
  colorlessInRetreat,
  countBench,
  defendingEnergy,
  morePerEach,
  perEach,
  taken,
} from './damageScaling';
import { attachFromDiscard, morePerCard, perCard } from './discardPile';
import { heads, isTrainer, lock, millTheirs, randomIntoDeck } from './disruption';
import { anyCard, attachToSelf, draw, search, toBench, toHand } from './drawSearch';
import { energyIn, flipPerEnergy, onSelf, onTheirs } from './energyCount';
import { discardAll, discardDefender, discardDefenders, discardOwn } from './energyDiscard';
import {
  fly,
  lockAnAttack,
  preventFromBasic,
  preventOnHeads,
  takesLess,
  weakenDefender,
} from './lastingAttacks';
import { chooseFromHand, revealHand } from './opponentHand';
import { discardTheStadium, stripDefenderTools } from './otherAttacks';
import type { EffectModule } from './registry';
import { healOne, healSelf } from './selfEffects';
import { gustByAttack, moveEnergy } from './switching';
import {
  counterSpread,
  defenderCounters,
  defenderHurt,
  hitEach,
  hits,
  selfCounters,
  shuffleAway,
  theirBench,
} from './targets';

/**
 * Journey Mode, chapter 1: the attacks of Scarlet & Violet (SVI) and of the three promos in its ex Battle Decks. Every
 * attack with a text is listed here, in set order, built from the steps of the other files where the text is the same.
 */

const basicEnergy = (type?: EnergyType): CardFilter => ({
  supertype: 'Energy',
  subtype: 'Basic',
  ...(type ? { type } : {}),
});
const isPsychicPokemon = (card: CardDef): boolean =>
  card.supertype === 'Pokemon' && card.type === 'Psychic';

const after = (step: (ctx: AttackContext) => void): AttackEffect => ({ after: step });
const selfDamage = (amount: number): AttackEffect => after(recoil(amount));
const switchSelf = after(({ state, player, attack }) =>
  switchOwnChoice(state, player, attack.name),
);
const paralyzeOnHeads = after(onHeads(afflict('Paralyzed')));
const perHeadsUntilTails = (per: number): AttackEffect => ({
  damage: (ctx) => per * heads(ctx, 'untilTails'),
});
/** "Flip a coin. If tails, during your next turn, this Pokémon can't attack." */
const tailsNoAttack = after((ctx) => {
  if (flipCoinLogged(ctx.state) === 'tails') cantAttackNextTurn(ctx);
});

const CONDITIONS: StatusCondition[] = ['Paralyzed', 'Asleep', 'Confused', 'Burned', 'Poisoned'];

/** Floette's flip is made with the damage; `after` reads whether it was heads. */
const leafHeads = new WeakSet<AttackContext['attacker']>();

const attacks: Record<string, AttackEffect> = {
  // ---- [G] ----
  'Pineco|Guard Press': takesLess(30),
  'Heracross|Superpowered Throw': { damage: morePerEach(30, colorlessInRetreat) },
  'Shroomish|Absorb': after(healSelf(10)),
  // "Heal 60 damage from 1 of your Benched Pokémon."
  'Tropius|Fresh-Picked Fruit': after(({ state, player, attack }) =>
    startChoice(state, {
      player,
      source: attack.name,
      prompt: 'Choose 1 of your Benched Pokémon to heal 60 damage from.',
      options: pokemonOptions(
        state,
        player,
        (pokemon, slot) => slot !== 'active' && pokemon.damageCounters > 0,
      ),
      min: 1,
      max: 1,
      handler: 'healChosen',
      data: { amount: 60 },
    }),
  ),
  // "Flip a coin. If heads, choose a Special Condition. Your opponent's Active Pokémon is now affected by [it]."
  'Vivillon|Miracle Powder': after(
    onHeads(({ state, player, attack }) =>
      startChoice(state, {
        player,
        source: attack.name,
        prompt: "Choose a Special Condition for your opponent's Active Pokémon.",
        options: CONDITIONS.map((label) => ({ kind: 'mode' as const, label })),
        min: 1,
        max: 1,
        handler: 'inflictChosen',
      }),
    ),
  ),
  'Gogoat|Rising Lunge': { damage: headsMore(30) },
  // "You may put an Energy attached to your opponent's Active Pokémon into their hand."
  'Meowscarada|Trick Cape': after(({ state, player, opponent, attacker, defender, attack }) => {
    const prevented = attackEffectsPreventedReason(state, player, opponent, defender, attacker);
    if (prevented) {
      log(state, `${attack.name}: ${prevented}.`);
      return;
    }
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `You may choose an Energy attached to ${defender.card.name} to put into your opponent's hand.`,
      options: energyOptions(state, opponent, (_, holder) => holder === defender),
      min: 0,
      max: 1,
      handler: 'maybeEnergyToHand',
    });
  }),
  'Tarountula|String Haul': after(onHeads(gustByAttack())),
  'Tarountula|String Shot': paralyzeOnHeads,
  'Tarountula|Surprise Attack': { damage: tailsNothing },
  'Spidops ex|Wire Hang': { damage: morePerEach(30, colorlessInRetreat) },
  'Smoliv|Nutrients': after(healOne(30)),
  'Dolliv|Apply Oil': after((ctx) => onDefenderNextTurn(ctx, { kind: 'attackCoinGate' })),
  'Toedscool|Furious Kicks': { damage: perHeads(3, 10) },
  'Toedscool|Spore': after(afflict('Asleep')),
  // "You may move an Energy from your opponent's Active Pokémon to 1 of their Benched Pokémon."
  'Toedscruel|Eerie Tentacles': after((ctx) =>
    moveEnergy(ctx, ctx.opponent, ctx.defender, { count: 1, optional: true }),
  ),
  'Toedscruel|Triple Smash': { damage: perHeads(3, 80) },
  'Capsakid|Slightly Spicy': after(onHeads(afflict('Burned'))),
  'Capsakid|Increasing Spice': after(attachToSelf(basicEnergy('Fire'), 1)),
  'Scovillain|Hot Bite': after(afflict('Burned')),
  'Scovillain|Super Spicy Breath': {
    damage: bonusIf(90, ({ state, attacker }) => energyIn(state, attacker, 'Fire') > 0),
  },

  // ---- [R] ----
  'Growlithe|Relentless Flames': perHeadsUntilTails(30),
  'Growlithe|Stoke': after(attachToSelf(basicEnergy('Fire'), 2)),
  'Arcanine ex|Raging Claws': { damage: morePerEach(10, selfCounters) },
  'Arcanine ex|Bright Flame': after(discardOwn(2, 'Fire')),
  'Houndoom|Fire Blast': after(discardOwn(1)),
  'Torkoal|Concentrated Fire': { damage: flipPerEnergy(80, 'Fire') },
  'Skeledirge|Passionate Singing': after(attachFromDiscard(2, { to: 'any' })),
  'Skeledirge|Blazing Shout': selfDamage(30),
  'Charcadet|Ember': after(discardOwn(1)),
  'Armarouge|Flame Cannon': after(afflict('Burned')),

  // ---- [W] ----
  // "This Pokémon is now Asleep. Heal 30 damage from it."
  'Slowpoke|Rest': after((ctx) => {
    afflictSelf('Asleep')(ctx);
    healSelf(30)(ctx);
  }),
  'Slowbro|Bubble Drain': after(healSelf(30)),
  // "Flip a coin. If heads, this attack does 10 damage to 1 of your opponent's Pokémon."
  'Magikarp|Jump': after(
    onHeads(({ state, player, opponent, attack }) =>
      startChoice(state, attackTargetChoice(state, player, opponent, attack.name, 10)),
    ),
  ),
  'Gyarados ex|Tyrannical Tail': { damage: bonusIf(180, defenderHurt) },
  'Floatzel|Hydro Pump': { damage: morePerEach(20, onSelf('Water')) },
  'Alomomola|Aqua Slash': after(cantAttackNextTurn),
  'Clawitzer|Aqua Cannon': after(cantAttackNextTurn),
  'Bruxish|Vivid Charge': after(toHand(basicEnergy(), 3)),
  'Wiglett|Twisting Strike': preventOnHeads,
  'Wiglett|Dig a Little': after(onHeads(millTheirs(1))),
  // "Flip 3 coins. For each heads, discard the top 3 cards of your opponent's deck."
  'Wugtrio|Undersea Tunnel': after((ctx) => millTheirs(3 * heads(ctx, 3))(ctx)),
  'Cetitan|Sweeping Tackle': {
    damage: ({ attacker, attack }) => Math.max(0, attack.damage - 20 * attacker.damageCounters),
  },
  'Dondozo|Release Rage': { damage: perCard(50, (card) => card.name === 'Tatsugiri') },
  // "Search your deck for up to 2 Basic [W] Energy cards and attach them to 1 of your Basic Pokémon."
  'Tatsugiri|Mise en Place': after(
    search({
      filter: basicEnergy('Water'),
      max: 2,
      destination: 'attach',
      attachOne: true,
      attachRule: 'basic',
    }),
  ),
  'Tatsugiri|Curl Up': after(({ state, player }) => returnActiveToHand(state, player)),

  // ---- [L] ----
  'Magnemite|Magnetic Switch': switchSelf,
  'Magneton|Explosion': selfDamage(90),
  'Magnezone ex|Energy Crush': { damage: perEach(50, onTheirs) },
  'Magnezone ex|Pulse Launcher': selfDamage(30),
  'Flaaffy|Thunder Shock': paralyzeOnHeads,
  // "20 more damage for each of your Benched [L] Pokémon. This attack's damage isn't affected by Weakness."
  'Pachirisu|Everyone Discharge': {
    damage: morePerEach(
      20,
      countBench((pokemon) => pokemon.card.type === 'Lightning'),
    ),
    ignoreWeakness: true,
  },
  'Rotom|Linear Attack': hits(20, 1, 'any'),
  // "Put an Item card from your discard pile into your hand."
  'Rotom|Junk Hunt': after(({ state, player, attack }) =>
    startChoice(state, {
      player,
      source: attack.name,
      prompt: 'Choose an Item card from your discard pile to put into your hand.',
      options: discardOptions(
        state,
        player,
        (id) => isTrainer(id) && !!CARD_DB[id].subtypes?.includes('Item'),
      ),
      min: 1,
      max: 1,
      handler: 'recoverToHand',
    }),
  ),
  'Rotom|Thunder Shock': paralyzeOnHeads,
  // "Choose 2 random cards from your opponent's hand. Your opponent reveals those cards and shuffles them into their deck."
  'Toxtricity|Yank Away': after((ctx) => {
    randomIntoDeck(ctx);
    randomIntoDeck(ctx);
  }),
  'Toxtricity|Thunder': selfDamage(20),
  'Pawmi|Jolt': paralyzeOnHeads,
  'Pawmo|Thunder Shock': paralyzeOnHeads,
  'Pawmot|Electro Paws': after(discardAll),
  'Wattrel|Collect': after(draw(1)),
  'Kilowattrel|Skill Dive': hits(50, 1, 'any'),
  'Kilowattrel|Thunder Blast': after(discardOwn(1, 'Lightning')),
  'Miraidon|Lightning Laser': hits(30, 1, 'bench'),
  'Miraidon ex|Photon Blaster': after(cantAttackNextTurn),

  // ---- [P] ----
  // "Your opponent chooses 1 of their Benched Pokémon and switches it with their Active Pokémon. The new Active Pokémon
  // is now Asleep."
  'Drowzee|Forced Sleep': after((ctx) => {
    const { state, player, opponent, attacker, defender, attack } = ctx;
    if (state.players[opponent].bench.length === 0 || remainingHp(defender, state) <= 0) return;
    if (attackEffectsPreventedReason(state, player, opponent, defender, attacker) !== null) {
      log(state, `${attack.name}: its effect on ${defender.card.name} was prevented.`);
      return;
    }
    startChoice(state, {
      player: opponent,
      source: attack.name,
      prompt: `${attack.name} switches out your Active Pokémon. Choose your new Active Pokémon, which will be Asleep.`,
      options: pokemonOptions(state, opponent, (_, slot) => slot !== 'active'),
      min: 1,
      max: 1,
      handler: 'switchOutAsleep',
    });
  }),
  // "Flip a coin. If heads, choose an attack from 1 of your opponent's Pokémon in play and use it as this attack."
  'Hypno|Pendulum Influence': after(
    onHeads(({ state, player, opponent, attack }) =>
      copyAttackChoice(
        state,
        player,
        attack.name,
        attackOptions(inPlay(state, opponent).map((pokemon) => pokemon.card.id)).filter(
          (option) =>
            option.kind === 'attack' &&
            CARD_DB[option.cardId].attacks![option.attackIndex].name !== attack.name,
        ),
      ),
    ),
  ),
  'Kirlia|Psychic': { damage: morePerEach(20, defendingEnergy) },
  'Gardevoir ex|Miracle Force': after(({ state, player, attacker }) => {
    if (attacker.status.length === 0) return;
    attacker.status = [];
    delete attacker.poisonCounters;
    log(state, `${player}: ${attacker.card.name} recovered from all Special Conditions.`);
  }),
  'Shuppet|Enveloping Shadow': after(onHeads(lock('Item'))),
  'Banette ex|Everlasting Darkness': after(lock('Item')),
  // "Your opponent reveals their hand. This attack does 60 damage for each Trainer card you find there."
  'Banette ex|Poltergeist': {
    before: ({ state, opponent }) => revealHand(state, opponent),
    damage: ({ state, opponent }) => 60 * state.players[opponent].hand.filter(isTrainer).length,
  },
  'Drifloon|Balloon Blast': { damage: perEach(30, selfCounters) },
  'Drifblim|Curse Spreading': after(counterSpread(8)),
  // "Flip a coin. If heads, this attack does 30 more damage, and heal 30 damage from this Pokémon."
  'Floette|Magical Leaf': {
    damage: ({ state, attacker, attack }) => {
      if (flipCoinLogged(state) === 'tails') return attack.damage;
      leafHeads.add(attacker);
      return attack.damage + 30;
    },
    after: (ctx) => {
      if (leafHeads.delete(ctx.attacker)) healSelf(30)(ctx);
    },
  },
  'Florges|Moonblast': weakenDefender(30),
  'Dedenne|Energy Munch': after(onHeads(discardDefender)),
  'Dedenne|Second Bite': { damage: morePerEach(10, defenderCounters) },
  'Klefki|Joust': { before: stripDefenderTools },
  'Fidough|Springy': takesLess(30),
  'Flittle|Dash Off': switchSelf,
  'Espathra|Eye Strength': after(cantRetreatNextTurn),
  'Espathra|Psychic': { damage: morePerEach(50, defendingEnergy) },
  'Greavard|Graveyard Gamboling': { damage: perCard(10, isPsychicPokemon) },
  // "Your opponent reveals their hand. Choose a Supporter card you find there and put it on the bottom of their deck."
  'Greavard|Underworld Stroll': after(({ state, player, opponent, attack }) =>
    chooseFromHand(
      state,
      player,
      attack.name,
      opponent,
      (id) => isTrainer(id) && !!CARD_DB[id].subtypes?.includes('Supporter'),
      {
        max: 1,
        to: 'bottom',
        prompt: "Choose a Supporter card to put on the bottom of your opponent's deck.",
      },
    ),
  ),
  'Houndstone|Last Respects': { damage: morePerCard(10, isPsychicPokemon) },

  // ---- [F] ----
  'Mankey|Monkey Beatdown': selfDamage(10),
  'Primeape|Raging Punch': selfDamage(20),
  'Annihilape|Rage Fist': {
    damage: ({ state, opponent }) => 70 * taken(state.players[opponent].prizes),
  },
  'Annihilape|Dynamite Punch': selfDamage(50),
  'Meditite|Feint': { ignoreResistance: true },
  'Medicham|Acu-Punch-Ture': lockAnAttack,
  'Medicham|Kick Shot': { damage: tailsNothing },
  'Riolu|Reckless Charge': selfDamage(20),
  // "If any of your [F] Pokémon were Knocked Out by damage from an attack during your opponent's last turn, ..."
  'Lucario|Avenging Knuckle': {
    damage: bonusIf(120, ({ state, player }) =>
      knockedOutByAttackLastTurn(state, player, '', 'Fighting'),
    ),
  },
  'Lucario|Accelerating Stab': after(notAgainNextTurn),
  'Krokorok|Payback': {
    damage: bonusIf(90, ({ state, opponent }) => state.players[opponent].prizes.length === 1),
  },
  'Krookodile|Chomp Chomp Bite': after((ctx) => discardDefenders(ctx, heads(ctx, 'untilTails'))),
  'Krookodile|Earthquake': hitEach(30, 'ownBench'),
  // "Discard 2 Energy from this Pokémon. If you discarded any Energy in this way, your opponent shuffles their Active
  // Pokémon and all attached cards into their deck."
  'Sandaconda|Sandstorm Spray': after((ctx) => {
    if (ctx.attacker.energyCards.length === 0) return;
    discardOwn(2)(ctx);
    shuffleAway(ctx, [ctx.defender]);
  }),
  'Klawf|Adrenaline Hammer': after(afflictSelf('Confused')),
  'Great Tusk ex|Bedrock Breaker': after(discardTheStadium),
  'Great Tusk ex|Gigantic Tusks': selfDamage(50),
  'Koraidon|Rampaging Fang': after(discardOwn(3)),
  'Koraidon ex|Wild Impact': after(cantAttackNextTurn),

  // ---- [D] ----
  'Grimer|Super Poison Breath': after(afflict('Poisoned')),
  'Muk|Toxic Strike': after(afflict('Poisoned')),
  'Seviper|Spit Poison': after(afflict('Poisoned')),
  'Seviper|Venoshock': {
    damage: bonusIf(120, ({ defender }) => defender.status.includes('Poisoned')),
  },
  'Spiritomb|Taunt': after(gustByAttack()),
  // "Flip 2 coins. If both of them are heads, your opponent's Active Pokémon is Knocked Out."
  'Spiritomb|Doom Decree': after((ctx) => {
    if (flipHeads(ctx.state, 2) === 2) knockOutByAttack(ctx, ctx.defender);
  }),
  'Toxicroak ex|Nasty Plot': after(anyCard(2)),
  'Toxicroak ex|Toxic Ripper': after(poisonWith(6)),
  'Bisharp|Double-Edged Slash': selfDamage(30),
  'Maschiff|Crunch': after(onHeads(discardDefender)),
  'Mabosstiff|Wild Tackle': selfDamage(30),
  'Bombirdier|Knickknack Carrying': after(toHand({ supertype: 'Trainer', subtype: 'Tool' }, 3)),
  'Bombirdier|Clutch': after(cantRetreatNextTurn),

  // ---- [M] ----
  'Forretress|Continuous Spin': perHeadsUntilTails(50),
  'Forretress|Rolling Shell': takesLess(50),
  'Varoom|Poison Gas': after(afflict('Poisoned')),
  'Revavroom|Knock Away': { damage: headsMore(90) },
  'Iron Treads ex|Triple Laser': hits(30, 3, 'any'),
  'Iron Treads ex|Cybernetic Wheels': switchSelf,

  // ---- [C] ----
  'Chansey|Egg Rolling': perHeadsUntilTails(60),
  // "Move all Energy from this Pokémon to 1 of your Benched Pokémon."
  'Blissey|Happy Cyclone': after((ctx) =>
    moveEnergy(ctx, ctx.player, ctx.attacker, { count: Infinity }),
  ),
  'Zangoose|Drag Off': after(gustByAttack(30)),
  'Staraptor|Tailspin Away': preventFromBasic,
  'Staraptor|Power Blast': after(discardOwn(1)),
  'Greedent|Enhanced Fang': { damage: bonusIf(80, ({ attacker }) => attacker.tools.length > 0) },
  // "Search your deck for a card that evolves from 1 of your Pokémon and put it onto that Pokémon to evolve it."
  'Indeedee|Expert Nurturer': after(({ state, player, attack }) => {
    const names = new Set(
      effectEvolveTargets(state, player).map((option) => optionPokemon(state, option)!.card.name),
    );
    if (names.size === 0) return;
    beginSearch(
      state,
      deckSearch(player, attack.name, {
        filter: {
          supertype: 'Pokemon',
          anyOf: [...names].map((name) => ({ evolvesFrom: name })),
        },
        max: 1,
        destination: 'evolve',
      }),
    );
  }),
  'Indeedee|Hypnoblast': after(afflict('Asleep')),
  'Lechonk|Repelling Odor': after(switchOutDefender),
  'Lechonk|Collect': after(draw(1)),
  'Lechonk|Whimsy Tackle': { damage: tailsNothing },
  'Oinkologne|Leg Stomp': tailsNoAttack,
  'Oinkologne ex|Maddening Scent': { damage: morePerEach(30, (ctx) => theirBench(ctx).length) },
  'Oinkologne ex|Heavy Stomp': tailsNoAttack,
  'Tandemaus|Double Hit': { damage: perHeads(2, 30) },
  // "This attack does 70 damage for each of your Maushold in play."
  'Maushold|Family Attack': {
    damage: perEach(
      70,
      ({ state, player }) =>
        inPlay(state, player).filter((pokemon) => pokemon.card.name === 'Maushold').length,
    ),
  },
  'Squawkabilly|Call for Family': after(toBench({ supertype: 'Pokemon', subtype: 'Basic' }, 2)),
  'Squawkabilly|Fly': fly,
  'Cyclizar|Reckless Charge': selfDamage(10),
  'Cyclizar|Touring': after(draw(2)),
  'Flamigo|Nosedive': selfDamage(20),

  // ---- The ex Battle Decks' promos ----
  'Flaaffy|Extreme Current': after(discardOwn(1)),
  // "You may discard 2 Energy from this Pokémon to have this attack do 100 more damage."
  'Ampharos ex|Thunderstrike Tail': {
    addon: {
      prompt: 'You may discard 2 Energy from this Pokémon to have this attack do 100 more damage.',
      available: ({ attacker }) => attacker.energyCards.length >= 2,
      // (Which 2 is asked once the damage is done.)
      pay: () => undefined,
    },
    damage: ({ attack, addon }) => attack.damage + (addon ? 100 : 0),
    after: (ctx) => {
      if (ctx.addon) discardOwn(2)(ctx);
    },
  },
  'Lucario ex|Aura Sphere': hits(50, 1, 'bench'),
};

export const effects: EffectModule = {
  attacks,

  choices: {
    // Trick Cape: "you may", so none may be picked.
    maybeEnergyToHand: {
      resolve: (state, choice, picks) => {
        if (picks.length > 0) CHOICE_HANDLERS.energyToHand.resolve(state, choice, picks);
      },
      bot: () => [0],
    },

    inflictChosen: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'mode') return;
        const condition = pick.label as StatusCondition;
        const foe = other(choice.player);
        if (inflictStatus(state, foe, condition, choice.player)) {
          log(state, `${state.players[foe].active?.card.name} is now ${condition}.`);
        }
      },
      // Paralyzed: no attack and no retreat.
      bot: () => [0],
    },

    switchOutAsleep: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        const before = state.players[choice.player].active;
        swapWithActive(state, choice.player, pick.slot);
        const active = state.players[choice.player].active;
        if (!active || active === before) return;
        if (inflictStatus(state, choice.player, 'Asleep', other(choice.player))) {
          log(state, `${active.card.name} is now Asleep.`);
        }
      },
      bot: (state, choice) => CHOICE_HANDLERS.bounceBack.bot!(state, choice),
    },
  },
};
