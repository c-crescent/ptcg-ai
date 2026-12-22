import { CARD_DB } from '../cards/data';
import { handOptions, pokemonOptions } from './choice';
import {
  drawUpTo,
  hasTag,
  healDamage,
  inPlay,
  isBasicEnergy,
  isBasicEnergyOfType,
  log,
  pokemonAt,
  stadiumName,
  discardStadium,
  other,
  DISCARD_FROM_PLAY,
} from './helpers';
import {
  abilitiesActive,
  abilityOffReason,
  countersLocked,
  onPutOnBench,
  hasEnergyType,
} from './passives';
import {
  adrenaTargets,
  deckSearch,
  onEnergyAttachedFromHand,
  setEvolveHook,
  startChoice,
  rapidVernier,
} from './effects';
import { shuffle } from './rng';
import { beginSearch } from './search';
import type { GameState, PendingConfirm, PlayerId, PokemonInPlay } from './types';

/**
 * Activated Abilities (rulebook p.12): "Once during your turn ... you may ...". They are not attacks,
 * so using one does not end the turn. Only the Abilities registered in IMPLEMENTATIONS can be used;
 * every other Ability is listed by the UI but reported as unavailable with the reason from
 * `abilityUnavailableReason`. (Abilities that need the player to make choices, e.g. which Energy goes
 * on which Pokemon, belong to the card-effects work.)
 */

export type AbilityTarget = 'active' | number;

export interface AbilityContext {
  player: PlayerId;
  target: AbilityTarget;
  pokemon: PokemonInPlay;
}

export interface AbilityImplementation {
  /** Why this Ability cannot be used right now, or null when it can (beyond the generic rules). */
  unavailable?: (state: GameState, ctx: AbilityContext) => string | null;
  use: (state: GameState, ctx: AbilityContext) => void;
}

export const IMPLEMENTATIONS: Record<string, AbilityImplementation> = {
  // Mega Kangaskhan ex: "Once during your turn, if this Pokemon is in the Active Spot, ... Draw 2 cards."
  'Mega Kangaskhan ex|Run Errand': {
    unavailable: (_state, ctx) =>
      ctx.target === 'active' ? null : 'Only while this Pokémon is in the Active Spot',
    use: (state, ctx) => {
      drawUpTo(state, ctx.player, 2);
      log(state, `${ctx.player} used Run Errand and drew 2 cards.`);
    },
  },

  // Fezandipiti ex: "...if any of your Pokemon were Knocked Out during your opponent's last turn ... draw 3."
  'Fezandipiti ex|Flip the Script': {
    unavailable: (state, ctx) =>
      state.knockedOutTurn[ctx.player] === state.turnNumber - 1
        ? null
        : "None of your Pokémon were Knocked Out during your opponent's last turn",
    use: (state, ctx) => {
      drawUpTo(state, ctx.player, 3);
      log(state, `${ctx.player} used Flip the Script and drew 3 cards.`);
    },
  },

  // Lunatone: "...if you have Solrock in play, you may discard a Basic [F] Energy card from your hand ... Draw 3."
  'Lunatone|Lunar Cycle': {
    unavailable: (state, ctx) => {
      if (!inPlay(state, ctx.player).some((pokemon) => pokemon.card.name === 'Solrock')) {
        return 'Needs Solrock in play';
      }
      if (!state.players[ctx.player].hand.some((id) => isBasicEnergyOfType(id, 'Fighting'))) {
        return 'Needs a Basic Fighting Energy in your hand';
      }
      return null;
    },
    use: (state, ctx) => {
      const owner = state.players[ctx.player];
      const index = owner.hand.findIndex((id) => isBasicEnergyOfType(id, 'Fighting'));
      owner.discard.push(...owner.hand.splice(index, 1));
      drawUpTo(state, ctx.player, 3);
      log(state, `${ctx.player} used Lunar Cycle: discarded a Fighting Energy and drew 3 cards.`);
    },
  },
};

/** Shuffle a Pokemon of `player` and every card attached to it into their deck. */
function shuffleIntoDeck(state: GameState, player: PlayerId, target: AbilityTarget): void {
  const owner = state.players[player];
  const pokemon = pokemonAt(state, player, target);
  if (!pokemon) return;
  const cards = [pokemon.card.id, ...pokemon.evolvedFrom, ...pokemon.energyCards, ...pokemon.tools];
  if (target === 'active') {
    owner.active = null;
    // The owner must choose a new Active from the Bench (or has no Pokemon left and loses).
    if (owner.bench.length > 0 && !state.pendingPromotions.includes(player)) {
      state.pendingPromotions.push(player);
    }
  } else {
    owner.bench.splice(target, 1);
  }
  owner.deck = shuffle([...owner.deck, ...cards], state);
  log(state, `${player} shuffled ${pokemon.card.name} and all attached cards into their deck.`);
}

