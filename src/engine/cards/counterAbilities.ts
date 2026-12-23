import { CARD_DB } from '../../cards/data';
import { handOptions, optionPokemon, pokemonOptions } from '../choice';
import { abilityShield } from '../passives';
import type { AbilityImplementation, OnPlayAbilityImplementation } from '../abilities';
import {
  CHOICE_HANDLERS,
  type ChoiceHandler,
  placeDamageCounters,
  startChoice,
  swapWithActive,
  switchOwnChoice,
  gustable,
} from '../effects';
import { hasTag, healDamage, inPlay, isBasicEnergyOfType, log, other } from '../helpers';
import type { GameState, PlayerId, PokemonInPlay } from '../types';
import { knockOutSelf } from './energyAbilities';
import type { EffectModule } from './registry';

/**
 * Batch U: Abilities that place damage counters, heal and switch. The ones that act when a Pokémon is damaged, Knocked
 * Out, evolved or at Pokémon Checkup are rules (`effects.ts`, `koAbilities.ts`, `actions.ts`, `checkup.ts`), and
 * Life-Locked and Watchful Eye are in `passives.ts`.
 */

const damaged = (state: GameState, player: PlayerId) =>
  pokemonOptions(state, player, (pokemon) => pokemon.damageCounters > 0);

const NO_DAMAGE = 'None of your Pokémon are damaged';

/** "Place N damage counters on 1 of your opponent's Pokémon" (or on `picks` of them): a choice answered by `abilityCounters`. */
function counterChoice(
  state: GameState,
  player: PlayerId,
  source: string,
  counters: number,
  picks = 1,
): void {
  const options = pokemonOptions(state, other(player));
  const count = Math.min(picks, options.length);
  startChoice(state, {
    player,
    source,
    prompt: `Choose ${count === 1 ? '1' : count} of your opponent's Pokémon to put ${counters} damage counter${counters === 1 ? '' : 's'} on${count === 1 ? '' : ' each'}.`,
    options,
    min: count,
    max: count,
    handler: 'abilityCounters',
    // `damage` is for the bot's choice of target (it ranks them as it ranks an attack's).
    data: { counters, damage: counters * 10, noWeakness: 1 },
  });
}

const opponentHasPokemon = (state: GameState, player: PlayerId): string | null =>
  inPlay(state, other(player)).length > 0 ? null : 'Your opponent has no Pokémon in play';

/** "Once during your turn, you may put N damage counters on 1 of your opponent's Pokémon. This Pokémon is Knocked Out." */
const cursedBlast = (counters: number): AbilityImplementation => ({
  unavailable: (state, ctx) => opponentHasPokemon(state, ctx.player),
  use: (state, ctx) => {
    knockOutSelf(state, ctx.pokemon);
    log(state, `${ctx.pokemon.card.name} is Knocked Out.`);
    counterChoice(state, ctx.player, 'Cursed Blast', counters);
  },
});

/** "Heal N damage from 1 of your Pokémon". */
const healOne = (
  source: string,
  amount: number,
  condition?: (state: GameState, player: PlayerId, pokemon: PokemonInPlay) => string | null,
): AbilityImplementation => ({
  unavailable: (state, ctx) =>
    condition?.(state, ctx.player, ctx.pokemon) ??
    (damaged(state, ctx.player).length > 0 ? null : NO_DAMAGE),
  use: (state, ctx) =>
    startChoice(state, {
      player: ctx.player,
      source,
      prompt: `Choose 1 of your Pokémon to heal ${amount} damage from.`,
      options: damaged(state, ctx.player),
      min: 1,
      max: 1,
      handler: 'healChosen',
      data: { amount },
    }),
});

const isGrassMegaEx = (pokemon: PokemonInPlay): boolean =>
  hasTag(pokemon.card, 'Mega') && hasTag(pokemon.card, 'ex') && pokemon.card.type === 'Grass';

const benchedOptions = (state: GameState, player: PlayerId) =>
  pokemonOptions(state, player, (_, slot) => slot !== 'active');

