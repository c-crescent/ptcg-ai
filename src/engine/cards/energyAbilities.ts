import { CARD_DB } from '../../cards/data';
import { energyOptions, pokemonOptions } from '../choice';
import type { AbilityImplementation, OnPlayAbilityImplementation } from '../abilities';
import { type ChoiceHandler, deckSearch, placeDamageCounters, startChoice } from '../effects';
import {
  flipCoinLogged,
  hasTag,
  inPlay,
  isBasicEnergyOfType,
  log,
  other,
  pokemonAt,
} from '../helpers';
import { effectiveHp, handReturnBlocked, hasEnergyType, heldTargetFits } from '../passives';
import { shuffle } from '../rng';
import { beginSearch, matchesFilter } from '../search';
import type {
  CardFilter,
  EnergyType,
  GameState,
  PendingAttach,
  PlayerId,
  PokemonInPlay,
} from '../types';
import type { EffectModule } from './registry';

/**
 * Batch T: Abilities that attach Energy (from the hand, the discard pile, the deck or the top of the deck) and the few
 * that the checklist grouped with them. Passive ones (Needly Armor, Pummeling Payback, Gnawing Curse, Auto Heal,
 * Infinite Shadow, Diver's Catch, Mentally Calm) are rules in `effects.ts`, `actions.ts` and `passives.ts`.
 *
 * Most of them hold the cards that can be attached in a `PendingAttach` (taken out of their zone) and let the player
 * place them one by one, as Metal Maker and Heavy Baton do.
 */

const basic = (type?: EnergyType): CardFilter => ({
  supertype: 'Energy',
  subtype: 'Basic',
  ...(type ? { type } : {}),
});

/** At most `n` cards of each name: Basic Energy of one type are the same card, so a few are enough to choose from. */
const perName =
  (n: number) =>
  (ids: string[]): string[] => {
    const seen: Record<string, number> = {};
    return ids.filter((id) => {
      const name = CARD_DB[id].name;
      seen[name] = (seen[name] ?? 0) + 1;
      return seen[name] <= n;
    });
  };

interface AttachSpec {
  from: 'hand' | 'discard';
  /** What may be attached, as the rules text says it. */
  filter: CardFilter;
  /** Words for "no ... in your hand". */
  noun: string;
  /** Which of the matching cards are held for the player (default: all of them). */
  hold?: (ids: string[]) => string[];
  /** "Up to N". */
  limit?: number;
  count: 'one' | 'any';
  /** "To your [L] Pokémon", "your Iono's Pokémon". */
  targets?: Pick<PendingAttach, 'targetType' | 'targetTypes' | 'targetPrefix'>;
  benchOnly?: boolean;
  /** "To this Pokémon": no question about where. */
  self?: boolean;
}

const zoneOf = (state: GameState, player: PlayerId, spec: AttachSpec): string[] =>
  spec.from === 'hand' ? state.players[player].hand : state.players[player].discard;

/** The cards of the zone that this Ability would hold. */
function candidates(state: GameState, player: PlayerId, spec: AttachSpec): string[] {
  const matching = zoneOf(state, player, spec).filter((id) =>
    matchesFilter(CARD_DB[id], spec.filter),
  );
  return spec.hold ? spec.hold(matching) : matching;
}

/** Why nothing can be attached, or null. `slot` is the Pokémon "this Pokémon" means. */
function attachUnavailable(
  state: GameState,
  player: PlayerId,
  spec: AttachSpec,
  slot?: 'active' | number,
): string | null {
  if (candidates(state, player, spec).length === 0) {
    return `No ${spec.noun} in your ${spec.from === 'hand' ? 'hand' : 'discard pile'}`;
  }
  if (spec.self) return null;
  const side = state.players[player];
  const spots = [...(spec.benchOnly ? [] : [side.active]), ...side.bench];
  if (!spots.some((pokemon) => pokemon && heldTargetFits(spec.targets ?? {}, pokemon))) {
    return slot === undefined ? 'No Pokémon to attach to' : 'None of your Pokémon can get them';
  }
  return null;
}

