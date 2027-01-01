import { pokemonOptions } from '../choice';
import { type AttackContext, recoil, startChoice, switchOutDefender } from '../effects';
import { healDamage, inPlay, log } from '../helpers';
import type { EffectModule } from './registry';

/**
 * Batch I: attacks that hurt or heal the attacker's own side, or switch out the Defending Pokémon
 * ("This Pokémon also does 30 damage to itself", "Heal 30 damage from this Pokémon", "Push Down").
 */

/** "Heal `amount` damage from this Pokémon." */
export const healSelf =
  (amount: number) =>
  ({ state, player, attacker, attack }: AttackContext): void => {
    const healed = healDamage(state, attacker, amount);
    log(state, `${player} healed ${healed} damage from ${attacker.card.name} (${attack.name}).`);
  };

/** "Heal `amount` damage from each of your Pokémon." */
const healAll =
  (amount: number) =>
  ({ state, player, attack }: AttackContext): void => {
    for (const pokemon of inPlay(state, player)) {
      const healed = healDamage(state, pokemon, amount);
      if (healed > 0)
        log(state, `${player} healed ${healed} damage from ${pokemon.card.name} (${attack.name}).`);
    }
  };

/** "Heal `amount` damage from 1 of your Pokémon." (a choice among the damaged ones) */
export const healOne =
  (amount: number) =>
  ({ state, player, attack }: AttackContext): void => {
    const options = pokemonOptions(state, player, (pokemon) => pokemon.damageCounters > 0);
    if (options.length === 0) return;
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose 1 of your Pokémon to heal ${amount} damage from.`,
      options,
      min: 1,
      max: 1,
      handler: 'healChosen',
      data: { amount },
    });
  };

const SELF_DAMAGE: [string, number][] = [
  ['Aron|Double-Edge', 10],
  ['Azumarill|Double-Edge', 50],
  ['Bagon|Reckless Charge', 10],
  ['Black Kyurem ex|Black Frost', 30],
  ['Carvanha|Reckless Charge', 10],
  ['Eevee|Reckless Charge', 10],
  ['Electrike|Thunder Jolt', 10],
  ["Erika's Oddish|Reckless Charge", 10],
  ['Fomantis|Reckless Charge', 10],
  ['Hisuian Growlithe|Take Down', 10],
  ["Hop's Snorlax|Dynamic Press", 80],
  ['Kingambit|Double-Edged Slash', 50],
  ['Lairon|Steel Tackle', 20],
  ['Mega Emboar ex|Crimson Blast', 60],
  ["Mega Golurk ex|Goliath's Punch", 30],
  ['Minccino|Take Down', 10],
  ['Noivern ex|Sonic Blast', 30],
  ['Pupitar|Take Down', 20],
  ['Rattata|Take Down', 10],
  ['Rellor|Slight Intrusion', 10],
  ['Reshiram|Burning Flare', 60],
  ['Rillaboom|Wood Hammer', 50],
  ['Sizzlipede|Heat Dive', 10],
  ["Team Rocket's Tarountula|Take Down", 10],
  ['Totodile|Slight Intrusion', 10],
  ['Wiglett|Aqua Bomb', 20],
  ['Zorua|Take Down', 10],
];

const HEAL_SELF: [string, number][] = [
  ['Alolan Exeggutor|Mega Drain', 50],
  ['Aromatisse|Draining Kiss', 30],
  ['Beheeyem|Calm Mind', 40],
  ['Espathra|Spiral Drain', 30],
  ["Lillie's Cutiefly|Hold Still", 10],
  ['Lombre|Mega Drain', 30],
  ['Mega Venusaur ex|Jungle Dump', 30],
  ['Togetic|Draining Kiss', 30],
  ['Tynamo|Hold Still', 10],
  ['Walking Wake|Aurora Gain', 20],
  ['Zarude|Leaf Drain', 20],
];

export const effects: EffectModule = {
  attacks: {
    ...Object.fromEntries(SELF_DAMAGE.map(([key, amount]) => [key, { after: recoil(amount) }])),
    ...Object.fromEntries(HEAL_SELF.map(([key, amount]) => [key, { after: healSelf(amount) }])),
    'Sinistcha ex|Matcha Splash': { after: healAll(30) },
    'Dolliv|Nutrients': { after: healOne(40) },
    'Spritzee|Sweet Scent': { after: healOne(30) },
    // "Switch out your opponent's Active Pokémon to the Bench. (Your opponent chooses the new Active Pokémon.)"
    'Cranidos|Push Down': { after: switchOutDefender },
    'Hippopotas|Push Down': { after: switchOutDefender },
    'Yanma|Whirlwind': { after: switchOutDefender },
  },
};
