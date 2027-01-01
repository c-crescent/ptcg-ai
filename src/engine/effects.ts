import { cloneState } from './clone';
import { CARD_DB } from '../cards/data';
import {
  attackDamageDetail,
  chosenHitDamage,
  computeAttackDamage,
  dealAttackDamage,
  remainingHp,
} from './damage';
import { activeEffects, addEffect, addSideEffect, handLockReason } from './lasting';
import { discardTools } from './tools';
import { toolsActive, workingTools } from './tools';
import {
  abilitiesActive,
  attackEffectsPreventedReason,
  effectiveHp,
  energyOn,
  countersPreventedReason,
  damagePreventedReason,
  declaredAttack,
  defaultEnergyPayment,
  energyFrom,
  isEnergyType,
  noteActiveHit,
  abilityWorking,
  countersLocked,
  handReturnBlocked,
  ownerOf,
  sailShielded,
  playLockReason,
  abilityShield,
  shroudDamage,
} from './passives';
import {
  discardOptions,
  energyOptions,
  handOptions,
  optionPokemon,
  pokemonAt,
  pokemonOptions,
  stadiumOptions,
  toolOptions,
} from './choice';
import {
  discardStadium,
  drawUpTo,
  flipCoinLogged,
  hasRuleBox,
  hasTag,
  healDamage,
  inPlay,
  isBasicEnergy,
  isBasicEnergyOfType,
  isBasicPokemon,
  log,
  noteHandToDeck,
  other,
  shuffleHandIntoDeck,
} from './helpers';
import { shuffle } from './rng';
import { beginSearch } from './search';
import { clearStatus, inflictStatus, inflictByAbility, keptWhenEvolving } from './status';
import type {
  Attack,
  CardFilter,
  ChoiceOption,
  EnergyType,
  GameState,
  PendingChoice,
  PendingConfirm,
  PendingSearch,
  PlayerId,
  PokemonEffect,
  PokemonInPlay,
  DamageBoost,
} from './types';

/**
 * Card effects that are not part of the basic rules: Trainer cards and attack effects, looked up by
 * card name (and attack name). Anything not listed here has no effect yet: Trainers are discarded
 * with a log note, attacks just deal their printed damage. Activated Abilities live in abilities.ts.
 *
 * Effects mutate the game state they are given (the reducer hands them a clone) and never import
 * the reducer, so this file has no dependency on actions.ts.
 */

interface DeckSearchOptions {
  filter: CardFilter;
  max: number;
  /** At least this many cards (default 0: you can always decline). */
  min?: number;
  destination: PendingSearch['destination'];
  reveal?: boolean;
  distinct?: PendingSearch['distinct'];
  modes?: PendingSearch['modes'];
  rest?: PendingSearch['rest'];
  attachTo?: PendingSearch['attachTo'];
  attachEach?: PendingSearch['attachEach'];
  attachCounters?: PendingSearch['attachCounters'];
  allOrNothing?: PendingSearch['allOrNothing'];
  skipIfNone?: PendingSearch['skipIfNone'];
  attachRule?: PendingSearch['attachRule'];
  attachBench?: PendingSearch['attachBench'];
  attachOne?: PendingSearch['attachOne'];
  attachType?: PendingSearch['attachType'];
  attachTypes?: PendingSearch['attachTypes'];
  attachPrefix?: PendingSearch['attachPrefix'];
  attachTool?: PendingSearch['attachTool'];
  hook?: PendingSearch['hook'];
  benchAny?: PendingSearch['benchAny'];
  then?: PendingSearch['then'];
}

/** Build a whole-deck search for `player` (cards that aren't taken are shuffled back by default). */
export function deckSearch(
  player: PlayerId,
  source: string,
  options: DeckSearchOptions,
): PendingSearch {
  return {
    player,
    source,
    scope: { kind: 'all' },
    filter: options.filter,
    min: options.min ?? 0,
    max: options.max,
    destination: options.destination,
    rest: options.rest ?? 'shuffle',
    reveal: options.reveal,
    distinct: options.distinct,
    modes: options.modes,
    ...(options.attachTo !== undefined ? { attachTo: options.attachTo } : {}),
    ...(options.attachEach ? { attachEach: options.attachEach } : {}),
    ...(options.attachCounters ? { attachCounters: options.attachCounters } : {}),
    ...(options.allOrNothing ? { allOrNothing: true } : {}),
    ...(options.skipIfNone ? { skipIfNone: true } : {}),
    ...(options.attachRule ? { attachRule: options.attachRule } : {}),
    ...(options.attachBench ? { attachBench: true } : {}),
    ...(options.attachOne ? { attachOne: true } : {}),
    ...(options.attachType ? { attachType: options.attachType } : {}),
    ...(options.attachTypes ? { attachTypes: options.attachTypes } : {}),
    ...(options.attachPrefix ? { attachPrefix: options.attachPrefix } : {}),
    ...(options.attachTool ? { attachTool: true } : {}),
    ...(options.hook ? { hook: options.hook } : {}),
    ...(options.benchAny ? { benchAny: true } : {}),
    then: options.then,
  };
}

const BASIC_POKEMON: CardFilter = { supertype: 'Pokemon', subtype: 'Basic' };
const basicEnergy = (type: EnergyType): CardFilter => ({
  supertype: 'Energy',
  subtype: 'Basic',
  type,
});

const isPokemonCard = (cardId: string): boolean => CARD_DB[cardId]?.supertype === 'Pokemon';
const isPokemonOrBasicEnergy = (cardId: string): boolean =>
  isPokemonCard(cardId) || isBasicEnergy(cardId);
const isBasicFireEnergy = (cardId: string): boolean =>
  isBasicEnergy(cardId) && CARD_DB[cardId].provides === 'Fire';
const isBasicPsychicEnergy = (cardId: string): boolean =>
  isBasicEnergy(cardId) && CARD_DB[cardId].provides === 'Psychic';
const isBasicFightingEnergy = (cardId: string): boolean => isBasicEnergyOfType(cardId, 'Fighting');
export const isRetrievableByLana = (cardId: string): boolean =>
  isBasicEnergy(cardId) || (isPokemonCard(cardId) && !hasRuleBox(CARD_DB[cardId]));
const nsBenchOptions = (state: GameState, player: PlayerId): ChoiceOption[] =>
  pokemonOptions(
    state,
    player,
    (pokemon, slot) => slot !== 'active' && pokemon.card.name.startsWith("N's "),
  );
/** What Blowtorch can discard: an opposing Tool or Special Energy, or the Stadium (whoever played it). */
const blowtorchTargets = (state: GameState, player: PlayerId): ChoiceOption[] => [
  ...toolOptions(state, other(player)),
  ...energyOptions(state, other(player), (cardId) => !isBasicEnergy(cardId)),
  ...stadiumOptions(state),
];
/** Your damaged Mega Evolution Pokemon ex (Wally's Compassion). */
const damagedMegaOptions = (state: GameState, player: PlayerId): ChoiceOption[] =>
  pokemonOptions(
    state,
    player,
    (pokemon) => hasTag(pokemon.card, 'Mega') && pokemon.damageCounters > 0,
  );
const psychicBenchOptions = (state: GameState, player: PlayerId): ChoiceOption[] =>
  pokemonOptions(
    state,
    player,
    (pokemon, slot) => slot !== 'active' && pokemon.card.type === 'Psychic',
  );
/** Opponent Pokemon that Adrena-Brain's counters can go to right now (Battle Cage only stops them landing). */
export const adrenaTargets = (state: GameState, player: PlayerId): ChoiceOption[] =>
  pokemonOptions(state, other(player));

/**
 * Adrena-Brain: each click on an opposing Pokemon moves 1 damage counter (10 damage) from the chosen Pokemon
 * of yours, up to 3 in all or as many as it has. They all go "to 1 of your opponent's Pokemon": the first click
 * chooses it (`to`), and after that only it can be clicked, or "Done" stops early.
 */
function adrenaTargetChoice(
  state: GameState,
  player: PlayerId,
  slot: 'active' | number,
  left: number,
  then?: PendingChoice['then'],
  /** The Pokemon the first counter went to. Left out for the first click, which is required (at least 10 damage). */
  to?: ChoiceOption,
): void {
  const target = to && optionPokemon(state, to);
  startChoice(state, {
    player,
    source: 'Adrena-Brain',
    prompt: target
      ? `Click ${target.card.name} again to move 10 more damage to it (${left} more at most).`
      : `Click one of your opponent's Pokémon to move damage to it, 10 per click (up to ${left * 10}, all to the same Pokémon).`,
    options: to ? [to] : adrenaTargets(state, player),
    min: to ? 0 : 1,
    max: 1,
    handler: 'adrenaTarget',
    data: { slot, left },
    doneLabel: 'Done',
    then,
  });
}

const stage2Options = (state: GameState, player: PlayerId): ChoiceOption[] =>
  pokemonOptions(state, player, (pokemon) => (pokemon.card.subtypes ?? []).includes('Stage 2'));

/** Ask `player` to put one of `left` damage counters on a Benched Pokemon of `opponent` they can reach. */
export function placeCounterChoice(
  state: GameState,
  player: PlayerId,
  opponent: PlayerId,
  source: string,
  left: number,
  then?: PendingChoice['then'],
): void {
  const attacker = state.players[player].active;
  startChoice(state, {
    player,
    source,
    prompt: `Place a damage counter on one of your opponent's Benched Pokémon (${left} left).`,
    options: pokemonOptions(
      state,
      opponent,
      (pokemon, slot) =>
        slot !== 'active' &&
        countersPreventedReason(state, player, opponent, slot, pokemon, attacker) === null,
    ),
    min: 1,
    max: 1,
    handler: 'placeCounter',
    data: { left },
    then,
  });
}

// ---------------------------------------------------------------------------------------------
// Trainer cards
// ---------------------------------------------------------------------------------------------

export interface TrainerEffect {
  /** Why the card can't be played right now ("You can use this card only if ..."), or null. */
  unavailable?: (state: GameState, player: PlayerId) => string | null;
  /** A Supporter that may be played on the first player's first turn ("If you go first, you may use this card ..."). */
  firstTurnSupporter?: boolean;
  /** The effect; the card is already in the discard pile. */
  play: (state: GameState, player: PlayerId, source: string) => void;
  /** "Your turn ends" straight after an effect that asks nothing (Katy). One that asks uses `then: endTurn`. */
  endsTurn?: boolean;
}

/**
 * Called when a Pokemon evolves from the hand through an effect (Rare Candy), so its "when you evolve"
 * Ability can be offered. Registered by abilities.ts, which imports this file.
 */
let evolveHook: ((state: GameState, player: PlayerId, slot: 'active' | number) => void) | null =
  null;
export function setEvolveHook(hook: typeof evolveHook): void {
  evolveHook = hook;
}

/** A card can't be played when it could do nothing: no deck to search or draw from, no room to fill. */
/** A [D] Pokemon (Janine's Secret Art). */
const isDarkness = (pokemon: PokemonInPlay): boolean => pokemon.card.type === 'Darkness';
const needsDeck = (state: GameState, player: PlayerId): string | null =>
  state.players[player].deck.length > 0 ? null : 'Your deck is empty';
const needsBenchRoom = (state: GameState, player: PlayerId): string | null => {
  const side = state.players[player];
  return side.bench.length >= side.benchLimit ? 'Your Bench is full' : needsDeck(state, player);
};

/** "During this turn, attacks used by your Pokemon do more damage": remember it until the turn ends. */
export function addDamageBoost(state: GameState, boost: DamageBoost): void {
  (state.turnFlags.damageBoosts ??= []).push(boost);
  log(state, `${boost.source}: ${boost.amount} more damage this turn.`);
}

const KIERAN_SWITCH = 'Switch your Active Pokémon';
const KIERAN_BOOST = '+30 damage to Pokémon ex and V';

