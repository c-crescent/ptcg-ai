import { CARD_DB } from '../../cards/data';
import { energyOptions, handOptions, optionPokemon, pokemonOptions } from '../choice';
import type { AbilityImplementation } from '../abilities';
import { startChoice } from '../effects';
import {
  flipCoinLogged,
  inPlay,
  isBasicEnergyOfType,
  isBasicPokemon,
  log,
  other,
  pokemonAt,
} from '../helpers';
import { shuffle } from '../rng';
import { inflictByAbility } from '../status';
import type { ChoiceOption, EnergyType, GameState, PlayerId, PokemonInPlay } from '../types';
import { devolve } from './devolve';
import { chooseFromHand } from './opponentHand';
import type { EffectModule } from './registry';
import { handReturnBlocked, isStage2, abilityShield } from '../passives';

/**
 * Batch X: the Abilities that were left over. The ones that only change a rule (Double Type, Midnight Fluttering, Sticky
 * Bind, Boosted Evolution, Fighting Roar, Rainbow DNA, Debut Performance, Glistening Bubbles, Swirling Prose, Hero's
 * Spirit, Explosiveness) are in `passives.ts`, `effects.ts` and `actions.ts`; the rest are used and are here.
 */

type Slot = 'active' | number;
const slotCode = (slot: Slot): number => (slot === 'active' ? -1 : slot);
const slotOfCode = (code: number): Slot => (code < 0 ? 'active' : code);

const opponentActive = (state: GameState, player: PlayerId): string | null =>
  state.players[other(player)].active ? null : 'Your opponent has no Active Pokémon';
const inActiveSpot = (target: Slot): string | null =>
  target === 'active' ? null : 'Only while this Pokémon is in the Active Spot';
const either = (...checks: (string | null)[]): string | null =>
  checks.find((reason) => reason !== null) ?? null;

// ---- Moving Energy between your Pokémon (Bubble Gathering, Wash Out, Happy Switch, Solar Transfer) ----

interface MoveSpec {
  /** Which Energy attached to which Pokémon may be moved. */
  energy: (cardId: string, holder: PokemonInPlay, state: GameState) => boolean;
  /** Where it goes: this Pokémon, the Active Pokémon, or another Pokémon of yours chosen after the Energy. */
  to: 'self' | 'active' | 'other';
}

const movable = (state: GameState, player: PlayerId, spec: MoveSpec, user: PokemonInPlay) =>
  energyOptions(state, player, (id, holder) => {
    if (!spec.energy(id, holder, state)) return false;
    if (spec.to === 'self') return holder.instanceId !== user.instanceId;
    if (spec.to === 'active') return holder !== state.players[player].active;
    return inPlay(state, player).length > 1;
  });

export const moveEnergyAbility = (name: string, spec: MoveSpec): AbilityImplementation => ({
  unavailable: (state, ctx) =>
    movable(state, ctx.player, spec, ctx.pokemon).length > 0
      ? null
      : 'You have no Energy that can be moved',
  use: (state, ctx) =>
    startChoice(state, {
      player: ctx.player,
      source: name,
      prompt: 'Choose an Energy attached to one of your Pokémon to move.',
      options: movable(state, ctx.player, spec, ctx.pokemon),
      min: 1,
      max: 1,
      handler: 'abilityMoveEnergy',
      data: { to: spec.to, self: slotCode(ctx.target) },
    }),
});

/** Move the Energy card at `index` of the Pokémon in `from` onto `to`. */
function moveCard(
  state: GameState,
  player: PlayerId,
  from: PokemonInPlay,
  index: number,
  to: PokemonInPlay,
): void {
  const [cardId] = from.energyCards.splice(index, 1);
  if (!cardId) return;
  to.energyCards.push(cardId);
  log(state, `${player} moved ${CARD_DB[cardId].name} from ${from.card.name} to ${to.card.name}.`);
}

// ---- Special Conditions ----

const burn = (state: GameState, player: PlayerId): void => {
  const foe = state.players[other(player)].active;
  if (foe && inflictByAbility(state, other(player), 'Burned')) {
    log(state, `${foe.card.name} is now Burned.`);
  }
};

const isBasicFire = (id: string): boolean => isBasicEnergyOfType(id, 'Fire');