export const effects: EffectModule = {
  abilities: {
    'Dusclops|Cursed Blast': cursedBlast(5),
    'Dusknoir|Cursed Blast': cursedBlast(13),

    // "Heal 30 damage from each of your Pokémon."
    "Erika's Vileplume ex|Lovely Fragrance": {
      unavailable: (state, ctx) => (damaged(state, ctx.player).length > 0 ? null : NO_DAMAGE),
      use: (state, ctx) => {
        let healed = 0;
        for (const pokemon of inPlay(state, ctx.player)) {
          if (healDamage(state, pokemon, 30) > 0) healed += 1;
        }
        log(state, `${ctx.player} used Lovely Fragrance and healed ${healed} of their Pokémon.`);
      },
    },
    'Nidorina|Share Happiness': healOne('Share Happiness', 30),
    // "if you have any [G] Mega Evolution Pokémon ex in play, ... Heal 60 damage from 1 of your Pokémon."
    'Ludicolo|Excited Heal': healOne('Excited Heal', 60, (state, player) =>
      inPlay(state, player).some(isGrassMegaEx)
        ? damaged(state, player).length > 0
          ? null
          : NO_DAMAGE
        : 'You have no [G] Mega Evolution Pokémon ex in play',
    ),

    // "if this Pokémon is in the Active Spot, you may discard a Basic [W] Energy card from your hand in order to use this
    // Ability. Place 6 damage counters on 1 of your opponent's Pokémon."
    'Mega Greninja ex|Mortal Shuriken': {
      unavailable: (state, ctx) => {
        if (ctx.target !== 'active') return 'Only while this Pokémon is in the Active Spot';
        if (!state.players[ctx.player].hand.some((id) => isBasicEnergyOfType(id, 'Water'))) {
          return 'Needs a Basic [W] Energy card in your hand';
        }
        return opponentHasPokemon(state, ctx.player);
      },
      use: (state, ctx) => {
        const side = state.players[ctx.player];
        const [id] = side.hand.splice(
          side.hand.findIndex((card) => isBasicEnergyOfType(card, 'Water')),
          1,
        );
        side.discard.push(id);
        log(state, `${ctx.player} discarded ${CARD_DB[id].name} from their hand.`);
        counterChoice(state, ctx.player, 'Mortal Shuriken', 6);
      },
    },

    // "Switch a card from your hand with the top card of your deck."
    'Gumshoos|Evidence Gathering': {
      unavailable: (state, ctx) => {
        const side = state.players[ctx.player];
        if (side.hand.length === 0) return 'Your hand is empty';
        return side.deck.length > 0 ? null : 'Your deck is empty';
      },
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Evidence Gathering',
          prompt: 'Choose a card from your hand to switch with the top card of your deck.',
          options: handOptions(state, ctx.player),
          min: 1,
          max: 1,
          handler: 'evidenceGathering',
        }),
    },

    // "Switch your Active Pokémon with 1 of your Benched Pokémon."
    'Mega Dragonite ex|Sky Transport': {
      unavailable: (state, ctx) =>
        state.players[ctx.player].bench.length > 0 ? null : 'You have no Benched Pokémon',
      use: (state, ctx) => switchOwnChoice(state, ctx.player, 'Sky Transport'),
    },
    // "Switch your Active Pokémon with 1 of your Benched Pokémon. If you do, switch out your opponent's Active Pokémon to the
    // Bench. (Your opponent chooses the new Active Pokémon.)"
    'Samurott|Torrential Whirlpool': {
      unavailable: (state, ctx) =>
        state.players[ctx.player].bench.length > 0 ? null : 'You have no Benched Pokémon',
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Torrential Whirlpool',
          prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.',
          options: benchedOptions(state, ctx.player),
          min: 1,
          max: 1,
          handler: 'whirlpoolSwitch',
        }),
    },
  },

  onPlayAbilities: {
    // "... to evolve 1 of your Pokémon during your turn, you may switch in 1 of your opponent's Benched Pokémon to the Active
    // Spot."
    "Hop's Dubwool|Defiant Horn": {
      trigger: 'evolve',
      unavailable: (state, player) =>
        gustable(state, player).length > 0
          ? null
          : 'Your opponent has no Benched Pokémon this can switch in',
      use: (state, player) =>
        startChoice(state, {
          player,
          source: 'Defiant Horn',
          prompt: "Choose 1 of your opponent's Benched Pokémon to switch into the Active Spot.",
          options: gustable(state, player),
          min: 1,
          max: 1,
          handler: 'bossOrders',
        }),
    },
    // "... you may choose 2 of your opponent's Pokémon and put 2 damage counters on each of them."
    "Team Rocket's Crobat ex|Biting Spree": {
      trigger: 'evolve',
      unavailable: opponentHasPokemon,
      use: (state, player) => counterChoice(state, player, 'Biting Spree', 2, 2),
    },
    // "... you may put 2 damage counters on 1 of your opponent's Pokémon."
    "Team Rocket's Golbat|Sneaky Bite": {
      trigger: 'evolve',
      unavailable: opponentHasPokemon,
      use: (state, player) => counterChoice(state, player, 'Sneaky Bite', 2),
    },
    // "... you may heal all damage from your Active [G] Pokémon. If you healed any damage in this way, discard all Energy
    // from that Pokémon."
    'Whimsicott|Wafting Heal': {
      trigger: 'evolve',
      unavailable: (state, player) => {
        const active = state.players[player].active;
        return active && active.card.type === 'Grass' && active.damageCounters > 0
          ? null
          : 'Your Active Pokémon is not a damaged [G] Pokémon';
      },
      use: (state, player) => {
        const side = state.players[player];
        const active = side.active;
        if (!active || active.card.type !== 'Grass') return;
        const healed = healDamage(state, active, active.damageCounters * 10);
        if (healed === 0) return;
        side.discard.push(...active.energyCards);
        log(
          state,
          `${player} healed ${healed} damage from ${active.card.name} and discarded its Energy.`,
        );
        active.energyCards = [];
      },
    } satisfies OnPlayAbilityImplementation,
  },

  choices: {
    // Damage counters from an Ability on the Pokémon picked (no attacker, so only what stops an Ability's effects applies).
    abilityCounters: {
      resolve: (state, choice, picks) => {
        const counters = Number(choice.data?.counters ?? 0);
        for (const pick of picks) {
          const target = optionPokemon(state, pick);
          if (!target || pick.kind !== 'pokemon') continue;
          placeDamageCounters(
            state,
            choice.player,
            pick.owner,
            pick.slot,
            target,
            counters,
            null,
            choice.source,
          );
        }
      },
      bot: (state, choice) => CHOICE_HANDLERS.attackTarget.bot!(state, choice),
    },

    // Evidence Gathering: the card from the hand goes on top of the deck and the old top card into the hand.
    evidenceGathering: {
      resolve: (state, choice, [pick]) => {
        const side = state.players[choice.player];
        if (pick?.kind !== 'hand' || side.deck.length === 0) return;
        const [card] = side.hand.splice(pick.index, 1);
        const [top] = side.deck.splice(0, 1, card);
        side.hand.push(top);
        log(
          state,
          `${choice.player} switched a card from their hand with the top card of their deck.`,
        );
      },
    },

    // Torrential Whirlpool: the switch, then the opponent chooses their new Active Pokémon.
    whirlpoolSwitch: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        const before = state.players[choice.player].active;
        swapWithActive(state, choice.player, pick.slot);
        if (state.players[choice.player].active === before) return; // it didn't happen
        const opponent = other(choice.player);
        const { active, bench } = state.players[opponent];
        if (bench.length === 0 || (active && abilityShield(state, active))) return;
        startChoice(state, {
          player: opponent,
          source: choice.source,
          prompt: `${choice.source} switches out your Active Pokémon. Choose your new Active Pokémon.`,
          options: benchedOptions(state, opponent),
          min: 1,
          max: 1,
          handler: 'bounceBack',
          then: choice.then,
        });
      },
    },
  } satisfies Record<string, ChoiceHandler>,
};
