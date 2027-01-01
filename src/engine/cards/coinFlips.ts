import { optionPokemon, pokemonOptions } from '../choice';
import {
  type AttackContext,
  attackOptions,
  copyAttackChoice,
  recoil,
  startChoice,
} from '../effects';
import { remainingHp } from '../damage';
import { flipCoinLogged, inPlay, log } from '../helpers';
import { effectiveHp, attackEffectsPreventedReason } from '../passives';
import type { GameState, PlayerId, PokemonInPlay } from '../types';
import type { EffectModule } from './registry';

/** Batch G: attacks that flip coins ("Flip 2 coins. This attack does 40 damage for each heads", "If tails, nothing"). */

/** Flip `coins` coins and count the heads. */
export function flipHeads(state: GameState, coins: number): number {
  let heads = 0;
  for (let i = 0; i < coins; i++) if (flipCoinLogged(state) === 'heads') heads += 1;
  return heads;
}

/** "Flip N coins. This attack does `per` damage for each heads." (printed `10×`) */
export const perHeads =
  (coins: number, per: number) =>
  ({ state }: AttackContext): number =>
    per * flipHeads(state, coins);

/** "Flip N coins. This attack does `per` more damage for each heads." (printed `30+`) */
const morePerHeads =
  (coins: number, per: number) =>
  ({ state, attack }: AttackContext): number =>
    attack.damage + per * flipHeads(state, coins);

/** "Flip a coin. If heads, this attack does `amount` more damage." */
export const headsMore =
  (amount: number) =>
  ({ state, attack }: AttackContext): number =>
    attack.damage + (flipCoinLogged(state) === 'heads' ? amount : 0);

/** "Flip a coin. If tails, this attack does nothing." */
export const tailsNothing = ({ state, attack }: AttackContext): number =>
  flipCoinLogged(state) === 'heads' ? attack.damage : 0;

/** Knock Out a Pokémon by an effect (not damage: no Lillie's Pearl, Amulet of Hope and the like). */
function knockOut(state: GameState, pokemon: PokemonInPlay): void {
  pokemon.damageCounters = Math.max(
    pokemon.damageCounters,
    Math.ceil(effectiveHp(state, pokemon) / 10),
  );
  pokemon.knockedOutByEffect = true;
  log(state, `${pokemon.card.name} was Knocked Out by the attack's effect.`);
}

/** Knock Out `pokemon` with this attack's effect unless something prevents the effect. */
export function knockOutByAttack(ctx: AttackContext, pokemon: PokemonInPlay): void {
  const { state, player, opponent, attacker, attack } = ctx;
  knockOutByEffect(state, player, opponent, attacker, attack.name, pokemon);
}

/** The same for an effect that was asked about first (a choice): `source` is the attack, `attacker` its user. */
export function knockOutByEffect(
  state: GameState,
  player: PlayerId,
  opponent: PlayerId,
  attacker: PokemonInPlay | null,
  source: string,
  pokemon: PokemonInPlay,
): void {
  if (attackEffectsPreventedReason(state, player, opponent, pokemon, attacker) !== null) {
    log(state, `${source}: its effect on ${pokemon.card.name} was prevented.`);
    return;
  }
  knockOut(state, pokemon);
}

const isBasic = (pokemon: PokemonInPlay): boolean =>
  (pokemon.card.subtypes ?? []).includes('Basic');

/** Benched Basic Pokémon of `player`, as options. */
const benchedBasics = (state: GameState, player: PlayerId) =>
  pokemonOptions(state, player, (pokemon, slot) => slot !== 'active' && isBasic(pokemon));