export const TRAINER_EFFECTS: Record<string, TrainerEffect> = {
  'Premium Power Pro': {
    play: (state, _player, source) =>
      addDamageBoost(state, { source, amount: 30, fromType: 'Fighting' }),
  },

  "Black Belt's Training": {
    play: (state, _player, source) => addDamageBoost(state, { source, amount: 40, against: 'ex' }),
  },

  Briar: {
    unavailable: (state, player) =>
      state.players[other(player)].prizes.length === 2
        ? null
        : 'Only while your opponent has exactly 2 Prize cards remaining',
    play: (state) => {
      state.turnFlags.briar = true;
    },
  },

  Kieran: {
    // "Choose 1": switching needs a Benched Pokemon, so without one only the damage is on offer.
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose 1.',
        options: [
          ...(state.players[player].bench.length > 0 ? [KIERAN_SWITCH] : []),
          KIERAN_BOOST,
        ].map((label) => ({ kind: 'mode' as const, label })),
        min: 1,
        max: 1,
        handler: 'kieran',
      }),
  },

  "Team Rocket's Petrel": {
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { supertype: 'Trainer' },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  "Team Rocket's Transceiver": {
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { supertype: 'Trainer', subtype: 'Supporter', nameIncludes: 'Team Rocket' },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  'Buddy-Buddy Poffin': {
    unavailable: needsBenchRoom,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { ...BASIC_POKEMON, maxHp: 70 },
          max: 2,
          destination: 'bench',
        }),
      ),
  },

  'Precious Trolley': {
    unavailable: needsBenchRoom,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: BASIC_POKEMON,
          max: Number.MAX_SAFE_INTEGER, // "any number": the free Bench spots are the limit
          destination: 'bench',
        }),
      ),
  },

  Cyrano: {
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { supertype: 'Pokemon', tag: 'ex' },
          max: 3,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  "Janine's Secret Art": {
    // Up to 2 of your [D] Pokemon each get a Basic [D] Energy from the deck; the Active one is Poisoned.
    unavailable: (state, player) => {
      return pokemonOptions(state, player, isDarkness).length > 0
        ? needsDeck(state, player)
        : 'You have no Darkness Pokémon in play';
    },
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt:
          'Choose up to 2 of your Darkness Pokémon to attach a Basic Darkness Energy from your deck to.',
        options: pokemonOptions(state, player, isDarkness),
        min: 0,
        max: 2,
        handler: 'janineSecretArt',
        doneLabel: 'Done',
      }),
  },

  "Brock's Scouting": {
    unavailable: needsDeck,
    // "Up to 2 Basic Pokemon or 1 Evolution Pokemon": once one kind is chosen the other cannot be.
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { supertype: 'Pokemon' },
          max: 2,
          destination: 'hand',
          reveal: true,
          modes: [
            { label: 'Basic Pokémon', filter: BASIC_POKEMON, max: 2 },
            {
              label: 'Evolution Pokémon',
              filter: { supertype: 'Pokemon', evolution: true },
              max: 1,
            },
          ],
        }),
      ),
  },

  Crispin: {
    unavailable: needsDeck,
    // Up to 2 Basic Energy of different types: you then choose one to attach to a Pokemon (the other
    // goes to your hand). The deck is shuffled when the search is answered.
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { supertype: 'Energy', subtype: 'Basic' },
          max: 2,
          destination: 'hold',
          reveal: true,
          distinct: 'type',
        }),
      ),
  },

  'Adventure Lantern': {
    unavailable: needsDeck,
    // One search: up to a Basic Fire and a Basic Lightning Energy, one of each.
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { anyOf: [basicEnergy('Fire'), basicEnergy('Lightning')] },
          max: 2,
          destination: 'hand',
          reveal: true,
          distinct: 'oneEach',
        }),
      ),
  },

  "Lillie's Determination": {
    // The card itself is still in the hand when this is asked.
    unavailable: (state, player) =>
      state.players[player].hand.length > 1 ? null : needsDeck(state, player),
    play: (state, player) => {
      shuffleHandIntoDeck(state, player);
      log(state, `${player} shuffled their hand into their deck.`);
      // With exactly 6 Prize cards left (none taken yet) the card draws 8 instead of 6.
      const count = state.players[player].prizes.length === 6 ? 8 : 6;
      drawUpTo(state, player, count);
      log(state, `${player} drew ${count} cards.`);
    },
  },

  Judge: {
    unavailable: (state, player) =>
      state.players[player].hand.length > 1 ||
      state.players[other(player)].hand.length > 0 ||
      state.players[other(player)].deck.length > 0
        ? null
        : needsDeck(state, player),
    play: (state, player) => {
      for (const id of [player, other(player)]) {
        shuffleHandIntoDeck(state, id);
        drawUpTo(state, id, 4);
      }
      log(state, 'Each player shuffled their hand into their deck and drew 4 cards.');
    },
  },

  'Unfair Stamp': {
    unavailable: (state, player) =>
      state.knockedOutTurn[player] === state.turnNumber - 1
        ? null
        : "None of your Pokémon were Knocked Out during your opponent's last turn",
    play: (state, player) => {
      shuffleHandIntoDeck(state, player);
      shuffleHandIntoDeck(state, other(player));
      drawUpTo(state, player, 5);
      drawUpTo(state, other(player), 2);
      log(state, `Each player shuffled their hand into their deck. ${player} drew 5, the other 2.`);
    },
  },

  'Special Red Card': {
    unavailable: (state, player) =>
      state.players[other(player)].prizes.length <= 3
        ? null
        : 'Only if your opponent has 3 or fewer Prize cards remaining',
    play: (state, player) => {
      const opponent = state.players[other(player)];
      const hand = shuffle(opponent.hand, state);
      opponent.hand = [];
      opponent.deck.push(...hand);
      noteHandToDeck(state, other(player));
      log(state, `${other(player)} put their hand on the bottom of their deck.`);
      state.turnFlags.redCard = true;
      if (hand.length > 0) {
        drawUpTo(state, other(player), 3);
        log(state, `${other(player)} drew 3 cards.`);
      }
    },
  },

  Switch: {
    unavailable: (state, player) =>
      state.players[player].bench.length > 0 ? null : 'You have no Benched Pokémon',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.',
        options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
        min: 1,
        max: 1,
        handler: 'switchOwn',
      }),
  },

  "Boss's Orders": {
    unavailable: (state, player) =>
      state.players[other(player)].bench.length > 0 ? null : 'Your opponent has no Benched Pokémon',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt:
          "Choose one of your opponent's Benched Pokémon to switch with their Active Pokémon.",
        options: pokemonOptions(state, other(player), (_, slot) => slot !== 'active'),
        min: 1,
        max: 1,
        handler: 'bossOrders',
      }),
  },

  'Energy Switch': {
    unavailable: (state, player) =>
      energyOptions(state, player, isBasicEnergy).length > 0 &&
      pokemonOptions(state, player).length >= 2
        ? null
        : 'Needs a basic Energy on one of your Pokémon and another Pokémon to move it to',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose a basic Energy attached to one of your Pokémon.',
        options: energyOptions(state, player, isBasicEnergy),
        min: 1,
        max: 1,
        handler: 'energySwitchSource',
      }),
  },

  'Ultra Ball': {
    unavailable: (state, player) =>
      state.players[player].hand.length >= 3
        ? needsDeck(state, player)
        : 'Needs 2 other cards in your hand to discard',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Discard 2 other cards from your hand.',
        options: handOptions(state, player),
        min: 2,
        max: 2,
        handler: 'ultraBallDiscard',
      }),
  },

  'Rare Candy': {
    unavailable: (state, player) => {
      if (state.turnNumber <= 2) return "Can't be used during your first turn";
      // It plays the Stage 2 from the hand, so Evolution Jammer stops it (owner decision, 2026-12-23).
      const locked = handLockReason(state, player, 'evolve');
      if (locked) return locked;
      return rareCandyTargets(state, player).length > 0
        ? null
        : 'No Basic Pokémon in play can evolve into a Stage 2 card in your hand';
    },
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose a Basic Pokémon to evolve into a Stage 2 Pokémon in your hand.',
        options: rareCandyTargets(state, player),
        min: 1,
        max: 1,
        handler: 'rareCandyTarget',
      }),
  },

  'Energy Recycler': {
    unavailable: (state, player) =>
      discardOptions(state, player, isBasicEnergy).length > 0
        ? null
        : 'No basic Energy in your discard pile',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt:
          'Choose up to 5 basic Energy cards from your discard pile to shuffle into your deck.',
        options: discardOptions(state, player, isBasicEnergy),
        min: 1,
        max: 5,
        handler: 'energyRecycler',
      }),
  },

  "Acerola's Mischief": {
    unavailable: (state, player) =>
      state.players[other(player)].prizes.length <= 2
        ? null
        : 'Only if your opponent has 2 or fewer Prize cards remaining',
    // Chosen Pokemon: during the opponent's next turn, no damage or effects from their Pokemon ex. It is
    // an effect of a Trainer card, so it stays if the Pokemon moves to the Bench or evolves.
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose 1 of your Pokémon in play to protect from the opponent’s Pokémon ex.',
        options: pokemonOptions(state, player),
        min: 1,
        max: 1,
        handler: 'acerolasMischief',
      }),
  },

  'Poké Pad': {
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { supertype: 'Pokemon', noRuleBox: true },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  Dawn: {
    unavailable: needsDeck,
    // One search: up to a Basic, a Stage 1 and a Stage 2 Pokemon, one of each.
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: {
            anyOf: ['Basic', 'Stage 1', 'Stage 2'].map((subtype) => ({
              supertype: 'Pokemon' as const,
              subtype,
            })),
          },
          max: 3,
          destination: 'hand',
          reveal: true,
          distinct: 'oneEach',
        }),
      ),
  },

  Hilda: {
    unavailable: needsDeck,
    // One search: up to an Evolution Pokemon and an Energy card (any kind), one of each.
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { anyOf: [{ supertype: 'Pokemon', evolution: true }, { supertype: 'Energy' }] },
          max: 2,
          destination: 'hand',
          reveal: true,
          distinct: 'oneEach',
        }),
      ),
  },

  'Night Stretcher': {
    unavailable: (state, player) =>
      discardOptions(state, player, isPokemonOrBasicEnergy).length > 0
        ? null
        : 'No Pokémon or basic Energy in your discard pile',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt:
          'Choose a Pokémon or a basic Energy card from your discard pile to put into your hand.',
        options: discardOptions(state, player, isPokemonOrBasicEnergy),
        min: 1,
        max: 1,
        handler: 'discardToHand',
      }),
  },

  // "You must play 2 Transformation Tome cards at once." The second copy is discarded as a cost.
  'Transformation Tome': {
    unavailable: (state, player) => {
      const copies = state.players[player].hand.filter(
        (id) => CARD_DB[id].name === 'Transformation Tome',
      );
      if (copies.length < 2) return 'You must play 2 Transformation Tome cards at once';
      if (discardOptions(state, player, tomeBasic).length === 0) {
        return 'No Basic Pokémon in your discard pile';
      }
      return tomeTargets(state, player).length > 0 ? null : 'You have no Basic Pokémon in play';
    },
    play: (state, player, source) => {
      const owner = state.players[player];
      const second = owner.hand.findIndex((id) => CARD_DB[id].name === 'Transformation Tome');
      if (second >= 0) owner.discard.push(...owner.hand.splice(second, 1));
      startChoice(state, {
        player,
        source,
        prompt:
          'Choose a Basic Pokémon in your discard pile to switch with 1 of your Basic Pokémon in play.',
        options: discardOptions(state, player, tomeBasic),
        min: 1,
        max: 1,
        handler: 'tomeDiscard',
      });
    },
  },

  'Sacred Ash': {
    unavailable: (state, player) =>
      discardOptions(state, player, isPokemonCard).length > 0
        ? null
        : 'No Pokémon in your discard pile',
    play: (state, player, source) => {
      const options = discardOptions(state, player, isPokemonCard);
      const count = Math.min(5, options.length);
      startChoice(state, {
        player,
        source,
        prompt: `Choose ${count} Pokémon from your discard pile to shuffle into your deck.`,
        options,
        min: count,
        max: count,
        handler: 'shuffleDiscardIntoDeck',
      });
    },
  },

  'Wondrous Patch': {
    unavailable: (state, player) => {
      if (discardOptions(state, player, isBasicPsychicEnergy).length === 0) {
        return 'No Basic Psychic Energy in your discard pile';
      }
      return psychicBenchOptions(state, player).length > 0
        ? null
        : 'You have no Benched Psychic Pokémon';
    },
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose a Basic Psychic Energy card from your discard pile.',
        options: discardOptions(state, player, isBasicPsychicEnergy),
        min: 1,
        max: 1,
        handler: 'wondrousPatchEnergy',
      }),
  },

  'Crushing Hammer': {
    unavailable: (state, player) =>
      energyOptions(state, other(player)).length > 0
        ? null
        : "Your opponent's Pokémon have no Energy",
    play: (state, player, source) => {
      if (flipCoinLogged(state) !== 'heads') return;
      const opponent = other(player);
      startChoice(state, {
        player,
        source,
        prompt: "Choose an Energy attached to one of your opponent's Pokémon to discard.",
        options: energyOptions(state, opponent),
        min: 1,
        max: 1,
        handler: 'crushingHammer',
      });
    },
  },

  "Rosa's Encouragement": {
    unavailable: (state, player) => {
      if (state.players[player].prizes.length <= state.players[other(player)].prizes.length) {
        return 'Only if you have more Prize cards remaining than your opponent';
      }
      if (stage2Options(state, player).length === 0) return 'You have no Stage 2 Pokémon in play';
      return discardOptions(state, player, isBasicEnergy).length > 0
        ? null
        : 'No basic Energy in your discard pile';
    },
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose up to 2 basic Energy cards from your discard pile.',
        options: discardOptions(state, player, isBasicEnergy),
        min: 1,
        max: 2,
        handler: 'rosaEnergy',
      }),
  },

  'Jumbo Ice Cream': {
    unavailable: (state, player) => {
      const active = state.players[player].active;
      if (!active || energyOn(state, active).length < 3) {
        return 'Needs an Active Pokémon with 3 or more Energy attached';
      }
      return active.damageCounters > 0 ? null : 'Your Active Pokémon has no damage';
    },
    play: (state, player) => {
      const active = state.players[player].active;
      if (active)
        log(
          state,
          `${player} healed ${healDamage(state, active, 80)} damage from ${active.card.name}.`,
        );
    },
  },

  'Pokégear 3.0': {
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(state, {
        ...deckSearch(player, source, {
          filter: { supertype: 'Trainer', subtype: 'Supporter' },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
        scope: { kind: 'top', count: 7 },
      }),
  },

  'Bug Catching Set': {
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(state, {
        ...deckSearch(player, source, {
          filter: { anyOf: [{ supertype: 'Pokemon', type: 'Grass' }, basicEnergy('Grass')] },
          max: 2,
          destination: 'hand',
          reveal: true,
        }),
        scope: { kind: 'top', count: 7 },
      }),
  },

  'Fighting Gong': {
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: { anyOf: [basicEnergy('Fighting'), { ...BASIC_POKEMON, type: 'Fighting' }] },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  "Ciphermaniac's Codebreaking": {
    unavailable: (state, player) =>
      state.players[player].deck.length > 0 ? null : 'Your deck is empty',
    // Any 2 cards; the first one chosen ends up on top.
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, { filter: {}, min: 2, max: 2, destination: 'top' }),
      ),
  },

  'Secret Box': {
    unavailable: (state, player) =>
      state.players[player].hand.length >= 4
        ? needsDeck(state, player)
        : 'Needs 3 other cards in your hand to discard',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Discard 3 other cards from your hand.',
        options: handOptions(state, player),
        min: 3,
        max: 3,
        handler: 'secretBoxDiscard',
      }),
  },

  'Energy Retrieval': {
    unavailable: (state, player) =>
      discardOptions(state, player, isBasicEnergy).length > 0
        ? null
        : 'No basic Energy in your discard pile',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose up to 2 basic Energy cards from your discard pile.',
        options: discardOptions(state, player, isBasicEnergy),
        min: 1,
        max: 2,
        handler: 'discardToHand',
      }),
  },

  "Ethan's Adventure": {
    // "Up to 3 in any combination of Ethan's Pokemon and Basic [R] Energy cards."
    unavailable: needsDeck,
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: {
            anyOf: [{ supertype: 'Pokemon', nameIncludes: "Ethan's " }, basicEnergy('Fire')],
          },
          max: 3,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  'Redeemable Ticket': {
    // "Count your Prize cards, shuffle them, and put them on the bottom of your deck. Then, take that many
    // cards from the top of your deck and put them face down as your Prize cards."
    play: (state, player) => {
      const owner = state.players[player];
      const count = owner.prizes.length;
      owner.deck.push(...shuffle(owner.prizes.splice(0), state));
      owner.prizes = owner.deck.splice(0, count);
      log(
        state,
        `${player} put their ${count} Prize cards on the bottom of their deck and took ${count} new ones from the top.`,
      );
    },
  },

  "Lana's Aid": {
    unavailable: (state, player) =>
      discardOptions(state, player, isRetrievableByLana).length > 0
        ? null
        : 'No Pokémon without a Rule Box or basic Energy in your discard pile',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt:
          'Choose up to 3 Pokémon without a Rule Box or basic Energy cards from your discard pile.',
        options: discardOptions(state, player, isRetrievableByLana),
        min: 1,
        max: 3,
        handler: 'discardToHand',
      }),
  },

  "N's PP Up": {
    unavailable: (state, player) => {
      if (discardOptions(state, player, isBasicEnergy).length === 0) {
        return 'No basic Energy in your discard pile';
      }
      return nsBenchOptions(state, player).length > 0 ? null : "You have no Benched N's Pokémon";
    },
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose a basic Energy card from your discard pile.',
        options: discardOptions(state, player, isBasicEnergy),
        min: 1,
        max: 1,
        handler: 'ppUpEnergy',
      }),
  },

  "AZ's Tranquility": {
    unavailable: (state, player) =>
      state.players[player].bench.length > 0 ? null : 'You have no Benched Pokémon',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.',
        options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
        min: 1,
        max: 1,
        handler: 'azSwitch',
      }),
  },

  Surfer: {
    unavailable: (state, player) =>
      state.players[player].bench.length > 0 ? null : 'You have no Benched Pokémon',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.',
        options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
        min: 1,
        max: 1,
        handler: 'surferSwitch',
      }),
  },

  Blowtorch: {
    unavailable: (state, player) => {
      if (!state.players[player].hand.some(isBasicFireEnergy)) {
        return 'Needs a Basic Fire Energy in your hand to discard';
      }
      return blowtorchTargets(state, player).length > 0
        ? null
        : "No Stadium, and your opponent's Pokémon have no Tool or Special Energy";
    },
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Discard a Basic Fire Energy card from your hand.',
        options: handOptions(state, player, isBasicFireEnergy),
        min: 1,
        max: 1,
        handler: 'blowtorchCost',
      }),
  },

  "Wally's Compassion": {
    unavailable: (state, player) =>
      damagedMegaOptions(state, player).length > 0
        ? null
        : 'You have no damaged Mega Evolution Pokémon ex',
    play: (state, player, source) =>
      startChoice(state, {
        player,
        source,
        prompt: 'Choose 1 of your Mega Evolution Pokémon ex to heal.',
        options: damagedMegaOptions(state, player),
        min: 1,
        max: 1,
        handler: 'wallysCompassion',
      }),
  },
};

// ---------------------------------------------------------------------------------------------
// Attack effects
// ---------------------------------------------------------------------------------------------

export interface AttackContext {
  state: GameState;
  player: PlayerId;
  opponent: PlayerId;
  attacker: PokemonInPlay;
  defender: PokemonInPlay;
  attack: Attack;
  /** The player took the attack's optional add-on (see AttackEffect.addon). */
  addon?: boolean;
  /**
   * The answer to the attack's question before it (AttackEffect.picks), as indices into its options. Undefined
   * while the bot is only estimating the attack.
   */
  picks?: number[];
}

/** An attack's question before anything happens ("discard up to 2 Energy from this Pokémon ... for each"). */
export interface AttackQuestion {
  prompt: string;
  options: ChoiceOption[];
  min: number;
  max: number;
  /** What the bot answers (and what an attack copied without the question takes). */
  bot: number[];
}

/** The handler name of an attack's question (AttackEffect.picks): the reducer declares the attack again. */
export const ATTACK_PICKS = 'attackPicks';

/** An optional add-on of an attack: "You may <cost> and have this attack do <more>". */
export interface AttackAddon {
  /** The attack text shown with the yes / no question. */
  prompt: string;
  /** Whether the player can take it (they have what it costs). When not, the attack just goes ahead. */
  available: (ctx: AttackContext) => boolean;
  /** Pay for it (before the damage is worked out). */
  pay: (ctx: AttackContext) => void;
  /** Taking it would cost nothing right now. */
  free?: (ctx: AttackContext) => boolean;
}

/** Bug's Cannon: 20 for each [G] Energy attached to the attacker. */
const bugsCannonDamage = (state: GameState, attacker: PokemonInPlay): number =>
  20 * energyOn(state, attacker).filter((energy) => isEnergyType(energy, 'Grass')).length;

export interface ChosenDamage {
  /** A number, or a function of the attacker for attacks that scale (Bug's Cannon). */
  damage: number | ((state: GameState, attacker: PokemonInPlay) => number);
  /** How many different Pokemon. */
  count: number;
  /** Any of the opponent's, or Benched ones only. */
  from: 'any' | 'bench';
  only?: (pokemon: PokemonInPlay) => boolean;
  /** "This attack's damage isn't affected by Weakness or Resistance" (Sonic Peridot, Severe Squall). */
  noWeakness?: boolean;
  /** Optional and costly: the bot does it just to Knock something Out. */
  onlyToKnockOut?: boolean;
}

export interface AttackEffect {
  /** The damage ignores every effect on the Defending Pokemon (Destructive Drill); Weakness still applies. */
  ignoreDefenderEffects?: boolean;
  /** "If you go first, you can use this attack during your first turn." */
  firstTurn?: boolean;
  /** "You can use this attack only if ...": why it can't be used right now, or null. */
  unavailable?: (state: GameState, player: PlayerId) => string | null;
  /** "This attack's damage isn't affected by Weakness" (Magnetic Burst). */
  ignoreWeakness?: boolean;
  /** "This attack's damage isn't affected by Resistance" (Rock Tumble). */
  ignoreResistance?: boolean;
  /** "This attack's damage isn't affected by Weakness or Resistance" (Cosmic Beam). */
  ignoreWeaknessAndResistance?: boolean;
  /** Something the player may choose to add to the attack, asked before it is carried out. */
  addon?: AttackAddon;
  /**
   * A choice the attack asks for before it is carried out (after its add-on), or null when there is nothing to
   * choose. The picks reach `before`, `damage` and `after` as `ctx.picks`, indices into the same options.
   */
  picks?: (ctx: AttackContext) => AttackQuestion | null;
  /** Damage the attack does to Pokemon its user picks, described for the bot's estimates (`after` deals it). */
  chosen?: ChosenDamage;
  /** "Before doing damage, ...": carried out before the damage is worked out (N's Joltik). */
  before?: (ctx: AttackContext) => void;
  /** The attack's damage when it is not simply the printed number (before Weakness / Resistance). */
  damage?: (ctx: AttackContext) => number;
  /** `damage` depends on which cards are in its user's hand, not just how many. */
  readsHand?: boolean;
  /**
   * Damage counters the attack places on the Defending Pokemon, described for the bot's estimates (`after` places
   * them): no Weakness or Resistance, and nothing when an effect prevents counters.
   */
  counters?: (ctx: AttackContext) => number;
  /** Everything else the attack does, after its damage (and before Knock Outs are resolved). */
  after?: (ctx: AttackContext) => void;
}