/** Take the cards out of their zone and hold them for the player to attach. */
function launchAttach(
  state: GameState,
  player: PlayerId,
  source: string,
  spec: AttachSpec,
  slot: 'active' | number,
): void {
  const zone = zoneOf(state, player, spec);
  const cards = candidates(state, player, spec);
  for (const id of cards) zone.splice(zone.indexOf(id), 1);
  log(
    state,
    `${player} may attach ${spec.limit ? `up to ${spec.limit}` : 'an'} Energy card${spec.limit ? 's' : ''} (${source}).`,
  );
  state.pendingAttach = {
    player,
    source,
    cards,
    filter: spec.filter,
    count: spec.count,
    leftover: spec.from,
    used: [],
    optional: true,
    fromHand: spec.from === 'hand',
    ...(spec.limit ? { limit: spec.limit } : {}),
    ...(spec.benchOnly ? { benchOnly: true } : {}),
    ...(spec.self ? { fixedTarget: slot } : {}),
    ...spec.targets,
  };
}

/** An activated Ability that attaches cards from the hand or the discard pile. */
const attachAbility = (
  source: string,
  spec: AttachSpec,
  condition?: (state: GameState, player: PlayerId, pokemon: PokemonInPlay) => string | null,
  after?: (state: GameState, player: PlayerId, pokemon: PokemonInPlay) => void,
): AbilityImplementation => ({
  unavailable: (state, ctx) =>
    condition?.(state, ctx.player, ctx.pokemon) ??
    attachUnavailable(state, ctx.player, spec, ctx.target),
  use: (state, ctx) => {
    launchAttach(state, ctx.player, source, spec, ctx.target);
    after?.(state, ctx.player, ctx.pokemon);
  },
});

/** An Ability offered when the Pokémon is played, evolves or moves. */
const attachOnPlay = (
  source: string,
  spec: AttachSpec,
  trigger?: OnPlayAbilityImplementation['trigger'],
): OnPlayAbilityImplementation => ({
  ...(trigger ? { trigger } : {}),
  unavailable: (state, player) => attachUnavailable(state, player, spec),
  use: (state, player, slot) => launchAttach(state, player, source, spec, slot),
});

/** "Look at the top N cards of your deck and attach any number of Basic Energy cards you find there". */
const lookAndAttach = (
  source: string,
  count: number,
  targetType?: EnergyType,
): Pick<OnPlayAbilityImplementation, 'unavailable' | 'use'> => ({
  unavailable: (state, player) =>
    state.players[player].deck.length > 0 ? null : 'Your deck is empty',
  use: (state, player) => {
    const looked = state.players[player].deck.splice(0, count);
    log(state, `${player} looked at the top ${looked.length} cards of their deck.`);
    state.pendingAttach = {
      player,
      source,
      cards: looked,
      filter: basic(),
      count: 'any',
      // "Shuffle the other cards back into your deck."
      leftover: 'shuffle',
      used: [],
      optional: true,
      ...(targetType ? { targetType } : {}),
    };
  },
});

const isFireMegaEx = (pokemon: PokemonInPlay): boolean =>
  hasTag(pokemon.card, 'Mega') && hasTag(pokemon.card, 'ex') && pokemon.card.type === 'Fire';

const needsDeck = (state: GameState, player: PlayerId): string | null =>
  state.players[player].deck.length > 0 ? null : 'Your deck is empty';

/** Mark a Pokémon Knocked Out by an effect (no attack damage: no Lillie's Pearl and the like). */
export function knockOutSelf(state: GameState, pokemon: PokemonInPlay): void {
  pokemon.damageCounters = Math.max(
    pokemon.damageCounters,
    Math.ceil(effectiveHp(state, pokemon) / 10),
  );
  pokemon.knockedOutByEffect = true;
}