IMPLEMENTATIONS['Dudunsparce|Run Away Draw'] = {
  // "You may draw 3 cards. If you drew any cards in this way, shuffle this Pokemon and all attached cards
  // into your deck."
  unavailable: (state, ctx) =>
    state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty',
  use: (state, ctx) => {
    drawUpTo(state, ctx.player, 3);
    log(state, `${ctx.player} used Run Away Draw and drew 3 cards.`);
    shuffleIntoDeck(state, ctx.player, ctx.target);
  },
};

IMPLEMENTATIONS['Abra|Teleporter'] = {
  // "If this Pokemon is in the Active Spot, you may shuffle it and all attached cards into your deck."
  unavailable: (_state, ctx) =>
    ctx.target === 'active' ? null : 'Only while this Pokémon is in the Active Spot',
  use: (state, ctx) => {
    log(state, `${ctx.player} used Teleporter.`);
    shuffleIntoDeck(state, ctx.player, ctx.target);
  },
};

IMPLEMENTATIONS['Tatsugiri|Attract Customers'] = {
  // "Once during your turn, if this Pokemon is in the Active Spot, you may look at the top 6 cards of your deck,
  // reveal a Supporter card you find there, and put it into your hand. Shuffle the other cards back into your deck."
  unavailable: (state, ctx) => {
    if (ctx.target !== 'active') return 'Only while this Pokémon is in the Active Spot';
    return state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty';
  },
  use: (state, ctx) => {
    log(state, `${ctx.player} used Attract Customers.`);
    beginSearch(state, {
      ...deckSearch(ctx.player, 'Attract Customers', {
        filter: { supertype: 'Trainer', subtype: 'Supporter' },
        min: 0,
        max: 1,
        destination: 'hand',
        rest: 'shuffle',
        reveal: true,
      }),
      scope: { kind: 'top', count: 6 },
    });
  },
};

IMPLEMENTATIONS['Drakloak|Recon Directive'] = {
  // "Look at the top 2 cards of your deck and put 1 of them into your hand. Put the other card on the
  // bottom of your deck."
  unavailable: (state, ctx) =>
    state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty',
  use: (state, ctx) => {
    log(state, `${ctx.player} used Recon Directive.`);
    beginSearch(state, {
      ...deckSearch(ctx.player, 'Recon Directive', {
        filter: {},
        min: 1,
        max: 1,
        destination: 'hand',
        rest: 'bottom',
      }),
      scope: { kind: 'top', count: 2 },
    });
  },
};

IMPLEMENTATIONS['Munkidori|Adrena-Brain'] = {
  // "If this Pokemon has any [D] Energy attached, you may move up to 3 damage counters from 1 of your
  // Pokemon to 1 of your opponent's Pokemon."
  unavailable: (state, ctx) => {
    const munkidori = pokemonAt(state, ctx.player, ctx.target);
    if (!munkidori || !hasEnergyType(state, munkidori, 'Darkness')) {
      return 'Needs a [D] Energy attached to this Pokémon';
    }
    if (countersLocked(state)) return "Damage counters can't be moved (Watchful Eye)";
    if (!inPlay(state, ctx.player).some((pokemon) => pokemon.damageCounters > 0)) {
      return 'None of your Pokémon have damage counters';
    }
    return adrenaTargets(state, ctx.player).length > 0 ? null : 'No opposing Pokémon in play';
  },
  use: (state, ctx) =>
    startChoice(state, {
      player: ctx.player,
      source: 'Adrena-Brain',
      prompt: 'Choose one of your Pokémon to move up to 3 damage counters from.',
      options: pokemonOptions(state, ctx.player, (pokemon) => pokemon.damageCounters > 0),
      min: 1,
      max: 1,
      handler: 'adrenaSource',
    }),
};

IMPLEMENTATIONS['Fan Rotom|Fan Call'] = {
  // "Once during your first turn, you may search your deck for up to 3 [C] Pokemon with 100 HP or less."
  unavailable: (state, ctx) => {
    // Turn 1 is the first player's first turn, turn 2 the other player's.
    if (state.turnNumber > 2) return 'Only during your first turn';
    return state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty';
  },
  use: (state, ctx) =>
    beginSearch(
      state,
      deckSearch(ctx.player, 'Fan Call', {
        filter: { supertype: 'Pokemon', type: 'Colorless', maxHp: 100 },
        max: 3,
        destination: 'hand',
        reveal: true,
      }),
    ),
};

