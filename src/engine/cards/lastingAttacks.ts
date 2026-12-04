import {
  type AttackContext,
  type AttackEffect,
  cantAttackNextTurn,
  cantRetreatNextTurn,
  notAgainNextTurn,
  onDefenderNextTurn,
} from '../effects';
import { flipCoinLogged, healDamage, log } from '../helpers';
import { addEffect } from '../lasting';
import type { PokemonInPlay } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch O, part 1: attacks whose effect lasts into the next turn, built from the pieces that already exist
 * (`addEffect`, `onDefenderNextTurn`). Tables of keys sharing one effect, then the odd ones.
 */

/** Give every key in the table the same attack effect. */
const table = (keys: string[], effect: AttackEffect): Record<string, AttackEffect> =>
  Object.fromEntries(keys.map((key) => [key, effect]));

/** "During your opponent's next turn, this Pokémon takes `amount` less damage from attacks." */
const takesLess = (amount: number): AttackEffect => ({
  after: ({ state, attacker, attack }) =>
    addEffect(state, attacker, {
      kind: 'damageReduction',
      amount,
      source: attack.name,
      inTurns: 1,
    }),
});

/** "During your opponent's next turn, attacks used by the Defending Pokémon do `amount` less damage." */
const weakenDefender = (amount: number): AttackEffect => ({
  after: (context) => onDefenderNextTurn(context, { kind: 'weakened', amount }),
});

/** "During your opponent's next turn, prevent all damage done to this Pokémon by attacks from Basic Pokémon." */
const preventFromBasic: AttackEffect = {
  after: ({ state, attacker, attack }) =>
    addEffect(state, attacker, { kind: 'preventDamageFromBasic', source: attack.name, inTurns: 1 }),
};

/** "If heads, during your opponent's next turn, prevent all damage from and effects of attacks done to this Pokémon." */
const preventOnHeads: AttackEffect = {
  after: ({ state, attacker, attack }) => {
    if (flipCoinLogged(state) === 'heads') {
      addEffect(state, attacker, { kind: 'preventAll', source: attack.name, inTurns: 1 });
    }
  },
};

/** Trumbeak's flip is made with the damage; `after` reads what it was. */
const flyFlip = new WeakMap<PokemonInPlay, 'heads' | 'tails'>();

