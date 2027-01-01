import { CARD_DB } from '../../cards/data';
import { discardOptions } from '../choice';
import { matchesFilter } from '../search';
import { type AttackContext, startChoice } from '../effects';
import { isAncient, log } from '../helpers';
import { shuffle } from '../rng';
import { onPutOnBench } from '../passives';
import type {
  CardDef,
  CardFilter,
  ChoiceOption,
  GameState,
  PendingChoice,
  PlayerId,
  PokemonInPlay,
} from '../types';
import type { EffectModule } from './registry';

/**
 * Batch J: attacks that count or use the cards in a discard pile ("20 more damage for each Energy card in your
 * discard pile", "Put up to 3 Duskull from your discard pile onto your Bench", "Attach up to 2 Basic Energy cards from
 * your discard pile").
 */

const discardOf = (state: GameState, player: PlayerId): CardDef[] =>
  state.players[player].discard.map((id) => CARD_DB[id]).filter((card): card is CardDef => !!card);
const isEnergyCard = (card: CardDef): boolean => card.supertype === 'Energy';
const basicEnergyOfType = (type: string) => (card: CardDef) =>
  isEnergyCard(card) && (card.subtypes ?? []).includes('Basic') && card.provides === type;
const hasAttack = (name: string) => (card: CardDef) =>
  card.supertype === 'Pokemon' && (card.attacks ?? []).some((attack) => attack.name === name);
const hasAbility = (name: string) => (card: CardDef) =>
  card.supertype === 'Pokemon' && (card.abilities ?? []).some((ability) => ability.name === name);

const countOwn = (test: (card: CardDef) => boolean) => (ctx: AttackContext) =>
  discardOf(ctx.state, ctx.player).filter(test).length;

/** "This attack does `per` more damage for each <card> in your discard pile." (printed `N+`) */
export const morePerCard =
  (per: number, test: (card: CardDef) => boolean) => (ctx: AttackContext) =>
    ctx.attack.damage + per * countOwn(test)(ctx);

/** "This attack does `per` damage for each <card> in your discard pile." (printed `N×`) */
export const perCard = (per: number, test: (card: CardDef) => boolean) => (ctx: AttackContext) =>
  per * countOwn(test)(ctx);

/** A Pokémon in play for a card put there by an effect (it was played this turn). */
export function newPokemon(card: CardDef, state: GameState): PokemonInPlay {
  const pokemon: PokemonInPlay = {
    instanceId: `mon-${state.instanceCounter}`,
    card,
    damageCounters: 0,
    energyCards: [],
    evolvedFrom: [],
    status: [],
    turnPlayed: state.turnNumber,
    tools: [],
    effects: [],
  };
  state.instanceCounter += 1;
  return pokemon;
}

/** Take the cards of the picked discard options out of the discard pile (highest index first). */
function takeFromDiscard(state: GameState, player: PlayerId, picks: ChoiceOption[]): string[] {
  const side = state.players[player];
  const indices = [
    ...new Set(picks.flatMap((pick) => (pick.kind === 'discard' ? [pick.index] : []))),
  ].sort((a, b) => b - a);
  const cards = indices.map((index) => side.discard.splice(index, 1)[0]);
  return cards.reverse();
}

const firstN = (_state: GameState, choice: PendingChoice): number[] =>
  choice.options.map((_, index) => index).slice(0, choice.max);