const isBasicGrassEnergy = (cardId: string): boolean => isBasicEnergyOfType(cardId, 'Grass');
const needsGrassInHand = (state: GameState, ctx: AbilityContext): string | null =>
  state.players[ctx.player].hand.some(isBasicGrassEnergy)
    ? null
    : 'Needs a Basic Grass Energy in your hand';

IMPLEMENTATIONS['Hydrapple ex|Ripening Charge'] = {
  // "Attach a Basic [G] Energy card from your hand to 1 of your Pokemon" and heal 30 damage from it.
  unavailable: needsGrassInHand,
  use: (state, ctx) =>
    startChoice(state, {
      player: ctx.player,
      source: 'Ripening Charge',
      prompt: 'Choose a Pokémon to attach a Basic [G] Energy to and heal 30 damage from.',
      options: pokemonOptions(state, ctx.player),
      min: 1,
      max: 1,
      handler: 'ripeningCharge',
    }),
};

IMPLEMENTATIONS['Teal Mask Ogerpon ex|Teal Dance'] = {
  // "Attach a Basic [G] Energy card from your hand to this Pokemon. If you did, draw a card."
  unavailable: needsGrassInHand,
  use: (state, ctx) => {
    const owner = state.players[ctx.player];
    const index = owner.hand.findIndex(isBasicGrassEnergy);
    const [cardId] = owner.hand.splice(index, 1);
    ctx.pokemon.energyCards.push(cardId);
    onEnergyAttachedFromHand(state, ctx.player, ctx.pokemon, cardId);
    drawUpTo(state, ctx.player, 1);
    log(state, `${ctx.player} used Teal Dance: attached a Grass Energy and drew a card.`);
  },
};

IMPLEMENTATIONS["N's Zoroark ex|Trade"] = {
  // "You must discard a card from your hand in order to use this Ability ... draw 2 cards."
  unavailable: (state, ctx) => {
    const owner = state.players[ctx.player];
    if (owner.hand.length === 0) return 'Needs a card in your hand to discard';
    return owner.deck.length > 0 ? null : 'Your deck is empty';
  },
  use: (state, ctx) =>
    startChoice(state, {
      player: ctx.player,
      source: 'Trade',
      prompt: 'Choose a card from your hand to discard.',
      options: handOptions(state, ctx.player),
      min: 1,
      max: 1,
      handler: 'tradeDiscard',
    }),
};

const chainsTargets = (state: GameState, player: PlayerId) =>
  pokemonOptions(
    state,
    player,
    (pokemon, slot) =>
      slot !== 'active' && pokemon.card.type === 'Darkness' && pokemon.card.name !== 'Pecharunt ex',
  );

IMPLEMENTATIONS['Pecharunt ex|Subjugating Chains'] = {
  // "Switch 1 of your Benched [D] Pokemon, except any Pecharunt ex, with your Active Pokemon ... Poisoned."
  unavailable: (state, ctx) =>
    chainsTargets(state, ctx.player).length > 0 ? null : 'No Benched [D] Pokémon to switch in',
  use: (state, ctx) =>
    startChoice(state, {
      player: ctx.player,
      source: 'Subjugating Chains',
      prompt: 'Choose a Benched [D] Pokémon to switch in; it becomes Poisoned.',
      options: chainsTargets(state, ctx.player),
      min: 1,
      max: 1,
      handler: 'subjugatingChains',
    }),
};

const isBasicFireEnergy = (cardId: string): boolean =>
  isBasicEnergy(cardId) && CARD_DB[cardId].provides === 'Fire';
const benchedEthans = (state: GameState, player: PlayerId) =>
  state.players[player].bench.some((pokemon) => pokemon.card.name.startsWith("Ethan's "));

IMPLEMENTATIONS["Ethan's Ho-Oh ex|Golden Flame"] = {
  // "Attach up to 2 Basic [R] Energy cards from your hand to 1 of your Benched Ethan's Pokemon."
  unavailable: (state, ctx) => {
    if (!benchedEthans(state, ctx.player)) return "You have no Benched Ethan's Pokémon";
    return state.players[ctx.player].hand.some(isBasicFireEnergy)
      ? null
      : 'Needs a Basic Fire Energy in your hand';
  },
  use: (state, ctx) =>
    startChoice(state, {
      player: ctx.player,
      source: 'Golden Flame',
      prompt: 'Choose up to 2 Basic Fire Energy cards from your hand.',
      options: handOptions(state, ctx.player, isBasicFireEnergy),
      min: 1,
      max: 2,
      handler: 'goldenFlameCards',
    }),
};

IMPLEMENTATIONS["Ethan's Quilava|Bonded by the Journey"] = {
  // "Search your deck for an Ethan's Adventure card, reveal it, and put it into your hand."
  unavailable: (state, ctx) =>
    state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty',
  use: (state, ctx) =>
    beginSearch(
      state,
      deckSearch(ctx.player, 'Bonded by the Journey', {
        filter: { name: "Ethan's Adventure" },
        max: 1,
        destination: 'hand',
        reveal: true,
      }),
    ),
};