const beatScales = lookAndAttach('Beat Scales', 6, 'Dragon');

export const effects: EffectModule = {
  abilities: {
    // ---- from the hand ----
    // "Attach a Basic [F] Energy card from your hand to 1 of your [F] Pokémon."
    'Barbaracle|Stone Arms': attachAbility('Stone Arms', {
      from: 'hand',
      filter: basic('Fighting'),
      noun: 'Basic [F] Energy card',
      hold: perName(1),
      count: 'one',
      targets: { targetType: 'Fighting' },
    }),
    // "As often as you like during your turn, you may attach a Basic [R] Energy card from your hand to 1 of your Pokémon."
    'Emboar|Inferno Fandango': attachAbility('Inferno Fandango', {
      from: 'hand',
      filter: basic('Fire'),
      noun: 'Basic [R] Energy card',
      hold: perName(1),
      count: 'one',
    }),
    // "... attach a Basic [R] Energy card, a Basic [F] Energy card, or 1 of each from your hand to your Pokémon in any way
    // you like." One card of each type is held, so no more than one of a type can be attached.
    'Infernape|Pyro Dance': attachAbility('Pyro Dance', {
      from: 'hand',
      filter: { supertype: 'Energy', subtype: 'Basic', anyOf: [basic('Fire'), basic('Fighting')] },
      noun: 'Basic [R] or [F] Energy card',
      hold: perName(1),
      count: 'any',
      limit: 2,
    }),
    // "... attach a Basic [L] Energy card from your hand to 1 of your Iono's Pokémon."
    "Iono's Bellibolt ex|Electric Streamer": attachAbility('Electric Streamer', {
      from: 'hand',
      filter: basic('Lightning'),
      noun: 'Basic [L] Energy card',
      hold: perName(1),
      count: 'one',
      targets: { targetPrefix: "Iono's" },
    }),
    // "... if you have any [R] Mega Evolution Pokémon ex in play, ... attach a Basic [R] Energy card from your hand to 1
    // of your Benched [R] Pokémon."
    'Oricorio ex|Excited Turbo': attachAbility(
      'Excited Turbo',
      {
        from: 'hand',
        filter: basic('Fire'),
        noun: 'Basic [R] Energy card',
        hold: perName(1),
        count: 'one',
        benchOnly: true,
        targets: { targetType: 'Fire' },
      },
      (state, player) =>
        inPlay(state, player).some(isFireMegaEx)
          ? null
          : 'You have no [R] Mega Evolution Pokémon ex in play',
    ),

    // ---- from the discard pile ----
    // "Attach a Basic Energy card from your discard pile to 1 of your Pokémon."
    'Blaziken ex|Seething Spirit': attachAbility('Seething Spirit', {
      from: 'discard',
      filter: basic(),
      noun: 'Basic Energy card',
      hold: perName(1),
      count: 'one',
    }),
    // "Attach a [L] Energy card from your discard pile to 1 of your Benched Pokémon." A Special Energy provides [L] only
    // while attached, so in the discard pile it isn't a [L] Energy card.
    'Eelektrik|Dynamotor': attachAbility('Dynamotor', {
      from: 'discard',
      filter: basic('Lightning'),
      noun: 'Basic [L] Energy card',
      hold: perName(1),
      count: 'one',
      benchOnly: true,
    }),
    // "Attach a Basic Energy card from your discard pile to this Pokémon."
    "Team Rocket's Spidops|Charging Up": attachAbility('Charging Up', {
      from: 'discard',
      filter: basic(),
      noun: 'Basic Energy card',
      hold: perName(1),
      count: 'one',
      self: true,
    }),
    // "Attach up to 3 Basic Energy cards from your discard pile to your [L] Pokémon in any way you like. If you use this
    // Ability, this Pokémon is Knocked Out."
    'Magneton|Overvolt Discharge': attachAbility(
      'Overvolt Discharge',
      {
        from: 'discard',
        filter: basic(),
        noun: 'Basic Energy card',
        hold: perName(3),
        limit: 3,
        count: 'any',
        targets: { targetType: 'Lightning' },
      },
      undefined,
      (state, _player, magneton) => {
        knockOutSelf(state, magneton);
        log(state, `${magneton.card.name} is Knocked Out.`);
      },
    ),

    // ---- from the top of the deck ----
    // "Look at the top 6 cards of your deck and attach any number of Basic Energy cards you find there to your [N] Pokémon
    // in any way you like. Shuffle the other cards back into your deck."
    'Kommo-o|Beat Scales': {
      unavailable: (state, ctx) => beatScales.unavailable(state, ctx.player),
      use: (state, ctx) => beatScales.use(state, ctx.player, ctx.target),
    },

    // ---- from the deck ----
    // "Search your deck for a Basic [P] Energy card, a Basic [M] Energy card, or 1 of each and attach them to your [P]
    // Pokémon and [M] Pokémon in any way you like."
    "Steven's Metagross ex|X-Boot": {
      unavailable: (state, ctx) => {
        const side = state.players[ctx.player];
        const targets = { targetTypes: ['Psychic', 'Metal'] as EnergyType[] };
        return [side.active, ...side.bench].some(
          (pokemon) => pokemon && heldTargetFits(targets, pokemon),
        )
          ? needsDeck(state, ctx.player)
          : 'You have no [P] or [M] Pokémon in play';
      },
      use: (state, ctx) =>
        beginSearch(
          state,
          deckSearch(ctx.player, 'X-Boot', {
            filter: { supertype: 'Energy', anyOf: [basic('Psychic'), basic('Metal')] },
            max: 2,
            destination: 'attach',
            distinct: 'type',
            attachTypes: ['Psychic', 'Metal'],
          }),
        ),
    },
    // "Search your deck for a Basic [D] Energy card and attach it to 1 of your Benched [D] Pokémon. Then, shuffle your
    // deck. If you attached Energy to a Pokémon in this way, place 2 damage counters on that Pokémon." Basic Energy of
    // a type are all alike, so the Pokémon is chosen first and the deck is searched for the player.
    'Toxtricity|Sinister Surge': {
      unavailable: (state, ctx) =>
        sinisterTargets(state, ctx.player).length > 0
          ? needsDeck(state, ctx.player)
          : 'You have no Benched [D] Pokémon',
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Sinister Surge',
          prompt: 'Choose a Benched [D] Pokémon to attach a Basic [D] Energy to from your deck.',
          options: sinisterTargets(state, ctx.player),
          min: 1,
          max: 1,
          handler: 'sinisterSurge',
        }),
    },
    // "Once during your turn, if this Pokémon has any Energy attached, ... search your deck for an Evolution Pokémon, reveal
    // it, and put it into your hand."
    'Dragonair|Evolutionary Guidance': {
      unavailable: (state, ctx) =>
        ctx.pokemon.energyCards.length === 0
          ? 'This Pokémon has no Energy attached'
          : needsDeck(state, ctx.player),
      use: (state, ctx) =>
        beginSearch(
          state,
          deckSearch(ctx.player, 'Evolutionary Guidance', {
            filter: { supertype: 'Pokemon', evolution: true },
            max: 1,
            destination: 'hand',
            reveal: true,
          }),
        ),
    },

    // ---- the rest ----
    // "Flip a coin. If heads, put an Energy attached to your opponent's Active Pokémon into their hand."
    'Dustox|Boisterous Wind': {
      unavailable: (state, ctx) => {
        const active = state.players[other(ctx.player)].active;
        if (!active || active.energyCards.length === 0) {
          return "Your opponent's Active Pokémon has no Energy";
        }
        return handReturnBlocked(state, active)
          ? "Your opponent's Pokémon can't be put into their hand"
          : null;
      },
      use: (state, ctx) => {
        if (flipCoinLogged(state) !== 'heads') return;
        const opponent = other(ctx.player);
        const active = state.players[opponent].active;
        startChoice(state, {
          player: ctx.player,
          source: 'Boisterous Wind',
          prompt:
            "Choose an Energy attached to your opponent's Active Pokémon to put into their hand.",
          options: energyOptions(state, opponent, (_, pokemon) => pokemon === active),
          min: 1,
          max: 1,
          handler: 'energyToHand',
        });
      },
    },
    // "if this Pokémon has any [G] Energy attached, ... Heal 30 damage from 1 of your Pokémon."
    'Shuckle|Fermented Juice': {
      unavailable: (state, ctx) => {
        if (!hasEnergyType(state, ctx.pokemon, 'Grass'))
          return 'This Pokémon has no [G] Energy attached';
        return damagedOptions(state, ctx.player).length > 0
          ? null
          : 'None of your Pokémon are damaged';
      },
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Fermented Juice',
          prompt: 'Choose 1 of your Pokémon to heal 30 damage from.',
          options: damagedOptions(state, ctx.player),
          min: 1,
          max: 1,
          handler: 'healChosen',
          data: { amount: 30 },
        }),
    },
  },

  onPlayAbilities: {
    // "... when you play this Pokémon from your hand to evolve 1 of your Pokémon during your turn, you may attach up to 2
    // Basic [M] Energy cards from your discard pile to your [M] Pokémon in any way you like."
    'Archaludon ex|Assemble Alloy': attachOnPlay(
      'Assemble Alloy',
      {
        from: 'discard',
        filter: basic('Metal'),
        noun: 'Basic [M] Energy card',
        hold: perName(2),
        limit: 2,
        count: 'any',
        targets: { targetType: 'Metal' },
      },
      'evolve',
    ),
    // "... onto your Bench ..., you may attach up to 2 Basic [F] Energy cards from your hand to this Pokémon."
    'Bloodmoon Ursaluna|Battle-Hardened': attachOnPlay('Battle-Hardened', {
      from: 'hand',
      filter: basic('Fighting'),
      noun: 'Basic [F] Energy card',
      hold: perName(2),
      limit: 2,
      count: 'any',
      self: true,
    }),
    // "... when this Pokémon moves from the Active Spot to your Bench, ... attach up to 2 Basic [W] Energy cards from your
    // hand to this Pokémon."
    'Clawitzer|Fall Back to Reload': attachOnPlay(
      'Fall Back to Reload',
      {
        from: 'hand',
        filter: basic('Water'),
        noun: 'Basic [W] Energy card',
        hold: perName(2),
        limit: 2,
        count: 'any',
        self: true,
      },
      'toBench',
    ),
    // "... to evolve 1 of your Pokémon during your turn, you may attach up to 2 Spiky Energy cards from your discard pile
    // to this Pokémon."
    'Lycanroc|Spike-Clad': attachOnPlay(
      'Spike-Clad',
      {
        from: 'discard',
        filter: { supertype: 'Energy', name: 'Spiky Energy' },
        noun: 'Spiky Energy card',
        hold: perName(2),
        limit: 2,
        count: 'any',
        self: true,
      },
      'evolve',
    ),
    // "... to evolve 1 of your Pokémon, ... Look at the top 4 cards of your deck and attach any number of Basic Energy cards
    // you find there to your Pokémon in any way you like. Shuffle the other cards back into your deck."
    'Grumpig|Energized Steps': { trigger: 'evolve', ...lookAndAttach('Energized Steps', 4) },
    // "... to evolve 1 of your Pokémon during your turn, you may search your deck for up to 5 Basic [D] Energy cards and
    // attach them to your Marnie's Pokémon in any way you like. Then, shuffle your deck."
    "Marnie's Grimmsnarl ex|Punk Up": {
      trigger: 'evolve',
      unavailable: needsDeck,
      use: (state, player) =>
        beginSearch(
          state,
          deckSearch(player, 'Punk Up', {
            filter: basic('Darkness'),
            max: 5,
            destination: 'attach',
            attachPrefix: "Marnie's",
          }),
        ),
    },
    // "... onto your Bench during your turn, you may search your deck for a Pokémon Tool card and attach it to this Pokémon."
    "Farfetch'd|Impromptu Carrier": {
      unavailable: needsDeck,
      use: (state, player, slot) =>
        beginSearch(
          state,
          deckSearch(player, 'Impromptu Carrier', {
            filter: { supertype: 'Trainer', subtype: 'Tool' },
            max: 1,
            destination: 'attach',
            attachTo: slot,
            attachTool: true,
          }),
        ),
    },
    // "... when this Pokémon moves from your Bench to the Active Spot, you may search your deck for up to 3 Basic [G] Energy
    // cards and attach them to this Pokémon."
    'Yanmega ex|Buzzing Boost': {
      trigger: 'toActive',
      unavailable: needsDeck,
      use: (state, player, slot) =>
        beginSearch(
          state,
          deckSearch(player, 'Buzzing Boost', {
            filter: basic('Grass'),
            max: 3,
            destination: 'attach',
            attachTo: slot,
          }),
        ),
    },
    // "... when this Pokémon moves from the Active Spot to the Bench, you may search your deck for a Palafin ex and switch it
    // with this Pokémon. ... put this card into your deck. Then, shuffle your deck."
    'Palafin|Zero to Hero': {
      trigger: 'toBench',
      unavailable: needsDeck,
      use: (state, player, slot) =>
        beginSearch(
          state,
          deckSearch(player, 'Zero to Hero', {
            filter: { supertype: 'Pokemon', name: 'Palafin ex' },
            max: 1,
            destination: 'swap',
            attachTo: slot,
            hook: 'zeroToHero',
          }),
        ),
    },
  },

  searchHooks: {
    // The Palafin ex found takes the place of the Palafin: its attached cards, damage counters, Special Conditions, turns in
    // play and effects stay (they belong to the Pokémon in play, not to the card).
    zeroToHero: (state, player, taken, search) => {
      const side = state.players[player];
      const pokemon =
        search.attachTo === undefined ? null : pokemonAt(state, player, search.attachTo);
      if (!pokemon || !taken[0]) return;
      const old = pokemon.card;
      pokemon.card = CARD_DB[taken[0]];
      side.deck = shuffle([...side.deck, old.id], state);
      log(
        state,
        `${player} switched ${old.name} with ${pokemon.card.name} and shuffled their deck.`,
      );
    },
  },

  choices: {
    // Sinister Surge: the first Basic [D] Energy in the deck goes on the Pokémon, which gets 2 damage counters; the deck is
    // shuffled whether or not one was found.
    sinisterSurge: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        const side = state.players[choice.player];
        const target = side.bench[pick.slot];
        if (!target) return;
        const index = side.deck.findIndex((id) => isBasicEnergyOfType(id, 'Darkness'));
        if (index >= 0) {
          const [id] = side.deck.splice(index, 1);
          target.energyCards.push(id);
          log(
            state,
            `${choice.player} attached ${CARD_DB[id].name} from their deck to ${target.card.name}.`,
          );
          placeDamageCounters(
            state,
            choice.player,
            choice.player,
            pick.slot,
            target,
            2,
            null,
            'Sinister Surge',
          );
        }
        side.deck = shuffle(side.deck, state);
        log(state, `${choice.player} shuffled their deck.`);
      },
    },
  } satisfies Record<string, ChoiceHandler>,
};

const sinisterTargets = (state: GameState, player: PlayerId) =>
  pokemonOptions(
    state,
    player,
    (pokemon, slot) => slot !== 'active' && pokemon.card.type === 'Darkness',
  );

const damagedOptions = (state: GameState, player: PlayerId) =>
  pokemonOptions(state, player, (pokemon) => pokemon.damageCounters > 0);