/** Positions (in `energyCards`) of the Energy cards that provide [M]. */
const metalEnergyIndices = (state: GameState, pokemon: PokemonInPlay): number[] =>
  pokemon.energyCards.flatMap((id, index) =>
    energyFrom(state, pokemon, id).some((energy) => isEnergyType(energy, 'Metal')) ? [index] : [],
  );

/**
 * Energy cards an attack of this Pokemon discarded from it: Boomerang Energy will come back, and Voltaic Lightning
 * Energy still counts for this attack's damage (the discard is chosen first, but happens after the damage).
 */
export function noteAttackDiscard(
  state: GameState,
  pokemon: PokemonInPlay,
  cardIds: string[],
): void {
  for (const cardId of cardIds) {
    const name = CARD_DB[cardId]?.name;
    if (name === 'Voltaic Lightning Energy') {
      const before =
        state.spentVoltaic?.instanceId === pokemon.instanceId ? state.spentVoltaic.count : 0;
      state.spentVoltaic = { instanceId: pokemon.instanceId, count: before + 1 };
    } else if (name === 'Boomerang Energy') {
      (state.returningEnergy ??= []).push({ instanceId: pokemon.instanceId, cardId });
    } else if (name === 'Nitro Fire Energy' && pokemon.card.type === 'Fire') {
      // Discarded by an effect of an attack of the [R] Pokemon it was on: back to its player's hand afterwards.
      const owner = ownerOf(state, pokemon);
      if (owner) {
        (state.returningEnergy ??= []).push({
          instanceId: pokemon.instanceId,
          cardId,
          toHand: owner,
        });
      }
    }
  }
}

/**
 * The game with this opposing Benched Pokemon gusted up (or as it is), for reading only: nothing is copied
 * but what the switch changes.
 */
export function gustedView(state: GameState, player: PlayerId, slot: 'active' | number): GameState {
  if (slot === 'active') return state;
  const them = other(player);
  const side = state.players[them];
  const incoming = side.bench[slot];
  if (!incoming || !side.active) return state;
  const bench = side.bench.slice();
  bench[slot] = side.active;
  return { ...state, players: { ...state.players, [them]: { ...side, active: incoming, bench } } };
}

/**
 * What an attack of `player`'s Active would do to this opposing Pokemon as their Active (a Benched one is
 * switched in first, as a gust would), with the attack's own bonuses worked out as when it is used. Its
 * optional add-on counts when it can be taken, or with `addon: 'free'` only when it costs nothing (the bot
 * otherwise takes one just to finish a Pokemon off). `source` is the card the attack is printed on (a copied
 * attack's isn't the Active). Everything runs on a copy of the game. An attack whose damage depends on a coin
 * flip is not read ahead: only what it is sure to do ("+" attacks: the printed number).
 */
export function estimateAttackDamage(
  state: GameState,
  player: PlayerId,
  entry: { attack: Attack; source: { card: { name: string } } },
  target: 'active' | number,
  { addon = 'any' }: { addon?: 'any' | 'free' } = {},
): number {
  if (target !== 'active' && !state.players[other(player)].bench[target]) return 0;
  const { attack } = entry;
  const effect = ATTACK_EFFECTS[`${entry.source.card.name}|${attack.name}`];
  let copy = gustedView(state, player, target);
  // Only an effect's own code could change anything, so only then is the game copied.
  if (effect?.damage || effect?.addon || effect?.counters) copy = cloneState({ ...copy, log: [] });
  const opponent = copy.players[other(player)];
  const attacker = copy.players[player].active;
  const defender = opponent.active;
  if (!attacker || !defender) return 0;
  // Printed numbers that aren't what the attack does at least.
  const printed = attack.damageSuffix === '×' || attack.damageSuffix === '-' ? 0 : attack.damage;
  let damage = printed;
  if (effect?.damage) {
    const context: AttackContext = {
      state: copy,
      player,
      opponent: other(player),
      attacker,
      defender,
      attack,
    };
    context.addon =
      !!effect.addon?.available(context) && (addon === 'any' || !!effect.addon.free?.(context));
    const dice = copy.rngState;
    const worked = effect.damage(context);
    damage = copy.rngState === dice ? worked : attack.damageSuffix === '+' ? attack.damage : 0;
  }
  const base = {
    ...attack,
    damage,
    ...(effect?.ignoreDefenderEffects ? { ignoreDefenderEffects: true } : {}),
    ...(effect?.ignoreWeakness ? { ignoreWeakness: true } : {}),
    ...(effect?.ignoreResistance ? { ignoreResistance: true } : {}),
    ...(effect?.ignoreWeaknessAndResistance
      ? { ignoreWeakness: true, ignoreResistance: true }
      : {}),
  };
  const dealt = computeAttackDamage(base, attacker, defender, copy);
  if (!effect?.counters) return dealt;
  const context: AttackContext = {
    state: copy,
    player,
    opponent: other(player),
    attacker,
    defender,
    attack,
  };
  const blocked =
    countersPreventedReason(copy, player, other(player), 'active', defender, attacker) !== null;
  return dealt + (blocked ? 0 : 10 * effect.counters(context));
}

/**
 * What an attack comes to as things stand, for showing next to it (R Command: 20 per Team Rocket Supporter in the
 * discard pile; Powerful Hand: its damage counters as damage), as [lowest, highest]: they differ when its user decides
 * while attacking (Rocket Feathers: how many cards to discard). Before Weakness and Resistance. Null when the printed
 * number is all there is to show: nothing varies, or it isn't known (a coin flip, the deck, a hidden hand).
 * `sourceName` is the card the attack is printed on.
 */
export function attackLiveDamage(
  state: GameState,
  player: PlayerId,
  attacker: PokemonInPlay,
  attack: Attack,
  sourceName: string = attacker.card.name,
): [number, number] | null {
  const effect = ATTACK_EFFECTS[`${sourceName}|${attack.name}`];
  if (!effect?.damage && !effect?.counters) return null;
  // A fresh copy for each answer: `before` carries it out, and may remember it against the attacker.
  const fresh = (): AttackContext => {
    const copy = cloneState({ ...state, log: [] });
    const own =
      inPlay(copy, player).find((pokemon) => pokemon.instanceId === attacker.instanceId) ??
      structuredClone(attacker);
    // Before the opponent has an Active (setup), a counter count still reads off the attacker's side.
    const defender = copy.players[other(player)].active ?? own;
    return { state: copy, player, opponent: other(player), attacker: own, defender, attack };
  };
  if (effect.counters) {
    const total = attack.damage + 10 * effect.counters(fresh());
    return [total, total];
  }
  // shortcut: a `before` with nothing to decide keeps the printed number, even the few whose total is already
  // certain (discard all [M] Energy); mark those individually if wanted.
  if (!effect.damage || (effect.before && !effect.picks)) return null;
  if (!state.players[other(player)].active) return null;
  // The viewer is 'player': the cards in the other hand are hidden.
  if (effect.readsHand && player !== 'player') return null;

  const totals: number[] = [];
  const work = (context: AttackContext): boolean => {
    const dice = context.state.rngState;
    totals.push(effect.damage!(context));
    return context.state.rngState === dice;
  };
  if (effect.picks) {
    const question = effect.picks(fresh());
    const first = (count: number) => Array.from({ length: count }, (_, index) => index);
    // The fewest, the most, and each single option (Undulating Slice's options are the counts themselves).
    const answers = !question
      ? [[]]
      : [
          first(question.min),
          first(question.max),
          ...(question.min <= 1 ? question.options.map((_, index) => [index]) : []),
        ];
    for (const picks of answers) {
      const context = { ...fresh(), picks };
      effect.before?.(context);
      if (!work(context)) return null;
    }
  } else {
    const context = fresh();
    const answers = effect.addon?.available(context) ? [false, true] : [false];
    for (const addon of answers) if (!work({ ...context, addon })) return null;
  }
  return [Math.min(...totals), Math.max(...totals)];
}

/**
 * What the bot answers to an attack's add-on: take it only when it is what finishes the Defending Pokemon
 * (it costs Energy, so it is not worth it for extra damage that isn't needed).
 */
export function botTakesAddon(
  state: GameState,
  player: PlayerId,
  ref: NonNullable<PendingConfirm['attack']>,
): boolean {
  const attacker = state.players[player].active;
  const defender = state.players[other(player)].active;
  if (!attacker || !defender) return false;
  const declared = ref.copied ? null : declaredAttack(state, attacker, ref.index, ref.benchSource);
  const cardName = ref.copied ? CARD_DB[ref.copied.cardId].name : declared?.source.card.name;
  const attack = ref.copied
    ? CARD_DB[ref.copied.cardId].attacks![ref.copied.attackIndex]
    : declared?.attack;
  if (!attack) return false;
  const effect = ATTACK_EFFECTS[`${cardName}|${attack.name}`];
  const context: AttackContext = {
    state,
    player,
    opponent: other(player),
    attacker,
    defender,
    attack,
  };
  // A free add-on that isn't damage ("you may draw until you have 6", Corkscrew Dive) is taken, while the deck
  // can spare the cards. shortcut: 6 stands for the largest "draw until" (6), upgrade if one draws to more.
  if (!effect?.damage) {
    return !!effect?.addon?.free?.(context) && state.players[player].deck.length > 6;
  }
  const damageOf = (addon: boolean) =>
    computeAttackDamage(
      { ...attack, damage: effect.damage!({ ...context, addon }) },
      attacker,
      defender,
      state,
    );
  // Extra damage that costs nothing is always worth taking.
  if (effect.addon?.free?.(context)) return true;
  const left = remainingHp(defender, state);
  return damageOf(true) >= left && damageOf(false) < left;
}

/** Put the Active Pokemon and every card attached to it into its owner's hand (Tuck Tail). */
export function returnActiveToHand(state: GameState, player: PlayerId): void {
  const owner = state.players[player];
  const active = owner.active;
  if (!active) return;
  if (handReturnBlocked(state, active)) {
    log(state, `${active.card.name} can't be put into ${player}'s hand (Mentally Calm).`);
    return;
  }
  owner.hand.push(active.card.id, ...active.evolvedFrom, ...active.energyCards, ...active.tools);
  owner.active = null;
  // The owner must choose a new Active from the Bench (or has no Pokemon left and loses).
  if (owner.bench.length > 0 && !state.pendingPromotions.includes(player)) {
    state.pendingPromotions.push(player);
  }
  log(state, `${player} put ${active.card.name} and all attached cards into their hand.`);
}

/** "Switch this Pokemon with 1 of your Benched Pokemon" (the attacker is the Active Pokemon). */
export function switchOwnChoice(state: GameState, player: PlayerId, source: string): void {
  startChoice(state, {
    player,
    source,
    prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.',
    options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
    min: 1,
    max: 1,
    handler: 'switchOwn',
  });
}

/**
 * Place damage counters on a Pokemon with an effect of an attack (`attacker` set) or an Ability (null).
 * Returns whether they were placed; when something prevents it, that is logged.
 */
export function placeDamageCounters(
  state: GameState,
  sourceOwner: PlayerId,
  targetOwner: PlayerId,
  slot: 'active' | number,
  target: PokemonInPlay,
  count: number,
  attacker: PokemonInPlay | null,
  source: string,
  /** False for a Tool, an Energy card or an Item: Abilities' effects are prevented, not theirs. */
  byAbility = attacker === null,
): boolean {
  const reason = sailShielded(state, target)
    ? 'Protective Sail'
    : countersPreventedReason(state, sourceOwner, targetOwner, slot, target, attacker, byAbility);
  if (reason !== null) {
    log(state, `${source}: damage counters on ${target.card.name} were prevented (${reason}).`);
    return false;
  }
  target.damageCounters += count;
  log(state, `${source} placed ${count} damage counters on ${target.card.name}.`);
  return true;
}

// ---------------------------------------------------------------------------------------------
// Special Energy: "When you attach this card from your hand to ..."
// ---------------------------------------------------------------------------------------------

const ENERGY_ATTACH_EFFECTS: Record<
  string,
  (state: GameState, player: PlayerId, target: PokemonInPlay) => void
> = {
  // Telepathic Psychic Energy: attached to a [P] Pokemon, search for up to 2 Basic [P] Pokemon for the Bench.
  'Telepathic Psychic Energy': (state, player, target) => {
    if (target.card.type !== 'Psychic') return;
    beginSearch(
      state,
      deckSearch(player, 'Telepathic Psychic Energy', {
        filter: { ...BASIC_POKEMON, type: 'Psychic' },
        max: 2,
        destination: 'bench',
      }),
    );
  },

  // Jet Energy: attached to a Benched Pokemon, it switches that Pokemon with the Active one.
  'Jet Energy': (state, player, target) => {
    const slot = state.players[player].bench.indexOf(target);
    if (slot >= 0) swapWithActive(state, player, slot);
  },

  // Enriching Energy: draw 4 cards.
  'Enriching Energy': (state, player) => {
    drawUpTo(state, player, 4);
    log(state, `${player} drew 4 cards (Enriching Energy).`);
  },
};

/** An Energy card was attached from the hand (not by another effect): run its "when you attach" text. */
export function onEnergyAttachedFromHand(
  state: GameState,
  player: PlayerId,
  target: PokemonInPlay,
  cardId: string,
): void {
  ENERGY_ATTACH_EFFECTS[CARD_DB[cardId]?.name]?.(state, player, target);
  const side = state.players[player];
  const slot = side.active === target ? 'active' : side.bench.indexOf(target);
  // Auto Heal (Magearna): while it is Active, heal 90 damage from the Pokémon each Energy card from the hand goes on.
  if (side.active && abilityWorking(state, side.active, 'Auto Heal')) {
    const healed = healDamage(state, target, 90);
    if (healed > 0) log(state, `Auto Heal: ${healed} damage was healed from ${target.card.name}.`);
  }
  // Gnawing Curse (Gengar ex): 2 damage counters on the Pokémon, for each Gengar ex of the other player's that works.
  if (slot !== -1) {
    for (const gengar of inPlay(state, other(player))) {
      if (!abilityWorking(state, gengar, 'Gnawing Curse')) continue;
      placeDamageCounters(state, other(player), player, slot, target, 2, null, 'Gnawing Curse');
    }
  }
}

/** "This attack also does N damage to itself": counters on the attacker, with no Weakness. */
export const recoil =
  (amount: number) =>
  ({ state, attacker }: AttackContext): void => {
    attacker.damageCounters += amount / 10;
    log(state, `${attacker.card.name} did ${amount} damage to itself.`);
  };

/** "Flip a coin. If heads, this attack does N more damage." */
const headsBonus =
  (amount: number) =>
  ({ state, attack }: AttackContext): number =>
    attack.damage + (flipCoinLogged(state) === 'heads' ? amount : 0);

/**
 * "Switch out your opponent's Active Pokemon to the Bench. (Your opponent chooses the new Active
 * Pokemon.)" The chooser is the opponent, in the middle of this player's turn.
 */
export function switchOutDefender({
  state,
  player,
  opponent,
  attacker,
  defender,
  attack,
}: AttackContext) {
  // Nothing to switch with, or the damage already Knocked it Out (that is handled as a Knock Out).
  const bench = state.players[opponent].bench;
  if (bench.length === 0 || remainingHp(defender, state) <= 0) return;
  if (attackEffectsPreventedReason(state, player, opponent, defender, attacker) !== null) {
    log(state, `${attack.name}: its effect on ${defender.card.name} was prevented.`);
    return;
  }
  startChoice(state, {
    player: opponent,
    source: attack.name,
    prompt: `${attack.name} switches out your Active Pokémon. Choose your new Active Pokémon.`,
    options: pokemonOptions(state, opponent, (_, slot) => slot !== 'active'),
    min: 1,
    max: 1,
    handler: 'bounceBack',
  });
}

/** The Energy cards attached to this Pokemon of `player`, as options. */
const ownEnergyOptions = (state: GameState, player: PlayerId, pokemon: PokemonInPlay) =>
  energyOptions(state, player, (_, holder) => holder === pokemon);

/** Aura Jab: each click on a Benched Pokemon attaches one of the Basic [F] Energy in the discard pile. */
function auraJabChoice(
  state: GameState,
  player: PlayerId,
  left: number,
  then?: PendingChoice['then'],
): void {
  if (left <= 0 || !state.players[player].discard.some(isBasicFightingEnergy)) return;
  startChoice(state, {
    player,
    source: 'Aura Jab',
    prompt: `Click a Benched Pokémon to attach a Basic [F] Energy from your discard pile to it (${left} more at most).`,
    options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
    min: 0,
    max: 1,
    handler: 'auraJab',
    data: { left },
    doneLabel: 'Done',
    then,
  });
}

