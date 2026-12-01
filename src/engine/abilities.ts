import { CARD_DB } from '../cards/data';
import { handOptions, isBasicEnergy } from './choice';
import { abilitiesActive } from './passives';
import { deckSearch, startChoice } from './effects';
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

interface AbilityContext {
  player: PlayerId;
  target: AbilityTarget;
  pokemon: PokemonInPlay;
}

interface AbilityImplementation {
  /** Why this Ability cannot be used right now, or null when it can (beyond the generic rules). */
  unavailable?: (state: GameState, ctx: AbilityContext) => string | null;
  use: (state: GameState, ctx: AbilityContext) => void;
}

function log(state: GameState, message: string): void {
  state.log.push(message);
}

/** Draw up to `count` cards. A card effect that asks for more than the deck holds never loses. */
function draw(state: GameState, player: PlayerId, count: number): void {
  const owner = state.players[player];
  owner.hand.push(...owner.deck.splice(0, count));
}

const isBasicFightingEnergy = (cardId: string): boolean => {
  const card = CARD_DB[cardId];
  return (
    card?.supertype === 'Energy' &&
    (card.subtypes ?? []).includes('Basic') &&
    card.provides === 'Fighting'
  );
};

const inPlay = (state: GameState, player: PlayerId): PokemonInPlay[] => {
  const owner = state.players[player];
  return owner.active ? [owner.active, ...owner.bench] : [...owner.bench];
};

