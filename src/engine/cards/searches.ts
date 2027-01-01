import { handOptions } from '../choice';
import { CHOICE_HANDLERS, deckSearch, startChoice, type TrainerEffect } from '../effects';
import { discardHand, flipCoinLogged, log } from '../helpers';
import { beginSearch } from '../search';
import type { CardFilter, EnergyType, GameState, PendingSearch, PlayerId } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch A1: Item and Supporter cards that search the whole deck ("Search your deck for ..."). Each is one
 * `deckSearch`; the cards that add a cost or a coin flip first do that, then search.
 */

const needsDeck = (state: GameState, player: PlayerId): string | null =>
  state.players[player].deck.length > 0 ? null : 'Your deck is empty';

const POKEMON: CardFilter = { supertype: 'Pokemon' };
const BASIC_POKEMON: CardFilter = { supertype: 'Pokemon', subtype: 'Basic' };
const ANY_ENERGY: CardFilter = { supertype: 'Energy' };
const basicEnergy = (type?: EnergyType): CardFilter => ({
  supertype: 'Energy',
  subtype: 'Basic',
  ...(type ? { type } : {}),
});
export const trainer = (subtype: string): CardFilter => ({ supertype: 'Trainer', subtype });

type Options = Parameters<typeof deckSearch>[2];

/** A Trainer that searches the deck once, revealing what it takes (unless `reveal: false`). */
export const search = (
  options: Options & { reveal?: boolean },
  extra: Partial<TrainerEffect> = {},
): TrainerEffect => ({
  unavailable: needsDeck,
  play: (state, player, source) =>
    beginSearch(state, deckSearch(player, source, { reveal: true, ...options })),
  ...extra,
});

/** "Flip a coin. If heads, search ...": tails does nothing. `filter` may depend on the flip. */
const coinSearch = (heads: Options, tails?: Options): TrainerEffect => ({
  unavailable: needsDeck,
  play: (state, player, source) => {
    const result = flipCoinLogged(state);
    const options = result === 'heads' ? heads : tails;
    if (!options) return;
    beginSearch(state, deckSearch(player, source, { reveal: true, ...options }));
  },
});

export const oneEach = (...filters: CardFilter[]): Options => ({
  filter: { anyOf: filters },
  max: filters.length,
  destination: 'hand',
  distinct: 'oneEach',
});

/** "Your turn ends" after the card's search is answered. */
const thenEndTurn = (player: PlayerId): PendingSearch['then'] => ({ kind: 'endTurn', player });

/** The second player's first turn is turn number 2. */
const goingSecondFirstTurn = (state: GameState): string | null =>
  state.turnNumber === 2
    ? null
    : 'You can use this card only if you go second, during your first turn';

const hold = (state: GameState, player: PlayerId): string | null => {
  const hand = state.players[player].hand;
  return hand.length === 1
    ? null
    : 'You can use this card only when it is the last card in your hand';
};