/** Every attack of these cards, once each, as options for a copying attack. */
export function attackOptions(cardIds: string[]): ChoiceOption[] {
  return [...new Set(cardIds)].flatMap((cardId) =>
    (CARD_DB[cardId].attacks ?? []).map((_, attackIndex) => ({
      kind: 'attack' as const,
      cardId,
      attackIndex,
    })),
  );
}

/** Ask which of these attacks to use as this one (nothing happens when there are none). */
export function copyAttackChoice(
  state: GameState,
  player: PlayerId,
  source: string,
  options: ChoiceOption[],
): void {
  startChoice(state, {
    player,
    source,
    prompt: 'Choose an attack to use as this attack.',
    options,
    min: 1,
    max: 1,
    handler: 'copyAttack',
  });
}

/**
 * An attack's effect on the Defending Pokemon that lasts into their next turn. Effect prevention (Emperor's
 * Stance, Mist Energy) stops it.
 */
export function onDefenderNextTurn(
  { state, player, opponent, attacker, defender, attack }: AttackContext,
  effect: DefenderEffect,
): void {
  if (attackEffectsPreventedReason(state, player, opponent, defender, attacker) !== null) {
    log(state, `${attack.name}: its effect on ${defender.card.name} was prevented.`);
    return;
  }
  addEffect(state, defender, {
    ...effect,
    source: attack.name,
    inTurns: effect.inTurns ?? 1,
  } as Parameters<typeof addEffect>[2]);
}

/**
 * Any effect on the Defending Pokemon (see `PokemonEffect`). It starts in its owner's next turn (`inTurns` 1) unless
 * `inTurns` says otherwise: 2 is "during your next turn" (Screech).
 */
export type DefenderEffect = (PokemonEffect extends infer E
  ? E extends PokemonEffect
    ? Omit<E, 'from' | 'until' | 'source' | 'keeps'>
    : never
  : never) & { inTurns?: number };
export const cantRetreatNextTurn = (context: AttackContext): void =>
  onDefenderNextTurn(context, { kind: 'cantRetreat' });

/** "During your next turn, this Pokemon can't use <this attack>." */
export const notAgainNextTurn = ({ state, attacker, attack }: AttackContext): void =>
  addEffect(state, attacker, {
    kind: 'cantUseAttack',
    attack: attack.name,
    source: attack.name,
    inTurns: 2,
  });

/** "During your next turn, this Pokemon can't attack." */
export const cantAttackNextTurn = ({ state, attacker, attack }: AttackContext): void =>
  addEffect(state, attacker, { kind: 'cantAttack', source: attack.name, inTurns: 2 });

/** "Discard all Energy from this Pokemon." */
export function discardAllEnergy(state: GameState, player: PlayerId, pokemon: PokemonInPlay): void {
  const gone = pokemon.energyCards.splice(0);
  state.players[player].discard.push(...gone);
  noteAttackDiscard(state, pokemon, gone);
  log(state, `${player} discarded ${gone.length} Energy from ${pokemon.card.name}.`);
}

/** What a search does once its cards are placed (`PendingSearch.hook`), given the cards taken. */
export const SEARCH_HOOKS: Record<
  string,
  (state: GameState, player: PlayerId, taken: string[], search: PendingSearch) => void
> = {
  // Janine's Secret Art: "If you attached Energy to your Active Pokemon in this way, it is now Poisoned."
  janinePoison: (state, player, taken, search) => {
    const active = state.players[player].active;
    const charged = search.attachEach?.slice(0, taken.length) ?? [];
    if (active && charged.includes('active') && inflictStatus(state, player, 'Poisoned')) {
      log(state, `${active.card.name} is now Poisoned.`);
    }
  },
};

export const ATTACK_EFFECTS: Record<string, AttackEffect> = {
  'Mega Lopunny ex|Gale Thrust': {
    // "If this Pokemon moved from your Bench to the Active Spot this turn, ... 170 more damage."
    damage: ({ state, attacker, attack }) =>
      attack.damage + (attacker.movedActiveTurn === state.turnNumber ? 170 : 0),
  },

  "N's Reshiram|Powerful Rage": {
    // "20 damage for each damage counter on this Pokemon."
    damage: ({ attacker, attack }) => attack.damage * attacker.damageCounters,
  },

  // "30 damage for each Basic Energy card in your opponent's discard pile."
  "N's Darmanitan|Back Draft": {
    damage: ({ state, opponent, attack }) =>
      attack.damage * state.players[opponent].discard.filter(isBasicEnergy).length,
  },

  // "Discard all Energy from this Pokemon, and this attack also does 90 damage to 1 of your opponent's Benched Pokemon."
  "N's Darmanitan|Flamebody Cannon": {
    chosen: { damage: 90, count: 1, from: 'bench' },
    after: ({ state, player, opponent, attacker, attack }) => {
      discardAllEnergy(state, player, attacker);
      startChoice(state, {
        ...attackTargetChoice(state, player, opponent, attack.name, 90),
        prompt:
          "Choose 1 of your opponent's Benched Pokémon to take 90 damage. (No Weakness or Resistance for Benched Pokémon.)",
        options: pokemonOptions(state, opponent, (_, slot) => slot !== 'active'),
      });
    },
  },

  'Cacturne|Linear Attack': {
    chosen: { damage: 30, count: 1, from: 'any' },
    after: ({ state, player, opponent, attack }) =>
      startChoice(state, attackTargetChoice(state, player, opponent, attack.name, 30)),
  },

  'Kyurem|Trifrost': {
    chosen: { damage: 110, count: 3, from: 'any' },
    // 110 to 3 different Pokemon of theirs (all of them when there are no more than 3).
    after: ({ state, player, opponent, attacker, attack }) => {
      discardAllEnergy(state, player, attacker);
      const choice = attackTargetChoice(state, player, opponent, attack.name, 110);
      const count = Math.min(3, choice.options.length);
      startChoice(state, {
        ...choice,
        prompt: `Choose ${count} of your opponent's Pokémon to take 110 damage each. (No Weakness or Resistance for Benched Pokémon.)`,
        min: count,
        max: count,
        handler: 'trifrost',
      });
    },
  },

  'Zeraora|Thunder Raid': {
    chosen: { damage: 210, count: 1, from: 'bench', only: (pokemon) => hasTag(pokemon.card, 'ex') },
    after: ({ state, player, opponent, attacker, attack }) => {
      discardAllEnergy(state, player, attacker);
      startChoice(state, {
        ...attackTargetChoice(state, player, opponent, attack.name, 210),
        prompt: "Choose 1 of your opponent's Benched Pokémon ex to take 210 damage.",
        options: pokemonOptions(
          state,
          opponent,
          (pokemon, slot) => slot !== 'active' && hasTag(pokemon.card, 'ex'),
        ),
      });
    },
  },

  'Wellspring Mask Ogerpon ex|Sob': { after: cantRetreatNextTurn },

  'Wellspring Mask Ogerpon ex|Torrential Pump': {
    chosen: { damage: 120, count: 1, from: 'bench', onlyToKnockOut: true },
    // "You may shuffle 3 Energy attached to this Pokemon into your deck. If you do, ... 120 damage to 1 of your
    // opponent's Benched Pokemon." Done after the damage, as much as it can: with less than 3 attached, all of it,
    // but at least some.
    after: ({ state, player, attacker, attack }) => {
      const cost = Math.min(3, energyOn(state, attacker).length);
      if (cost === 0) return;
      const options = ownEnergyOptions(state, player, attacker);
      startChoice(state, {
        player,
        source: attack.name,
        prompt: `You may click Energy on this Pokémon worth ${cost} to shuffle into your deck, and do 120 damage to 1 of your opponent's Benched Pokémon.`,
        options,
        min: 0,
        max: options.length,
        energyCost: cost,
        handler: 'torrentialPump',
        doneLabel: 'Skip',
      });
    },
  },

  // "During your next turn, this Pokemon can't use attacks." A copier is "this Pokemon", so it gets it too.
  "N's Zekrom|Rampaging Thunder": { after: cantAttackNextTurn },
  'Iron Leaves ex|Prism Edge': { after: cantAttackNextTurn },
  'Mega Lucario ex|Mega Brave': { after: notAgainNextTurn },
  'Riolu|Accelerating Stab': { after: notAgainNextTurn },
  'Chikorita|Growl': {
    // "Attacks used by the Defending Pokemon do 20 less damage (before applying Weakness and Resistance)."
    after: (context) => onDefenderNextTurn(context, { kind: 'weakened', amount: 20 }),
  },

  "N's Zoroark ex|Night Joker": {
    // "Choose 1 of your Benched N's Pokemon's attacks and use it as this attack." Not another Night Joker,
    // which would only ask the same question again.
    after: ({ state, player, attack }) => {
      const benched = state.players[player].bench
        .filter((pokemon) => pokemon.card.name.startsWith("N's "))
        .map((pokemon) => pokemon.card.id);
      const options = attackOptions(benched).filter(
        (option) =>
          option.kind === 'attack' &&
          CARD_DB[option.cardId].attacks![option.attackIndex].name !== attack.name,
      );
      copyAttackChoice(state, player, attack.name, options);
    },
  },

  'Slowking|Seek Inspiration': {
    // "Discard the top card of your deck, and if that card is a Pokemon that doesn't have a Rule Box,
    // choose 1 of its attacks and use it as this attack."
    after: ({ state, player, attack }) => {
      const owner = state.players[player];
      const cardId = owner.deck.shift();
      if (!cardId) return;
      owner.discard.push(cardId);
      const card = CARD_DB[cardId];
      log(state, `${attack.name}: ${player} discarded ${card.name} from the top of their deck.`);
      if (card.supertype !== 'Pokemon' || hasRuleBox(card)) return;
      copyAttackChoice(state, player, attack.name, attackOptions([cardId]));
    },
  },

  'Annihilape|Destined Fight': {
    // "Both Active Pokemon are Knocked Out." Not damage, so Lillie's Pearl has nothing to say.
    after: ({ state, player, opponent, attacker, defender, attack }) => {
      const knockOut = (pokemon: PokemonInPlay) => {
        pokemon.damageCounters = Math.max(
          pokemon.damageCounters,
          Math.ceil(effectiveHp(state, pokemon) / 10),
        );
        pokemon.knockedOutByEffect = true;
      };
      if (attackEffectsPreventedReason(state, player, opponent, defender, attacker) === null) {
        knockOut(defender);
      } else {
        log(state, `${attack.name}: its effect on ${defender.card.name} was prevented.`);
      }
      knockOut(attacker);
    },
  },

  'Bayleef|Push Down': { after: switchOutDefender },

  'Buneary|Run Around': {
    after: ({ state, player }) => switchOwnChoice(state, player, 'Run Around'),
  },

  'Mew ex|Teleportation Burst': {
    // "You may switch": no pick keeps it in the Active Spot.
    after: ({ state, player, attack }) =>
      startChoice(state, {
        player,
        source: attack.name,
        prompt: 'You may choose a Benched Pokémon to switch with your Active Pokémon.',
        options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
        min: 0,
        max: 1,
        handler: 'switchOwn',
      }),
  },

  'Celebi|Traverse Time': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, {
          filter: {
            anyOf: [
              { supertype: 'Pokemon', type: 'Grass' },
              { supertype: 'Trainer', subtype: 'Stadium' },
            ],
          },
          max: 3,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  'Chien-Pao|Icicle Loop': {
    after: ({ state, player, attacker, attack }) =>
      startChoice(state, {
        player,
        source: attack.name,
        prompt: 'Choose an Energy attached to this Pokémon to put into your hand.',
        options: ownEnergyOptions(state, player, attacker),
        min: 1,
        max: 1,
        handler: 'energyToHand',
      }),
  },

  'Iron Thorns ex|Volt Cyclone': {
    // The same two questions as Energy Switch, starting from this Pokemon's Energy.
    after: ({ state, player, attacker, attack }) => {
      if (state.players[player].bench.length === 0) return;
      startChoice(state, {
        player,
        source: attack.name,
        prompt: 'Choose an Energy attached to this Pokémon to move to a Benched Pokémon.',
        options: ownEnergyOptions(state, player, attacker),
        min: 1,
        max: 1,
        handler: 'energySwitchSource',
      });
    },
  },

  'Mega Lucario ex|Aura Jab': {
    after: ({ state, player }) => auraJabChoice(state, player, 3),
  },

  'Slowpoke|Dangle Tail': {
    after: ({ state, player, attack }) =>
      startChoice(state, {
        player,
        source: attack.name,
        prompt: 'Choose a Pokémon in your discard pile to put into your hand.',
        options: discardOptions(state, player, isPokemonCard),
        min: 1,
        max: 1,
        handler: 'discardToHand',
      }),
  },

  'Applin|Tumbling Attack': { damage: headsBonus(20) },

  'Applin|Mini Drain': {
    // "Heal 10 damage from this Pokemon."
    after: ({ state, player, attacker }) => {
      const healed = healDamage(state, attacker, 10);
      if (healed > 0) log(state, `${player} healed ${healed} damage from ${attacker.card.name}.`);
    },
  },

  'Dipplin|Coated Attack': {
    // "During your opponent's next turn, prevent all damage done to this Pokemon by attacks from Basic Pokemon."
    after: ({ state, attacker, attack }) =>
      addEffect(state, attacker, {
        kind: 'preventDamageFrom',
        by: 'basic',
        source: attack.name,
        inTurns: 1,
      }),
  },

  'Buneary|Charm': {
    // "Attacks used by the Defending Pokemon do 20 less damage (before applying Weakness and Resistance)."
    after: (context) => onDefenderNextTurn(context, { kind: 'weakened', amount: 20 }),
  },

  "Genesect|Bug's Cannon": {
    // "20 damage to 1 of your opponent's Pokemon for each [G] Energy attached to this Pokemon."
    chosen: { damage: bugsCannonDamage, count: 1, from: 'any' },
    after: ({ state, player, opponent, attacker, attack }) =>
      startChoice(
        state,
        attackTargetChoice(state, player, opponent, attack.name, bugsCannonDamage(state, attacker)),
      ),
  },

  'Annihilape|Ghostly Blow': {
    // "Place 5 damage counters on 1 of your opponent's Benched Pokemon."
    after: ({ state, player, opponent, attacker, attack }) => {
      const options = pokemonOptions(
        state,
        opponent,
        (pokemon, slot) =>
          slot !== 'active' &&
          countersPreventedReason(state, player, opponent, slot, pokemon, attacker) === null,
      );
      if (options.length === 0) return;
      startChoice(state, {
        player,
        source: attack.name,
        prompt: "Choose 1 of your opponent's Benched Pokémon to take 5 damage counters.",
        options,
        min: 1,
        max: 1,
        handler: 'placeCounters',
        data: { count: 5 },
      });
    },
  },
  'Cacnea|Knock Away': { damage: headsBonus(10) },

  'Dipplin|Do the Wave': {
    damage: ({ state, player, attack }) => attack.damage * state.players[player].bench.length,
  },

  'Hydrapple ex|Syrup Storm': {
    // 30 more for each [G] Energy attached to all of your Pokemon.
    damage: ({ state, player, attack }) =>
      attack.damage +
      30 *
        inPlay(state, player)
          .flatMap((pokemon) => energyOn(state, pokemon))
          .filter((energy) => isEnergyType(energy, 'Grass')).length,
  },

  'Teal Mask Ogerpon ex|Myriad Leaf Shower': {
    damage: ({ state, attacker, defender, attack }) =>
      attack.damage + 30 * (energyOn(state, attacker).length + energyOn(state, defender).length),
  },

  'Cacturne|Punishing Needles': {
    damage: ({ state, opponent, attack }) =>
      attack.damage +
      50 *
        inPlay(state, opponent).filter(
          (pokemon) => (pokemon.card.abilities?.length ?? 0) > 0 && abilitiesActive(state, pokemon),
        ).length,
  },

  'Passimian|Coordinated Throwing': {
    damage: ({ state, player, attack }) =>
      attack.damage * inPlay(state, player).filter((p) => isBasicPokemon(p.card)).length,
  },

  'Pecharunt ex|Irritated Outburst': {
    // 60 for each Prize card the opponent has taken (of their 6).
    damage: ({ state, opponent, attack }) =>
      attack.damage * Math.max(0, 6 - state.players[opponent].prizes.length),
  },

  'Moltres|Fighting Wings': {
    damage: ({ defender, attack }) => attack.damage + (hasTag(defender.card, 'ex') ? 90 : 0),
  },

  'Fan Rotom|Assault Landing': {
    damage: ({ state, attack }) => (state.stadium ? attack.damage : 0),
  },

  'Solrock|Cosmic Beam': {
    ignoreWeaknessAndResistance: true,
    damage: ({ state, player, attack }) =>
      state.players[player].bench.some((p) => p.card.name === 'Lunatone') ? attack.damage : 0,
  },

  'Mega Lopunny ex|Spiky Hopper': { ignoreDefenderEffects: true },
  "N's Zekrom|Shred": { ignoreDefenderEffects: true },

  'Hariyama|Wild Press': { after: recoil(70) },
  'Tapu Bulu|Wood Hammer': { after: recoil(30) },

  'Annihilape|Tantrum': {
    after: ({ state, player, attacker }) => {
      if (inflictStatus(state, player, 'Confused', player)) {
        log(state, `${attacker.card.name} is now Confused.`);
      }
    },
  },

  "Lillie's Clefairy ex|Full Moon Rondo": {
    // "20 more damage for each Benched Pokemon (both yours and your opponent's)."
    damage: ({ state, attack }) =>
      attack.damage + 20 * (state.players.player.bench.length + state.players.bot.bench.length),
  },

  'Elgyem|Slight Shift': {
    // "Move an Energy from 1 of your opponent's Pokemon to another of their Pokemon." An effect of the
    // attack on those Pokemon, so effect prevention (Mist Energy, Emperor's Stance) protects them.
    after: ({ state, player, opponent, attacker, attack }) => {
      const open = (pokemon: PokemonInPlay) =>
        attackEffectsPreventedReason(state, player, opponent, pokemon, attacker) === null;
      if (state.players[opponent].bench.length === 0 && !state.players[opponent].active) return;
      startChoice(state, {
        player,
        source: attack.name,
        prompt: "Choose an Energy attached to one of your opponent's Pokémon to move.",
        options: energyOptions(
          state,
          opponent,
          (_, pokemon) => open(pokemon) && inPlay(state, opponent).length >= 2,
        ),
        min: 1,
        max: 1,
        handler: 'slightShiftEnergy',
      });
    },
  },

  'Dragapult ex|Phantom Dive': {
    // "Put 6 damage counters on your opponent's Benched Pokemon in any way you like": one at a time.
    after: ({ state, player, opponent, attack }) =>
      placeCounterChoice(state, player, opponent, attack.name, 6),
  },

  'Mega Froslass ex|Resentful Refrain': {
    // "50 damage for each card in your opponent's hand."
    damage: ({ state, opponent }) => 50 * state.players[opponent].hand.length,
  },

  'Mega Froslass ex|Absolute Snow': {
    // "Your opponent's Active Pokemon is now Asleep."
    after: ({ state, player, opponent }) => {
      if (inflictStatus(state, opponent, 'Asleep', player)) {
        log(state, `${state.players[opponent].active?.card.name} is now Asleep.`);
      }
    },
  },

  'Munkidori|Mind Bend': {
    after: ({ state, player, opponent }) => {
      if (inflictStatus(state, opponent, 'Confused', player)) {
        log(state, `${state.players[opponent].active?.card.name} is now Confused.`);
      }
    },
  },

  'Budew|Itchy Pollen': {
    // "During your opponent's next turn, they can't play any Item cards from their hand." An effect on the
    // player, not on a Pokemon, so it can't be prevented by what protects the Defending Pokemon.
    after: ({ state, opponent, attack }) => {
      addSideEffect(state, {
        kind: 'handLock',
        lock: 'Item',
        player: opponent,
        source: attack.name,
        inTurns: 1,
      });
      log(state, `${opponent} can't play Item cards during their next turn.`);
    },
  },

  'Dunsparce|Dig': {
    // "Flip a coin. If heads, during your opponent's next turn, prevent all damage from and effects of
    // attacks done to this Pokemon."
    after: ({ state, attacker, attack }) => {
      if (flipCoinLogged(state) === 'heads') {
        addEffect(state, attacker, { kind: 'preventAll', source: attack.name, inTurns: 1 });
      }
    },
  },

  'Dudunsparce ex|Tenacious Tail': {
    damage: ({ state, opponent, attack }) =>
      attack.damage *
      inPlay(state, opponent).filter((pokemon) => hasTag(pokemon.card, 'ex')).length,
  },

  'Dudunsparce ex|Destructive Drill': { ignoreDefenderEffects: true },

  'Alakazam|Powerful Hand': {
    counters: ({ state, player }) => 2 * state.players[player].hand.length,
    // "Place 2 damage counters on your opponent's Active Pokemon for each card in your hand." Counters are
    // not attack damage: no Weakness / Resistance, but an effect that stops the attack's effects stops them.
    after: ({ state, player, opponent, attacker, defender, attack }) =>
      placeDamageCounters(
        state,
        player,
        opponent,
        'active',
        defender,
        2 * state.players[player].hand.length,
        attacker,
        attack.name,
      ),
  },

  'Abra|Teleportation Attack': {
    after: ({ state, player }) => switchOwnChoice(state, player, 'Teleportation Attack'),
  },

  'Dunsparce|Trading Places': {
    after: ({ state, player }) => switchOwnChoice(state, player, 'Trading Places'),
  },

  'Beldum|Iron Tackle': {
    after: ({ state, attacker }) => {
      attacker.damageCounters += 1;
      log(state, `${attacker.card.name} did 10 damage to itself.`);
    },
  },

  // Call for Family: search for up to 2 Basics (1 for Eevee, Litwick, Scatterbug) onto the Bench
  'Drilbur|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
      ),
  },
  'Fennekin|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
      ),
  },
  "N's Vanillite|Call for Family": {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
      ),
  },
  'Numel|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
      ),
  },
  'Swinub|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
      ),
  },
  'Toxel|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
      ),
  },
  'Trapinch|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
      ),
  },
  'Eevee|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 1, destination: 'bench' }),
      ),
  },
  'Litwick|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 1, destination: 'bench' }),
      ),
  },
  'Scatterbug|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 1, destination: 'bench' }),
      ),
  },

  'Piplup|Call for Support': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, {
          filter: { supertype: 'Trainer', subtype: 'Supporter' },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  'Mega Excadrill ex|Undermine': {
    after: ({ state, opponent }) => {
      const milled = state.players[opponent].deck.splice(0, 2);
      state.players[opponent].discard.push(...milled);
      log(state, `${opponent} discarded the top ${milled.length} cards of their deck.`);
    },
  },

  'Metagross|Metallic Hammer': {
    // "You may discard 3 [M] Energy from this Pokemon and have this attack do 150 more damage." Both halves
    // are one choice, not a condition: a copier without 3 may still say yes, discarding what it has.
    addon: {
      prompt:
        'You may discard 3 [M] Energy from this Pokémon and have this attack do 150 more damage.',
      available: () => true,
      free: ({ state, attacker }) => metalEnergyIndices(state, attacker).length === 0,
      pay: ({ state, player, attacker }) => {
        const owner = state.players[player];
        const chosen = metalEnergyIndices(state, attacker).slice(0, 3);
        if (chosen.length === 0) return;
        const gone = chosen.map((index) => attacker.energyCards[index]);
        owner.discard.push(...gone);
        noteAttackDiscard(state, attacker, gone);
        attacker.energyCards = attacker.energyCards.filter((_, index) => !chosen.includes(index));
        log(state, `${player} discarded ${chosen.length} Metal Energy from ${attacker.card.name}.`);
      },
    },
    damage: ({ attack, addon }) => attack.damage + (addon ? 150 : 0),
  },

  'Mega Excadrill ex|Maximum Drilling': {
    // "At least 2 extra Energy attached (in addition to this attack's cost)": +130.
    damage: ({ state, attacker, attack }) =>
      attack.damage + (energyOn(state, attacker).length - attack.cost.length >= 2 ? 130 : 0),
  },

  'Mega Kangaskhan ex|Rapid-Fire Combo': {
    // Flip until tails: +50 for each heads.
    damage: ({ state, attack }) => {
      let heads = 0;
      while (flipCoinLogged(state) === 'heads') heads += 1;
      return attack.damage + 50 * heads;
    },
  },

  'Talonflame ex|Talon Hunt': {
    // "You may search": any 2 cards, and you may take none.
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: {}, max: 2, destination: 'hand' }),
      ),
  },

  "Ethan's Ho-Oh ex|Shining Feathers": {
    after: ({ state, player }) => {
      for (const pokemon of inPlay(state, player)) healDamage(state, pokemon, 50);
      log(state, `${player} healed 50 damage from each of their Pokémon.`);
    },
  },

  "Ethan's Cyndaquil|Ember": {
    // "Discard an Energy from this Pokemon." Its player picks which, when there is a choice.
    after: ({ state, player, attacker, attack }) =>
      startChoice(state, {
        player,
        source: attack.name,
        prompt: 'Choose an Energy attached to this Pokémon to discard.',
        options: ownEnergyOptions(state, player, attacker),
        min: 1,
        max: 1,
        handler: 'discardOwnEnergy',
      }),
  },

  "Ethan's Typhlosion|Buddy Blast": {
    // 60 more for each Ethan's Adventure in your discard pile.
    damage: ({ state, player, attack }) =>
      attack.damage +
      60 *
        state.players[player].discard.filter((id) => CARD_DB[id]?.name === "Ethan's Adventure")
          .length,
  },

  "Ethan's Pichu|Zapping Draw": {
    after: ({ state, player }) => {
      drawUpTo(state, player, 1);
      log(state, `${player} drew a card.`);
    },
  },

  'Meowth ex|Tuck Tail': {
    after: ({ state, player }) => returnActiveToHand(state, player),
  },

  'Fezandipiti ex|Cruel Arrow': {
    chosen: { damage: 100, count: 1, from: 'any' },
    after: ({ state, player, opponent, attack }) =>
      startChoice(state, attackTargetChoice(state, player, opponent, attack.name, 100)),
  },

  'Mega Skarmory ex|Sonic Ripper': {
    chosen: { damage: 220, count: 1, from: 'any' },
    after: ({ state, player, opponent, attacker, attack }) => {
      // "Shuffle all Energy attached to this Pokemon into your deck", then 220 to 1 of their Pokemon.
      const owner = state.players[player];
      const returned = attacker.energyCards.splice(0);
      owner.deck = shuffle([...owner.deck, ...returned], state);
      log(
        state,
        `${player} shuffled ${returned.length} Energy from ${attacker.card.name} into their deck.`,
      );
      startChoice(state, attackTargetChoice(state, player, opponent, attack.name, 220));
    },
  },

  // Effects that last until a later turn (see lasting.ts). They go away if the Pokemon moves to the Bench.
  'Genesect ex|Protect Charge': {
    // "During your opponent's next turn, this Pokemon takes 30 less damage from attacks."
    after: ({ state, attacker, attack }) =>
      addEffect(state, attacker, {
        kind: 'damageReduction',
        amount: 30,
        source: attack.name,
        inTurns: 1,
      }),
  },

  'Empoleon ex|Iron Feathers': {
    after: ({ state, attacker, attack }) =>
      addEffect(state, attacker, {
        kind: 'damageReduction',
        amount: 60,
        source: attack.name,
        inTurns: 1,
      }),
  },

  'Latias ex|Eon Blade': {
    // "During your next turn, this Pokemon can't attack." (your next turn is 2 turns from now)
    after: ({ state, attacker, attack }) =>
      addEffect(state, attacker, { kind: 'cantAttack', source: attack.name, inTurns: 2 }),
  },

  'Fletchinder|Clutch': { after: cantRetreatNextTurn },

  'Metagross|Bounce Back': { after: switchOutDefender },

  'Mega Rayquaza ex|Storm Emerald': {
    // 50 damage for each [R] and each [L] Energy attached to all of your Pokemon.
    damage: ({ state, player }) =>
      50 *
      inPlay(state, player)
        .flatMap((pokemon) => energyOn(state, pokemon))
        .filter((energy) => isEnergyType(energy, 'Fire') || isEnergyType(energy, 'Lightning'))
        .length,
  },
};

