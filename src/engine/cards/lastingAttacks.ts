import {
  type AttackContext,
  type AttackEffect,
  attackOptions,
  cantAttackNextTurn,
  cantRetreatNextTurn,
  CHOICE_HANDLERS,
  notAgainNextTurn,
  onDefenderNextTurn,
  startChoice,
} from '../effects';
import { flipCoinLogged, healDamage, inPlay, log, other } from '../helpers';
import {
  addEffect,
  damageTakenLastTurn,
  knockedOutByAttackLastTurn,
  UNTIL_IT_LEAVES,
  usedAttackLastTurn,
} from '../lasting';
import { attackEffectsPreventedReason } from '../passives';
import { CARD_DB } from '../../cards/data';
import type { DamageSource, PokemonInPlay } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch O, part 1: attacks whose effect lasts into the next turn, built from the pieces that already exist
 * (`addEffect`, `onDefenderNextTurn`). Tables of keys sharing one effect, then the odd ones.
 */

/** Give every key in the table the same attack effect. */
const table = (keys: string[], effect: AttackEffect): Record<string, AttackEffect> =>
  Object.fromEntries(keys.map((key) => [key, effect]));

/** "During your opponent's next turn, this Pokémon takes `amount` less damage from attacks." */
export const takesLess = (amount: number): AttackEffect => ({
  after: ({ state, attacker, attack }) =>
    addEffect(state, attacker, {
      kind: 'damageReduction',
      amount,
      source: attack.name,
      inTurns: 1,
    }),
});

/** "During your opponent's next turn, attacks used by the Defending Pokémon do `amount` less damage." */
export const weakenDefender = (amount: number): AttackEffect => ({
  after: (context) => onDefenderNextTurn(context, { kind: 'weakened', amount }),
});

/**
 * "During your opponent's next turn, if this Pokémon is damaged by an attack (even if it is Knocked Out), put N damage
 * counters on the Attacking Pokémon" (or, with 'damageDone', as many as the damage done is tens). The hook is
 * `retaliate` in effects.ts, run once the damage is done.
 */
const retaliates = (counters: number | 'damageDone'): AttackEffect => ({
  after: ({ state, attacker, attack }) =>
    addEffect(state, attacker, { kind: 'retaliate', counters, source: attack.name, inTurns: 1 }),
});

/** "During your opponent's next turn, prevent all damage done to this Pokémon by attacks from Basic Pokémon." */
export const preventFromBasic: AttackEffect = {
  after: ({ state, attacker, attack }) =>
    addEffect(state, attacker, {
      kind: 'preventDamageFrom',
      by: 'basic',
      source: attack.name,
      inTurns: 1,
    }),
};

/** "If heads, during your opponent's next turn, prevent all damage from and effects of attacks done to this Pokémon." */
export const preventOnHeads: AttackEffect = {
  after: ({ state, attacker, attack }) => {
    if (flipCoinLogged(state) === 'heads') {
      addEffect(state, attacker, { kind: 'preventAll', source: attack.name, inTurns: 1 });
    }
  },
};

/** "During your opponent's next turn, prevent all damage done to this Pokémon by attacks from `from` Pokémon." */
const preventFrom = (from: DamageSource): AttackEffect => ({
  after: ({ state, attacker, attack }) =>
    addEffect(state, attacker, {
      kind: 'preventDamageFrom',
      by: from,
      source: attack.name,
      inTurns: 1,
    }),
});

/** "During your opponent's next turn, prevent all damage done to this Pokémon by attacks." (damage only) */
const preventDamageNextTurn = ({ state, attacker, attack }: AttackContext): void =>
  addEffect(state, attacker, { kind: 'preventDamage', source: attack.name, inTurns: 1 });

/** "If any of your [`prefix`] Pokémon were Knocked Out by damage from an attack during your opponent's last turn, this attack does `more` more damage." */
const revenge = (more: number, prefix = ''): AttackEffect => ({
  damage: ({ state, player, attack }) =>
    attack.damage + (knockedOutByAttackLastTurn(state, player, prefix) ? more : 0),
});

