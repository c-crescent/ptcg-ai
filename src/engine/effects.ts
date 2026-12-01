import { CARD_DB, CARD_LIST } from '../cards/data';
import { computeAttackDamage, remainingHp } from './damage';
import { addEffect } from './lasting';
import { toolsActive, workingTools } from './tools';
import { attackEffectsPreventedReason, damagePreventedReason } from './passives';
import {
  discardOptions,
  energyOptions,
  handOptions,
  optionPokemon,
  pokemonAt,
  pokemonOptions,
} from './choice';
import {
  drawUpTo,
  energyTypesOf,
  flipCoinLogged,
  healDamage,
  inPlay,
  isBasicEnergy,
  log,
  other,
  shuffleHandIntoDeck,
} from './helpers';
import { shuffle } from './rng';
import { beginSearch } from './search';
import { clearStatus } from './status';
import type {
  Attack,
  CardFilter,
  ChoiceOption,
  EnergyType,
  GameState,
  PendingChoice,
  PendingSearch,
  PlayerId,
  PokemonInPlay,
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
    then: options.then,
  };
}

const BASIC_POKEMON: CardFilter = { supertype: 'Pokemon', subtype: 'Basic' };
const basicEnergy = (type: EnergyType): CardFilter => ({
  supertype: 'Energy',
  subtype: 'Basic',
  type,
});

// ---------------------------------------------------------------------------------------------
// Trainer cards
// ---------------------------------------------------------------------------------------------

export interface TrainerEffect {
  /** Why the card can't be played right now ("You can use this card only if ..."), or null. */
  unavailable?: (state: GameState, player: PlayerId) => string | null;
  /** The effect; the card is already in the discard pile. */
  play: (state: GameState, player: PlayerId, source: string) => void;
}

