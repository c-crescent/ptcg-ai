import { CARD_DB } from '../../cards/data';
import { toolOptions } from '../choice';
import {
  type AttackContext,
  type AttackEffect,
  CHOICE_HANDLERS,
  attackOptions,
  copyAttackChoice,
  startChoice,
} from '../effects';
import { discardStadium, log } from '../helpers';
import { attackEffectsPreventedReason, isTera } from '../passives';
import type { PokemonInPlay } from '../types';
import type { EffectModule } from './registry';
import { hits } from './targets';

/** Batch Q: the attacks that fit no other group (ignoring effects, Stadiums, Tools, copying attacks). */

const table = (keys: string[], effect: AttackEffect): Record<string, AttackEffect> =>
  Object.fromEntries(keys.map((key) => [key, effect]));

/** "Discard a Stadium in play." Nothing happens without one. */
export function discardTheStadium({ state, attack }: AttackContext): void {
  if (state.stadium === null) return;
  log(state, `${attack.name}: ${CARD_DB[state.stadium]?.name ?? 'the Stadium'} was discarded.`);
  discardStadium(state);
}

/** "Before doing damage, discard all Pokémon Tools from your opponent's Active Pokémon." Effect prevention stops it. */
export function stripDefenderTools({
  state,
  player,
  opponent,
  attacker,
  defender,
}: AttackContext): void {
  if (defender.tools.length === 0) return;
  if (attackEffectsPreventedReason(state, player, opponent, defender, attacker) !== null) return;
  state.players[opponent].discard.push(...defender.tools);
  log(
    state,
    `${defender.card.name}: ${defender.tools.map((id) => CARD_DB[id].name).join(', ')} was discarded.`,
  );
  defender.tools = [];
}

/**
 * "Choose 1 of your opponent's Active Pokémon's attacks and use it as this attack." The copying attack itself (and an
 * attack of the same name, which would only ask again) is not offered. `only` limits the Defending Pokémon.
 */
export const copyDefenderAttack =
  (only: (defender: PokemonInPlay) => boolean = () => true) =>
  ({ state, player, defender, attack }: AttackContext): void => {
    if (!only(defender)) return;
    const options = attackOptions([defender.card.id]).filter(
      (option) =>
        option.kind === 'attack' &&
        CARD_DB[option.cardId].attacks![option.attackIndex].name !== attack.name,
    );
    copyAttackChoice(state, player, attack.name, options);
  };

export const effects: EffectModule = {
  attacks: {
    // "This attack's damage isn't affected by Weakness or Resistance, or by any effects on your opponent's Active Pokémon."
    ...table(
      ['Cornerstone Mask Ogerpon ex|Demolish', 'Jirachi ex|Swift', 'Mega Starmie ex|Nebula Beam'],
      { ignoreWeaknessAndResistance: true, ignoreDefenderEffects: true },
    ),

    // "This attack's damage isn't affected by any effects on your opponent's Active Pokémon."
    ...table(
      [
        'Crustle|Superb Scissors',
        'Keldeo ex|Sonic Edge',
        'Koraidon|Shred',
        'Manectric|Sonic Edge',
        'Mega Garchomp Z ex|Sonic Edge',
        'Tatsugiri ex|Surprise Pump',
        'Thundurus|Thunderous Edge',
        'Veluza|Sonic Edge',
      ],
      { ignoreDefenderEffects: true },
    ),

    // "This attack's damage isn't affected by Resistance."
    "Cynthia's Gible|Rock Hurl": { ignoreResistance: true },
    'Excadrill ex|Rock Tumble': { ignoreResistance: true },

    // "This attack does 50 damage to 2 of your opponent's Pokémon. ... isn't affected by Weakness or Resistance, or by
    // any effects on those Pokémon."
    'Iron Crown ex|Twin Shotels': hits(50, 2, 'any', { noWeakness: true, ignoreEffects: true }),

    // "Discard a Stadium in play."
    ...table(
      ['Hisuian Growlithe|Blazing Destruction', 'Landorus|Gaia Crush', 'Mow Rotom|Trimming Mower'],
      { after: discardTheStadium },
    ),

    // "Before doing damage, discard all Pokémon Tools from your opponent's Active Pokémon."
    ...table(["Arven's Skwovet|Gnaw Through", 'Raticate|Scrape Off'], {
      before: stripDefenderTools,
    }),

    // "Discard up to 2 Pokémon Tools from your opponent's Pokémon."
    'Minccino|Cleaning Up': {
      after: ({ state, player, opponent, attacker, attack }) => {
        const options = toolOptions(
          state,
          opponent,
          (_, pokemon) =>
            attackEffectsPreventedReason(state, player, opponent, pokemon, attacker) === null,
        );
        if (options.length === 0) return;
        startChoice(state, {
          player,
          source: attack.name,
          prompt: "Choose up to 2 Pokémon Tools attached to your opponent's Pokémon to discard.",
          options,
          min: 0,
          max: 2,
          handler: 'discardUpTo',
        });
      },
    },

    // "This Pokémon recovers from all Special Conditions."
    'Arboliva ex|Aroma Shot': {
      after: ({ state, player, attacker }) => {
        if (attacker.status.length === 0) return;
        attacker.status = [];
        delete attacker.poisonCounters;
        log(state, `${player}: ${attacker.card.name} recovered from all Special Conditions.`);
      },
    },

    // "Choose 1 of your opponent's Active Pokémon's attacks and use it as this attack."
    'Clefable|Metronome': { after: copyDefenderAttack() },
    'Zoroark|Foul Play': { after: copyDefenderAttack() },
    // The same, but only for an Active Tera Pokémon.
    "Team Rocket's Mimikyu|Gemstone Mimicry": {
      after: copyDefenderAttack((defender) => isTera(defender.card)),
    },
  },

  choices: {
    // Cleaning Up: "up to" 2 Tools. The bot discards every one offered (all are the opponent's).
    discardUpTo: {
      resolve: (state, choice, picks) =>
        CHOICE_HANDLERS.discardPicked.resolve(state, choice, picks),
      bot: (_state, choice) => choice.options.slice(0, choice.max).map((_, index) => index),
    },
  },
};