// ---------------------------------------------------------------------------------------------
// Choices (pick a Pokemon, a hand card, an attached Energy)
// ---------------------------------------------------------------------------------------------

/** The lasting `retaliate` effects of a Pokemon the attack just damaged: counters on the Attacking Pokemon. */
function retaliate(
  state: GameState,
  attackerOwner: PlayerId,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
): void {
  const side = state.players[attackerOwner];
  const slot = side.active === attacker ? 'active' : side.bench.indexOf(attacker);
  if (slot === -1) return;
  // The damage this attack did to it: what it has taken from attacks this turn (only one attack is used a turn).
  const done =
    defender.attackDamageTaken?.turn === state.turnNumber ? defender.attackDamageTaken.amount : 0;
  for (const effect of activeEffects(state, defender)) {
    if (effect.kind !== 'retaliate') continue;
    const count = effect.counters === 'damageDone' ? Math.round(done / 10) : effect.counters;
    if (count > 0) {
      placeDamageCounters(
        state,
        other(attackerOwner),
        attackerOwner,
        slot,
        attacker,
        count,
        defender,
        effect.source,
      );
    }
  }
}

/**
 * Tools that act when the Active Pokemon is damaged by an attack (even if it is then Knocked Out):
 *  - Lucky Helmet: its player draws 2 cards.
 *  - Handheld Fan: its player moves an Energy from the Attacking Pokemon to 1 of the attacker's Benched
 *    Pokemon (they choose which Energy and which Pokemon).
 * Nothing happens while Jamming Tower is in play. Called after the damage has been dealt.
 */
export function onActivePokemonDamaged(
  state: GameState,
  attackerOwner: PlayerId,
  /** Null when it is no longer in play. */
  attacker: PokemonInPlay | null,
  defender: PokemonInPlay,
): void {
  const defenderOwner = other(attackerOwner);
  // Ready to Ram, Repulsor Axe, Shellnado Spin, Strong Bash: counters on the Attacking Pokemon, even if the defender
  // was Knocked Out. An effect of the defender's attack, so what stops attack effects on the attacker stops it.
  if (attacker) retaliate(state, attackerOwner, attacker, defender);
  // Antique Skull Fossil's Spiny Skull: 3 damage counters on the Attacking Pokemon (even if the fossil was Knocked Out).
  if (attacker && abilityWorking(state, defender, 'Spiny Skull')) {
    const side = state.players[attackerOwner];
    const slot = side.active === attacker ? 'active' : side.bench.indexOf(attacker);
    if (slot !== -1) {
      placeDamageCounters(
        state,
        defenderOwner,
        attackerOwner,
        slot,
        attacker,
        3,
        null,
        'Spiny Skull',
      );
    }
  }
  // Incandescent Body (Heatran), Poison Point (Scolipede): the Attacking Pokemon is now Burned / Poisoned (even if
  // this Pokemon was Knocked Out). An Ability's effect, not an attack's, so effect prevention doesn't stop it.
  if (attacker && state.players[attackerOwner].active === attacker) {
    if (abilityWorking(state, defender, 'Incandescent Body')) {
      inflictByAbility(state, attackerOwner, 'Burned');
    }
    if (abilityWorking(state, defender, 'Poison Point')) {
      inflictByAbility(state, attackerOwner, 'Poisoned');
    }
  }
  // Needly Armor (Chesnaught, Active only): 3 damage counters on the Attacking Pokémon for each [G] Energy attached to it.
  // Pummeling Payback (Orthworm ex): 2 for each [M] Energy attached to it. Both work even if it was Knocked Out.
  // (The counters are an Ability's effect: only what stops an Ability's effects on the attacker stops them.)
  for (const [name, type, each] of [
    ['Needly Armor', 'Grass', 3],
    ['Pummeling Payback', 'Metal', 2],
  ] as const) {
    if (!attacker || !abilityWorking(state, defender, name)) continue;
    const side = state.players[attackerOwner];
    const slot = side.active === attacker ? 'active' : side.bench.indexOf(attacker);
    const energy = energyOn(state, defender).filter((one) => isEnergyType(one, type)).length;
    if (slot !== -1 && energy > 0) {
      placeDamageCounters(
        state,
        defenderOwner,
        attackerOwner,
        slot,
        attacker,
        each * energy,
        null,
        name,
      );
    }
  }
  // Counterattack Quills (Hop's Pincurchin ex), Automated Combat (Iron Jugulis), Counterattacking Crest (Mega Scrafty ex):
  // counters on the Attacking Pokémon when this Active Pokémon is damaged, even if it was Knocked Out.
  for (const [name, counters] of [
    ['Counterattack Quills', 3],
    ['Automated Combat', 3],
    ['Counterattacking Crest', 5],
  ] as const) {
    if (!attacker || !abilityWorking(state, defender, name)) continue;
    const side = state.players[attackerOwner];
    const slot = side.active === attacker ? 'active' : side.bench.indexOf(attacker);
    if (slot !== -1) {
      placeDamageCounters(
        state,
        defenderOwner,
        attackerOwner,
        slot,
        attacker,
        counters,
        null,
        name,
      );
    }
  }
  // Spiteful Swirl (Spiritomb, in play anywhere): 1 counter on the Attacker when your Active [D] Pokémon is damaged.
  if (attacker && defender.card.type === 'Darkness') {
    const side = state.players[attackerOwner];
    const slot = side.active === attacker ? 'active' : side.bench.indexOf(attacker);
    for (const swirl of inPlay(state, defenderOwner)) {
      if (slot === -1 || !abilityWorking(state, swirl, 'Spiteful Swirl')) continue;
      placeDamageCounters(
        state,
        defenderOwner,
        attackerOwner,
        slot,
        attacker,
        1,
        null,
        'Spiteful Swirl',
      );
    }
  }
  // Spiky Energy: 2 damage counters on the Attacking Pokemon, even if the holder was Knocked Out.
  if (attacker) {
    const side = state.players[attackerOwner];
    const slot = side.active === attacker ? 'active' : side.bench.indexOf(attacker);
    const spiky = defender.energyCards.filter((id) => CARD_DB[id]?.name === 'Spiky Energy').length;
    for (let n = 0; n < spiky && slot !== -1; n++) {
      placeDamageCounters(
        state,
        defenderOwner,
        attackerOwner,
        slot,
        attacker,
        2,
        null,
        'Spiky Energy',
        false,
      );
    }
  }
  if (!toolsActive(state)) return;
  const tools = workingTools(state, defender);
  if (tools.includes('Lucky Helmet')) {
    drawUpTo(state, defenderOwner, 2);
    log(
      state,
      `${defenderOwner}'s ${defender.card.name} Lucky Helmet: ${defenderOwner} drew 2 cards.`,
    );
  }
  // Deluxe Bomb and Punk Helmet: counters on the Attacking Pokémon, even if the holder was Knocked Out.
  if (attacker) {
    const side = state.players[attackerOwner];
    const slot = side.active === attacker ? 'active' : side.bench.indexOf(attacker);
    const put = (tool: string, count: number): boolean =>
      slot !== -1 &&
      placeDamageCounters(
        state,
        defenderOwner,
        attackerOwner,
        slot,
        attacker,
        count,
        null,
        tool,
        false,
      );
    for (const tool of tools) {
      if (tool === 'Deluxe Bomb' && put(tool, 12)) {
        discardTools(state, defenderOwner, defender, [tool]);
      }
      if (tool === 'Punk Helmet' && defender.card.type === 'Darkness') put(tool, 4);
      if (tool === 'Rocky Helmet') put(tool, 2);
    }
  }
  if (tools.includes('Handheld Fan')) {
    // The attack's own effect may have moved the attacker to the Bench, or out of play.
    const hasBench = state.players[attackerOwner].bench.some((pokemon) => pokemon !== attacker);
    if (!attacker || !hasBench || attacker.energyCards.length === 0) return;
    startChoice(state, {
      player: defenderOwner,
      source: 'Handheld Fan',
      prompt:
        'Choose an Energy attached to the Attacking Pokémon to move to one of its Benched Pokémon.',
      options: energyOptions(state, attackerOwner, (_, pokemon) => pokemon === attacker),
      min: 1,
      max: 1,
      handler: 'handheldFanEnergy',
    });
  }
}