export const TRAINER_EFFECTS: Record<string, TrainerEffect> = {
  "Team Rocket's Petrel": {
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

  "Brock's Scouting": {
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
    // One search for each Energy; the deck is shuffled after the second.
    play: (state, player, source) =>
      beginSearch(
        state,
        deckSearch(player, source, {
          filter: basicEnergy('Fire'),
          max: 1,
          destination: 'hand',
          reveal: true,
          rest: 'keep',
          then: {
            kind: 'search',
            search: deckSearch(player, source, {
              filter: basicEnergy('Lightning'),
              max: 1,
              destination: 'hand',
              reveal: true,
            }),
          },
        }),
      ),
  },

  "Lillie's Determination": {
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
      log(state, `${other(player)} put their hand on the bottom of their deck.`);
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
      state.players[player].hand.length >= 3 ? null : 'Needs 2 other cards in your hand to discard',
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

  'Jumbo Ice Cream': {
    unavailable: (state, player) =>
      (state.players[player].active?.energyCards.length ?? 0) >= 3
        ? null
        : 'Needs an Active Pokémon with 3 or more Energy attached',
    play: (state, player) => {
      const active = state.players[player].active;
      if (active)
        log(state, `${player} healed ${healDamage(active, 80)} damage from ${active.card.name}.`);
    },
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
}

/** An optional add-on of an attack: "You may <cost> and have this attack do <more>". */
export interface AttackAddon {
  /** The attack text shown with the yes / no question. */
  prompt: string;
  /** Whether the player can take it (they have what it costs). When not, the attack just goes ahead. */
  available: (ctx: AttackContext) => boolean;
  /** Pay for it (before the damage is worked out). */
  pay: (ctx: AttackContext) => void;
}

export interface AttackEffect {
  /** Something the player may choose to add to the attack, asked before it is carried out. */
  addon?: AttackAddon;
  /** The attack's damage when it is not simply the printed number (before Weakness / Resistance). */
  damage?: (ctx: AttackContext) => number;
  /** Everything else the attack does, after its damage (and before Knock Outs are resolved). */
  after?: (ctx: AttackContext) => void;
}

/** Positions (in `energyCards`) of the Energy cards that provide [M]. */
const metalEnergyIndices = (pokemon: PokemonInPlay): number[] =>
  pokemon.energyCards.flatMap((id, index) => (CARD_DB[id]?.provides === 'Metal' ? [index] : []));

/**
 * What the bot answers to an attack's add-on: take it only when it is what finishes the Defending Pokemon
 * (it costs Energy, so it is not worth it for extra damage that isn't needed).
 */
export function botTakesAddon(state: GameState, player: PlayerId, attackIndex: number): boolean {
  const attacker = state.players[player].active;
  const defender = state.players[other(player)].active;
  const attack = attacker?.card.attacks?.[attackIndex];
  if (!attacker || !defender || !attack) return false;
  const effect = ATTACK_EFFECTS[`${attacker.card.name}|${attack.name}`];
  if (!effect?.damage) return false;
  const context: AttackContext = {
    state,
    player,
    opponent: other(player),
    attacker,
    defender,
    attack,
  };
  const damageOf = (addon: boolean) =>
    computeAttackDamage(
      { ...attack, damage: effect.damage!({ ...context, addon }) },
      attacker,
      defender,
      state,
    );
  const left = remainingHp(defender, state);
  return damageOf(true) >= left && damageOf(false) < left;
}

/** Put the Active Pokemon and every card attached to it into its owner's hand (Tuck Tail). */
function returnActiveToHand(state: GameState, player: PlayerId): void {
  const owner = state.players[player];
  const active = owner.active;
  if (!active) return;
  owner.hand.push(active.card.id, ...active.evolvedFrom, ...active.energyCards, ...active.tools);
  owner.active = null;
  // The owner must choose a new Active from the Bench (or has no Pokemon left and loses).
  if (owner.bench.length > 0 && !state.pendingPromotions.includes(player)) {
    state.pendingPromotions.push(player);
  }
  log(state, `${player} put ${active.card.name} and all attached cards into their hand.`);
}

export const ATTACK_EFFECTS: Record<string, AttackEffect> = {
  'Beldum|Iron Tackle': {
    after: ({ state, attacker }) => {
      attacker.damageCounters += 1;
      log(state, `${attacker.card.name} did 10 damage to itself.`);
    },
  },

  'Drilbur|Call for Family': {
    after: ({ state, player, attack }) =>
      beginSearch(
        state,
        deckSearch(player, attack.name, { filter: BASIC_POKEMON, max: 2, destination: 'bench' }),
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
    // "You may discard 3 [M] Energy from this Pokemon and have this attack do 150 more damage."
    addon: {
      prompt:
        'You may discard 3 [M] Energy from this Pokémon and have this attack do 150 more damage.',
      available: ({ attacker }) => metalEnergyIndices(attacker).length >= 3,
      pay: ({ state, player, attacker }) => {
        const owner = state.players[player];
        const chosen = metalEnergyIndices(attacker).slice(0, 3);
        owner.discard.push(...chosen.map((index) => attacker.energyCards[index]));
        attacker.energyCards = attacker.energyCards.filter((_, index) => !chosen.includes(index));
        log(state, `${player} discarded 3 Metal Energy from ${attacker.card.name}.`);
      },
    },
    damage: ({ attack, addon }) => attack.damage + (addon ? 150 : 0),
  },

  'Mega Excadrill ex|Maximum Drilling': {
    // "At least 2 extra Energy attached (in addition to this attack's cost)": +130.
    damage: ({ attacker, attack }) =>
      attack.damage + (attacker.energyCards.length - attack.cost.length >= 2 ? 130 : 0),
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
      for (const pokemon of inPlay(state, player)) healDamage(pokemon, 50);
      log(state, `${player} healed 50 damage from each of their Pokémon.`);
    },
  },

  'Meowth ex|Tuck Tail': {
    after: ({ state, player }) => returnActiveToHand(state, player),
  },

  'Fezandipiti ex|Cruel Arrow': {
    after: ({ state, player, opponent, attack }) =>
      startChoice(state, attackTargetChoice(state, player, opponent, attack.name, 100)),
  },

  'Mega Skarmory ex|Sonic Ripper': {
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

  'Fletchinder|Clutch': {
    // "During your opponent's next turn, the Defending Pokemon can't retreat." An effect of the attack
    // on the Defending Pokemon, so Emperor's Stance prevents it.
    after: ({ state, player, opponent, attacker, defender, attack }) => {
      if (attackEffectsPreventedReason(state, player, opponent, defender, attacker) !== null) {
        log(state, `${attack.name}: its effect on ${defender.card.name} was prevented.`);
        return;
      }
      addEffect(state, defender, { kind: 'cantRetreat', source: attack.name, inTurns: 1 });
    },
  },

  'Metagross|Bounce Back': {
    // "Switch out your opponent's Active Pokemon to the Bench. (Your opponent chooses the new Active
    // Pokemon.)" The chooser is the opponent, in the middle of this player's turn.
    after: ({ state, player, opponent, attacker, defender, attack }) => {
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
    },
  },

  'Mega Rayquaza ex|Storm Emerald': {
    // 50 damage for each [R] and each [L] Energy attached to all of your Pokemon.
    damage: ({ state, player }) =>
      50 *
      inPlay(state, player)
        .flatMap(energyTypesOf)
        .filter((type) => type === 'Fire' || type === 'Lightning').length,
  },
};

// ---------------------------------------------------------------------------------------------
// Choices (pick a Pokemon, a hand card, an attached Energy)
// ---------------------------------------------------------------------------------------------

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
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
): void {
  if (!toolsActive(state)) return;
  const defenderOwner = other(attackerOwner);
  const tools = workingTools(state, defender);
  if (tools.includes('Lucky Helmet')) {
    drawUpTo(state, defenderOwner, 2);
    log(
      state,
      `${defenderOwner}'s ${defender.card.name} Lucky Helmet: ${defenderOwner} drew 2 cards.`,
    );
  }
  if (tools.includes('Handheld Fan')) {
    const hasBench = state.players[attackerOwner].bench.length > 0;
    if (!hasBench || attacker.energyCards.length === 0) return;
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
function swapWithActive(state: GameState, owner: PlayerId, benchSlot: number): void {
  const side = state.players[owner];
  const incoming = side.bench[benchSlot];
  if (!incoming) return;
  const outgoing = side.active;
  if (outgoing) {
    clearStatus(outgoing);
    side.bench[benchSlot] = outgoing;
  } else {
    side.bench.splice(benchSlot, 1);
  }
  side.active = incoming;
  log(state, `${owner}'s ${incoming.card.name} is now the Active Pokémon.`);
}

const slotOf = (option: ChoiceOption): 'active' | number =>
  option.kind === 'pokemon' || option.kind === 'energy' ? option.slot : 'active';

/** Lowest remaining HP first: the Pokemon an attack or Boss's Orders is most likely to finish off. */
function weakestFirst(state: GameState, choice: PendingChoice): number[] {
  const order = choice.options
    .map((option, index) => ({ index, hp: remainingHp(optionPokemon(state, option)!, state) }))
    .sort((a, b) => a.hp - b.hp);
  return order.slice(0, choice.min).map((entry) => entry.index);
}

/** Choice that deals `damage` from an attack to 1 of the opponent's Pokemon (Weakness only on the Active). */
function attackTargetChoice(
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

/** Stage 2 cards in hand whose Stage 1 evolves from this Pokemon. */
function rareCandyCards(state: GameState, player: PlayerId, pokemon: PokemonInPlay): string[] {
  return state.players[player].hand.filter((cardId) => {
    const card = CARD_DB[cardId];
    return (
      card?.supertype === 'Pokemon' &&
      (card.subtypes ?? []).includes('Stage 2') &&
      CARD_LIST.some(
        (stage1) => stage1.name === card.evolvesFrom && stage1.evolvesFrom === pokemon.card.name,
      )
    );
  });
}

const handValue = (cardId: string): number => {
  const card = CARD_DB[cardId];
  if (card?.supertype === 'Energy') return 0;
  if (card?.supertype === 'Trainer') return 1;
  return 2;
};

/** How good a Benched Pokemon is as a new Active: can attack soon, has Energy and HP, is cheap to lose. */
function newActiveScore(state: GameState, pokemon: PokemonInPlay): number {
  const attacks = pokemon.card.attacks ?? [];
  const energy = pokemon.energyCards.length;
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

export const CHOICE_HANDLERS: Record<string, ChoiceHandler> = {
  handheldFanEnergy: {
    // The Fan's player picked which Energy; now which of the attacker's Benched Pokemon gets it.
    resolve: (state, choice, [pick]) => {
      if (pick.kind !== 'energy') return;
      startChoice(state, {
        player: choice.player,
        source: choice.source,
        prompt: "Choose which of the opponent's Benched Pokémon gets that Energy.",
        options: pokemonOptions(state, pick.owner, (_, slot) => slot !== 'active'),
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

  switchOwn: {
    resolve: (state, choice, [pick]) => {
      if (pick.kind === 'pokemon' && typeof pick.slot === 'number') {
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
      log(state, `${choice.player} discarded ${discarded.length} cards from their hand.`);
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

  rareCandyCard: {
    resolve: (state, choice, [pick]) => {
      const owner = state.players[choice.player];
      const pokemon = pokemonAt(
        state,
        choice.player,
        (choice.data?.slot ?? 'active') as 'active' | number,
      );
      if (!pokemon || pick.kind !== 'hand') return;
      const card = CARD_DB[pick.cardId];
      owner.hand.splice(pick.index, 1);
      // It counts as evolving the Pokemon: the Stage 2 goes on top, Energy and damage stay.
      pokemon.evolvedFrom.push(pokemon.card.id);
      log(
        state,
        `${choice.player} evolved ${pokemon.card.name} into ${card.name} with Rare Candy.`,
      );
      pokemon.card = card;
      pokemon.turnPlayed = state.turnNumber;
      clearStatus(pokemon);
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
      }
      log(state, `${choice.player} attached ${ids.length} Fire Energy to ${target.card.name}.`);
    },
  },

  attackTarget: {
    resolve: (state, choice, [pick]) => {
      const target = optionPokemon(state, pick);
      const attacker = state.players[choice.player].active;
      if (!target || pick.kind !== 'pokemon') return;
      const prevented = damagePreventedReason(
        state,
        choice.player,
        pick.owner,
        pick.slot,
        target,
        state.players[choice.player].active,
      );
      if (prevented) {
        log(
          state,
          `${choice.source}: the damage to ${pick.owner}'s ${target.card.name} was prevented (${prevented}).`,
        );
        return;
      }
      const base = Number(choice.data?.damage ?? 0);
      const attack: Attack = {
        name: String(choice.data?.attack ?? choice.source),
        cost: [],
        damage: base,
      };
      // Weakness and Resistance apply only to the Active Pokemon.
      const damage =
        pick.slot === 'active' && attacker
          ? computeAttackDamage(attack, attacker, target, state)
          : base;
      target.damageCounters += Math.round(damage / 10);
      if (damage > 0 && pick.slot === 'active' && attacker) {
        onActivePokemonDamaged(state, choice.player, attacker, target);
      }
      log(state, `${choice.source} did ${damage} damage to ${pick.owner}'s ${target.card.name}.`);
    },
    bot: weakestFirst,
  },
};
