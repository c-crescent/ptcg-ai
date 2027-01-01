import { CARD_DB } from '../../cards/data';
import { handOptions, optionPokemon, pokemonOptions } from '../choice';
import { remainingHp } from '../damage';
import { deckSearch, placeDamageCounters, startChoice } from '../effects';
import { drawUpTo, isBasicEnergyOfType, log, noteHandToDeck, other } from '../helpers';
import { abilityShield, energyFrom, isEnergyType } from '../passives';
import { shuffle } from '../rng';
import { beginSearch } from '../search';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../types';
import { searchAbility } from './drawSearchAbilities';
import { attachAbility, basic, perName } from './energyAbilities';
import { moveEnergyAbility } from './otherAbilities';
import type { EffectModule } from './registry';

/**
 * Journey Mode, chapter 1: the Abilities of Scarlet & Violet (SVI) that are used or offered. The passive ones are rules:
 * `passives.ts` (Adaptive Evolution, Trap Territory, Blooming Garden, Mischievous Lock, Well-Baked Body, Leadership),
 * `status.ts` (Electricity Pouches, Well-Baked Body, Poison Sacs) and, by their name, Counterattack Quills and
 * Exoskeleton.
 */

const isBasicPsychic = (id: string): boolean => isBasicEnergyOfType(id, 'Psychic');
const isEnergyCard = (id: string): boolean => CARD_DB[id]?.supertype === 'Energy';

/** The [P] Pokémon that Psychic Embrace's 2 damage counters would not Knock Out. */
const embraceTargets = (state: GameState, player: PlayerId) =>
  pokemonOptions(
    state,
    player,
    (pokemon) => pokemon.card.type === 'Psychic' && remainingHp(pokemon, state) > 20,
  );

const othersDamaged = (state: GameState, player: PlayerId, user: PokemonInPlay) =>
  pokemonOptions(
    state,
    player,
    (pokemon) => pokemon.damageCounters > 0 && pokemon.instanceId !== user.instanceId,
  );