export interface ChoiceHandler {
  /** Carry the effect out with the options the player picked (may ask the next question). */
  resolve: (state: GameState, choice: PendingChoice, picks: ChoiceOption[]) => void;
  /** Which options (indices) the bot picks; by default the first `min`. */
  bot?: (state: GameState, choice: PendingChoice) => number[];
}

/**
 * Ask a player to choose. When the answer is forced (there are exactly as many options as must be
 * picked) it is made at once; with no options at all the effect simply does nothing.
 */
export function startChoice(state: GameState, choice: PendingChoice): void {
  if (choice.options.length === 0) return;
  // Another choice is already waiting for its player (e.g. a Tool's choice before an attack's own): this one
  // is asked after it, in order.
  if (state.pendingChoice) {
    (state.choiceQueue ??= []).push(choice);
    return;
  }
  if (choice.min === choice.max && choice.options.length === choice.min) {
    applyChoice(
      state,
      choice,
      choice.options.map((_, index) => index),
    );
    return;
  }
  state.pendingChoice = choice;
}

/** Ask the next queued choice, if nothing is pending (forced ones are answered at once). */
export function popQueuedChoice(state: GameState): void {
  while (
    state.choiceQueue?.length &&
    !state.pendingChoice &&
    !state.pendingSearch &&
    !state.pendingAttach &&
    !state.pendingConfirm
  ) {
    startChoice(state, state.choiceQueue.shift()!);
  }
}

/** Ask `player` to discard this many Benched Pokemon (their Bench holds more than it may). */
export function askBenchTrim(state: GameState, player: PlayerId, count: number): void {
  startChoice(state, {
    player,
    source: 'Area Zero Underdepths',
    prompt: `Your Bench is over its limit: choose ${count} Benched Pokémon to discard.`,
    options: pokemonOptions(state, player, (_, slot) => slot !== 'active'),
    min: count,
    max: count,
    handler: 'benchTrim',
  });
}

/** Powerglass: at the end of your turn its holder, if Active, may take a Basic Energy from your discard pile. */
export function askPowerglass(state: GameState, player: PlayerId): void {
  const active = state.players[player].active;
  if (!active || !workingTools(state, active).includes('Powerglass')) return;
  startChoice(state, {
    player,
    source: 'Powerglass',
    prompt: `You may choose a Basic Energy card in your discard pile to attach to ${active.card.name}.`,
    options: discardOptions(state, player, isBasicEnergy),
    min: 0,
    max: 1,
    handler: 'powerglass',
  });
}

/**
 * Rapid Vernier: the Pokemon just benched in this slot switches with the Active Pokemon, then Energy may be
 * moved to it from the others.
 */
export function rapidVernier(state: GameState, player: PlayerId, slot: number): void {
  swapWithActive(state, player, slot);
  vernierEnergyChoice(state, player);
}

/** One click for each Energy to move to the new Active Pokemon, until Done. */
function vernierEnergyChoice(
  state: GameState,
  player: PlayerId,
  then?: PendingChoice['then'],
): void {
  const active = state.players[player].active;
  if (!active) return;
  startChoice(state, {
    player,
    source: 'Rapid Vernier',
    prompt: `Click Energy on your other Pokémon to move to ${active.card.name}, one at a time.`,
    options: energyOptions(state, player, (_, holder) => holder !== active),
    min: 0,
    max: 1,
    handler: 'vernierEnergy',
    doneLabel: 'Done',
    then,
  });
}

/** Run the effect step for these picks (indices into `choice.options`). */
export function applyChoice(state: GameState, choice: PendingChoice, picks: number[]): void {
  CHOICE_HANDLERS[choice.handler]?.resolve(
    state,
    choice,
    picks.map((index) => choice.options[index]),
  );
}

/** The bot's picks for a choice it owes. */
export function botChoicePicks(state: GameState, choice: PendingChoice): number[] {
  const custom = CHOICE_HANDLERS[choice.handler]?.bot?.(state, choice);
  return custom ?? choice.options.slice(0, choice.min).map((_, index) => index);
}

/** Switch the Active Pokemon with a Benched one (an effect, not a retreat): the old Active loses its conditions. */
export function swapWithActive(state: GameState, owner: PlayerId, benchSlot: number): void {
  const side = state.players[owner];
  const incoming = side.bench[benchSlot];
  if (!incoming) return;
  const outgoing = side.active;
  // Antique Sail Fossil: an opponent's Supporter can't move it.
  const shielded = [incoming, outgoing].find((pokemon) => pokemon && sailShielded(state, pokemon));
  if (shielded) {
    log(state, `Protective Sail: ${shielded.card.name} isn't affected by the Supporter.`);
    return;
  }
  if (outgoing) {
    clearStatus(outgoing);
    side.bench[benchSlot] = outgoing;
  } else {
    side.bench.splice(benchSlot, 1);
  }
  side.active = incoming;
  log(state, `${owner}'s ${incoming.card.name} is now the Active Pokémon.`);
  if (outgoing) swirlingProse(state, owner);
}

/**
 * Swirling Prose (Mismagius ex): while it is the opponent's Active Pokémon, whenever a player's Active Pokémon moves to the
 * Bench during that player's turn, their new Active Pokémon is now Confused.
 */
export function swirlingProse(state: GameState, owner: PlayerId): void {
  if (state.turn !== owner) return;
  const foe = state.players[other(owner)].active;
  if (!foe || !abilityWorking(state, foe, 'Swirling Prose')) return;
  if (inflictByAbility(state, owner, 'Confused')) {
    log(state, `Swirling Prose: ${state.players[owner].active?.card.name} is now Confused.`);
  }
}

/** The opponent's Benched Pokemon an Ability can switch in (Heave-Ho Catcher, Defiant Horn): not one that is shielded. */
export const gustable = (state: GameState, player: PlayerId): ChoiceOption[] =>
  pokemonOptions(
    state,
    other(player),
    (pokemon, slot) => slot !== 'active' && abilityShield(state, pokemon) === null,
  );

const slotOf = (option: ChoiceOption): 'active' | number =>
  option.kind === 'pokemon' || option.kind === 'energy' ? option.slot : 'active';

/** Lowest remaining HP first: the Pokemon an attack or Boss's Orders is most likely to finish off. */
export function weakestFirst(state: GameState, choice: PendingChoice): number[] {
  const order = choice.options
    .map((option, index) => ({ index, hp: remainingHp(optionPokemon(state, option)!, state) }))
    .sort((a, b) => a.hp - b.hp);
  return order.slice(0, choice.min).map((entry) => entry.index);
}

/** The opposing Benched Pokemon that attack damage can reach (not a Tera on the Bench, Flower Curtain, ...). */
function pumpTargets(state: GameState, player: PlayerId): PokemonInPlay[] {
  const opponent = other(player);
  const attacker = state.players[player].active;
  return state.players[opponent].bench.filter(
    (pokemon, slot) =>
      damagePreventedReason(state, player, opponent, slot, pokemon, attacker) === null,
  );
}

/** One of the opponent's Pokemon and what chosen damage would do to it. */
export interface TargetHit {
  slot: 'active' | number;
  pokemon: PokemonInPlay;
  damage: number;
  knockOut: boolean;
  /** A Freezing Shroud Knocks it Out at the coming Checkup without this damage. */
  falls: boolean;
}

/**
 * The opponent's Pokemon in the order the bot picks them for this much chosen damage: those it Knocks Out
 * (most Prizes first), then the ones with the least HP left. A Freezing Shroud at the coming Checkup counts: what it
 * finishes after the damage is a Knock Out, and one it would finish by itself needs none.
 */
export function rankTargets(
  state: GameState,
  player: PlayerId,
  slots: ('active' | number)[],
  base: number,
  noWeakness = false,
): TargetHit[] {
  const opponent = other(player);
  const attacker = state.players[player].active;
  return slots
    .flatMap((slot) => {
      const side = state.players[opponent];
      const pokemon = slot === 'active' ? side.active : side.bench[slot];
      if (!pokemon) return [];
      const prevented = damagePreventedReason(state, player, opponent, slot, pokemon, attacker);
      const damage =
        prevented || !attacker
          ? 0
          : slot === 'active'
            ? computeAttackDamage(
                {
                  name: '',
                  cost: [],
                  damage: base,
                  ...(noWeakness ? { ignoreWeakness: true, ignoreResistance: true } : {}),
                },
                attacker,
                pokemon,
                state,
              )
            : chosenHitDamage(state, attacker, pokemon, base, true).damage;
      const drain = shroudDamage(state, pokemon);
      const left = remainingHp(pokemon, state);
      const falls = drain > 0 && left > 0 && left <= drain;
      const knockOut = damage > 0 && !falls && damage + drain >= left;
      return [{ slot, pokemon, damage, knockOut, falls }];
    })
    .sort(
      (a, b) =>
        Number(a.falls) - Number(b.falls) ||
        Number(b.knockOut) - Number(a.knockOut) ||
        (a.knockOut ? (b.pokemon.card.prizeValue ?? 1) - (a.pokemon.card.prizeValue ?? 1) : 0) ||
        Number(a.damage === 0) - Number(b.damage === 0) ||
        remainingHp(a.pokemon, state) - remainingHp(b.pokemon, state),
    );
}

/** The bot's picks for a choice of Pokemon to damage. */
function bestTargets(state: GameState, choice: PendingChoice): number[] {
  const slots = choice.options.flatMap((option) =>
    option.kind === 'pokemon' ? [option.slot] : [],
  );
  return rankTargets(
    state,
    choice.player,
    slots,
    Number(choice.data?.damage ?? 0),
    Boolean(choice.data?.noWeakness),
  )
    .slice(0, choice.min)
    .map((hit) => slots.indexOf(hit.slot));
}

/** Choice that deals `damage` from an attack to 1 of the opponent's Pokemon (Weakness only on the Active). */
export function attackTargetChoice(
  state: GameState,
  player: PlayerId,
  opponent: PlayerId,
  attackName: string,
  damage: number,
): PendingChoice {
  return {
    player,
    source: attackName,
    prompt: `Choose 1 of your opponent's Pokémon to take ${damage} damage. (No Weakness or Resistance for Benched Pokémon.)`,
    options: pokemonOptions(state, opponent),
    min: 1,
    max: 1,
    handler: 'attackTarget',
    data: { damage, attack: attackName },
  };
}

/**
 * Put `cardId` (already out of the hand or deck) onto the player's Pokemon in `slot` as an evolution, by a card
 * effect: Energy, damage and Tools stay, Special Conditions end, and "when you evolve" Abilities are offered.
 */
export function evolveInPlay(
  state: GameState,
  player: PlayerId,
  slot: 'active' | number,
  cardId: string,
  via: string,
): void {
  const pokemon = pokemonAt(state, player, slot);
  if (!pokemon) return;
  const card = CARD_DB[cardId];
  pokemon.evolvedFrom.push(pokemon.card.id);
  log(state, `${player} evolved ${pokemon.card.name} into ${card.name} with ${via}.`);
  pokemon.card = card;
  pokemon.turnPlayed = state.turnNumber;
  pokemon.movedActiveTurn = undefined;
  clearStatus(pokemon, keptWhenEvolving(state, player));
}

/**
 * Darkest Impulse (Team Rocket's Ampharos): whenever the opponent plays a Pokémon from their hand to evolve one of
 * theirs, 4 damage counters on it; it doesn't stack. Rare Candy and Spiteful Evolution play the card from the hand too
 * (owner decision, 2026-12-23); an evolution out of the deck doesn't.
 */
export function darkestImpulse(state: GameState, player: PlayerId, evolved: PokemonInPlay): void {
  if (
    !inPlay(state, other(player)).some((found) => abilityWorking(state, found, 'Darkest Impulse'))
  )
    return;
  const side = state.players[player];
  const slot = side.active === evolved ? 'active' : side.bench.indexOf(evolved);
  if (slot !== -1)
    placeDamageCounters(state, other(player), player, slot, evolved, 4, null, 'Darkest Impulse');
}

/**
 * The Pokemon an evolution effect that ignores "can't evolve the turn it was played" may use (Salvatore): any
 * Pokemon put down during setup or this turn, and the usual ones. One that already evolved this turn can't evolve
 * again (a Pokemon that has Evolution cards under it and was played this turn).
 */
export function effectEvolveTargets(state: GameState, player: PlayerId): ChoiceOption[] {
  return pokemonOptions(
    state,
    player,
    (pokemon) => pokemon.evolvedFrom.length === 0 || pokemon.turnPlayed < state.turnNumber,
  );
}

/** Ask which Pokemon the evolution card `cardId` (found by a search) goes onto. */
export function beginEvolveChoice(
  state: GameState,
  player: PlayerId,
  source: string,
  cardId: string,
  then: PendingChoice['then'],
): void {
  const evolvesFrom = CARD_DB[cardId].evolvesFrom;
  startChoice(state, {
    player,
    source,
    prompt: `Choose the Pokémon to evolve into ${CARD_DB[cardId].name}.`,
    options: effectEvolveTargets(state, player).filter((option) => {
      const pokemon = option.kind === 'pokemon' ? pokemonAt(state, player, option.slot) : null;
      return pokemon?.card.name === evolvesFrom;
    }),
    min: 1,
    max: 1,
    handler: 'evolveTarget',
    data: { cardId },
    then,
  });
}

const tomeBasic = (cardId: string): boolean => isBasicPokemon(CARD_DB[cardId]);

/** Basic Pokemon in play with no Evolution on them: what Transformation Tome can switch. */
function tomeTargets(state: GameState, player: PlayerId): ChoiceOption[] {
  return pokemonOptions(
    state,
    player,
    (pokemon) => isBasicPokemon(pokemon.card) && pokemon.evolvedFrom.length === 0,
  );
}

/** Basic Pokemon of `player` that Rare Candy could evolve with a Stage 2 card from their hand. */
function rareCandyTargets(state: GameState, player: PlayerId): ChoiceOption[] {
  return pokemonOptions(
    state,
    player,
    (pokemon) =>
      (pokemon.card.subtypes ?? []).includes('Basic') &&
      pokemon.turnPlayed < state.turnNumber &&
      rareCandyCards(state, player, pokemon).length > 0,
  );
}

/** Stage 2 cards in hand whose Stage 1 evolves from this Pokemon, and that may be played (Potent Glare). */
function rareCandyCards(state: GameState, player: PlayerId, pokemon: PokemonInPlay): string[] {
  return state.players[player].hand.filter((cardId) => {
    const card = CARD_DB[cardId];
    return (
      card?.supertype === 'Pokemon' &&
      (card.subtypes ?? []).includes('Stage 2') &&
      playLockReason(state, player, card) === null &&
      Object.values(CARD_DB).some(
        (stage1) => stage1.name === card.evolvesFrom && stage1.evolvesFrom === pokemon.card.name,
      )
    );
  });
}

export const handValue = (cardId: string): number => {
  const card = CARD_DB[cardId];
  if (card?.supertype === 'Energy') return 0;
  if (card?.supertype === 'Trainer') return 1;
  return 2;
};

/** How good a Benched Pokemon is as a new Active: can attack soon, has Energy and HP, is cheap to lose. */
export function newActiveScore(state: GameState, pokemon: PokemonInPlay): number {
  const attacks = pokemon.card.attacks ?? [];
  const energy = energyOn(state, pokemon).length;
  const bestAffordable = attacks.reduce(
    (best, attack) => (attack.cost.length <= energy ? Math.max(best, attack.damage) : best),
    0,
  );
  return (
    bestAffordable * 10 +
    energy * 15 +
    remainingHp(pokemon, state) / 10 -
    (pokemon.card.prizeValue ?? 1) * 5
  );
}

/**
 * Damage from `player`'s Active Pokemon's attack to one Pokemon it picked or covers ("also does 30 damage to each of
 * your Benched Pokemon", "does 50 damage to each of your opponent's Pokemon"): all of it goes through
 * `dealAttackDamage`. Weakness and Resistance apply only to an Active Pokemon (and not at all with `noWeakness`);
 * Tools that lower an opponent's damage (Berries, Sacred Charm, ...) only against an opponent's Pokemon. Returns the
 * damage done.
 */