/** "During your next turn, this Pokémon's [`only`] attack(s) do `amount` more damage (before Weakness and Resistance)." */
const boostNextTurn = (amount: number, only?: string): AttackEffect => ({
  after: ({ state, attacker, attack }) =>
    addEffect(state, attacker, {
      kind: 'attackBoost',
      amount,
      ...(only ? { attack: only } : {}),
      source: attack.name,
      inTurns: 2,
    }),
});

/**
 * "Choose 1 of your opponent's Active Pokémon's attacks. During your opponent's next turn, that Pokémon can't use that
 * attack." The attacking player picks (handler `lockAttack`); the bot takes the one with the most printed damage.
 */
export const lockAnAttack: AttackEffect = {
  after: ({ state, player, defender, attack }) =>
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose 1 of ${defender.card.name}'s attacks. It can't use it during your opponent's next turn.`,
      options: attackOptions([defender.card.id]),
      min: 1,
      max: 1,
      handler: 'lockAttack',
      data: { target: defender.instanceId },
    }),
};

/** Trumbeak's flip is made with the damage; `after` reads what it was. */
const flyFlip = new WeakMap<PokemonInPlay, 'heads' | 'tails'>();

/**
 * "Flip a coin. If tails, this attack does nothing. If heads, during your opponent's next turn, prevent all damage from
 * and effects of attacks done to this Pokémon."
 */
export const fly: AttackEffect = {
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
};