export const effects: EffectModule = {
  attacks: {
    // ---- "Flip N coins. This attack does X damage for each heads." ----
    'Combusken|Double Kick': { damage: perHeads(2, 40) },
    'Cottonee|Triple Spin': { damage: perHeads(3, 10) },
    'Duosion|Double Trick': { damage: perHeads(2, 30) },
    'Hakamo-o|Double Smash': { damage: perHeads(2, 70) },
    'Hoothoot|Triple Stab': { damage: perHeads(3, 10) },
    'Palafin|Double Hit': { damage: perHeads(2, 90) },
    'Pikipek|Double Stab': { damage: perHeads(2, 10) },
    'Shinx|Double Scratch': { damage: perHeads(2, 10) },
    'Spoink|Triple Spin': { damage: perHeads(3, 10) },
    "Team Rocket's Kangaskhan ex|Comet Punch": { damage: perHeads(4, 30) },
    "Team Rocket's Meowth|Fury Swipes": { damage: perHeads(3, 20) },
    'Zorua|Double Scratch': { damage: perHeads(2, 20) },
    // "Flip 2 coins. This attack does 30 more damage for each heads."
    'Archen|Acrobatics': { damage: morePerHeads(2, 30) },

    // ---- "Flip a coin. If heads, this attack does N more damage." ----
    'Chimchar|Firebreathing': { damage: headsMore(20) },
    'Comfey|Play Rough': { damage: headsMore(20) },
    'Crocalor|Heat Breath': { damage: headsMore(50) },
    "Iono's Wattrel|Quick Attack": { damage: headsMore(20) },
    'Riolu|Quick Attack': { damage: headsMore(20) },
    'Scorbunny|Quick Attack': { damage: headsMore(10) },
    'Sprigatito|Play Rough': { damage: headsMore(20) },
    'Tandemaus|Play Rough': { damage: headsMore(10) },
    'Yamask|Focused Wish': { damage: headsMore(20) },

    // ---- "Flip a coin. If tails, this attack does nothing." ----
    'Alolan Diglett|Surprise Attack': { damage: tailsNothing },
    'Fletchling|Surprise Attack': { damage: tailsNothing },
    'Gastly|Surprise Attack': { damage: tailsNothing },
    'Mankey|Wild Kick': { damage: tailsNothing },
    'Solosis|Surprise Attack': { damage: tailsNothing },
    'Timburr|Best Punch': { damage: tailsNothing },
    'Weedle|Surprise Attack': { damage: tailsNothing },

    // ---- the rest ----
    // "Flip a coin. If heads, choose 1 of your opponent's Active Pokémon's attacks and use it as this attack."
    "Ethan's Sudowoodo|Try to Imitate": {
      after: ({ state, player, defender, attack }) => {
        if (flipCoinLogged(state) !== 'heads') return;
        copyAttackChoice(state, player, attack.name, attackOptions([defender.card.id]));
      },
    },

    // "This Pokémon does 100 damage to itself. Flip a coin. If heads, your opponent's Active Pokémon is Knocked Out."
    "Iono's Electrode|Thump-Thump Boom": {
      after: (ctx) => {
        recoil(100)(ctx);
        if (flipCoinLogged(ctx.state) === 'heads') knockOutByAttack(ctx, ctx.defender);
      },
    },

    // "Flip a coin. If heads, Knock Out your opponent's Active Basic Pokémon. If tails, Knock Out 1 of your
    // opponent's Benched Basic Pokémon."
    'Alolan Exeggutor ex|Swinging Sphene': {
      after: (ctx) => {
        const { state, player, opponent, defender, attack } = ctx;
        if (flipCoinLogged(state) === 'heads') {
          if (isBasic(defender)) knockOutByAttack(ctx, defender);
          else log(state, `${attack.name}: ${defender.card.name} is not a Basic Pokémon.`);
          return;
        }
        startChoice(state, {
          player,
          source: attack.name,
          prompt: "Choose 1 of your opponent's Benched Basic Pokémon to Knock Out.",
          options: benchedBasics(state, opponent),
          min: 1,
          max: 1,
          handler: 'spheneKnockOut',
        });
      },
    },

    // ---- W: Knock Out by the attack's effect (prizes as normal, effect prevention applies) ----
    // "Knock Out 1 of your opponent's Pokémon that has exactly 6 damage counters on it."
    'Glaceon ex|Euclase': {
      after: ({ state, player, opponent, attack }) =>
        startChoice(state, {
          player,
          source: attack.name,
          prompt:
            "Choose 1 of your opponent's Pokémon that has exactly 6 damage counters to Knock Out.",
          options: pokemonOptions(state, opponent, (pokemon) => pokemon.damageCounters === 6),
          min: 1,
          max: 1,
          handler: 'spheneKnockOut',
        }),
    },
    // "If your opponent's Active Pokémon has exactly 6 damage counters on it, that Pokémon is Knocked Out."
    'Mega Absol ex|Terminal Period': {
      after: (ctx) => {
        if (ctx.defender.damageCounters === 6) knockOutByAttack(ctx, ctx.defender);
      },
    },
    // "Knock Out each of your opponent's Pokémon that has 50 HP or less remaining."
    'Yveltal ex|Soul Destroyer': {
      after: (ctx) => {
        for (const pokemon of inPlay(ctx.state, ctx.opponent)) {
          if (remainingHp(pokemon, ctx.state) <= 50) knockOutByAttack(ctx, pokemon);
        }
      },
    },
  },

  choices: {
    spheneKnockOut: {
      resolve: (state, choice, [pick]) => {
        const pokemon = optionPokemon(state, pick);
        const attacker = state.players[choice.player].active;
        const opponent = choice.player === 'player' ? 'bot' : 'player';
        if (!pokemon || !attacker) return;
        if (
          attackEffectsPreventedReason(state, choice.player, opponent, pokemon, attacker) !== null
        ) {
          log(state, `${choice.source}: its effect on ${pokemon.card.name} was prevented.`);
          return;
        }
        knockOut(state, pokemon);
      },
      // The one worth the most Prize cards.
      bot: (state, choice) => {
        const prizes = choice.options.map((o) => optionPokemon(state, o)?.card.prizeValue ?? 1);
        return [prizes.indexOf(Math.max(...prizes))];
      },
    },
  },
};