export function dealChosenDamage(
  state: GameState,
  player: PlayerId,
  owner: PlayerId,
  slot: 'active' | number,
  target: PokemonInPlay,
  {
    damage: base,
    attack: attackName,
    noWeakness,
    ignoreEffects,
    source,
  }: {
    damage: number;
    attack: string;
    noWeakness?: boolean;
    /** "isn't affected by any effects on that Pokémon" (Twin Shotels): lasting reductions and the like are skipped. */
    ignoreEffects?: boolean;
    source: string;
  },
): number {
  const attacker = state.players[player].active;
  const prevented = damagePreventedReason(state, player, owner, slot, target, attacker);
  if (prevented) {
    log(
      state,
      `${source}: the damage to ${owner}'s ${target.card.name} was prevented (${prevented}).`,
    );
    return 0;
  }
  const attack: Attack = {
    name: attackName,
    cost: [],
    damage: base,
    ...(noWeakness ? { ignoreWeakness: true, ignoreResistance: true } : {}),
    ...(ignoreEffects ? { ignoreDefenderEffects: true } : {}),
  };
  // Weakness and Resistance apply only to an opponent's Active Pokemon; Growl on the attacker counts anywhere.
  const against = owner !== player;
  let damage: number;
  let berries: string[] = [];
  if (slot === 'active' && attacker && against) {
    ({ damage, berries } = attackDamageDetail(attack, attacker, target, state));
  } else {
    // Benched Pokemon of either player take the reductions that apply to them; an Active hurting itself does not.
    ({ damage, berries } = chosenHitDamage(
      state,
      attacker,
      target,
      base,
      slot !== 'active' && !ignoreEffects,
      !against,
    ));
  }
  dealAttackDamage(state, owner, target, damage, berries, !against);
  if (damage > 0)
    state.attackHits = [...(state.attackHits ?? []), { instanceId: target.instanceId, damage }];
  // Tools that act on damage to the Active Pokemon wait until the attack is done.
  if (damage > 0 && slot === 'active' && attacker && against) {
    state.damagedByAttack = { attacker: attacker.instanceId, defender: target.instanceId };
    noteActiveHit(state, attacker, target);
  }
  log(state, `${source} did ${damage} damage to ${owner}'s ${target.card.name}.`);
  return damage;
}