IMPLEMENTATIONS['Metang|Metal Maker'] = {
  // "Look at the top 4 cards of your deck and attach any number of Basic [M] Energy cards you find
  // there to your Pokemon in any way you like. Shuffle the other cards and put them on the bottom."
  unavailable: (state, ctx) =>
    state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty',
  use: (state, ctx) => {
    const owner = state.players[ctx.player];
    const looked = owner.deck.splice(0, 4);
    state.log.push(
      `${ctx.player} used Metal Maker and looked at the top ${looked.length} cards of their deck.`,
    );
    state.pendingAttach = {
      player: ctx.player,
      source: 'Metal Maker',
      cards: looked,
      filter: { supertype: 'Energy', subtype: 'Basic', type: 'Metal' },
      count: 'any',
      leftover: 'bottom',
      used: [],
    };
  },
};

IMPLEMENTATIONS['Genesect ex|Metallic Signal'] = {
  // "Search your deck for up to 2 Evolution [M] Pokemon, reveal them, and put them into your hand."
  unavailable: (state, ctx) =>
    state.players[ctx.player].deck.length > 0 ? null : 'Your deck is empty',
  use: (state, ctx) =>
    beginSearch(
      state,
      deckSearch(ctx.player, 'Metallic Signal', {
        filter: { supertype: 'Pokemon', evolution: true, type: 'Metal' },
        max: 2,
        destination: 'hand',
        reveal: true,
      }),
    ),
};

const implementationKey = (pokemon: PokemonInPlay, abilityName: string): string =>
  `${pokemon.card.name}|${abilityName}`;

/**
 * What the per-turn limit applies to. Most Abilities can be used once per Pokemon each turn; some say
 * "You can't use more than 1 <name> Ability each turn" (or "during your turn"), which limits every Pokemon
 * with that Ability.
 */
function limitKey(pokemon: PokemonInPlay, abilityName: string, effect: string): string {
  return /You can't use more than 1 .+ Ability (each|during your) turn/.test(effect)
    ? `name:${abilityName}`
    : `pokemon:${pokemon.instanceId}:${abilityName}`;
}

const AS_OFTEN = /^As often as you like during your turn/;

/** Why a card's Ability has no button to press: it never is "used" (passive), or it isn't built yet. */
function describeUnimplemented(effect: string): string {
  if (/if this Pokémon is in your hand/i.test(effect)) return 'Can only be used from your hand';
  if (/when you play this Pokémon from your hand/i.test(effect))
    return 'Triggers when this Pokémon is played';
  if (/when this Pokémon moves from/i.test(effect)) return 'Triggers when this Pokémon moves';
  if (/^(Once during your turn|As often as you like during your turn)/.test(effect)) {
    return 'Not implemented yet';
  }
  return 'Passive: always in effect';
}

/**
 * Why this player cannot use this Pokemon's Ability right now, or null if they can. Generic rules:
 * it must be their turn in the main phase, the Ability must be an implemented activated one, and
 * it can only be used once per turn (see limitKey); then the Ability's own conditions apply.
 */
export function abilityUnavailableReason(
  state: GameState,
  player: PlayerId,
  target: AbilityTarget,
  abilityIndex: number,
): string | null {
  const pokemon = pokemonAt(state, player, target);
  const ability = pokemon?.card.abilities?.[abilityIndex];
  if (!pokemon || !ability) return 'No such Ability';

  // An Antique Fossil's "discard this card from play" is a rule of the card, not an Ability: no lock stops it.
  const off = ability.name === DISCARD_FROM_PLAY ? null : abilityOffReason(state, pokemon, ability);
  if (off) return off;
  const implementation = IMPLEMENTATIONS[implementationKey(pokemon, ability.name)];
  if (!implementation) return describeUnimplemented(ability.effect);
  if (state.phase !== 'main' || state.turn !== player) return 'Not your turn';
  // "As often as you like during your turn": no per-turn limit (what it costs or needs limits it).
  if (
    !AS_OFTEN.test(ability.effect) &&
    state.turnFlags.abilitiesUsed.includes(limitKey(pokemon, ability.name, ability.effect))
  ) {
    return 'Already used this turn';
  }
  return implementation.unavailable?.(state, { player, target, pokemon }) ?? null;
}

/** Use the Ability (mutates `state`; callers check abilityUnavailableReason first). */
/**
 * Note that an Ability was used: the board animates it, and `abilityUsedThisTurn` marks the Pokemon until the turn ends.
 * (The per-turn limit itself is tracked separately, by `limitKey`.)
 */
