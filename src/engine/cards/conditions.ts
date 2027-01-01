import { type AttackContext, cantRetreatNextTurn, recoil } from '../effects';
import { attackEffectsPreventedReason } from '../passives';
import { flipCoinLogged, log } from '../helpers';
import { inflictStatus } from '../status';
import type { StatusCondition } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch F: attacks that give a Special Condition ("Your opponent's Active Pokémon is now Poisoned"), alone or with a
 * coin flip, a recoil, a "can't retreat" or a damage bonus for a condition.
 */

type Step = (ctx: AttackContext) => void;

/** "Your opponent's Active Pokémon is now <conditions>." An effect of the attack, so effect prevention applies. */
export const afflict =
  (...statuses: StatusCondition[]): Step =>
  ({ state, player, opponent }) => {
    for (const status of statuses) {
      if (inflictStatus(state, opponent, status, player)) {
        log(state, `${state.players[opponent].active?.card.name} is now ${status}.`);
      }
    }
  };

/**
 * "Your opponent's Active Pokémon is now Poisoned. During Pokémon Checkup, put N damage counters on that Pokémon instead
 * of 1." The amount is kept on the Pokémon (`poisonCounters`) while it is Poisoned.
 */
export const poisonWith =
  (counters: number): Step =>
  ({ state, player, opponent }) => {
    if (inflictStatus(state, opponent, 'Poisoned', player, counters)) {
      log(
        state,
        `${state.players[opponent].active?.card.name} is now Poisoned (${counters} damage counters at each Pokémon Checkup).`,
      );
    }
  };

/** "This Pokémon is now <condition>." */
export const afflictSelf =
  (status: StatusCondition): Step =>
  ({ state, player, attacker }) => {
    if (inflictStatus(state, player, status, player)) {
      log(state, `${attacker.card.name} is now ${status}.`);
    }
  };

/** "Flip a coin. If heads, <step>." */
export const onHeads =
  (step: Step): Step =>
  (ctx) => {
    if (flipCoinLogged(ctx.state) === 'heads') step(ctx);
  };

/** Do each step in order. */
export const all =
  (...steps: Step[]): Step =>
  (ctx) => {
    for (const step of steps) step(ctx);
  };

/** "If <condition>, <step>." */
const when =
  (test: (ctx: AttackContext) => boolean, step: Step): Step =>
  (ctx) => {
    if (test(ctx)) step(ctx);
  };

/** "If your opponent's Active Pokémon is <condition>, this attack does N more damage." */
const bonusIf =
  (test: (ctx: AttackContext) => boolean, amount: number) =>
  (ctx: AttackContext): number =>
    ctx.attack.damage + (test(ctx) ? amount : 0);

/** N's Joltik's "discard all Tools from the Defending Pokémon" happens before damage; the status waits for `after`. */
const discardedTools = new WeakMap<AttackContext, boolean>();

