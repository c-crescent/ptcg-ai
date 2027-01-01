import { CARD_DB } from '../../cards/data';
import { discardOptions, handOptions, optionPokemon, pokemonOptions } from '../choice';
import { deckSearch, startChoice, swapWithActive } from '../effects';
import { drawUpTo, healDamage, inPlay, isBasicEnergyOfType, log } from '../helpers';
import { beginSearch } from '../search';
import type { StadiumEffectImplementation } from '../abilities';
import type { CardFilter, GameState, PendingSearch, PlayerId, PokemonInPlay } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch D: the Stadiums a player can use ("Once during each player's turn, that player may ..."), either player,
 * once during their own turn. The Stadiums that simply change the rules (Full Metal Lab, Lively Stadium, ...) are
 * read in passives.ts, tools.ts, status.ts and helpers.ts.
 */

const side = (state: GameState, player: PlayerId) => state.players[player];

/** "Search your deck for ...": one search the player may leave empty-handed. */
const deckHas = (state: GameState, player: PlayerId): string | null =>
  side(state, player).deck.length > 0 ? null : 'Your deck is empty';

const isBasicLightning = (id: string) => isBasicEnergyOfType(id, 'Lightning');
const isEnergyCard = (id: string) => CARD_DB[id]?.supertype === 'Energy';

/**
 * Basic Pokémon in play that Grand Tree may evolve: not on the first turn, not one put into play this turn. Whether the
 * deck has a Stage 1 for it isn't looked at: the deck is private.
 */
function grandTreeTargets(state: GameState, player: PlayerId): PokemonInPlay[] {
  if (state.turnNumber <= 2) return [];
  return inPlay(state, player).filter(
    (pokemon) =>
      (pokemon.card.subtypes ?? []).includes('Basic') &&
      pokemon.evolvedFrom.length === 0 &&
      pokemon.turnPlayed < state.turnNumber,
  );
}

const stage = (subtype: string, from: string[]): CardFilter => ({
  supertype: 'Pokemon',
  subtype,
  anyOf: from.map((name) => ({ evolvesFrom: name })),
});

const stadiums: Record<string, StadiumEffectImplementation> = {
  // "Heal 10 damage from each of their Pokémon", with 6 Pokémon in play.
  'Champions Festival': {
    unavailable: (state, player) => {
      const mine = inPlay(state, player);
      if (mine.length !== 6) return 'You need exactly 6 Pokémon in play';
      return mine.some((pokemon) => pokemon.damageCounters > 0)
        ? null
        : 'None of your Pokémon are damaged';
    },
    use: (state, player) => {
      for (const pokemon of inPlay(state, player)) healDamage(state, pokemon, 10);
      log(
        state,
        `${player} used Champions Festival and healed 10 damage from each of their Pokémon.`,
      );
    },
  },

  // "Discard 2 cards from their hand in order to draw a card."
  'Prism Tower': {
    unavailable: (state, player) =>
      side(state, player).hand.length >= 2 ? null : 'You need 2 cards in your hand',
    use: (state, player) =>
      startChoice(state, {
        player,
        source: 'Prism Tower',
        prompt: 'Choose 2 cards from your hand to discard. Then draw a card.',
        options: handOptions(state, player),
        min: 2,
        max: 2,
        handler: 'prismTower',
      }),
  },

  // "Discard an Energy card from their hand in order to draw cards until they have as many cards in their hand as
  // they have [P] Pokémon in play."
  'Mystery Garden': {
    unavailable: (state, player) =>
      side(state, player).hand.some(isEnergyCard) ? null : 'You have no Energy card in your hand',
    use: (state, player) =>
      startChoice(state, {
        player,
        source: 'Mystery Garden',
        prompt: 'Choose an Energy card from your hand to discard.',
        options: handOptions(state, player, isEnergyCard),
        min: 1,
        max: 1,
        handler: 'mysteryGarden',
      }),
  },

  // "Up to 2 Basic [L] Energy cards from their discard pile into their hand."
  Levincia: {
    unavailable: (state, player) =>
      discardOptions(state, player, isBasicLightning).length > 0
        ? null
        : 'No Basic [L] Energy in your discard pile',
    use: (state, player) =>
      startChoice(state, {
        player,
        source: 'Levincia',
        prompt:
          'Choose up to 2 Basic [L] Energy cards from your discard pile to put into your hand.',
        options: discardOptions(state, player, isBasicLightning),
        min: 1,
        max: 2,
        handler: 'recoverToHand',
      }),
  },

  // "If they played a Supporter card that has "Team Rocket" in its name from their hand this turn, they may draw 2."
  "Team Rocket's Factory": {
    unavailable: (state, player) =>
      !state.turnFlags.supporterName?.includes('Team Rocket')
        ? 'Play a Team Rocket Supporter from your hand this turn first'
        : deckHas(state, player),
    use: (state, player) => {
      drawUpTo(state, player, 2);
      log(state, `${player} used Team Rocket's Factory and drew 2 cards.`);
    },
  },

  // "Search their deck for a Marnie's Pokémon, reveal it, and put it into their hand."
  'Spikemuth Gym': {
    unavailable: deckHas,
    use: (state, player) =>
      beginSearch(
        state,
        deckSearch(player, 'Spikemuth Gym', {
          filter: { supertype: 'Pokemon', nameIncludes: "Marnie's " },
          max: 1,
          destination: 'hand',
          reveal: true,
        }),
      ),
  },

  // "Search their deck for up to 2 Item cards that have "Antique" in their name and put them onto their Bench."
  'Fossil Quarry': {
    unavailable: (state, player) => {
      const mine = side(state, player);
      if (mine.bench.length >= mine.benchLimit) return 'Your Bench is full';
      return deckHas(state, player);
    },
    use: (state, player) =>
      beginSearch(
        state,
        deckSearch(player, 'Fossil Quarry', {
          filter: { supertype: 'Trainer', subtype: 'Item', nameIncludes: 'Antique' },
          max: 2,
          destination: 'bench',
        }),
      ),
  },

  // "Search their deck for a Basic Pokémon and put it onto their Bench. ... If a player searches their deck in this
  // way, their turn ends."
  'Lumiose City': {
    unavailable: (state, player) => {
      const mine = side(state, player);
      if (mine.bench.length >= mine.benchLimit) return 'Your Bench is full';
      return deckHas(state, player);
    },
    use: (state, player) =>
      beginSearch(
        state,
        deckSearch(player, 'Lumiose City', {
          filter: { supertype: 'Pokemon', subtype: 'Basic' },
          max: 1,
          destination: 'bench',
          then: { kind: 'endTurn', player },
        }),
      ),
  },

  // "Switch their Active [W] Pokémon with 1 of their Benched [W] Pokémon."
  'Surfing Beach': {
    unavailable: (state, player) => {
      if (side(state, player).active?.card.type !== 'Water')
        return 'Your Active Pokémon is not a [W] Pokémon';
      return side(state, player).bench.some((pokemon) => pokemon.card.type === 'Water')
        ? null
        : 'You have no Benched [W] Pokémon';
    },
    use: (state, player) =>
      startChoice(state, {
        player,
        source: 'Surfing Beach',
        prompt: 'Choose a Benched [W] Pokémon to switch with your Active Pokémon.',
        options: pokemonOptions(
          state,
          player,
          (pokemon, slot) => slot !== 'active' && pokemon.card.type === 'Water',
        ),
        min: 1,
        max: 1,
        handler: 'surfingBeach',
      }),
  },

  // "Search their deck for a Stage 1 Pokémon that evolves from 1 of their Basic Pokémon and put it onto that Pokémon
  // to evolve it. If that Pokémon was evolved in this way, ... a Stage 2 Pokémon that evolves from that Pokémon."
  'Grand Tree': {
    unavailable: (state, player) =>
      grandTreeTargets(state, player).length > 0
        ? deckHas(state, player)
        : state.turnNumber <= 2
          ? "Players can't evolve a Pokémon during their first turn"
          : 'You have no Basic Pokémon in play that can evolve this turn',
    use: (state, player) =>
      startChoice(state, {
        player,
        source: 'Grand Tree',
        prompt: 'Choose a Basic Pokémon to evolve with a Stage 1 from your deck.',
        options: pokemonOptions(state, player, (pokemon) =>
          grandTreeTargets(state, player).includes(pokemon),
        ),
        min: 1,
        max: 1,
        handler: 'grandTree',
      }),
  },
};

