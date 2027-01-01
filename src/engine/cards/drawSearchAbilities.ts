import { CARD_DB } from '../../cards/data';
import { handOptions } from '../choice';
import { type AbilityImplementation } from '../abilities';
import { type ChoiceHandler, deckSearch, handValue, startChoice } from '../effects';
import type { CardFilter, EnergyType, GameState, PlayerId } from '../types';
import {
  drawUpTo,
  isBasicEnergyOfType,
  log,
  noteHandToDeck,
  other,
  shuffleHandIntoDeck,
} from '../helpers';
import { isTera, abilityWorking } from '../passives';
import { shuffle } from '../rng';
import { discardOptions } from '../choice';
import { beginSearch, matchesFilter } from '../search';
import type { EffectModule } from './registry';

/**
 * Batch S: Abilities that search, draw or look at the deck. Activated ones are `abilities` (once during your turn, on
 * the Pokémon), "when you play this Pokémon" ones are `onPlayAbilities`; Final Chain (Pecharunt) is a Knock Out trigger
 * in `actions.ts`.
 */

const needsDeck = (state: GameState, player: PlayerId): string | null =>
  state.players[player].deck.length > 0 ? null : 'Your deck is empty';

const ACTIVE_ONLY = 'Only while this Pokémon is in the Active Spot';

/** An Ability that searches the deck for cards ("reveal it" when `reveal`), with an optional extra condition. */
export const searchAbility = (
  source: string,
  filter: CardFilter,
  options: {
    max?: number;
    reveal?: boolean;
    destination?: 'hand' | 'discard' | 'top' | 'bench';
    activeOnly?: boolean;
    condition?: (state: GameState, player: PlayerId) => string | null;
  } = {},
): AbilityImplementation => ({
  unavailable: (state, ctx) =>
    (options.activeOnly && ctx.target !== 'active' ? ACTIVE_ONLY : null) ??
    options.condition?.(state, ctx.player) ??
    needsDeck(state, ctx.player),
  use: (state, ctx) =>
    beginSearch(
      state,
      deckSearch(ctx.player, source, {
        filter,
        max: options.max ?? 1,
        destination: options.destination ?? 'hand',
        reveal: options.reveal,
        ...(options.destination === 'top' ? { rest: 'shuffle' as const } : {}),
      }),
    ),
});

/** "Draw a card." for the player, or both players. */
const drawAbility = (
  source: string,
  count: number,
  { both = false, activeOnly = false } = {},
): AbilityImplementation => ({
  unavailable: (state, ctx) =>
    activeOnly && ctx.target !== 'active' ? ACTIVE_ONLY : needsDeck(state, ctx.player),
  use: (state, ctx) => {
    drawUpTo(state, ctx.player, count);
    if (both) drawUpTo(state, other(ctx.player), count);
    log(
      state,
      `${ctx.player} used ${source}${both ? ': each player drew' : ' and drew'} ${count} card.`,
    );
  },
});

/** "Draw cards until you have N cards in your hand", after paying `pay` (null when it can't be paid). */
const drawUntil = (
  source: string,
  count: number,
  pay?: {
    reason: string;
    can: (
      state: GameState,
      ctx: Parameters<NonNullable<AbilityImplementation['unavailable']>>[1],
    ) => boolean;
    take: (state: GameState, ctx: Parameters<AbilityImplementation['use']>[1]) => void;
  },
  condition?: (state: GameState, player: PlayerId) => string | null,
): AbilityImplementation => ({
  unavailable: (state, ctx) => {
    const own = state.players[ctx.player];
    if (condition) {
      const why = condition(state, ctx.player);
      if (why) return why;
    }
    if (pay && !pay.can(state, ctx)) return pay.reason;
    return own.deck.length > 0 ? null : 'Your deck is empty';
  },
  use: (state, ctx) => {
    pay?.take(state, ctx);
    const own = state.players[ctx.player];
    const drawn = Math.max(0, count - own.hand.length);
    drawUpTo(state, ctx.player, drawn);
    log(state, `${ctx.player} used ${source} and drew ${drawn} card(s).`);
  },
});