function noteAbilityUsed(
  state: GameState,
  player: PlayerId,
  name: string,
  pokemon: PokemonInPlay | null,
): void {
  state.lastAbility = {
    seq: (state.lastAbility?.seq ?? 0) + 1,
    player,
    name,
    instanceId: pokemon?.instanceId,
  };
  if (pokemon) state.turnFlags.abilitiesUsed.push(`used:${pokemon.instanceId}`);
}

/** Whether this Pokemon used one of its Abilities this turn (shown as a badge on the board). */
export function abilityUsedThisTurn(state: GameState, pokemon: PokemonInPlay): boolean {
  return state.turnFlags.abilitiesUsed.includes(`used:${pokemon.instanceId}`);
}

export function activateAbility(
  state: GameState,
  player: PlayerId,
  target: AbilityTarget,
  abilityIndex: number,
): void {
  const pokemon = pokemonAt(state, player, target);
  const ability = pokemon?.card.abilities?.[abilityIndex];
  if (!pokemon || !ability) return;
  state.turnFlags.abilitiesUsed.push(limitKey(pokemon, ability.name, ability.effect));
  noteAbilityUsed(state, player, ability.name, pokemon);
  IMPLEMENTATIONS[implementationKey(pokemon, ability.name)].use(state, { player, target, pokemon });
}

// ---------------------------------------------------------------------------------------------
// Abilities used from the hand
// ---------------------------------------------------------------------------------------------

/**
 * Some Abilities work while the Pokemon is still in the hand ("if this Pokemon is in your hand, you
 * may use this Ability"). They are really a condition on a hand card: when it is met the card is
 * played straight from the hand, with no prompt, and the log says the Ability was used.
 */
export interface HandAbilityImplementation {
  /** Why the Ability can't be used right now, or null when its condition is met. */
  unavailable: (state: GameState, player: PlayerId, cardId: string) => string | null;
  use: (state: GameState, player: PlayerId, cardId: string) => void;
}

const isColorlessMegaEx = (pokemon: PokemonInPlay): boolean =>
  hasTag(pokemon.card, 'Mega') && hasTag(pokemon.card, 'ex') && pokemon.card.type === 'Colorless';

export const HAND_ABILITIES: Record<string, HandAbilityImplementation> = {
  // Vibrava (M7): "If you have this card in your hand, you may use this Ability once during your turn. If you do, discard
  // this card, then look at the top card of your deck and put it back." Each copy is its own use (owner ruling,
  // docs/rules/rulings.md). The look is a search of the top card that can take nothing (`max: 0`).
  'Vibrava|Trembling Wings': {
    unavailable: () => null,
    use: (state, player, cardId) => {
      const owner = state.players[player];
      owner.hand.splice(owner.hand.indexOf(cardId), 1);
      owner.discard.push(cardId);
      log(
        state,
        `${player} used Trembling Wings, discarded ${CARD_DB[cardId].name} and looked at the top card of their deck.`,
      );
      noteAbilityUsed(state, player, 'Trembling Wings', null);
      if (owner.deck.length > 0) {
        beginSearch(state, {
          ...deckSearch(player, 'Trembling Wings', {
            filter: {},
            max: 0,
            destination: 'top',
            rest: 'keep',
          }),
          scope: { kind: 'top', count: 1 },
        });
      }
    },
  },
  // Talonflame ex: "...if this Pokemon is in your hand, and if you have any [C] Mega Evolution
  // Pokemon ex in play, you may use this Ability. Put this Pokemon onto your Bench."
  'Talonflame ex|Excited Dive': {
    unavailable: (state, player) => {
      const owner = state.players[player];
      if (!inPlay(state, player).some(isColorlessMegaEx)) {
        return 'Needs a Colorless Mega Evolution Pokémon ex in play';
      }
      return owner.bench.length < owner.benchLimit ? null : 'Your Bench is full';
    },
    use: (state, player, cardId) => {
      const owner = state.players[player];
      const card = CARD_DB[cardId];
      owner.hand.splice(owner.hand.indexOf(cardId), 1);
      owner.bench.push({
        instanceId: `mon-${state.instanceCounter}`,
        card,
        damageCounters: 0,
        energyCards: [],
        evolvedFrom: [],
        status: [],
        turnPlayed: state.turnNumber,
        tools: [],
      });
      state.instanceCounter += 1;
      onPutOnBench(state, player, owner.bench[owner.bench.length - 1]);
      log(state, `${player} used Excited Dive and put ${card.name} onto the Bench.`);
      noteAbilityUsed(state, player, 'Excited Dive', owner.bench[owner.bench.length - 1]);
    },
  },
};