export const effects: EffectModule = {
  stadiums,
  choices: {
    prismTower: {
      resolve: (state, choice, picks) => {
        const mine = side(state, choice.player);
        const ids = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.cardId] : []));
        for (const id of ids) mine.hand.splice(mine.hand.indexOf(id), 1);
        mine.discard.push(...ids);
        drawUpTo(state, choice.player, 1);
        log(state, `${choice.player} discarded 2 cards and drew a card (Prism Tower).`);
      },
    },

    mysteryGarden: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'hand') return;
        const mine = side(state, choice.player);
        mine.hand.splice(mine.hand.indexOf(pick.cardId), 1);
        mine.discard.push(pick.cardId);
        const psychic = inPlay(state, choice.player).filter(
          (pokemon) => pokemon.card.type === 'Psychic',
        ).length;
        const draw = Math.max(0, psychic - mine.hand.length);
        drawUpTo(state, choice.player, draw);
        log(state, `${choice.player} discarded an Energy and drew ${draw} cards (Mystery Garden).`);
      },
    },

    surfingBeach: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind === 'pokemon' && pick.slot !== 'active') {
          swapWithActive(state, choice.player, pick.slot);
        }
      },
    },

    grandTree: {
      resolve: (state, choice, [pick]) => {
        const pokemon = optionPokemon(state, pick);
        if (!pokemon || pick.kind !== 'pokemon') return;
        const basic = pokemon.card.name;
        const stage1Names = [
          ...new Set(
            Object.values(CARD_DB)
              .filter(
                (card) => card.evolvesFrom === basic && (card.subtypes ?? []).includes('Stage 1'),
              )
              .map((card) => card.name),
          ),
        ];
        const stage2: PendingSearch = {
          ...deckSearch(choice.player, 'Grand Tree', {
            filter: stage('Stage 2', stage1Names),
            max: 1,
            destination: 'evolve',
          }),
          attachTo: pick.slot,
        };
        beginSearch(state, {
          ...deckSearch(choice.player, 'Grand Tree', {
            filter: stage('Stage 1', [basic]),
            max: 1,
            destination: 'evolve',
            then: { kind: 'search', search: stage2 },
          }),
          attachTo: pick.slot,
        });
      },
    },
  },
};