export const effects: EffectModule = {
  choices: {
    lockAttack: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'attack') return;
        const owner = other(choice.player);
        const target = inPlay(state, owner).find(
          (pokemon) => pokemon.instanceId === choice.data?.target,
        );
        const attacker = state.players[choice.player].active;
        if (!target) return;
        const name = CARD_DB[pick.cardId].attacks![pick.attackIndex].name;
        if (attackEffectsPreventedReason(state, choice.player, owner, target, attacker) !== null) {
          log(state, `${choice.source}: its effect on ${target.card.name} was prevented.`);
          return;
        }
        log(state, `${choice.player} chose ${name}: ${target.card.name} can't use it next turn.`);
        addEffect(state, target, {
          kind: 'cantUseAttack',
          attack: name,
          source: choice.source,
          inTurns: 1,
        });
      },
      // The attack that does the most printed damage.
      bot: (state, choice) => CHOICE_HANDLERS.copyAttack.bot?.(state, choice) ?? [0],
    },
  },
  attacks: {
    // ---- S: retaliation (Batch P2) ----
    'Bouffalant|Ready to Ram': retaliates(6),
    'Iron Boulder ex|Repulsor Axe': retaliates(8),
    'Mega Slowbro ex|Shellnado Spin': retaliates(12),
    'Zamazenta|Strong Bash': retaliates('damageDone'),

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

    'Trumbeak|Fly': fly,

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

    // ---- Batch O, part 2: effects that need their own mechanisms ----

    // G: "During your opponent's next turn, the Defending Pokémon can't use attacks."
    ...table(
      [
        'Aurorus|Freezing Chill',
        'Cubchoo|Snotted Up',
        'Masquerain|Frightening Pattern',
        "N's Vanillish|Sheer Cold",
      ],
      { after: (context) => onDefenderNextTurn(context, { kind: 'cantAttack' }) },
    ),

    // G: "Choose 1 of your opponent's Active Pokémon's attacks. During your opponent's next turn, that Pokémon can't use that attack."
    ...table(['Klefki|Memory Lock', "Team Rocket's Murkrow|Torment"], lockAnAttack),

    // G: "... if the Defending Pokémon tries to use an attack, your opponent flips a coin. If tails, that attack doesn't happen."
    'Sandygast|Sand Attack': {
      after: (context) => onDefenderNextTurn(context, { kind: 'attackCoinGate' }),
    },

    // H: "During your next turn, the Defending Pokémon takes 50 more damage from attacks (after Weakness and Resistance)."
    'Vibrava|Screech': {
      after: (context) =>
        onDefenderNextTurn(context, { kind: 'extraDamageTaken', amount: 50, inTurns: 2 }),
    },

    // H: "During your opponent's next turn, the Defending Pokémon can't retreat. During your next turn, the Defending
    // Pokémon takes 100 more damage from attacks (after Weakness and Resistance)."
    'Stunfisk|Pouncing Trap': {
      after: (context) => {
        onDefenderNextTurn(context, { kind: 'cantRetreat' });
        onDefenderNextTurn(context, { kind: 'extraDamageTaken', amount: 100, inTurns: 2 });
      },
    },

    // M: "During your opponent's next turn, this Pokémon has no Weakness."
    'Archaludon ex|Metal Defender': {
      after: ({ state, attacker, attack }) =>
        addEffect(state, attacker, { kind: 'noWeakness', source: attack.name, inTurns: 1 }),
    },

    // E2: "During your opponent's next turn, prevent all damage done to this Pokémon by attacks from ..."
    'Manectric|Flashing Barrier': preventFrom('evolution'),
    'Terapagos ex|Crown Opal': preventFrom('basicNonColorless'),
    'Deoxys|Psy Protection': preventFrom('ability'),

    // E2: "... prevent all damage done to each of your Future Pokémon by attacks from Pokémon ex. If this Pokémon is no
    // longer your Active Pokémon, this effect ends."
    'Miraidon|C.O.D.E.: Protect': {
      after: ({ state, attacker, attack }) =>
        addEffect(state, attacker, {
          kind: 'preventDamageFrom',
          by: 'ex',
          futureOnly: true,
          whileActive: true,
          source: attack.name,
          inTurns: 1,
        }),
    },

    // F: "Flip a coin. If heads, during your opponent's next turn, prevent all damage done to this Pokémon by attacks."
    'Shelmet|Shell Smack': {
      after: (context) => {
        if (flipCoinLogged(context.state) === 'heads') preventDamageNextTurn(context);
      },
    },

    // F: "During your opponent's next turn, prevent all damage from attacks done to this Pokémon. If 1 of your Pokémon used
    // Chaos Crawler during your last turn, this attack can't be used."
    'Giratina|Chaos Crawler': {
      unavailable: (state, player) =>
        usedAttackLastTurn(state, player, 'Chaos Crawler')
          ? 'Chaos Crawler was used during your last turn'
          : null,
      after: preventDamageNextTurn,
    },

    // D: "During your opponent's next turn, attacks used by the Defending Pokémon cost [C] more, and its Retreat Cost is [C] more."
    'Rillaboom|Drum Beating': {
      after: (context) => {
        onDefenderNextTurn(context, { kind: 'attackCostUp', amount: 1 });
        onDefenderNextTurn(context, { kind: 'retreatCostUp', amount: 1 });
      },
    },

    // B2: "This Pokémon can't use Blaze Blitz again until it leaves the Active Spot." (Leaving the Active Spot clears it.)
    'Gouging Fire ex|Blaze Blitz': {
      after: ({ state, attacker, attack }) =>
        addEffect(state, attacker, {
          kind: 'cantUseAttack',
          attack: attack.name,
          source: attack.name,
          inTurns: 1,
          lastsTurns: UNTIL_IT_LEAVES,
        }),
    },

    // J: "During your next turn, ... attack ... does N more damage (before applying Weakness and Resistance)."
    'Meloetta ex|Echoed Voice': boostNextTurn(80, 'Echoed Voice'),
    'Pecharunt|Mochi Rush': boostNextTurn(50, 'Mochi Rush'),
    // "... attacks used by this Pokémon do 150 more damage to your opponent's Active Pokémon ..."
    'Rampardos ex|Rowdy Hammer': boostNextTurn(150),

    // J: "If any of your [Ethan's / Hop's] Pokémon were Knocked Out by damage from an attack during your opponent's last turn, this attack does N more damage."
    "Ethan's Pinsir|Rallying Horn": revenge(100, "Ethan's "),
    "Hop's Trevenant|Horrifying Revenge": revenge(100, "Hop's "),
    'Iron Leaves|Avenging Edge': revenge(60),
    'Koraidon ex|Orichalcum Fang': revenge(120),
    'Terrakion|Retaliate': revenge(80),

    // J: "If this Pokémon was damaged by an attack during your opponent's last turn, this attack does that much more damage."
    'Mega Heracross ex|Juggernaut Horn': {
      damage: ({ state, attacker, attack }) => attack.damage + damageTakenLastTurn(state, attacker),
    },
  },
};