/** The name of the hand Ability a card has, if it is one we know how to use from the hand. */
export function handAbilityName(cardId: string): string | null {
  const card = CARD_DB[cardId];
  return (
    (card?.abilities ?? []).find((ability) => `${card.name}|${ability.name}` in HAND_ABILITIES)
      ?.name ?? null
  );
}

/**
 * Why this hand card's Ability can't be used now, or null if its condition is met and it can be
 * played from the hand. Null for a card with no hand Ability would be misleading, so check
 * `handAbilityName` first.
 */
export function handAbilityUnavailableReason(
  state: GameState,
  player: PlayerId,
  cardId: string,
): string | null {
  const name = handAbilityName(cardId);
  if (!name) return 'Has no Ability that works from the hand';
  if (!state.players[player].hand.includes(cardId)) return 'Not in your hand';
  if (state.phase !== 'main' || state.turn !== player) return 'Not your turn';
  return HAND_ABILITIES[`${CARD_DB[cardId].name}|${name}`].unavailable(state, player, cardId);
}

/** Use a hand Ability (mutates `state`; callers check handAbilityUnavailableReason first). */
export function activateHandAbility(state: GameState, player: PlayerId, cardId: string): void {
  const name = handAbilityName(cardId);
  if (name) HAND_ABILITIES[`${CARD_DB[cardId].name}|${name}`].use(state, player, cardId);
}

// ---------------------------------------------------------------------------------------------
// Abilities that trigger when the Pokemon is played from the hand onto the Bench
// ---------------------------------------------------------------------------------------------

/**
 * "Once during your turn, when you play this Pokemon from your hand onto your Bench, you may use this
 * Ability." The player is asked yes / no (it is optional); on yes the effect runs.
 */
export interface OnPlayAbilityImplementation {
  /** Why the trigger is not offered right now (a limit, nothing to look at), or null. */
  unavailable: (state: GameState, player: PlayerId) => string | null;
  /** Counts toward a shared per-turn limit ("can't use more than 1 Ability with this in its name"). */
  limitKey?: string;
  /**
   * When it is offered: on being played to the Bench (the default), on evolving from the hand, or "when this Pokémon
   * moves from the Active Spot to the Bench / from the Bench to the Active Spot" during your turn (once a turn each).
   */
  trigger?: 'bench' | 'evolve' | 'toBench' | 'toActive' | 'allyToActive';
  use: (state: GameState, player: PlayerId, slot: 'active' | number) => void;
}