const IMPLEMENTATIONS: Record<string, AbilityImplementation> = {
  // Mega Kangaskhan ex: "Once during your turn, if this Pokemon is in the Active Spot, ... Draw 2 cards."
  'Mega Kangaskhan ex|Run Errand': {
    unavailable: (_state, ctx) =>
      ctx.target === 'active' ? null : 'Only while this Pokémon is in the Active Spot',
    use: (state, ctx) => {
      draw(state, ctx.player, 2);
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
      draw(state, ctx.player, 3);
      log(state, `${ctx.player} used Flip the Script and drew 3 cards.`);
    },
  },

  // Lunatone: "...if you have Solrock in play, you may discard a Basic [F] Energy card from your hand ... Draw 3."
  'Lunatone|Lunar Cycle': {
    unavailable: (state, ctx) => {
      if (!inPlay(state, ctx.player).some((pokemon) => pokemon.card.name === 'Solrock')) {
        return 'Needs Solrock in play';
      }
      if (!state.players[ctx.player].hand.some(isBasicFightingEnergy)) {
        return 'Needs a Basic Fighting Energy in your hand';
      }
      return null;
    },
    use: (state, ctx) => {
      const owner = state.players[ctx.player];
      const index = owner.hand.findIndex(isBasicFightingEnergy);
      owner.discard.push(...owner.hand.splice(index, 1));
      draw(state, ctx.player, 3);
      log(state, `${ctx.player} used Lunar Cycle: discarded a Fighting Energy and drew 3 cards.`);
    },
  },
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
 * "You can't use more than 1 <name> Ability each turn", which limits every Pokemon with that Ability.
 */
function limitKey(pokemon: PokemonInPlay, abilityName: string, effect: string): string {
  return /You can't use more than 1 .+ Ability each turn/.test(effect)
    ? `name:${abilityName}`
    : `pokemon:${pokemon.instanceId}:${abilityName}`;
}

/** Why a card's Ability has no button to press: it never is "used" (passive), or it isn't built yet. */
function describeUnimplemented(effect: string): string {
  if (/if this Pokémon is in your hand/i.test(effect)) return 'Can only be used from your hand';
  if (/when you play this Pokémon from your hand/i.test(effect))
    return 'Triggers when this Pokémon is played';
  if (/^(Once during your turn|As often as you like during your turn)/.test(effect)) {
    return 'Not implemented yet';
  }
  return 'Passive: always in effect';
}

function pokemonAt(
  state: GameState,
  player: PlayerId,
  target: AbilityTarget,
): PokemonInPlay | null {
  const owner = state.players[player];
  return (target === 'active' ? owner.active : owner.bench[target]) ?? null;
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

  // Legendary Pyroduct: Evolution Pokemon (both players') have no Abilities.
  if (!abilitiesActive(state, pokemon)) {
    return 'Evolution Pokémon have no Abilities (Legendary Pyroduct)';
  }
  const implementation = IMPLEMENTATIONS[implementationKey(pokemon, ability.name)];
  if (!implementation) return describeUnimplemented(ability.effect);
  if (state.phase !== 'main' || state.turn !== player) return 'Not your turn';
  if (state.turnFlags.abilitiesUsed.includes(limitKey(pokemon, ability.name, ability.effect))) {
    return 'Already used this turn';
  }
  return implementation.unavailable?.(state, { player, target, pokemon }) ?? null;
}

/** Use the Ability (mutates `state`; callers check abilityUnavailableReason first). */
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
interface HandAbilityImplementation {
  /** Why the Ability can't be used right now, or null when its condition is met. */
  unavailable: (state: GameState, player: PlayerId, cardId: string) => string | null;
  use: (state: GameState, player: PlayerId, cardId: string) => void;
}

const isColorlessMegaEx = (pokemon: PokemonInPlay): boolean =>
  (pokemon.card.tags ?? []).includes('Mega') &&
  (pokemon.card.tags ?? []).includes('ex') &&
  pokemon.card.type === 'Colorless';

const HAND_ABILITIES: Record<string, HandAbilityImplementation> = {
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
      log(state, `${player} used Excited Dive and put ${card.name} onto the Bench.`);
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
interface OnPlayAbilityImplementation {
  /** Why the trigger is not offered right now (a limit, nothing to look at), or null. */
  unavailable: (state: GameState, player: PlayerId) => string | null;
  /** Counts toward a shared per-turn limit ("can't use more than 1 Ability with this in its name"). */
  limitKey?: string;
  use: (state: GameState, player: PlayerId, benchSlot: number) => void;
}

const ON_PLAY_ABILITIES: Record<string, OnPlayAbilityImplementation> = {
  // Meowth ex: "Search your deck for a Supporter card, reveal it, and put it into your hand. Then,
  // shuffle your deck. You can't use more than 1 Ability that has "Last-Ditch" in its name each turn."
  'Meowth ex|Last-Ditch Catch': {
    limitKey: 'group:Last-Ditch',
    unavailable: (state) =>
      state.turnFlags.abilitiesUsed.includes('group:Last-Ditch')
        ? 'Already used a Last-Ditch Ability this turn'
        : null,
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
    use: (state, player, benchSlot) => {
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
        fixedTarget: benchSlot,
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
 * A Pokemon was just played from the hand onto the Bench (in the main phase): if it has an on-play
 * Ability that can be used, ask the player whether to use it.
 */
export function offerOnPlayAbility(state: GameState, player: PlayerId, benchSlot: number): void {
  if (state.phase !== 'main' || state.turn !== player) return;
  const pokemon = state.players[player].bench[benchSlot];
  const ability = pokemon && onPlayAbilityOf(pokemon);
  if (!pokemon || !ability) return;
  // Legendary Pyroduct: Evolution Pokemon have no Abilities.
  if (!abilitiesActive(state, pokemon)) return;
  if (ON_PLAY_ABILITIES[ability.key].unavailable(state, player) !== null) return;
  state.pendingConfirm = {
    player,
    source: ability.name,
    prompt: ability.effect,
    key: ability.key,
    slot: benchSlot,
  };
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
  state.log.push(`${confirm.player} used ${confirm.source}.`);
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
interface StadiumEffectImplementation {
  /** Why it can't be used right now (beyond the generic rules), or null. */
  unavailable: (state: GameState, player: PlayerId) => string | null;
  use: (state: GameState, player: PlayerId) => void;
}

const inPlayOf = (state: GameState, player: PlayerId): PokemonInPlay[] => {
  const side = state.players[player];
  return side.active ? [side.active, ...side.bench] : [...side.bench];
};

const STADIUM_EFFECTS: Record<string, StadiumEffectImplementation> = {
  // Community Center: "Once during each player's turn, if they played a Supporter card from their hand
  // this turn, they may heal 10 damage from each of their Pokemon."
  'Community Center': {
    unavailable: (state, player) => {
      if (!state.turnFlags.supporterPlayed)
        return 'Play a Supporter from your hand this turn first';
      return inPlayOf(state, player).some((pokemon) => pokemon.damageCounters > 0)
        ? null
        : 'None of your Pokémon are damaged';
    },
    use: (state, player) => {
      let healed = 0;
      for (const pokemon of inPlayOf(state, player)) {
        if (pokemon.damageCounters > 0) {
          pokemon.damageCounters -= 1;
          healed += 1;
        }
      }
      log(
        state,
        `${player} used Community Center and healed 10 damage from ${healed} of their Pokémon.`,
      );
    },
  },
};

const stadiumKey = (state: GameState): string | null =>
  state.stadium ? `${CARD_DB[state.stadium]?.name}` : null;

/** The name of the Stadium in play when it has an effect that can be used, else null. */
export function stadiumEffectName(state: GameState): string | null {
  const name = stadiumKey(state);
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
  STADIUM_EFFECTS[name].use(state, player);
}