export const effects: EffectModule = {
  trainers: {
    // --- Items -------------------------------------------------------------------------------
    'Energy Search': search({ filter: basicEnergy(), max: 1, destination: 'hand' }),
    'Energy Search Pro': search({
      filter: basicEnergy(),
      max: 10,
      destination: 'hand',
      distinct: 'type',
    }),
    'Master Ball': search({ filter: POKEMON, max: 1, destination: 'hand' }),
    // "A Mega Evolution Pokemon ex": the Mega tag is on every Mega Evolution Pokemon ex.
    'Mega Signal': search({ filter: { ...POKEMON, tag: 'Mega' }, max: 1, destination: 'hand' }),
    'Tera Orb': search({ filter: { ...POKEMON, tag: 'Tera' }, max: 1, destination: 'hand' }),
    'Hyper Aroma': search({
      filter: { ...POKEMON, subtype: 'Stage 1' },
      max: 3,
      destination: 'hand',
    }),
    'Treasure Tracker': search({ filter: trainer('Tool'), max: 5, destination: 'hand' }),
    'TM Machine': search({
      filter: { ...trainer('Tool'), nameIncludes: 'Technical Machine' },
      max: 3,
      destination: 'hand',
    }),
    'Boxed Order': {
      unavailable: needsDeck,
      // "Your turn ends": the search is answered first.
      play: (state, player, source) =>
        beginSearch(
          state,
          deckSearch(player, source, {
            filter: trainer('Item'),
            max: 2,
            destination: 'hand',
            reveal: true,
            then: thenEndTurn(player),
          }),
        ),
    },
    'Call Bell': search(
      { filter: trainer('Supporter'), max: 1, destination: 'hand' },
      {
        unavailable: (state, player) => goingSecondFirstTurn(state) ?? needsDeck(state, player),
      },
    ),
    'Poké Ball': coinSearch({ filter: POKEMON, max: 1, destination: 'hand' }),
    "Team Rocket's Great Ball": coinSearch(
      {
        filter: { ...POKEMON, nameIncludes: "Team Rocket's", evolution: true },
        max: 1,
        destination: 'hand',
      },
      {
        filter: { ...BASIC_POKEMON, nameIncludes: "Team Rocket's" },
        max: 1,
        destination: 'hand',
      },
    ),
    // "Search your deck for up to 5 cards and discard them": the cards go to the discard pile.
    'Brilliant Blender': search({ filter: {}, max: 5, destination: 'discard', reveal: false }),
    "Hop's Bag": search(
      {
        filter: { ...BASIC_POKEMON, nameIncludes: "Hop's" },
        max: 2,
        destination: 'bench',
        reveal: false,
      },
      {
        unavailable: (state, player) => {
          const side = state.players[player];
          return side.bench.length >= side.benchLimit
            ? 'Your Bench is full'
            : needsDeck(state, player);
        },
      },
    ),

    // --- Supporters --------------------------------------------------------------------------
    Aarune: search({
      filter: { anyOf: [trainer('Supporter'), trainer('Stadium')] },
      max: 3,
      destination: 'hand',
    }),
    "Colress's Tenacity": search(oneEach(trainer('Stadium'), ANY_ENERGY)),
    Firebreather: search({ filter: basicEnergy('Fire'), max: 7, destination: 'hand' }),
    "Team Rocket's Proton": search(
      {
        filter: { ...BASIC_POKEMON, nameIncludes: "Team Rocket's" },
        max: 3,
        destination: 'hand',
      },
      { firstTurnSupporter: true },
    ),
    Cassiopeia: search(
      { filter: {}, max: 2, destination: 'hand', reveal: false },
      { unavailable: (state, player) => hold(state, player) ?? needsDeck(state, player) },
    ),
    Canari: {
      unavailable: (state, player) =>
        state.players[player].hand.length < 2
          ? 'You need another card in your hand to discard'
          : needsDeck(state, player),
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Discard another card from your hand.',
          options: handOptions(state, player),
          min: 1,
          max: 1,
          handler: 'canariDiscard',
        }),
    },
    "Larry's Skill": {
      unavailable: needsDeck,
      play: (state, player, source) => {
        const owner = state.players[player];
        log(state, `${player} discarded their hand (${owner.hand.length} cards).`);
        discardHand(state, player);
        beginSearch(
          state,
          deckSearch(player, source, {
            ...oneEach(POKEMON, trainer('Supporter'), basicEnergy()),
            reveal: true,
          }),
        );
      },
    },
  },

  choices: {
    // Canari: the discard is the cost; then up to 4 [L] Pokemon.
    canariDiscard: {
      resolve: (state, choice, picks) => {
        const owner = state.players[choice.player];
        const indices = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
        owner.discard.push(...indices.map((index) => owner.hand[index]));
        owner.hand = owner.hand.filter((_, index) => !indices.includes(index));
        log(state, `${choice.player} discarded a card from their hand.`);
        beginSearch(
          state,
          deckSearch(choice.player, choice.source, {
            filter: { ...POKEMON, type: 'Lightning' },
            max: 4,
            destination: 'hand',
            reveal: true,
            then: choice.then,
          }),
        );
      },
      bot: (state, choice) => CHOICE_HANDLERS.ultraBallDiscard.bot!(state, choice),
    },
  },
};