export const CHOICE_HANDLERS: Record<string, ChoiceHandler> = {
  [ATTACK_PICKS]: {
    // The reducer answers it by declaring the attack again (see AttackEffect.picks).
    resolve: () => {},
    bot: (_state, choice) =>
      String(choice.data?.bot ?? '')
        .split('|')
        .filter(Boolean)
        .map(Number),
  },

  vernierEnergy: {
    resolve: (state, choice, [pick]) => {
      if (pick?.kind !== 'energy') return; // Done
      const from = optionPokemon(state, pick);
      const to = state.players[choice.player].active;
      if (!from || !to) return;
      const [cardId] = from.energyCards.splice(pick.index, 1);
      if (!cardId) return;
      to.energyCards.push(cardId);
      log(
        state,
        `${choice.player} moved ${CARD_DB[cardId].name} from ${from.card.name} to ${to.card.name}.`,
      );
      vernierEnergyChoice(state, choice.player, choice.then);
    },
  },

  powerglass: {
    resolve: (state, choice, [pick]) => {
      if (pick?.kind !== 'discard') return;
      const owner = state.players[choice.player];
      const [cardId] = owner.discard.splice(pick.index, 1);
      if (!cardId || !owner.active) return;
      owner.active.energyCards.push(cardId);
      log(
        state,
        `${choice.player}'s Powerglass attached ${CARD_DB[cardId].name} to ${owner.active.card.name}.`,
      );
    },
    // Free Energy: always taken.
    bot: () => [0],
  },

  academyAtNight: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'hand') return;
      const owner = state.players[choice.player];
      owner.deck.unshift(...owner.hand.splice(pick.index, 1));
      owner.stacked = { deck: owner.deck.slice(), count: 1 };
      log(state, `${choice.player} put a card from their hand on top of their deck.`);
    },
  },

  kieran: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'mode') return;
      if (pick.label === KIERAN_BOOST) {
        addDamageBoost(state, { source: choice.source, amount: 30, against: 'exOrV' });
        return;
      }
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.',
        options: pokemonOptions(state, choice.player, (_, slot) => slot !== 'active'),
        min: 1,
        max: 1,
        handler: 'switchOwn',
        then: choice.then,
      });
    },
    // The damage: the bot keeps its switches until it has a plan for them.
    bot: (_state, choice) => [choice.options.length - 1],
  },

  trifrost: {
    resolve: (state, choice, picks) => {
      for (const pick of picks) CHOICE_HANDLERS.attackTarget.resolve(state, choice, [pick]);
    },
    bot: (state, choice) => bestTargets(state, choice),
  },

  benchTrim: {
    // Not a Knock Out: the Pokemon and everything on it are just discarded, and no Prizes are taken.
    resolve: (state, choice, picks) => {
      const owner = state.players[choice.player];
      const slots = picks.flatMap((pick) =>
        pick.kind === 'pokemon' && typeof pick.slot === 'number' ? [pick.slot] : [],
      );
      const gone = owner.bench.filter((_, index) => slots.includes(index));
      owner.bench = owner.bench.filter((_, index) => !slots.includes(index));
      for (const pokemon of gone) {
        owner.discard.push(
          ...pokemon.evolvedFrom,
          pokemon.card.id,
          ...pokemon.energyCards,
          ...pokemon.tools,
        );
        log(state, `${choice.player} discarded ${pokemon.card.name} from their Bench.`);
      }
    },
    // The ones with the least invested in them.
    bot: (state, choice) => {
      const worth = (option: ChoiceOption) => {
        const pokemon = optionPokemon(state, option)!;
        return (
          pokemon.energyCards.length * 100 +
          pokemon.evolvedFrom.length * 50 +
          remainingHp(pokemon, state) / 10
        );
      };
      return choice.options
        .map((option, index) => ({ index, worth: worth(option) }))
        .sort((a, b) => a.worth - b.worth)
        .slice(0, choice.min)
        .map((entry) => entry.index);
    },
  },

  torrentialPump: {
    resolve: (state, choice, picks) => {
      const energy = picks.flatMap((pick) => (pick.kind === 'energy' ? [pick] : []));
      const pokemon = energy[0] && optionPokemon(state, energy[0]);
      if (!pokemon) return;
      const indices = new Set(energy.map((pick) => pick.index));
      const owner = state.players[choice.player];
      owner.deck = shuffle([...owner.deck, ...energy.map((pick) => pick.cardId)], state);
      pokemon.energyCards = pokemon.energyCards.filter((_, index) => !indices.has(index));
      log(
        state,
        `${choice.player} shuffled ${indices.size} Energy from ${pokemon.card.name} into their deck.`,
      );
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: "Choose 1 of your opponent's Benched Pokémon to take 120 damage.",
        options: pokemonOptions(state, other(choice.player), (_, slot) => slot !== 'active'),
        min: 1,
        max: 1,
        handler: 'pumpTarget',
        data: { damage: 120, attack: choice.source },
        then: choice.then,
      });
    },
    // The bot pays only when the 120 Knocks something Out.
    bot: (state, choice) => {
      const knockOut = pumpTargets(state, choice.player).some(
        (pokemon) => remainingHp(pokemon, state) <= 120,
      );
      const first = choice.options[0];
      const attacker = first?.kind === 'energy' ? optionPokemon(state, first) : null;
      // The options are its Energy cards in order, so a card's position is its option.
      return knockOut && attacker
        ? defaultEnergyPayment(state, attacker, choice.energyCost ?? 0)
        : [];
    },
  },

  pumpTarget: {
    resolve: (state, choice, picks) => CHOICE_HANDLERS.attackTarget.resolve(state, choice, picks),
    bot: bestTargets,
  },

  copyAttack: {
    // The reducer carries the chosen attack out once this answer is dealt with.
    resolve: (state, _choice, [pick]) => {
      if (pick.kind !== 'attack') return;
      const { cardId, attackIndex } = pick;
      state.copiedAttack = { cardId, attackIndex };
    },
    // The one with the highest printed damage.
    bot: (_state, choice) => {
      const damage = (option: ChoiceOption) =>
        option.kind === 'attack' ? CARD_DB[option.cardId].attacks![option.attackIndex].damage : 0;
      let best = 0;
      choice.options.forEach((option, index) => {
        if (damage(option) > damage(choice.options[best])) best = index;
      });
      return [best];
    },
  },

  energyToHand: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'energy') return;
      const pokemon = optionPokemon(state, pick);
      if (pokemon && handReturnBlocked(state, pokemon)) {
        log(
          state,
          `Energy on ${pokemon.card.name} can't be put into its owner's hand (Mentally Calm).`,
        );
        return;
      }
      const [cardId] = pokemon?.energyCards.splice(pick.index, 1) ?? [];
      if (!pokemon || !cardId) return;
      state.players[pick.owner].hand.push(cardId);
      log(
        state,
        `${choice.player} put ${CARD_DB[cardId].name} from ${pokemon.card.name} into their hand.`,
      );
    },
  },

  auraJab: {
    resolve: (state, choice, [pick]) => {
      if (!pick) return; // Done
      const owner = state.players[choice.player];
      const target = optionPokemon(state, pick);
      const index = owner.discard.findIndex(isBasicFightingEnergy);
      if (!target || index < 0) return;
      const [cardId] = owner.discard.splice(index, 1);
      target.energyCards.push(cardId);
      log(
        state,
        `${choice.player} attached ${CARD_DB[cardId].name} from their discard pile to ${target.card.name}.`,
      );
      auraJabChoice(state, choice.player, Number(choice.data?.left) - 1, choice.then);
    },
    // The bot takes all it can, onto the Benched Pokemon with the least Energy.
    bot: (state, choice) => {
      const energy = (index: number) =>
        optionPokemon(state, choice.options[index])!.energyCards.length;
      let best = 0;
      choice.options.forEach((_, index) => {
        if (energy(index) < energy(best)) best = index;
      });
      return [best];
    },
  },

  tradeDiscard: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'hand') return;
      const owner = state.players[choice.player];
      owner.discard.push(...owner.hand.splice(pick.index, 1));
      drawUpTo(state, choice.player, 2);
      log(state, `${choice.player} discarded ${CARD_DB[pick.cardId].name} and drew 2 cards.`);
    },
    bot: (state, choice) => CHOICE_HANDLERS.ultraBallDiscard.bot!(state, choice),
  },

  ripeningCharge: {
    resolve: (state, choice, [pick]) => {
      const owner = state.players[choice.player];
      const target = optionPokemon(state, pick);
      const index = owner.hand.findIndex((cardId) => isBasicEnergyOfType(cardId, 'Grass'));
      if (!target || index < 0) return;
      const [cardId] = owner.hand.splice(index, 1);
      target.energyCards.push(cardId);
      onEnergyAttachedFromHand(state, choice.player, target, cardId);
      const healed = healDamage(state, target, 30);
      log(
        state,
        `${choice.player} attached ${CARD_DB[cardId].name} to ${target.card.name} and healed ${healed} damage.`,
      );
    },
  },

  // The Pokemon are chosen; the deck is searched for an Energy for each of them.
  janineSecretArt: {
    resolve: (state, choice, picks) => {
      const slots = picks.flatMap((pick) => (pick.kind === 'pokemon' ? [pick.slot] : []));
      if (slots.length === 0) {
        const owner = state.players[choice.player];
        owner.deck = shuffle(owner.deck, state);
        return;
      }
      beginSearch(
        state,
        deckSearch(choice.player, choice.source, {
          filter: { supertype: 'Energy', subtype: 'Basic', type: 'Darkness' },
          max: slots.length,
          destination: 'attach',
          attachEach: slots,
          hook: 'janinePoison',
        }),
      );
    },
    // The Bench first (the Active is Poisoned), the one with the least Energy first.
    bot: (state, choice) =>
      choice.options
        .map((option, index) => ({
          index,
          cost:
            (option.kind === 'pokemon' && option.slot === 'active' ? 100 : 0) +
            (option.kind === 'pokemon'
              ? (optionPokemon(state, option)?.energyCards.length ?? 0)
              : 0),
        }))
        .sort((a, b) => a.cost - b.cost)
        .slice(0, 2)
        .map((entry) => entry.index),
  },

  subjugatingChains: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
      swapWithActive(state, choice.player, pick.slot);
      const active = state.players[choice.player].active!;
      if (inflictStatus(state, choice.player, 'Poisoned')) {
        log(state, `${active.card.name} is now Poisoned.`);
      }
    },
  },

  handheldFanEnergy: {
    // The Fan's player picked which Energy; now which of the attacker's Benched Pokemon gets it.
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'energy') return;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: "Choose which of the opponent's Benched Pokémon gets that Energy.",
        options: pokemonOptions(
          state,
          pick.owner,
          (_, slot) => slot !== 'active' && slot !== pick.slot,
        ),
        min: 1,
        max: 1,
        handler: 'handheldFanTarget',
        data: { owner: pick.owner, slot: pick.slot, index: pick.index },
        then: choice.then,
      });
    },
  },

  handheldFanTarget: {
    resolve: (state, choice, [pick]) => {
      const data = choice.data ?? {};
      const owner = data.owner as PlayerId;
      const from = pokemonAt(state, owner, data.slot as 'active' | number);
      const to = optionPokemon(state, pick);
      if (!from || !to) return;
      const [cardId] = from.energyCards.splice(Number(data.index), 1);
      if (!cardId) return;
      to.energyCards.push(cardId);
      log(
        state,
        `${choice.player}'s Handheld Fan moved ${CARD_DB[cardId].name} from ${from.card.name} to ${to.card.name}.`,
      );
    },
  },

  bounceBack: {
    // The chooser is the Defending Pokemon's owner: their pick becomes Active, the old Active moves to the Bench.
    resolve: (state, choice, [pick]) => {
      if (pick.kind === 'pokemon' && typeof pick.slot === 'number') {
        swapWithActive(state, choice.player, pick.slot);
      }
    },
    bot: (state, choice) => {
      const scores = choice.options.map((option, index) => ({
        index,
        score: newActiveScore(state, optionPokemon(state, option)!),
      }));
      scores.sort((a, b) => b.score - a.score);
      return [scores[0].index];
    },
  },

  acerolasMischief: {
    resolve: (state, choice, [pick]) => {
      const pokemon = optionPokemon(state, pick);
      if (!pokemon) return;
      addEffect(state, pokemon, {
        kind: 'preventFromEx',
        source: "Acerola's Mischief",
        inTurns: 1,
        keeps: true,
      });
      log(state, `${choice.player} protected ${pokemon.card.name} from the opponent's Pokémon ex.`);
    },
  },

  energyRecycler: {
    bot: (_, choice) => choice.options.slice(0, choice.max).map((_option, index) => index),
    resolve: (state, choice, picks) => {
      const owner = state.players[choice.player];
      const indices = picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []));
      const cards = indices.map((index) => owner.discard[index]);
      owner.discard = owner.discard.filter((_, index) => !indices.includes(index));
      owner.deck = shuffle([...owner.deck, ...cards], state);
      log(
        state,
        `${choice.player} shuffled ${cards.length} Energy cards from their discard pile into their deck.`,
      );
    },
  },

  discardToHand: {
    resolve: (state, choice, picks) => {
      const owner = state.players[choice.player];
      const indices = picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []));
      const cards = indices.map((index) => owner.discard[index]);
      owner.discard = owner.discard.filter((_, index) => !indices.includes(index));
      owner.hand.push(...cards);
      const names = cards.map((cardId) => CARD_DB[cardId].name).join(', ');
      log(state, `${choice.player} put ${names} from their discard pile into their hand.`);
    },
  },

  secretBoxDiscard: {
    // Then one search for up to an Item, a Pokemon Tool, a Supporter and a Stadium (one of each).
    resolve: (state, choice, picks) => {
      const owner = state.players[choice.player];
      const indices = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
      const dropped = indices.map((index) => owner.hand[index]);
      owner.discard.push(...dropped);
      owner.hand = owner.hand.filter((_, index) => !indices.includes(index));
      log(
        state,
        `${choice.player} discarded ${dropped.map((id) => CARD_DB[id].name).join(', ')} from their hand.`,
      );
      beginSearch(state, {
        ...deckSearch(choice.player, choice.source, {
          filter: {
            anyOf: ['Item', 'Tool', 'Supporter', 'Stadium'].map((subtype) => ({
              supertype: 'Trainer' as const,
              subtype,
            })),
          },
          max: 4,
          destination: 'hand',
          reveal: true,
          distinct: 'trainerKind',
        }),
        then: choice.then,
      });
    },
    bot: (state, choice) => CHOICE_HANDLERS.ultraBallDiscard.bot!(state, choice),
  },

  azSwitch: {
    resolve: (state, choice, [pick]) => {
      const outgoing = state.players[choice.player].active;
      if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
      swapWithActive(state, choice.player, pick.slot);
      if (outgoing && hasTag(outgoing.card, 'ex')) {
        const healed = healDamage(state, outgoing, 80);
        log(state, `${choice.player} healed ${healed} damage from ${outgoing.card.name}.`);
      }
    },
  },

  surferSwitch: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
      swapWithActive(state, choice.player, pick.slot);
      const missing = Math.max(0, 5 - state.players[choice.player].hand.length);
      drawUpTo(state, choice.player, missing);
      log(state, `${choice.player} drew until they had 5 cards in their hand.`);
    },
  },

  wallysCompassion: {
    resolve: (state, choice, [pick]) => {
      const pokemon = optionPokemon(state, pick);
      if (!pokemon) return;
      const healed = healDamage(state, pokemon, pokemon.damageCounters * 10);
      if (healed === 0) return;
      if (handReturnBlocked(state, pokemon)) {
        log(state, `Energy on ${pokemon.card.name} can't be put into your hand (Mentally Calm).`);
        return;
      }
      state.players[choice.player].hand.push(...pokemon.energyCards);
      pokemon.energyCards = [];
      log(
        state,
        `${choice.player} healed all damage from ${pokemon.card.name} and put its Energy into their hand.`,
      );
    },
  },

  blowtorchCost: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'hand') return;
      const owner = state.players[choice.player];
      owner.discard.push(...owner.hand.splice(pick.index, 1));
      log(state, `${choice.player} discarded ${CARD_DB[pick.cardId].name} from their hand.`);
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt:
          "Choose a Tool or Special Energy on your opponent's Pokémon, or the Stadium, to discard.",
        options: blowtorchTargets(state, choice.player),
        min: 1,
        max: 1,
        handler: 'blowtorchDiscard',
        then: choice.then,
      });
    },
  },

  blowtorchDiscard: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind === 'stadium') {
        discardStadium(state);
        log(state, `${choice.player} discarded the Stadium ${CARD_DB[pick.cardId].name}.`);
        return;
      }
      if (pick.kind !== 'tool' && pick.kind !== 'energy') return;
      const pokemon = optionPokemon(state, pick);
      const attached = pick.kind === 'tool' ? pokemon?.tools : pokemon?.energyCards;
      const [cardId] = attached?.splice(pick.index, 1) ?? [];
      if (!pokemon || !cardId) return;
      state.players[pick.owner].discard.push(cardId);
      log(state, `${choice.player} discarded ${CARD_DB[cardId].name} from ${pokemon.card.name}.`);
    },
    // Never its own Stadium while there is something of the opponent's to take. Hero's Cape and Legacy Energy first,
    // then the Stadium.
    bot: (state, choice) => {
      const rank = (option: ChoiceOption): number => {
        if (option.kind === 'stadium') return state.stadiumOwner === choice.player ? 3 : 1;
        if (option.kind !== 'tool' && option.kind !== 'energy') return 3;
        const pokemon = optionPokemon(state, option);
        const id = (option.kind === 'tool' ? pokemon?.tools : pokemon?.energyCards)?.[option.index];
        return ["Hero's Cape", 'Legacy Energy'].includes(CARD_DB[id ?? '']?.name) ? 0 : 2;
      };
      const ranks = choice.options.map(rank);
      return [ranks.indexOf(Math.min(...ranks))];
    },
  },

  ppUpEnergy: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'discard') return;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: "Choose a Benched N's Pokémon to attach that Energy to.",
        options: nsBenchOptions(state, choice.player),
        min: 1,
        max: 1,
        handler: 'attachFromDiscard',
        data: { index: pick.index },
        then: choice.then,
      });
    },
  },

  shuffleDiscardIntoDeck: {
    resolve: (state, choice, picks) => {
      const owner = state.players[choice.player];
      const indices = picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []));
      const cards = indices.map((index) => owner.discard[index]);
      owner.discard = owner.discard.filter((_, index) => !indices.includes(index));
      owner.deck = shuffle([...owner.deck, ...cards], state);
      log(
        state,
        `${choice.player} shuffled ${cards.length} Pokémon from their discard pile into their deck.`,
      );
    },
  },

  wondrousPatchEnergy: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'discard') return;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: 'Choose a Benched Psychic Pokémon to attach that Energy to.',
        options: psychicBenchOptions(state, choice.player),
        min: 1,
        max: 1,
        handler: 'attachFromDiscard',
        data: { index: pick.index },
        then: choice.then,
      });
    },
  },

  // The second step of Wondrous Patch and N's PP Up: `data.index` is the card in the discard pile.
  attachFromDiscard: {
    resolve: (state, choice, [pick]) => {
      const owner = state.players[choice.player];
      const target = optionPokemon(state, pick);
      const [cardId] = owner.discard.splice(Number(choice.data?.index), 1);
      if (!target || !cardId) return;
      target.energyCards.push(cardId);
      log(
        state,
        `${choice.player} attached ${CARD_DB[cardId].name} from their discard pile to ${target.card.name}.`,
      );
    },
  },

  slightShiftEnergy: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'energy') return;
      const opponent = pick.owner;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: 'Choose which of the opponent’s other Pokémon gets that Energy.',
        options: pokemonOptions(
          state,
          opponent,
          (pokemon, slot) =>
            slot !== pick.slot &&
            attackEffectsPreventedReason(
              state,
              choice.player,
              opponent,
              pokemon,
              state.players[choice.player].active,
            ) === null,
        ),
        min: 1,
        max: 1,
        handler: 'slightShiftTarget',
        data: { owner: opponent, slot: pick.slot, index: pick.index },
        then: choice.then,
      });
    },
  },

  slightShiftTarget: {
    resolve: (state, choice, [pick]) => {
      const data = choice.data ?? {};
      const from = pokemonAt(state, data.owner as PlayerId, data.slot as 'active' | number);
      const to = optionPokemon(state, pick);
      if (!from || !to) return;
      const [cardId] = from.energyCards.splice(Number(data.index), 1);
      if (!cardId) return;
      to.energyCards.push(cardId);
      log(
        state,
        `${choice.source} moved ${CARD_DB[cardId].name} from ${from.card.name} to ${to.card.name}.`,
      );
    },
  },

  discardOwnEnergy: {
    // An attack discarding an Energy from its own user (Ember).
    resolve: (state, choice, [pick]) => {
      if (pick?.kind !== 'energy') return;
      const pokemon = optionPokemon(state, pick);
      const [cardId] = pokemon?.energyCards.splice(pick.index, 1) ?? [];
      if (!pokemon || !cardId) return;
      state.players[pick.owner].discard.push(cardId);
      noteAttackDiscard(state, pokemon, [cardId]);
      log(state, `${choice.player} discarded ${CARD_DB[cardId].name} from ${pokemon.card.name}.`);
    },
  },

  crushingHammer: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'energy') return;
      const pokemon = optionPokemon(state, pick);
      const [cardId] = pokemon?.energyCards.splice(pick.index, 1) ?? [];
      if (!pokemon || !cardId) return;
      state.players[pick.owner].discard.push(cardId);
      log(state, `${choice.player} discarded ${CARD_DB[cardId].name} from ${pokemon.card.name}.`);
    },
  },

  rosaEnergy: {
    resolve: (state, choice, picks) => {
      const indices = picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []));
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: 'Choose a Stage 2 Pokémon to attach the Energy to.',
        options: stage2Options(state, choice.player),
        min: 1,
        max: 1,
        handler: 'rosaTarget',
        data: { indices: indices.join('|') },
        then: choice.then,
      });
    },
  },

  rosaTarget: {
    resolve: (state, choice, [pick]) => {
      const owner = state.players[choice.player];
      const target = optionPokemon(state, pick);
      const indices = String(choice.data?.indices ?? '')
        .split('|')
        .filter((entry) => entry !== '')
        .map(Number)
        .sort((a, b) => b - a);
      if (!target) return;
      for (const index of indices) {
        const [cardId] = owner.discard.splice(index, 1);
        if (cardId) {
          target.energyCards.push(cardId);
          log(
            state,
            `${choice.player} attached ${CARD_DB[cardId].name} from their discard pile to ${target.card.name}.`,
          );
        }
      }
    },
  },

  placeCounter: {
    resolve: (state, choice, [pick]) => {
      const target = optionPokemon(state, pick);
      const opponent = other(choice.player);
      if (!target || pick.kind !== 'pokemon') return;
      placeDamageCounters(
        state,
        choice.player,
        opponent,
        pick.slot,
        target,
        1,
        state.players[choice.player].active,
        choice.source,
      );
      const left = Number(choice.data?.left) - 1;
      if (left > 0)
        placeCounterChoice(state, choice.player, opponent, choice.source, left, choice.then);
    },
    bot: weakestFirst,
  },

  placeCounters: {
    resolve: (state, choice, [pick]) => {
      const target = optionPokemon(state, pick);
      if (!target || pick.kind !== 'pokemon') return;
      placeDamageCounters(
        state,
        choice.player,
        other(choice.player),
        pick.slot,
        target,
        Number(choice.data?.count ?? 1),
        state.players[choice.player].active,
        choice.source,
      );
    },
    bot: weakestFirst,
  },

  adrenaSource: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'pokemon') return;
      const source = optionPokemon(state, pick);
      if (!source) return;
      adrenaTargetChoice(
        state,
        choice.player,
        pick.slot,
        Math.min(3, source.damageCounters),
        choice.then,
      );
    },
    bot: (state, choice) => {
      // Take counters off the most damaged Pokémon.
      const order = choice.options
        .map((option, index) => ({ index, counters: optionPokemon(state, option)!.damageCounters }))
        .sort((a, b) => b.counters - a.counters);
      return order.slice(0, choice.min).map((entry) => entry.index);
    },
  },

  adrenaTarget: {
    resolve: (state, choice, picks) => {
      if (picks.length === 0) return; // Done
      const [pick] = picks;
      const slot = (choice.data?.slot ?? 'active') as 'active' | number;
      const from = pokemonAt(state, choice.player, slot);
      const to = optionPokemon(state, pick);
      if (!from || !to || pick.kind !== 'pokemon' || from.damageCounters === 0) return;
      if (countersLocked(state)) return; // Watchful Eye
      // The Pokemon is healed even when the counters can't land (Battle Cage on a Benched Pokemon).
      from.damageCounters -= 1;
      const reason = countersPreventedReason(
        state,
        choice.player,
        other(choice.player),
        pick.slot,
        to,
        null,
      );
      if (reason !== null) {
        log(
          state,
          `${choice.source}: healed 10 damage from ${from.card.name}; the counter on ${to.card.name} was prevented (${reason}).`,
        );
      } else {
        to.damageCounters += 1;
        log(state, `${choice.player} moved 10 damage from ${from.card.name} to ${to.card.name}.`);
      }
      const left = Number(choice.data?.left) - 1;
      if (left > 0 && from.damageCounters > 0) {
        adrenaTargetChoice(state, choice.player, slot, left, choice.then, pick);
      }
    },
    // The bot keeps moving damage until it reaches the limit.
    bot: (state, choice) => {
      const order = choice.options
        .map((option, index) => ({ index, hp: remainingHp(optionPokemon(state, option)!, state) }))
        .sort((a, b) => a.hp - b.hp);
      return order.slice(0, 1).map((entry) => entry.index);
    },
  },

  switchOwn: {
    resolve: (state, choice, [pick]) => {
      if (pick?.kind === 'pokemon' && typeof pick.slot === 'number') {
        swapWithActive(state, choice.player, pick.slot);
      }
    },
  },

  bossOrders: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind === 'pokemon' && typeof pick.slot === 'number') {
        swapWithActive(state, other(choice.player), pick.slot);
      }
    },
    bot: weakestFirst,
  },

  energySwitchSource: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'energy') return;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: 'Choose another of your Pokémon to move that Energy to.',
        options: pokemonOptions(state, choice.player, (_, slot) => slot !== pick.slot),
        min: 1,
        max: 1,
        handler: 'energySwitchTarget',
        data: { slot: pick.slot, index: pick.index },
        then: choice.then,
      });
    },
  },

  energySwitchTarget: {
    resolve: (state, choice, [pick]) => {
      const data = choice.data ?? {};
      const from = pokemonAt(state, choice.player, data.slot as 'active' | number);
      const to = optionPokemon(state, pick);
      if (!from || !to) return;
      const [cardId] = from.energyCards.splice(Number(data.index), 1);
      if (!cardId) return;
      to.energyCards.push(cardId);
      log(
        state,
        `${choice.player} moved ${CARD_DB[cardId].name} from ${from.card.name} to ${to.card.name}.`,
      );
    },
  },

  ultraBallDiscard: {
    resolve: (state, choice, picks) => {
      const owner = state.players[choice.player];
      const indices = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
      const discarded = indices.map((index) => owner.hand[index]);
      owner.hand = owner.hand.filter((_, index) => !indices.includes(index));
      owner.discard.push(...discarded);
      log(
        state,
        `${choice.player} discarded ${discarded.map((id) => CARD_DB[id].name).join(', ')} from their hand.`,
      );
      beginSearch(
        state,
        deckSearch(choice.player, choice.source, {
          filter: { supertype: 'Pokemon' },
          max: 1,
          destination: 'hand',
          reveal: true,
          then: choice.then,
        }),
      );
    },
    bot: (_state, choice) =>
      choice.options
        .map((option, index) => ({
          index,
          value: option.kind === 'hand' ? handValue(option.cardId) : 9,
        }))
        .sort((a, b) => a.value - b.value)
        .slice(0, choice.min)
        .map((entry) => entry.index),
  },

  rareCandyTarget: {
    resolve: (state, choice, [pick]) => {
      const pokemon = optionPokemon(state, pick);
      if (!pokemon) return;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: `Choose the Stage 2 card to put on ${pokemon.card.name}.`,
        options: handOptions(state, choice.player, (cardId) =>
          rareCandyCards(state, choice.player, pokemon).includes(cardId),
        ),
        min: 1,
        max: 1,
        handler: 'rareCandyCard',
        data: { slot: slotOf(pick) },
        then: choice.then,
      });
    },
  },

  tomeDiscard: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'discard') return;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: `Choose the Basic Pokémon in play to switch with ${CARD_DB[pick.cardId].name}.`,
        options: tomeTargets(state, choice.player),
        min: 1,
        max: 1,
        handler: 'tomeSwap',
        data: { cardId: pick.cardId },
        then: choice.then,
      });
    },
    bot: () => [0],
  },

  // The new Pokemon takes over the old one's place with everything on it, turns in play included: if the old one
  // could evolve, so can the new one.
  tomeSwap: {
    resolve: (state, choice, [pick]) => {
      const owner = state.players[choice.player];
      const pokemon = optionPokemon(state, pick);
      const cardId = String(choice.data?.cardId);
      const index = owner.discard.indexOf(cardId);
      if (!pokemon || index < 0) return;
      owner.discard.splice(index, 1);
      owner.discard.push(pokemon.card.id);
      log(
        state,
        `${choice.player} switched ${pokemon.card.name} with ${CARD_DB[cardId].name} from their discard pile.`,
      );
      pokemon.card = CARD_DB[cardId];
    },
    bot: () => [0],
  },

  rareCandyCard: {
    resolve: (state, choice, [pick]) => {
      const owner = state.players[choice.player];
      const pokemon = pokemonAt(
        state,
        choice.player,
        (choice.data?.slot ?? 'active') as 'active' | number,
      );
      if (!pokemon || pick.kind !== 'hand') return;
      owner.hand.splice(pick.index, 1);
      const slot = (choice.data?.slot ?? 'active') as 'active' | number;
      evolveInPlay(state, choice.player, slot, pick.cardId, 'Rare Candy');
      darkestImpulse(state, choice.player, pokemon);
      // Only from the hand: an evolution out of the deck (Grand Tree, Salvatore) offers no such Ability.
      evolveHook?.(state, choice.player, slot);
    },
  },

  // An evolution card found by a search (Salvatore) goes onto the Pokemon chosen.
  evolveTarget: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'pokemon') return;
      evolveInPlay(state, choice.player, pick.slot, String(choice.data?.cardId), choice.source);
    },
  },

  goldenFlameCards: {
    resolve: (state, choice, picks) => {
      const owner = state.players[choice.player];
      const ids = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.cardId] : []));
      void owner;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: 'Choose a Benched Ethan’s Pokémon to attach the Energy to.',
        options: pokemonOptions(
          state,
          choice.player,
          (pokemon, slot) => slot !== 'active' && pokemon.card.name.startsWith("Ethan's "),
        ),
        min: 1,
        max: 1,
        handler: 'goldenFlameTarget',
        data: { cards: ids.join('|') },
        then: choice.then,
      });
    },
  },

  goldenFlameTarget: {
    resolve: (state, choice, [pick]) => {
      const owner = state.players[choice.player];
      const target = optionPokemon(state, pick);
      if (!target) return;
      const ids = String(choice.data?.cards ?? '')
        .split('|')
        .filter(Boolean);
      for (const cardId of ids) {
        const index = owner.hand.indexOf(cardId);
        if (index >= 0) owner.hand.splice(index, 1);
        target.energyCards.push(cardId);
        onEnergyAttachedFromHand(state, choice.player, target, cardId);
      }
      log(state, `${choice.player} attached ${ids.length} Fire Energy to ${target.card.name}.`);
    },
  },

  attackTarget: {
    resolve: (state, choice, [pick]) => {
      const target = optionPokemon(state, pick);
      if (!target || pick.kind !== 'pokemon') return;
      dealChosenDamage(state, choice.player, pick.owner, pick.slot, target, {
        damage: Number(choice.data?.damage ?? 0),
        attack: String(choice.data?.attack ?? choice.source),
        // "This damage isn't affected by Weakness or Resistance" (Oil Salvo).
        noWeakness: Boolean(choice.data?.noWeakness),
        ignoreEffects: Boolean(choice.data?.ignoreEffects),
        source: choice.source,
      });
    },
    bot: bestTargets,
  },
};