/** Discard a Basic Energy of this type from the hand as the cost. */
const discardFromHand = (type: EnergyType) => ({
  reason: `Needs a Basic ${type} Energy in your hand`,
  can: (state: GameState, ctx: { player: PlayerId }) =>
    state.players[ctx.player].hand.some((id) => isBasicEnergyOfType(id, type)),
  take: (state: GameState, ctx: { player: PlayerId }) => {
    const hand = state.players[ctx.player].hand;
    const [id] = hand.splice(
      hand.findIndex((card) => isBasicEnergyOfType(card, type)),
      1,
    );
    state.players[ctx.player].discard.push(id);
  },
});

const pokemonNamed = (text: string): CardFilter => ({ supertype: 'Pokemon', nameIncludes: text });

export const effects: EffectModule = {
  abilities: {
    // ---- draw ----
    'Toucannon|Aerial Draw': drawAbility('Aerial Draw', 1),
    'Chandelure|Alluring Light': drawAbility('Alluring Light', 1, { both: true }),
    'Frosmoth|Alluring Wings': drawAbility('Alluring Wings', 1, { both: true, activeOnly: true }),

    // "Draw cards until you have 8 cards in your hand", only after Janine's Secret Art.
    'Crobat|Shadowy Envoy': drawUntil('Shadowy Envoy', 8, undefined, (state) =>
      state.turnFlags.supporterName === "Janine's Secret Art"
        ? null
        : "You haven't played Janine's Secret Art this turn",
    ),
    'Delphox|Flaring Magic': drawUntil('Flaring Magic', 7, discardFromHand('Fire')),
    // "You must discard a Basic [L] Energy from this Pokémon in order to use this Ability."
    "Iono's Kilowattrel|Flashing Draw": drawUntil('Flashing Draw', 6, {
      reason: 'This Pokémon has no Basic Lightning Energy',
      can: (_state, ctx) =>
        ctx.pokemon.energyCards.some((id) => isBasicEnergyOfType(id, 'Lightning')),
      take: (state, ctx) => {
        const [id] = ctx.pokemon.energyCards.splice(
          ctx.pokemon.energyCards.findIndex((card) => isBasicEnergyOfType(card, 'Lightning')),
          1,
        );
        state.players[ctx.player].discard.push(id);
      },
    }),

    // "You must discard 2 cards from your hand in order to use this Ability. ... draw a card."
    "Team Rocket's Porygon-Z|Reconstitute": {
      unavailable: (state, ctx) =>
        state.players[ctx.player].hand.length < 2
          ? 'Needs 2 cards in your hand'
          : needsDeck(state, ctx.player),
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Reconstitute',
          prompt: 'Choose 2 cards from your hand to discard. Then draw a card.',
          options: handOptions(state, ctx.player),
          min: 2,
          max: 2,
          handler: 'discardHandThenDraw',
        }),
    },

    // "Draw a card. If you do, you may put a card from your hand on the bottom of your deck."
    'Jellicent|Deep Sea Draw': {
      unavailable: (state, ctx) => needsDeck(state, ctx.player),
      use: (state, ctx) => {
        drawUpTo(state, ctx.player, 1);
        log(state, `${ctx.player} used Deep Sea Draw and drew a card.`);
        startChoice(state, {
          player: ctx.player,
          source: 'Deep Sea Draw',
          prompt: 'You may put a card from your hand on the bottom of your deck.',
          options: handOptions(state, ctx.player),
          min: 0,
          max: 1,
          handler: 'handToBottom',
        });
      },
    },

    // "Look at the top card of your deck. You may discard that card."
    'Morpeko|Snack Seek': {
      unavailable: (state, ctx) => needsDeck(state, ctx.player),
      use: (state, ctx) => {
        const top = state.players[ctx.player].deck[0];
        startChoice(state, {
          player: ctx.player,
          source: 'Snack Seek',
          prompt: `The top card of your deck is ${CARD_DB[top]?.name ?? 'a card'}. Discard it?`,
          options: [
            { kind: 'mode', label: 'Discard it' },
            { kind: 'mode', label: 'Keep it on top' },
          ],
          min: 1,
          max: 1,
          handler: 'snackSeek',
        });
      },
    },

    // "You may have your opponent shuffle their hand into their deck and draw 3 cards."
    'Gothitelle|Distorted Future': {
      unavailable: (_state, ctx) => (ctx.target === 'active' ? null : ACTIVE_ONLY),
      use: (state, ctx) => {
        const opponent = other(ctx.player);
        shuffleHandIntoDeck(state, opponent);
        drawUpTo(state, opponent, 3);
        log(state, `${opponent} shuffled their hand into their deck and drew 3 cards.`);
      },
    },

    // "Your opponent shuffles their hand and puts it on the bottom of their deck. If they put any cards on the bottom
    // of their deck in this way, they draw 4 cards."
    'Vivillon|Grand Wing': {
      use: (state, ctx) => {
        const opponent = state.players[other(ctx.player)];
        const hand = opponent.hand;
        if (hand.length === 0) return;
        // Shuffled first, so the order of the bottom cards isn't the order of the hand (bottom-of-deck looks exist).
        opponent.deck.push(...shuffle(hand, state));
        opponent.hand = [];
        noteHandToDeck(state, other(ctx.player));
        drawUpTo(state, other(ctx.player), 4);
        log(
          state,
          `${other(ctx.player)} put their hand on the bottom of their deck and drew 4 cards.`,
        );
      },
    },

    // ---- search ----
    'Aromatisse|Scent Collection': searchAbility(
      'Scent Collection',
      { supertype: 'Energy', subtype: 'Basic', type: 'Psychic' },
      { max: 2, reveal: true },
    ),
    "Cynthia's Gabite|Champion's Call": searchAbility(
      "Champion's Call",
      pokemonNamed("Cynthia's"),
      {
        reveal: true,
      },
    ),
    "Erika's Tangela|Gathering of Blossoms": searchAbility(
      'Gathering of Blossoms',
      pokemonNamed("Erika's"),
      { reveal: true },
    ),
    'Mamoswine ex|Mammoth Hauler': searchAbility(
      'Mammoth Hauler',
      { supertype: 'Pokemon' },
      { reveal: true },
    ),
    'Sawsbuck|Changing Seasons': searchAbility(
      'Changing Seasons',
      { supertype: 'Trainer', subtype: 'Stadium' },
      { reveal: true },
    ),
    // "Search your deck for a card. Shuffle your deck, then put that card on top of it."
    'Crobat|Nighttime Maneuvers': searchAbility(
      'Nighttime Maneuvers',
      {},
      {
        destination: 'top',
        activeOnly: true,
      },
    ),
    'Silvally|Call a Buddy': searchAbility(
      'Call a Buddy',
      { supertype: 'Trainer', subtype: 'Supporter' },
      {
        reveal: true,
        condition: (state, player) =>
          state.players[player].hand.length === 0 ? null : 'You have cards in your hand',
      },
    ),
    // "if your Active Pokémon has the Festival Lead Ability, you may search your deck for a card".
    'Thwackey|Boom Boom Groove': searchAbility(
      'Boom Boom Groove',
      {},
      {
        // (A Festival Lead that is switched off doesn't count: owner decision, 2026-12-23.)
        condition: (state, player) => {
          const { active } = state.players[player];
          return active && abilityWorking(state, active, 'Festival Lead')
            ? null
            : 'Your Active Pokémon needs the Festival Lead Ability';
        },
      },
    ),

    // "put a Basic Pokémon with 70 HP or less from your discard pile onto your Bench" (Active Spot only).
    'Alomomola|Gentle Fin': {
      unavailable: (state, ctx) => {
        if (ctx.target !== 'active') return ACTIVE_ONLY;
        const side = state.players[ctx.player];
        if (side.bench.length >= side.benchLimit) return 'Your Bench is full';
        return discardOptions(state, ctx.player, (id) => matchesFilter(CARD_DB[id], GENTLE_FIN))
          .length > 0
          ? null
          : 'No Basic Pokémon with 70 HP or less in your discard pile';
      },
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Gentle Fin',
          prompt:
            'Choose a Basic Pokémon with 70 HP or less from your discard pile to put onto your Bench.',
          options: discardOptions(state, ctx.player, (id) =>
            matchesFilter(CARD_DB[id], GENTLE_FIN),
          ),
          min: 1,
          max: 1,
          handler: 'discardToBench',
        }),
    },
  },

  onPlayAbilities: {
    // "put up to 2 Arven's Sandwich cards from your discard pile into your hand"
    "Arven's Greedent|Greedy Order": {
      trigger: 'evolve',
      unavailable: (state, player) =>
        discardOptions(state, player, (id) => CARD_DB[id]?.name === "Arven's Sandwich").length > 0
          ? null
          : "No Arven's Sandwich in your discard pile",
      use: (state, player) =>
        startChoice(state, {
          player,
          source: 'Greedy Order',
          prompt:
            "Choose up to 2 Arven's Sandwich cards from your discard pile to put into your hand.",
          options: discardOptions(state, player, (id) => CARD_DB[id]?.name === "Arven's Sandwich"),
          min: 0,
          max: 2,
          handler: 'recoverToHand',
        }),
    },

    // "search your deck for up to 3 Basic [F] Energy cards and discard them."
    'Drilbur|Dig Dig Dig': {
      unavailable: needsDeck,
      use: (state, player) =>
        beginSearch(
          state,
          deckSearch(player, 'Dig Dig Dig', {
            filter: { supertype: 'Energy', subtype: 'Basic', type: 'Fighting' },
            max: 3,
            destination: 'discard',
          }),
        ),
    },

    // "Search your deck for a Shedinja and put it onto your Bench."
    'Ninjask|Cast-Off Shell': {
      trigger: 'evolve',
      unavailable: (state, player) => {
        const side = state.players[player];
        return side.bench.length >= side.benchLimit
          ? 'Your Bench is full'
          : needsDeck(state, player);
      },
      use: (state, player) =>
        beginSearch(
          state,
          deckSearch(player, 'Cast-Off Shell', {
            filter: { supertype: 'Pokemon', name: 'Shedinja' },
            max: 1,
            destination: 'bench',
            benchAny: true,
          }),
        ),
    },

    // "if you have any Tera Pokémon in play, you may search your deck for up to 2 Trainer cards, reveal them ..."
    'Noctowl|Jewel Seeker': {
      trigger: 'evolve',
      unavailable: (state, player) => {
        const side = state.players[player];
        if (![side.active, ...side.bench].some((pokemon) => pokemon && isTera(pokemon.card))) {
          return 'You have no Tera Pokémon in play';
        }
        return needsDeck(state, player);
      },
      use: (state, player) =>
        beginSearch(
          state,
          deckSearch(player, 'Jewel Seeker', {
            filter: { supertype: 'Trainer' },
            max: 2,
            destination: 'hand',
            reveal: true,
          }),
        ),
    },
  },

  choices: {
    // Reconstitute: the 2 discarded, then 1 card drawn. The bot gives up its least useful cards.
    discardHandThenDraw: {
      resolve: (state, choice, picks) => {
        const side = state.players[choice.player];
        const indices = picks
          .flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []))
          .sort((a, b) => b - a);
        const cards = indices.map((index) => side.hand.splice(index, 1)[0]);
        side.discard.push(...cards);
        log(state, `${choice.player} discarded ${cards.map((id) => CARD_DB[id].name).join(', ')}.`);
        drawUpTo(state, choice.player, 1);
      },
      bot: (_state, choice) => cheapestHandCards(choice, choice.min),
    },

    // Deep Sea Draw: the card goes to the bottom of the deck. The bot keeps what it drew.
    handToBottom: {
      resolve: (state, choice, picks) => {
        const side = state.players[choice.player];
        const [pick] = picks;
        if (pick?.kind !== 'hand') return;
        const [id] = side.hand.splice(pick.index, 1);
        side.deck.push(id);
        log(state, `${choice.player} put a card from their hand on the bottom of their deck.`);
      },
      bot: () => [],
    },

    // Snack Seek: discard the top card, or keep it. The bot discards Energy, which it can pick up with an attachment later.
    snackSeek: {
      resolve: (state, choice, [pick]) => {
        const side = state.players[choice.player];
        if (pick?.kind !== 'mode' || pick.label !== 'Discard it' || side.deck.length === 0) return;
        const [id] = side.deck.splice(0, 1);
        side.discard.push(id);
        log(state, `${choice.player} discarded ${CARD_DB[id].name} from the top of their deck.`);
      },
      bot: (state, choice) => [
        CARD_DB[state.players[choice.player].deck[0]]?.supertype === 'Energy' ? 0 : 1,
      ],
    },
  } satisfies Record<string, ChoiceHandler>,
};

const GENTLE_FIN: CardFilter = { supertype: 'Pokemon', subtype: 'Basic', maxHp: 70 };

/** The `count` hand options the bot values least. */
function cheapestHandCards(
  choice: { options: { kind: string; cardId?: string }[] },
  count: number,
): number[] {
  return choice.options
    .map((option, index) => ({
      index,
      value: option.kind === 'hand' && option.cardId ? handValue(option.cardId) : 9,
    }))
    .sort((a, b) => a.value - b.value)
    .slice(0, count)
    .map(({ index }) => index);
}
