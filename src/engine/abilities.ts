import { CARD_DB } from '../cards/data';
import type { GameState, PlayerId, PokemonInPlay } from './types';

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