export const effects: EffectModule = {
  abilities: {
    // "As often as you like during your turn, you may move a [R] Energy from 1 of your Benched Pokémon to your Active
    // Pokémon."
    'Armarouge|Fire Off': moveEnergyAbility('Fire Off', {
      energy: (id, holder, state) =>
        energyFrom(state, holder, id).some((energy) => isEnergyType(energy, 'Fire')),
      to: 'active',
    }),

    // "As often as you like during your turn, you may move 1 damage counter from 1 of your other Pokémon to this Pokémon."
    'Slowbro|Strange Behavior': {
      unavailable: (state, ctx) =>
        othersDamaged(state, ctx.player, ctx.pokemon).length > 0
          ? null
          : 'None of your other Pokémon are damaged',
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Strange Behavior',
          prompt: 'Choose 1 of your other Pokémon to move a damage counter from.',
          options: othersDamaged(state, ctx.player, ctx.pokemon),
          min: 1,
          max: 1,
          handler: 'strangeBehavior',
          data: { to: ctx.pokemon.instanceId },
        }),
    },

    // "Once during your turn, you may attach a Basic Energy card from your hand to 1 of your Pokémon."
    'Quaquaval|Energy Carnival': attachAbility('Energy Carnival', {
      from: 'hand',
      filter: basic(),
      noun: 'Basic Energy',
      hold: perName(1),
      count: 'one',
    }),

    // "Once during your turn, you may search your deck for a Basic [L] Energy card and attach it to this Pokémon."
    'Pawmot|Electrogenesis': {
      unavailable: (state, ctx) =>
        state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty',
      use: (state, ctx) =>
        beginSearch(
          state,
          deckSearch(ctx.player, 'Electrogenesis', {
            filter: basic('Lightning'),
            max: 1,
            destination: 'attach',
            attachTo: ctx.target,
          }),
        ),
    },

    // "Once during your turn, you may search your deck for up to 2 Basic [L] Pokémon and put them onto your Bench."
    'Miraidon ex|Tandem Unit': searchAbility(
      'Tandem Unit',
      { supertype: 'Pokemon', subtype: 'Basic', type: 'Lightning' },
      {
        max: 2,
        destination: 'bench',
        condition: (state, player) =>
          state.players[player].bench.length < state.players[player].benchLimit
            ? null
            : 'Your Bench is full',
      },
    ),

    // "As often as you like during your turn, you may attach a Basic [P] Energy card from your discard pile to 1 of your
    // [P] Pokémon. If you attached Energy to a Pokémon in this way, put 2 damage counters on that Pokémon. You can't use
    // this Ability on a Pokémon that would be Knocked Out."
    'Gardevoir ex|Psychic Embrace': {
      unavailable: (state, ctx) => {
        if (!state.players[ctx.player].discard.some(isBasicPsychic))
          return 'No Basic Psychic Energy in your discard pile';
        return embraceTargets(state, ctx.player).length > 0
          ? null
          : 'No [P] Pokémon of yours that 2 damage counters would not Knock Out';
      },
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Psychic Embrace',
          prompt:
            'Choose 1 of your [P] Pokémon to attach a Basic Psychic Energy from your discard pile to. It gets 2 damage counters.',
          options: embraceTargets(state, ctx.player),
          min: 1,
          max: 1,
          handler: 'psychicEmbrace',
        }),
    },

    // "Once during your turn, you may attach up to 2 Basic [F] Energy cards from your discard pile to your Basic [F]
    // Pokémon in any way you like. If you use this Ability, your turn ends."
    'Koraidon ex|Dino Cry': attachAbility(
      'Dino Cry',
      {
        from: 'discard',
        filter: basic('Fighting'),
        noun: 'Basic Fighting Energy',
        hold: perName(2),
        limit: 2,
        count: 'any',
        targets: { targetType: 'Fighting', targetRule: 'basic' },
      },
      undefined,
      (state, player) => {
        if (state.pendingAttach) state.pendingAttach.then = { kind: 'endTurn', player };
      },
    ),

    // "Once during your turn, you may switch out your opponent's Active Pokémon to the Bench. (Your opponent chooses the
    // new Active Pokémon.)"
    'Mabosstiff|Intimidating Howl': {
      unavailable: (state, ctx) => {
        const { active, bench } = state.players[other(ctx.player)];
        if (!active || bench.length === 0) return 'Your opponent has no Benched Pokémon';
        const shield = abilityShield(state, active);
        return shield ? `Prevented by ${shield}` : null;
      },
      use: (state, ctx) =>
        startChoice(state, {
          player: other(ctx.player),
          source: 'Intimidating Howl',
          prompt:
            'Intimidating Howl switches out your Active Pokémon. Choose your new Active Pokémon.',
          options: pokemonOptions(state, other(ctx.player), (_, slot) => slot !== 'active'),
          min: 1,
          max: 1,
          handler: 'bounceBack',
        }),
    },

    // "You must discard an Energy card from your hand in order to use this Ability. Once during your turn, you may draw
    // cards until you have 6 cards in your hand."
    'Revavroom|Rumbling Engine': {
      unavailable: (state, ctx) => {
        const side = state.players[ctx.player];
        if (!side.hand.some(isEnergyCard)) return 'You have no Energy card in your hand';
        if (side.deck.length === 0) return 'Your deck is empty';
        return side.hand.length - 1 < 6 ? null : 'You already have enough cards in your hand';
      },
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Rumbling Engine',
          prompt: 'Choose an Energy card from your hand to discard.',
          options: handOptions(state, ctx.player, isEnergyCard),
          min: 1,
          max: 1,
          handler: 'rumblingEngine',
        }),
    },

    // "Once during your turn, you may use this Ability. Your Active Pokémon recovers from all Special Conditions."
    'Blissey|Busybody Nurse': {
      unavailable: (state, ctx) =>
        state.players[ctx.player].active?.status.length
          ? null
          : 'Your Active Pokémon has no Special Condition',
      use: (state, ctx) => {
        const active = state.players[ctx.player].active;
        if (!active) return;
        active.status = [];
        delete active.poisonCounters;
        log(state, `${active.card.name} recovered from all Special Conditions (Busybody Nurse).`);
      },
    },

    // "Once during your turn, you may shuffle your hand and put it on the bottom of your deck. If you put any cards on the
    // bottom of your deck in this way, draw a card."
    'Skwovet|Nest Stash': {
      unavailable: (state, ctx) =>
        state.players[ctx.player].hand.length > 0 ? null : 'You have no cards in your hand',
      use: (state, ctx) => {
        const side = state.players[ctx.player];
        const count = side.hand.length;
        side.deck.push(...shuffle(side.hand, state));
        side.hand = [];
        noteHandToDeck(state, ctx.player);
        drawUpTo(state, ctx.player, 1);
        log(
          state,
          `${ctx.player} put their hand (${count}) on the bottom of their deck and drew a card (Nest Stash).`,
        );
      },
    },
  },

  onPlayAbilities: {
    // "When you play this Pokémon from your hand to evolve 1 of your Pokémon during your turn, you may heal all damage
    // from 1 of your Pokémon."
    'Arboliva|Enriching Oil': {
      trigger: 'evolve',
      unavailable: (state, player) =>
        pokemonOptions(state, player, (pokemon) => pokemon.damageCounters > 0).length > 0
          ? null
          : 'None of your Pokémon are damaged',
      use: (state, player) =>
        startChoice(state, {
          player,
          source: 'Enriching Oil',
          prompt: 'Choose 1 of your Pokémon to heal all damage from.',
          options: pokemonOptions(state, player, (pokemon) => pokemon.damageCounters > 0),
          min: 1,
          max: 1,
          handler: 'healChosen',
          data: { amount: 99999 },
        }),
    },

    // "When you play this Pokémon from your hand onto your Bench during your turn, you may choose 2 of your opponent's
    // Benched Pokémon and put 1 damage counter on each of them."
    'Hawlucha|Flying Entry': {
      unavailable: (state, player) =>
        state.players[other(player)].bench.length > 0
          ? null
          : 'Your opponent has no Benched Pokémon',
      use: (state, player) => {
        const options = pokemonOptions(state, other(player), (_, slot) => slot !== 'active');
        const count = Math.min(2, options.length);
        startChoice(state, {
          player,
          source: 'Flying Entry',
          prompt: `Choose ${count} of your opponent's Benched Pokémon to put 1 damage counter on${count === 1 ? '' : ' each'}.`,
          options,
          min: count,
          max: count,
          handler: 'abilityCounters',
          data: { counters: 1, damage: 10, noWeakness: 1 },
        });
      },
    },
  },

  choices: {
    strangeBehavior: {
      resolve: (state, choice, [pick]) => {
        const from = optionPokemon(state, pick);
        const side = state.players[choice.player];
        const to = [side.active, ...side.bench].find(
          (pokemon) => pokemon?.instanceId === choice.data?.to,
        );
        if (!from || !to || from.damageCounters < 1) return;
        from.damageCounters -= 1;
        to.damageCounters += 1;
        log(
          state,
          `${choice.player} moved a damage counter from ${from.card.name} to ${to.card.name}.`,
        );
      },
    },

    psychicEmbrace: {
      resolve: (state, choice, [pick]) => {
        const target = optionPokemon(state, pick);
        const side = state.players[choice.player];
        const at = side.discard.findIndex(isBasicPsychic);
        if (!target || pick.kind !== 'pokemon' || at < 0) return;
        const [energy] = side.discard.splice(at, 1);
        target.energyCards.push(energy);
        log(state, `${choice.player} attached ${CARD_DB[energy].name} to ${target.card.name}.`);
        placeDamageCounters(
          state,
          choice.player,
          choice.player,
          pick.slot,
          target,
          2,
          null,
          choice.source,
        );
      },
      // The Active Pokémon, if it may.
      bot: () => [0],
    },

    rumblingEngine: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'hand') return;
        const side = state.players[choice.player];
        const [energy] = side.hand.splice(pick.index, 1);
        side.discard.push(energy);
        const drawn = Math.max(0, 6 - side.hand.length);
        drawUpTo(state, choice.player, drawn);
        log(
          state,
          `${choice.player} discarded ${CARD_DB[energy].name} and drew ${drawn} card(s) (Rumbling Engine).`,
        );
      },
      bot: basicEnergyFirst,
    },
  },
};

/** The bot pays with Basic Energy before Special Energy. */
function basicEnergyFirst(_state: GameState, choice: PendingChoice): number[] {
  const at = choice.options.findIndex(
    (option) => option.kind === 'hand' && CARD_DB[option.cardId].subtypes?.includes('Basic'),
  );
  return [Math.max(at, 0)];
}