export const effects: EffectModule = {
  abilities: {
    // "As often as you like during your turn ... Move an Energy from 1 of your other Pokémon to this Pokémon."
    'Azumarill ex|Bubble Gathering': moveEnergyAbility('Bubble Gathering', {
      energy: () => true,
      to: 'self',
    }),
    // "... Move a [W] Energy from 1 of your Benched Pokémon to your Active Pokémon."
    'Dewgong|Wash Out': moveEnergyAbility('Wash Out', {
      energy: (id) => isEnergyOf(id, 'Water'),
      to: 'active',
    }),
    // "Once during your turn, you may move a Basic Energy from 1 of your Pokémon to another of your Pokémon."
    'Blissey ex|Happy Switch': moveEnergyAbility('Happy Switch', {
      energy: (id) => CARD_DB[id].subtypes?.includes('Basic') === true,
      to: 'other',
    }),
    // "... Move a Basic [G] Energy from 1 of your Pokémon to another of your Pokémon."
    'Mega Venusaur ex|Solar Transfer': moveEnergyAbility('Solar Transfer', {
      energy: (id) => isBasicEnergyOfType(id, 'Grass'),
      to: 'other',
    }),

    // "Once during your turn, if this Pokémon is in the Active Spot, you may make your opponent's Active Pokémon Burned."
    'Volcanion ex|Scalding Steam': {
      unavailable: (state, ctx) =>
        either(inActiveSpot(ctx.target), opponentActive(state, ctx.player)),
      use: (state, ctx) => burn(state, ctx.player),
    },

    // "You must discard a Basic [R] Energy card from your hand in order to use this Ability. ... Burned."
    'Volcarona|Torrid Scales': {
      unavailable: (state, ctx) =>
        either(
          opponentActive(state, ctx.player),
          state.players[ctx.player].hand.some(isBasicFire)
            ? null
            : 'You have no Basic [R] Energy card in your hand',
        ),
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Torrid Scales',
          prompt: 'Choose a Basic [R] Energy card in your hand to discard.',
          options: handOptions(state, ctx.player, isBasicFire),
          min: 1,
          max: 1,
          handler: 'torridScales',
        }),
    },

    // "Once during your turn, you may flip a coin. If heads, choose Burned, Confused, or Poisoned. Your opponent's Active
    // Pokémon is now affected by that Special Condition."
    'Cradily|Selective Slime': {
      unavailable: (state, ctx) => opponentActive(state, ctx.player),
      use: (state, ctx) => {
        if (flipCoinLogged(state) !== 'heads') return;
        startChoice(state, {
          player: ctx.player,
          source: 'Selective Slime',
          prompt: "Choose a Special Condition for your opponent's Active Pokémon.",
          options: (['Burned', 'Confused', 'Poisoned'] as const).map((label) => ({
            kind: 'mode' as const,
            label,
          })),
          min: 1,
          max: 1,
          handler: 'selectiveSlime',
        });
      },
    },

    // "Once during your turn, you may use this Ability. Flip a coin. If heads, discard a random card from your opponent's hand."
    'Talonflame|Sky Hunt': {
      unavailable: (state, ctx) =>
        state.players[other(ctx.player)].hand.length > 0 ? null : "Your opponent's hand is empty",
      use: (state, ctx) => {
        if (flipCoinLogged(state) !== 'heads') return;
        const side = state.players[other(ctx.player)];
        const [id] = shuffle(side.hand, state);
        if (!id) return;
        side.hand.splice(side.hand.indexOf(id), 1);
        side.discard.push(id);
        log(
          state,
          `${other(ctx.player)} discarded ${CARD_DB[id].name}, chosen at random from their hand.`,
        );
      },
    },

    // "... if this Pokémon is in the Active Spot ... Flip a coin. If heads, discard an Energy from your opponent's Active Pokémon."
    'Rampardos ex|Destructive Headbutting': {
      unavailable: (state, ctx) => {
        const active = state.players[other(ctx.player)].active;
        return either(
          inActiveSpot(ctx.target),
          active && active.energyCards.length > 0 && !abilityShield(state, active)
            ? null
            : "Your opponent's Active Pokémon has no Energy that can be discarded",
        );
      },
      use: (state, ctx) => {
        if (flipCoinLogged(state) !== 'heads') return;
        const opponent = other(ctx.player);
        const active = state.players[opponent].active;
        startChoice(state, {
          player: ctx.player,
          source: 'Destructive Headbutting',
          prompt: "Choose an Energy attached to your opponent's Active Pokémon to discard.",
          options: energyOptions(state, opponent, (_, pokemon) => pokemon === active),
          min: 1,
          max: 1,
          handler: 'crushingHammer',
        });
      },
    },

    // "... if this Pokémon is in the Active Spot ... devolve 1 of your opponent's evolved Pokémon by putting the highest Stage
    // Evolution card on it into your opponent's hand."
    'Archeops|Ancient Wing': {
      unavailable: (state, ctx) =>
        either(
          inActiveSpot(ctx.target),
          evolvedOptions(state, ctx.player).length > 0
            ? null
            : 'Your opponent has no evolved Pokémon that can be devolved',
        ),
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Ancient Wing',
          prompt: "Choose 1 of your opponent's evolved Pokémon to devolve.",
          options: evolvedOptions(state, ctx.player),
          min: 1,
          max: 1,
          handler: 'ancientWing',
        }),
    },

    // "Your opponent reveals their hand, and you put a Basic Pokémon with 70 HP or less that you find there onto your
    // opponent's Bench."
    'Mandibuzz|Look for Prey': {
      unavailable: (state, ctx) =>
        state.players[other(ctx.player)].hand.length > 0 ? null : "Your opponent's hand is empty",
      use: (state, ctx) =>
        chooseFromHand(
          state,
          ctx.player,
          'Look for Prey',
          other(ctx.player),
          (id) => isBasicPokemon(CARD_DB[id]) && (CARD_DB[id].hp ?? 0) <= 70,
          {
            max: 1,
            to: 'bench',
            min: 1,
            prompt: "Choose a Basic Pokémon with 70 HP or less to put onto your opponent's Bench.",
          },
        ),
    },
  },

  handAbilities: {
    // "Once during your turn, if this Pokémon is in your hand and your opponent has any Stage 2 Pokémon in play, you may put
    // this Pokémon onto your Bench."
    'Klinklang|Emergency Rotation': {
      unavailable: (state, player) => {
        const owner = state.players[player];
        if (!inPlay(state, other(player)).some((pokemon) => isStage2(pokemon.card))) {
          return 'Your opponent has no Stage 2 Pokémon in play';
        }
        return owner.bench.length < owner.benchLimit ? null : 'Your Bench is full';
      },
      use: (state, player, cardId) => {
        const owner = state.players[player];
        owner.hand.splice(owner.hand.indexOf(cardId), 1);
        owner.bench.push({
          instanceId: `mon-${state.instanceCounter}`,
          card: CARD_DB[cardId],
          damageCounters: 0,
          energyCards: [],
          evolvedFrom: [],
          status: [],
          turnPlayed: state.turnNumber,
          tools: [],
        });
        state.instanceCounter += 1;
        log(state, `${player} used Emergency Rotation and put Klinklang onto the Bench.`);
      },
    },
  },

  onPlayAbilities: {
    // "Once during your turn, when your Mega Latias ex moves from your Bench to the Active Spot, you may use this Ability. Move
    // any amount of Energy from your Benched Pokémon to your Active Pokémon."
    'Latios|Lustrous Assist': {
      trigger: 'allyToActive',
      unavailable: (state, player) =>
        benchEnergy(state, player).length > 0 ? null : 'Your Benched Pokémon have no Energy',
      use: (state, player) => {
        const options = benchEnergy(state, player);
        startChoice(state, {
          player,
          source: 'Lustrous Assist',
          prompt:
            'Choose any amount of Energy attached to your Benched Pokémon to move to your Active Pokémon.',
          options,
          min: 0,
          max: options.length,
          handler: 'lustrousAssist',
          doneLabel: 'Done',
        });
      },
    },
  },

  choices: {
    abilityMoveEnergy: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'energy') return;
        const from = pokemonAt(state, choice.player, pick.slot);
        if (!from) return;
        const to = String(choice.data?.to);
        if (to === 'other') {
          startChoice(state, {
            player: choice.player,
            source: choice.source,
            prompt: 'Choose another of your Pokémon to move that Energy to.',
            options: pokemonOptions(state, choice.player, (_, slot) => slot !== pick.slot),
            min: 1,
            max: 1,
            handler: 'energySwitchTarget',
            data: { slot: pick.slot, index: pick.index },
          });
          return;
        }
        const target = pokemonAt(
          state,
          choice.player,
          to === 'active' ? 'active' : slotOfCode(Number(choice.data?.self)),
        );
        if (target) moveCard(state, choice.player, from, pick.index, target);
      },
    },

    lustrousAssist: {
      resolve: (state, choice, picks) => {
        const active = state.players[choice.player].active;
        if (!active) return;
        const energy = picks.filter(
          (pick): pick is Extract<ChoiceOption, { kind: 'energy' }> => pick.kind === 'energy',
        );
        // Highest index first, so that taking a card keeps the others in place.
        energy.sort((a, b) => b.index - a.index);
        for (const pick of energy) {
          const from = pokemonAt(state, choice.player, pick.slot);
          if (from) moveCard(state, choice.player, from, pick.index, active);
        }
      },
    },

    torridScales: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'hand') return;
        const owner = state.players[choice.player];
        const at = owner.hand.indexOf(pick.cardId);
        if (at < 0) return;
        owner.hand.splice(at, 1);
        owner.discard.push(pick.cardId);
        log(state, `${choice.player} discarded ${CARD_DB[pick.cardId].name} from their hand.`);
        burn(state, choice.player);
      },
    },

    selectiveSlime: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'mode') return;
        const status = pick.label as 'Burned' | 'Confused' | 'Poisoned';
        const foe = state.players[other(choice.player)].active;
        if (foe && inflictByAbility(state, other(choice.player), status)) {
          log(state, `${foe.card.name} is now ${status}.`);
        }
      },
    },

    ancientWing: {
      resolve: (state, choice, [pick]) => {
        const target = pick ? optionPokemon(state, pick) : null;
        if (target) devolve(state, other(choice.player), target, 1, 'Ancient Wing');
      },
    },
  },
};

const isEnergyOf = (id: string, type: EnergyType): boolean => isBasicEnergyOfType(id, type);

function evolvedOptions(state: GameState, player: PlayerId): ChoiceOption[] {
  const opponent = other(player);
  return pokemonOptions(
    state,
    opponent,
    (pokemon) =>
      pokemon.evolvedFrom.length > 0 &&
      !handReturnBlocked(state, pokemon) &&
      abilityShield(state, pokemon) === null,
  );
}

const benchEnergy = (state: GameState, player: PlayerId): ChoiceOption[] =>
  energyOptions(state, player, (_, holder) => holder !== state.players[player].active);