export const ON_PLAY_ABILITIES: Record<string, OnPlayAbilityImplementation> = {
  // Chien-Pao: "When you play this Pokemon from your hand onto your Bench ..., you may discard a Stadium."
  'Chien-Pao|Snow Sink': {
    unavailable: (state) => (state.stadium ? null : 'No Stadium in play'),
    use: (state, player) => {
      const name = stadiumName(state);
      discardStadium(state);
      log(state, `${player} discarded the Stadium ${name}.`);
    },
  },

  // Hariyama: "... when you play this Pokemon from your hand to evolve ... Switch in 1 of your opponent's
  // Benched Pokemon to the Active Spot."
  'Hariyama|Heave-Ho Catcher': {
    trigger: 'evolve',
    unavailable: (state, player) =>
      state.players[other(player)].bench.length > 0 ? null : 'Your opponent has no Benched Pokémon',
    use: (state, player) =>
      startChoice(state, {
        player,
        source: 'Heave-Ho Catcher',
        prompt: "Choose 1 of your opponent's Benched Pokémon to switch into the Active Spot.",
        options: pokemonOptions(state, other(player), (_, slot) => slot !== 'active'),
        min: 1,
        max: 1,
        handler: 'bossOrders',
      }),
  },

  // Iron Leaves ex: "... onto your Bench, you may switch it with your Active Pokemon. If you do, you may move
  // any amount of Energy from your other Pokemon to this Pokemon."
  'Iron Leaves ex|Rapid Vernier': {
    unavailable: () => null,
    use: (state, player, slot) => {
      if (slot !== 'active') rapidVernier(state, player, slot);
    },
  },

  // Kadabra / Alakazam: "Once during your turn, when you play this Pokemon from your hand to evolve 1 of
  // your Pokemon, you may use this Ability. Draw 2 (3) cards." Each Pokemon may use its own, and one
  // Pokemon only evolves once a turn, so there is no shared limit.
  'Kadabra|Psychic Draw': {
    trigger: 'evolve',
    unavailable: () => null,
    use: (state, player) => {
      drawUpTo(state, player, 2);
      log(state, `${player} drew 2 cards.`);
    },
  },

  'Alakazam|Psychic Draw': {
    trigger: 'evolve',
    unavailable: () => null,
    use: (state, player) => {
      drawUpTo(state, player, 3);
      log(state, `${player} drew 3 cards.`);
    },
  },

  // Meowth ex: "Search your deck for a Supporter card, reveal it, and put it into your hand. Then,
  // shuffle your deck. You can't use more than 1 Ability that has "Last-Ditch" in its name each turn."
  'Meowth ex|Last-Ditch Catch': {
    limitKey: 'group:Last-Ditch',
    unavailable: (state, player) => {
      if (state.turnFlags.abilitiesUsed.includes('group:Last-Ditch')) {
        return 'Already used a Last-Ditch Ability this turn';
      }
      return state.players[player].deck.length > 0 ? null : 'Your deck is empty';
    },
    use: (state, player) =>
      beginSearch(
        state,
        deckSearch(player, 'Last-Ditch Catch', {
          filter: { supertype: 'Trainer', subtype: 'Supporter' },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  // Mega Rayquaza ex: "Look at the top 4 cards of your deck and attach a Basic Energy card you find
  // there to this Pokemon. Shuffle the other cards and put them on the bottom of your deck."
  "Mega Rayquaza ex|Ruler's Roar": {
    unavailable: (state, player) =>
      state.players[player].deck.length > 0 ? null : 'Your deck is empty',
    use: (state, player, slot) => {
      const owner = state.players[player];
      const looked = owner.deck.splice(0, 4);
      state.log.push(`${player} looked at the top ${looked.length} cards of their deck.`);
      state.pendingAttach = {
        player,
        source: "Ruler's Roar",
        cards: looked,
        filter: { supertype: 'Energy', subtype: 'Basic' },
        count: 'one',
        leftover: 'bottom',
        used: [],
        fixedTarget: slot,
        optional: true,
      };
    },
  },
};

/** The on-play Ability of a card we know how to run, with its registry key. */
function onPlayAbilityOf(
  pokemon: PokemonInPlay,
): { key: string; name: string; effect: string } | null {
  for (const ability of pokemon.card.abilities ?? []) {
    const key = `${pokemon.card.name}|${ability.name}`;
    if (key in ON_PLAY_ABILITIES) return { key, name: ability.name, effect: ability.effect };
  }
  return null;
}

/**
 * A Pokemon was just played from the hand onto the Bench, or (`how` 'evolve') evolved from the hand, in the
 * main phase: if it has an on-play Ability for that trigger that can be used, ask the player whether to use it.
 */
export function offerOnPlayAbility(
  state: GameState,
  player: PlayerId,
  slot: 'active' | number,
  how: 'bench' | 'evolve' | 'toBench' | 'toActive' | 'allyToActive' = 'bench',
): void {
  if (state.phase !== 'main' || state.turn !== player) return;
  const pokemon = pokemonAt(state, player, slot);
  const ability = pokemon && onPlayAbilityOf(pokemon);
  if (!pokemon || !ability) return;
  const implementation = ON_PLAY_ABILITIES[ability.key];
  if ((implementation.trigger ?? 'bench') !== how) return;
  if (!abilitiesActive(state, pokemon)) return;
  // "Once during your turn": a Pokémon that moves again the same turn doesn't get a second use.
  if (
    isMoveTrigger(how) &&
    state.turnFlags.abilitiesUsed.includes(moveKey(pokemon, ability.name))
  ) {
    return;
  }
  if (implementation.unavailable(state, player) !== null) return;
  state.pendingConfirm = {
    player,
    source: ability.name,
    prompt: ability.effect,
    key: ability.key,
    slot,
  };
}

const isMoveTrigger = (how: string): boolean =>
  how === 'toBench' || how === 'toActive' || how === 'allyToActive';
const moveKey = (pokemon: PokemonInPlay, abilityName: string): string =>
  `moved:${pokemon.instanceId}:${abilityName}`;

setEvolveHook((state, player, slot) => offerOnPlayAbility(state, player, slot, 'evolve'));

/**
 * A move between the Active Spot and the Bench in `after` that `before` didn't have, during the mover's turn: offer
 * the "when this Pokémon moves ..." Abilities of the Pokémon that moved (one question at a time).
 */
export function offerMoveAbilities(before: GameState, after: GameState): void {
  const player = after.turn;
  if (before.turn !== player || after.phase !== 'main' || after.pendingConfirm) return;
  const was = before.players[player];
  const now = after.players[player];
  if (!was.active || !now.active || was.active.instanceId === now.active.instanceId) return;
  const benched = now.bench.findIndex((pokemon) => pokemon.instanceId === was.active!.instanceId);
  if (benched >= 0) offerOnPlayAbility(after, player, benched, 'toBench');
  if (
    !after.pendingConfirm &&
    was.bench.some((pokemon) => pokemon.instanceId === now.active!.instanceId)
  ) {
    offerOnPlayAbility(after, player, 'active', 'toActive');
    // Lustrous Assist (Latios): when your Mega Latias ex moves from the Bench to the Active Spot.
    if (!after.pendingConfirm && now.active.card.name === 'Mega Latias ex') {
      now.bench.forEach((_, slot) => {
        if (!after.pendingConfirm) offerOnPlayAbility(after, player, slot, 'allyToActive');
      });
    }
  }
}

/** The answer to an on-play Ability's yes / no. */
export function answerOnPlayAbility(state: GameState, confirm: PendingConfirm, yes: boolean): void {
  state.pendingConfirm = null;
  if (!yes) {
    state.log.push(`${confirm.player} chose not to use ${confirm.source}.`);
    return;
  }
  const implementation = ON_PLAY_ABILITIES[confirm.key];
  if (!implementation) return;
  if (implementation.limitKey) state.turnFlags.abilitiesUsed.push(implementation.limitKey);
  const mover = pokemonAt(state, confirm.player, confirm.slot);
  if (mover && isMoveTrigger(implementation.trigger ?? 'bench')) {
    state.turnFlags.abilitiesUsed.push(moveKey(mover, confirm.source));
  }
  state.log.push(`${confirm.player} used ${confirm.source}.`);
  noteAbilityUsed(
    state,
    confirm.player,
    confirm.source,
    pokemonAt(state, confirm.player, confirm.slot),
  );
  implementation.use(state, confirm.player, confirm.slot);
}

// ---------------------------------------------------------------------------------------------
// Activated Stadium effects
// ---------------------------------------------------------------------------------------------

/**
 * A Stadium can have an effect the player chooses to use, like an activated Ability ("Once during each
 * player's turn, ... they may ..."): the Stadium is clicked on the board, its popup shows the effect with a
 * button, and using it does not end the turn. Either player may use the Stadium in play, whoever played
 * it, once during each of their own turns.
 */
export interface StadiumEffectImplementation {
  /** Why it can't be used right now (beyond the generic rules), or null. */
  unavailable: (state: GameState, player: PlayerId) => string | null;
  use: (state: GameState, player: PlayerId) => void;
}

export const STADIUM_EFFECTS: Record<string, StadiumEffectImplementation> = {
  // Academy at Night: "Once during each player's turn, that player may put a card from their hand on top of
  // their deck."
  'Academy at Night': {
    unavailable: (state, player) =>
      state.players[player].hand.length > 0 ? null : 'Your hand is empty',
    use: (state, player) =>
      startChoice(state, {
        player,
        source: 'Academy at Night',
        prompt: 'Choose a card from your hand to put on top of your deck.',
        options: handOptions(state, player),
        min: 1,
        max: 1,
        handler: 'academyAtNight',
      }),
  },

  // Community Center: "Once during each player's turn, if they played a Supporter card from their hand
  // this turn, they may heal 10 damage from each of their Pokemon."
  'Community Center': {
    unavailable: (state, player) => {
      if (!state.turnFlags.supporterPlayed)
        return 'Play a Supporter from your hand this turn first';
      return inPlay(state, player).some((pokemon) => pokemon.damageCounters > 0)
        ? null
        : 'None of your Pokémon are damaged';
    },
    use: (state, player) => {
      let healed = 0;
      for (const pokemon of inPlay(state, player)) {
        if (healDamage(state, pokemon, 10) > 0) healed += 1;
      }
      log(
        state,
        `${player} used Community Center and healed 10 damage from ${healed} of their Pokémon.`,
      );
    },
  },
};

/** The name of the Stadium in play when it has an effect that can be used, else null. */
export function stadiumEffectName(state: GameState): string | null {
  const name = stadiumName(state);
  return name && name in STADIUM_EFFECTS ? name : null;
}

/** Why this player can't use the Stadium's effect right now, or null if they can. */
export function stadiumEffectUnavailableReason(state: GameState, player: PlayerId): string | null {
  const name = stadiumEffectName(state);
  if (!name) return 'This Stadium has no effect to use';
  if (state.phase !== 'main' || state.turn !== player) return 'Not your turn';
  if (state.turnFlags.abilitiesUsed.includes(`stadium:${name}`)) return 'Already used this turn';
  return STADIUM_EFFECTS[name].unavailable(state, player);
}

/** Use the Stadium's effect (mutates `state`; callers check stadiumEffectUnavailableReason first). */
export function activateStadiumEffect(state: GameState, player: PlayerId): void {
  const name = stadiumEffectName(state);
  if (!name) return;
  state.turnFlags.abilitiesUsed.push(`stadium:${name}`);
  state.lastAbility = { seq: (state.lastAbility?.seq ?? 0) + 1, player, name, stadium: true };
  STADIUM_EFFECTS[name].use(state, player);
}