export const effects: EffectModule = {
  attacks: {
    // "During your opponent's next turn, the Defending Pokémon can't retreat."
    ...table(
      [
        'Bulbasaur|Bind Down',
        'Carracosta|Big Bite',
        'Chesnaught|Impound',
        'Dhelmise|Bind Down',
        'Dusknoir|Shadow Bind',
        "Ethan's Sudowoodo|Impound",
        'Hydreigon ex|Dark Bite',
        'Lileep|Bind Down',
        'Maractus|Corner',
        'Mega Golisopod ex|Quadruple Hold',
        'Orthworm ex|Rock Tomb',
        'Palossand ex|Sand Tomb',
        'Pawniard|Corner',
        'Sneasel|Beset',
        'Spinarak|Gooey Thread',
        'Stunfisk ex|Big Bite',
        'Totodile|Big Bite',
        "Hop's Trevenant|Corner",
        'Yveltal|Clutch',
      ],
      { after: cantRetreatNextTurn },
    ),

    // "During your next turn, this Pokémon can't attack." (or "can't use attacks")
    ...table(
      [
        'Aegislash|Metal Slash',
        'Archaludon|Iron Blaster',
        'Blaziken ex|Smolder-sault',
        'Bloodmoon Ursaluna ex|Blood Moon',
        'Bouffalant|Boundless Power',
        'Ceruledge|Black Blaze Slash',
        'Chansey|Boundless Power',
        "Erika's Weepinbell|Leafy Cyclone",
        'Finizen|Aqua Slash',
        'Flareon ex|Carnelian',
        'Fraxure|Boundless Power',
        "Iono's Bellibolt ex|Thunderous Bolt",
        'Jolteon ex|Dravite',
        'Lombre|Aqua Slash',
        "Steven's Metang|Metal Slash",
        'Palafin ex|Giga Impact',
        'Vaporeon ex|Aquamarine',
      ],
      { after: cantAttackNextTurn },
    ),

    // "During your next turn, this Pokémon can't use <this attack>."
    ...table(
      [
        "Arven's Mabosstiff ex|Boss Headbutt",
        'Cinderace ex|Flare Strike',
        'Crabominable|Haymaker',
        'Feraligatr|Giant Wave',
        "Hop's Zacian ex|Brave Slash",
        'Koraidon ex|Impact Blow',
        'Miraidon ex|Cyber Drive',
        'Munkidori ex|Dirty Headbutt',
        'Scyther|Slashing Strike',
        'Yveltal ex|Dark Strike',
        'Zacian ex|Slashing Strike',
      ],
      { after: notAgainNextTurn },
    ),

    // "During your opponent's next turn, this Pokémon takes N less damage from attacks."
    ...table(['Clamperl|Shell Press', 'Drifloon|Expand'], takesLess(10)),
    ...table(['Jangmo-o|Hard Head', 'Shelgon|Guard Press'], takesLess(30)),
    ...table(
      ['Mega Abomasnow ex|Frost Barrier', 'Mega Zygarde ex|Gaia Wave', 'Varoom|Rigidify'],
      takesLess(30),
    ),
    ...table(
      [
        'Aggron|Guard Claw',
        'Lurantis ex|Leaf Guard',
        'Scizor ex|Steel Wing',
        "Team Rocket's Moltres ex|Flame Screen",
      ],
      takesLess(50),
    ),
    ...table(['Cosmoem|Stiffen'], takesLess(60)),

    // "During your opponent's next turn, attacks used by the Defending Pokémon do N less damage."
    ...table(['Nidoran♀|Growl', 'Pawmi|Growl'], weakenDefender(30)),
    ...table(['Marowak|Growl'], weakenDefender(40)),
    ...table(['Mega Pyroar ex|Ferocious Bellow'], weakenDefender(50)),
    ...table(['Sylveon ex|Magical Charm'], weakenDefender(100)),

    ...table(
      ['Archaludon|Coated Attack', 'Golbat|Covert Flight', 'Mega Manectric ex|Flash Ray'],
      preventFromBasic,
    ),

    ...table(
      [
        "Cynthia's Feebas|Undulate",
        "Hop's Phantump|Splashing Dodge",
        'Marill|Hide',
        'Petilil|Hide',
        'Spewpa|Hide',
      ],
      preventOnHeads,
    ),

    // "Flip a coin. If tails, this attack does nothing. If heads, during your opponent's next turn, prevent all
    // damage from and effects of attacks done to this Pokémon."
    'Trumbeak|Fly': {
      damage: ({ state, attacker, attack }) => {
        const flip = flipCoinLogged(state);
        flyFlip.set(attacker, flip);
        return flip === 'heads' ? attack.damage : 0;
      },
      after: ({ state, attacker, attack }) => {
        const flip = flyFlip.get(attacker);
        flyFlip.delete(attacker);
        if (flip === 'heads') {
          addEffect(state, attacker, { kind: 'preventAll', source: attack.name, inTurns: 1 });
        }
      },
    },

    // "Flip a coin. If tails, during your next turn, this Pokémon can't use attacks."
    'Raikou ex|Power Rush': {
      after: (context: AttackContext) => {
        if (flipCoinLogged(context.state) === 'tails') cantAttackNextTurn(context);
      },
    },

    // "Heal 60 damage from this Pokémon. During your next turn, this Pokémon can't retreat."
    'Slakoth|Take It Easy': {
      after: ({ state, player, attacker, attack }) => {
        const healed = healDamage(state, attacker, 60);
        if (healed > 0) log(state, `${player} healed ${healed} damage from ${attacker.card.name}.`);
        addEffect(state, attacker, { kind: 'cantRetreat', source: attack.name, inTurns: 2 });
      },
    },

    // "Flip a coin until you get tails. This attack does 30 more damage for each heads."
    'Tyrogue|Pow-Pow Punching': {
      damage: ({ state, attack }) => {
        let heads = 0;
        while (flipCoinLogged(state) === 'heads') heads += 1;
        return attack.damage + 30 * heads;
      },
    },
  },
};