/** "Put up to `max` <cards> from your discard pile onto your Bench." */
const benchFromDiscard =
  (filter: CardFilter, max: number, label: string) =>
  ({ state, player, attack }: AttackContext): void => {
    const side = state.players[player];
    const room = side.benchLimit - side.bench.length;
    const options = discardOptions(state, player, (id) => matchesFilter(CARD_DB[id], filter));
    if (room <= 0 || options.length === 0) return;
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose up to ${Math.min(max, room)} ${label} from your discard pile to put onto your Bench.`,
      options,
      min: 0,
      max: Math.min(max, room),
      handler: 'discardToBench',
    });
  };

/** "Attach up to `max` Basic Energy cards from your discard pile": to the attacker, or to Pokémon the player picks. */
export const attachFromDiscard =
  (
    max: number,
    options: {
      type?: string;
      to: 'self' | 'any';
      targetType?: CardFilter['type'];
      limit?: (ctx: AttackContext) => number;
    },
  ) =>
  (ctx: AttackContext): void => {
    const { state, player, attack } = ctx;
    const filter: CardFilter = {
      supertype: 'Energy',
      subtype: 'Basic',
      ...(options.type ? { type: options.type as CardFilter['type'] } : {}),
    };
    const choices = discardOptions(state, player, (id) => matchesFilter(CARD_DB[id], filter));
    const side = state.players[player];
    const targets =
      options.targetType === undefined
        ? [side.active, ...side.bench]
        : [side.active, ...side.bench].filter(
            (pokemon) => pokemon?.card.type === options.targetType,
          );
    const cap = Math.min(max, options.limit ? options.limit(ctx) : max);
    if (choices.length === 0 || targets.length === 0 || cap <= 0) return;
    startChoice(state, {
      player,
      source: attack.name,
      prompt: `Choose up to ${cap} Basic Energy cards from your discard pile to attach.`,
      options: choices,
      min: 0,
      max: cap,
      handler: 'discardAttach',
      data: { to: options.to, ...(options.targetType ? { targetType: options.targetType } : {}) },
    });
  };

export const effects: EffectModule = {
  attacks: {
    // ---- counting the discard pile ----
    'Ceruledge ex|Abyssal Flames': { damage: morePerCard(20, isEnergyCard) },
    'Lunala|Midnight Ray': { damage: morePerCard(20, isEnergyCard) },
    // "This attack does 30 damage for each [N] Pokémon in your discard pile."
    'Mega Garchomp Z ex|Dragon Avenger': {
      damage: perCard(30, (card) => card.supertype === 'Pokemon' && card.type === 'Dragon'),
    },
    'Dartrix|United Wings': { damage: perCard(20, hasAttack('United Wings')) },
    // "If you have 4 or more Pokémon that have the Hide 'n' Sneak Ability in your discard pile, 140 more damage."
    'Dhelmise|Vengeful Anchor': {
      damage: (ctx) =>
        ctx.attack.damage + (countOwn(hasAbility("Hide 'n' Sneak"))(ctx) >= 4 ? 140 : 0),
    },
    'Roaring Moon|Vengeance Fletching': {
      damage: morePerCard(10, (card) => isAncient(card) || card.name.startsWith('Ancient ')),
    },
    "Team Rocket's Porygon-Z|R Command": {
      damage: perCard(
        20,
        (card) => (card.subtypes ?? []).includes('Supporter') && card.name.includes('Team Rocket'),
      ),
    },
    "Team Rocket's Porygon2|R Command": {
      damage: perCard(
        20,
        (card) => (card.subtypes ?? []).includes('Supporter') && card.name.includes('Team Rocket'),
      ),
    },
    'Tirtouga|Ancient Seaweed': {
      damage: ({ state, opponent }) =>
        30 *
        discardOf(state, opponent).filter((card) => (card.subtypes ?? []).includes('Item')).length,
    },
    // "20 damage for each Basic [W] Energy card in your discard pile. Then, shuffle those cards into your deck."
    'Kyogre|Riptide': {
      damage: perCard(20, basicEnergyOfType('Water')),
      after: ({ state, player }) => {
        const side = state.players[player];
        const water = side.discard.filter((id) => basicEnergyOfType('Water')(CARD_DB[id]));
        if (water.length === 0) return;
        side.discard = side.discard.filter((id) => !water.includes(id));
        side.deck = shuffle([...side.deck, ...water], state);
        log(
          state,
          `${player} shuffled ${water.length} Basic [W] Energy cards from their discard pile into their deck.`,
        );
      },
    },

    // ---- Pokémon from the discard pile onto the Bench ----
    'Duskull|Come and Get You': {
      after: benchFromDiscard({ supertype: 'Pokemon', name: 'Duskull' }, 3, 'Duskull'),
    },
    "Kingdra ex|King's Order": {
      after: benchFromDiscard({ supertype: 'Pokemon', type: 'Water' }, 3, '[W] Pokémon'),
    },
    'Salamence ex|Booming Call': {
      after: benchFromDiscard({ supertype: 'Pokemon', type: 'Dragon' }, 3, '[N] Pokémon'),
    },

    // ---- Energy from the discard pile onto Pokémon ----
    'Morpeko|Pick and Stick': { after: attachFromDiscard(2, { to: 'any' }) },
    'Regice ex|Regi Charge': { after: attachFromDiscard(2, { type: 'Water', to: 'self' }) },
    'Regirock ex|Regi Charge': { after: attachFromDiscard(2, { type: 'Fighting', to: 'self' }) },
    // "Choose Basic [L] Energy cards from your discard pile up to the amount of Energy attached to all of your
    // opponent's Pokémon and attach them to your [L] Pokémon in any way you like."
    'Dedenne|Tail Generator': {
      after: attachFromDiscard(99, {
        type: 'Lightning',
        to: 'any',
        targetType: 'Lightning',
        limit: ({ state, opponent }) => {
          const side = state.players[opponent];
          return [side.active, ...side.bench].reduce(
            (sum, pokemon) => sum + (pokemon?.energyCards.length ?? 0),
            0,
          );
        },
      }),
    },
  },
  choices: {
    discardToBench: {
      resolve: (state, choice, picks) => {
        const side = state.players[choice.player];
        const room = side.benchLimit - side.bench.length;
        const cards = takeFromDiscard(state, choice.player, picks).slice(0, Math.max(0, room));
        const benched = cards.map((id) => newPokemon(CARD_DB[id], state));
        side.bench.push(...benched);
        if (cards.length > 0) {
          log(
            state,
            `${choice.player} put ${cards.map((id) => CARD_DB[id].name).join(', ')} onto their Bench.`,
          );
        }
        for (const pokemon of benched) onPutOnBench(state, choice.player, pokemon); // Risky Ruins
      },
      bot: firstN,
    },

    discardAttach: {
      resolve: (state, choice, picks) => {
        const side = state.players[choice.player];
        const cards = takeFromDiscard(state, choice.player, picks);
        if (cards.length === 0) return;
        if (choice.data?.to === 'self') {
          const target = side.active;
          if (!target) {
            side.discard.push(...cards);
            return;
          }
          target.energyCards.push(...cards);
          log(
            state,
            `${choice.player} attached ${cards.map((id) => CARD_DB[id].name).join(', ')} to ${target.card.name}.`,
          );
          return;
        }
        // In any way the player likes: held, and attached one by one.
        state.pendingAttach = {
          player: choice.player,
          source: choice.source,
          cards,
          filter: {},
          count: 'any',
          leftover: 'discard',
          used: [],
          ...(typeof choice.data?.targetType === 'string'
            ? { targetType: choice.data.targetType as CardFilter['type'] }
            : {}),
        };
      },
      bot: firstN,
    },
  },
};