export const effects: EffectModule = {
  attacks: {
    // ---- "is now Asleep / Burned / Confused / Paralyzed / Poisoned" ----
    'Amaura|Icy Wind': { after: afflict('Asleep') },
    'Exeggcute|Hypnosis': { after: afflict('Asleep') },
    'Poliwrath|Hypnosis': { after: afflict('Asleep') },
    'Milotic ex|Hypno Splash': { after: afflict('Asleep') },
    'Brute Bonnet|Poison Spray': { after: afflict('Poisoned') },
    "Erika's Gloom|Poison Spray": { after: afflict('Poisoned') },
    "Team Rocket's Zubat|Poison Spray": { after: afflict('Poisoned') },
    'Foongus|Toxic Spore': { after: afflict('Poisoned') },
    'Skorupi|Poison Jab': { after: afflict('Poisoned') },
    'Spinarak|Poison Sting': { after: afflict('Poisoned') },
    'Venipede|Spit Poison': { after: afflict('Poisoned') },
    'Cofagrigus|Perplex': { after: afflict('Confused') },
    'Farigiraf|Eerie Wave': { after: afflict('Confused') },
    'Mr. Mime|Eerie Wave': { after: afflict('Confused') },
    'Reuniclus|Brain Shake': { after: afflict('Confused') },
    'Swablu|Disarming Voice': { after: afflict('Confused') },
    "Team Rocket's Golbat|Confuse Ray": { after: afflict('Confused') },
    "Team Rocket's Persian ex|Cruel Slash": { after: afflict('Confused') },
    'Umbreon ex|Moon Mirage': { after: afflict('Confused') },
    'Zubat|Supersonic': { after: afflict('Confused') },
    'Fuecoco|Heat Burn': { after: afflict('Burned') },
    'Hisuian Arcanine|Searing Flame': { after: afflict('Burned') },
    'Volcanion|Singe': { after: afflict('Burned') },
    'Vulpix|Singe': { after: afflict('Burned') },

    // ---- Poisoned, with more damage counters at each Pokémon Checkup ----
    'Crobat|Poison Fang': { after: poisonWith(2) },
    'Mega Dragalge ex|Pernicious Poison': { after: poisonWith(16) },

    // ---- two conditions ----
    'Crobat|Poison Sound Wave': { after: afflict('Confused', 'Poisoned') },
    'Dustox|Twilight Poison': { after: afflict('Asleep', 'Poisoned') },
    "Erika's Vileplume ex|Bloom Powder": { after: afflict('Asleep', 'Poisoned') },
    'Mega Delphox ex|Eerie Glow': { after: afflict('Burned', 'Confused') },
    "Team Rocket's Houndoom|Cruel Coal": { after: afflict('Burned', 'Confused') },

    // ---- "Flip a coin. If heads, ... is now Paralyzed / Burned" ----
    'Dedenne|Thunder Shock': { after: onHeads(afflict('Paralyzed')) },
    "Erika's Tangela|Bind": { after: onHeads(afflict('Paralyzed')) },
    'Frogadier|Numbing Water': { after: onHeads(afflict('Paralyzed')) },
    'Jynx|Psy Bolt': { after: onHeads(afflict('Paralyzed')) },
    'Onix|Bind': { after: onHeads(afflict('Paralyzed')) },
    'Servine|Wrap': { after: onHeads(afflict('Paralyzed')) },
    "Team Rocket's Ekans|Drag Down": { after: onHeads(afflict('Paralyzed')) },
    "Team Rocket's Flaaffy|Thunder Shock": { after: onHeads(afflict('Paralyzed')) },
    'Zapdos|Thunder Wave': { after: onHeads(afflict('Paralyzed')) },
    'Magmar|Searing Flame': { after: onHeads(afflict('Burned')) },
    'Magmortar|Searing Flame': { after: onHeads(afflict('Burned')) },

    // ---- on this Pokémon ----
    'Conkeldurr|Tantrum': { after: afflictSelf('Confused') },
    'Wailord ex|Falling Down': { after: afflictSelf('Asleep') },

    // ---- a condition and "can't retreat" ----
    'Pecharunt|Poison Chain': { after: all(afflict('Poisoned'), cantRetreatNextTurn) },
    'Whirlipede|Poison Ring': { after: all(afflict('Poisoned'), cantRetreatNextTurn) },
    'Scovillain ex|Chili Snapper Bind': { after: all(afflict('Burned'), cantRetreatNextTurn) },
    "Team Rocket's Muk|Gooped Up": { after: all(afflict('Confused'), cantRetreatNextTurn) },

    // ---- a condition for a type, or a bonus for a condition ----
    'Black Kyurem ex|Ice Age': {
      after: when(({ defender }) => defender.card.type === 'Dragon', afflict('Paralyzed')),
    },
    'Mega Camerupt ex|Roasting Heat': {
      damage: bonusIf(({ defender }) => defender.status.includes('Burned'), 160),
    },
    'Scolipede|Venoshock': {
      damage: bonusIf(({ defender }) => defender.status.includes('Poisoned'), 90),
    },
    'Okidogi ex|Chain-Crazed': {
      damage: bonusIf(({ attacker }) => attacker.status.includes('Poisoned'), 130),
    },

    // ---- with damage to this Pokémon ----
    'Drapion|Hazardous Tail': { after: all(recoil(70), afflict('Paralyzed', 'Poisoned')) },
    // "You may have this Pokémon also do 60 damage to itself and make your opponent's Active Pokémon Paralyzed."
    'Pawmot|Voltaic Fist': {
      addon: {
        prompt:
          'Have this Pokémon also do 60 damage to itself and make the Defending Pokémon Paralyzed?',
        available: () => true,
        pay: () => undefined,
      },
      after: when(({ addon }) => addon === true, all(recoil(60), afflict('Paralyzed'))),
    },

    // ---- N's Joltik ----
    // "Before doing damage, discard all Pokémon Tools from your opponent's Active Pokémon. If you discarded a Pokémon
    // Tool in this way, your opponent's Active Pokémon is now Paralyzed."
    "N's Joltik|Zapping Short": {
      before: (ctx) => {
        const { state, player, opponent, attacker, defender } = ctx;
        if (
          defender.tools.length > 0 &&
          attackEffectsPreventedReason(state, player, opponent, defender, attacker) === null
        ) {
          state.players[opponent].discard.push(...defender.tools);
          log(
            state,
            `${defender.card.name}: ${defender.tools.length} Pokémon Tool(s) were discarded.`,
          );
          defender.tools = [];
          discardedTools.set(ctx, true);
        }
      },
      after: (ctx) => {
        if (discardedTools.get(ctx)) afflict('Paralyzed')(ctx);
      },
    },
  },
};
