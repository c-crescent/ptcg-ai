import { CARD_DB } from '../../cards/data';
import { discardOptions, handOptions, optionPokemon, pokemonOptions } from '../choice';
import { remainingHp } from '../damage';
import {
  type AttackContext,
  type TrainerEffect,
  CHOICE_HANDLERS,
  deckSearch,
  newActiveScore,
  onDefenderNextTurn,
  startChoice,
} from '../effects';
import {
  drawUpTo,
  isAncient,
  isBasicEnergy,
  isBasicEnergyOfType,
  log,
  noteHandToDeck,
  other,
  removeFromPlay,
} from '../helpers';
import { knockedOutByAttackLastTurn } from '../lasting';
import { abilityShield } from '../passives';
import { shuffle } from '../rng';
import { beginSearch } from '../search';
import type {
  CardFilter,
  ChoiceOption,
  GameState,
  PendingChoice,
  PlayerId,
  PokemonInPlay,
} from '../types';
import { bonusIf, morePerEach, taken } from './damageScaling';
import { devolveEach } from './devolve';
import { newPokemon } from './discardPile';
import { attachAnyWay, searchInTurn, toBench } from './drawSearch';
import { searchAbility } from './drawSearchAbilities';
import { discardForDamage } from './handAttacks';
import { copyDefenderAttack, discardTheStadium } from './otherAttacks';
import type { EffectModule } from './registry';
import { trainer } from './searches';
import { shuffleBack } from './sviTrainers';
import { scoopUp } from './switching';
import { hits } from './targets';

/**
 * The cards of the ASC format's ten decks that no other deck here has (regulation mark G). Their passive parts are rules:
 * Bravery Charm and the Technical Machines' discarding (`tools.ts`, `actions.ts`), Luminous Energy (`passives.ts`) and Jet
 * Energy (`effects.ts`).
 */

const BASIC_ENERGY: CardFilter = { supertype: 'Energy', subtype: 'Basic' };
const BASIC_POKEMON: CardFilter = { supertype: 'Pokemon', subtype: 'Basic' };

const needsDeck = (state: GameState, player: PlayerId): string | null =>
  state.players[player].deck.length > 0 ? null : 'Your deck is empty';
const needsBench = (state: GameState, player: PlayerId): string | null =>
  state.players[player].bench.length < state.players[player].benchLimit
    ? null
    : 'Your Bench is full';
const benched = (state: GameState, player: PlayerId): ChoiceOption[] =>
  pokemonOptions(state, player, (_, slot) => slot !== 'active');
const isPokemonOrBasicEnergy = (id: string): boolean =>
  CARD_DB[id]?.supertype === 'Pokemon' || isBasicEnergy(id);
const isEvolution = (pokemon: PokemonInPlay): boolean => !!pokemon.card.evolvesFrom;
const namesOf = (ids: string[]): string => ids.map((id) => CARD_DB[id].name).join(', ');

/** Move the picked hand cards to the discard pile. */
function discardPicked(state: GameState, choice: PendingChoice, picks: ChoiceOption[]): void {
  const side = state.players[choice.player];
  const indices = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
  const dropped = indices.map((index) => side.hand[index]);
  side.hand = side.hand.filter((_, index) => !indices.includes(index));
  side.discard.push(...dropped);
  log(state, `${choice.player} discarded ${namesOf(dropped)} from their hand.`);
}

/** "You can use this card only if you discard N other cards from your hand", then what `handler` does. */
const payFromHand = (
  count: number,
  handler: string,
  unavailable: TrainerEffect['unavailable'],
): TrainerEffect => ({
  unavailable: (state, player) =>
    state.players[player].hand.length > count
      ? (unavailable?.(state, player) ?? null)
      : `Needs ${count} other card${count === 1 ? '' : 's'} in your hand to discard`,
  play: (state, player, source) =>
    startChoice(state, {
      player,
      source,
      prompt: `Discard ${count === 1 ? 'another card' : `${count} other cards`} from your hand.`,
      options: handOptions(state, player),
      min: count,
      max: count,
      handler,
    }),
});

/** Professor Sada's Vitality: a Basic Energy for each of the Pokémon picked, one question each, then 3 cards. */
function sadaStep(
  state: GameState,
  player: PlayerId,
  source: string,
  ids: string[],
  attached: number,
  then: PendingChoice['then'],
): void {
  const [id, ...rest] = ids;
  const target = [state.players[player].active, ...state.players[player].bench].find(
    (pokemon) => pokemon && String(pokemon.instanceId) === id,
  );
  const options = discardOptions(state, player, isBasicEnergy);
  if (!target || options.length === 0) {
    if (attached === 0) return;
    drawUpTo(state, player, 3);
    log(state, `${player} drew 3 cards (${source}).`);
    return;
  }
  startChoice(state, {
    player,
    source,
    prompt: `Choose a Basic Energy card from your discard pile to attach to ${target.card.name}.`,
    options,
    min: 1,
    max: 1,
    handler: 'sadaEnergy',
    data: { left: [id, ...rest].join(','), attached },
    then,
  });
}

/** Gholdengo ex: what Knocks Out; else what Knocks Out in two attacks; else every Energy but two. */
function coinPicks(
  ctx: AttackContext,
  options: ChoiceOption[],
  damageWith: (count: number) => number,
): number[] {
  const left = remainingHp(ctx.defender, ctx.state);
  const factor = ctx.defender.card.weakness === 'Metal' ? 2 : 1;
  const counts = Array.from({ length: options.length + 1 }, (_, count) => count);
  const count =
    counts.find((n) => damageWith(n) * factor >= left) ??
    counts.find((n) => damageWith(n) * factor * 2 >= left) ??
    Math.max(1, options.length - 2);
  // (Metal Energy last: it pays for the attack, and the deck has few.)
  const metal = (index: number) => {
    const option = options[index];
    return option.kind === 'hand' && isBasicEnergyOfType(option.cardId, 'Metal') ? 1 : 0;
  };
  return options
    .map((_, index) => index)
    .sort((a, b) => metal(a) - metal(b) || a - b)
    .slice(0, Math.min(count, options.length));
}
export const effects: EffectModule = {
  attacks: {
    'Mew ex|Genome Hacking': { after: copyDefenderAttack() },
    'Pidgey|Call for Family': { after: toBench(BASIC_POKEMON, 2) },
    // "You may discard a Stadium in play."
    'Pidgeot ex|Blustery Wind': {
      addon: {
        prompt: 'Discard the Stadium in play?',
        available: ({ state }) => state.stadium !== null,
        pay: () => undefined,
      },
      after: (ctx) => {
        if (ctx.addon === true) discardTheStadium(ctx);
      },
    },
    // "30 more damage for each Prize card your opponent has taken."
    'Charizard ex|Burning Darkness': {
      damage: morePerEach(30, ({ state, opponent }) => taken(state.players[opponent].prizes)),
    },
    'Charmander|Blazing Destruction': { after: discardTheStadium },
    // "Attach up to 2 Basic [R] Energy cards from your discard pile to 1 of your Pokémon."
    'Chi-Yu|Flare Bringer': {
      after: ({ state, player, attack }) => {
        const fire = discardOptions(state, player, (id) => isBasicEnergyOfType(id, 'Fire'));
        if (fire.length === 0) return;
        startChoice(state, {
          player,
          source: attack.name,
          prompt: 'Choose 1 of your Pokémon to attach up to 2 Basic [R] Energy to.',
          options: pokemonOptions(state, player),
          min: 1,
          max: 1,
          handler: 'flareBringer',
        });
      },
    },
    'Chi-Yu|Megafire of Envy': {
      damage: bonusIf(90, ({ state, player }) => knockedOutByAttackLastTurn(state, player, '')),
    },
    'Iron Hands ex|Amp You Very Much': {
      after: ({ defender }) => {
        if (defender.fatalDamage) defender.extraPrizes = (defender.extraPrizes ?? 0) + 1;
      },
    },
    // "If the Defending Pokémon is an Evolution Pokémon, it can't attack during your opponent's next turn."
    'Iron Bundle|Refrigerated Stream': {
      after: (ctx) => {
        if (isEvolution(ctx.defender)) onDefenderNextTurn(ctx, { kind: 'cantAttack' });
      },
    },
    'Scream Tail|Roaring Scream': hits((_, attacker) => 20 * attacker.damageCounters, 1, 'any'),
    'Gholdengo ex|Make It Rain': discardForDamage(
      isBasicEnergy,
      Infinity,
      50,
      false,
      'Basic Energy cards',
      coinPicks,
    ),

    // ---- Technical Machines (the Tool's name keys its attack) ----
    'Technical Machine: Devolution|Devolution': { after: devolveEach('hand') },
    'Technical Machine: Turbo Energize|Turbo Energize': {
      after: attachAnyWay(BASIC_ENERGY, 2, { bench: true }),
    },
    // "Choose up to 2 of your Benched Pokémon. For each, search your deck for a card that evolves from that Pokémon ..."
    // (Allowed on a player's first turn and on a Pokémon put into play this turn: docs/rules/rulings.md.)
    'Technical Machine: Evolution|Evolution': {
      after: ({ state, player, attack }) => {
        const options = benched(state, player);
        if (options.length === 0 || state.players[player].deck.length === 0) return;
        startChoice(state, {
          player,
          source: attack.name,
          prompt: 'Choose up to 2 of your Benched Pokémon to evolve with cards from your deck.',
          options,
          min: 1,
          max: Math.min(2, options.length),
          handler: 'machineEvolution',
        });
      },
    },
  },

  trainers: {
    // "Each player shuffles their hand and puts it on the bottom of their deck. If either player put any cards on the
    // bottom of their deck in this way, each player draws a card for each of their remaining Prize cards."
    Iono: {
      unavailable: (state, player) =>
        state.players[player].hand.length > 1 || state.players[other(player)].hand.length > 0
          ? null
          : 'Neither player has a card to put on the bottom of their deck',
      play: (state, player) => {
        let moved = 0;
        for (const id of [player, other(player)]) {
          const side = state.players[id];
          moved += side.hand.length;
          side.deck.push(...shuffle(side.hand, state));
          side.hand = [];
          noteHandToDeck(state, id);
        }
        log(state, 'Each player shuffled their hand and put it on the bottom of their deck.');
        if (moved === 0) return;
        for (const id of [player, other(player)]) {
          const count = state.players[id].prizes.length;
          drawUpTo(state, id, count);
          log(state, `${id} drew ${count} card${count === 1 ? '' : 's'}.`);
        }
      },
    },

    // "You can use this card only if you have more Prize cards remaining than your opponent."
    'Counter Catcher': {
      unavailable: (state, player) =>
        state.players[player].prizes.length <= state.players[other(player)].prizes.length
          ? 'Only if you have more Prize cards remaining than your opponent'
          : state.players[other(player)].bench.length > 0
            ? null
            : 'Your opponent has no Benched Pokémon',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt:
            "Choose one of your opponent's Benched Pokémon to switch with their Active Pokémon.",
          options: benched(state, other(player)),
          min: 1,
          max: 1,
          handler: 'bossOrders',
        }),
    },

    "Professor Turo's Scenario": {
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt:
            'Choose 1 of your Pokémon to put into your hand. All cards attached to it are discarded.',
          options: pokemonOptions(state, player),
          min: 1,
          max: 1,
          handler: 'turo',
        }),
    },

    // "Choose up to 2 of your Ancient Pokémon and attach a Basic Energy card from your discard pile to each of them. If you
    // attached any Energy in this way, draw 3 cards."
    "Professor Sada's Vitality": {
      unavailable: (state, player) =>
        pokemonOptions(state, player, (pokemon) => isAncient(pokemon.card)).length === 0
          ? 'You have no Ancient Pokémon in play'
          : discardOptions(state, player, isBasicEnergy).length > 0
            ? null
            : 'No Basic Energy in your discard pile',
      play: (state, player, source) => {
        const options = pokemonOptions(state, player, (pokemon) => isAncient(pokemon.card));
        startChoice(state, {
          player,
          source,
          prompt: 'Choose up to 2 of your Ancient Pokémon to attach a Basic Energy to.',
          options,
          min: 1,
          max: Math.min(2, options.length, discardOptions(state, player, isBasicEnergy).length),
          handler: 'sadaTargets',
        });
      },
    },

    'Earthen Vessel': payFromHand(1, 'vesselDiscard', needsDeck),
    // "(You can't choose a card you discarded with the effect of this card.)"
    'Superior Energy Retrieval': payFromHand(2, 'superiorDiscard', (state, player) =>
      discardOptions(state, player, isBasicEnergy).length > 0
        ? null
        : 'No Basic Energy in your discard pile',
    ),
    'Super Rod': shuffleBack(isPokemonOrBasicEnergy, 3, 'Pokémon and Basic Energy cards'),
  },

  stadiums: {
    // "Search their deck for a Basic Pokémon that doesn't have a Rule Box and put it onto their Bench."
    Artazon: {
      unavailable: (state, player) => needsBench(state, player) ?? needsDeck(state, player),
      use: (state, player) =>
        beginSearch(
          state,
          deckSearch(player, 'Artazon', {
            filter: { ...BASIC_POKEMON, noRuleBox: true },
            max: 1,
            destination: 'bench',
          }),
        ),
    },
    // "Search their deck for a Pokémon Tool card, reveal it, and put it into their hand."
    'Town Store': {
      unavailable: needsDeck,
      use: (state, player) =>
        beginSearch(
          state,
          deckSearch(player, 'Town Store', {
            filter: trainer('Tool'),
            max: 1,
            destination: 'hand',
            reveal: true,
          }),
        ),
    },
  },

  abilities: {
    // "Once during your first turn, if this Pokémon is in the Active Spot, you may search your deck and choose a Basic
    // Pokémon you find there, except any Ditto. If you do, discard this Pokémon and all attached cards, and put the chosen
    // Pokémon in its place."
    'Ditto|Transformative Start': {
      unavailable: (state, ctx) =>
        state.turnNumber > 2
          ? 'Only during your first turn'
          : ctx.target !== 'active'
            ? 'Only while this Pokémon is in the Active Spot'
            : needsDeck(state, ctx.player),
      use: (state, ctx) =>
        beginSearch(
          state,
          deckSearch(ctx.player, 'Transformative Start', {
            filter: { ...BASIC_POKEMON, notName: 'Ditto' },
            max: 1,
            destination: 'swap',
            hook: 'transformativeStart',
          }),
        ),
    },

    'Mew ex|Restart': {
      unavailable: (state, ctx) =>
        state.players[ctx.player].hand.length >= 3
          ? 'You already have 3 cards in your hand'
          : needsDeck(state, ctx.player),
      use: (state, ctx) => {
        const count = 3 - state.players[ctx.player].hand.length;
        drawUpTo(state, ctx.player, count);
        log(state, `${ctx.player} used Restart and drew ${count} card${count === 1 ? '' : 's'}.`);
      },
    },

    'Pidgeot ex|Quick Search': searchAbility('Quick Search', {}),

    // "Draw a card. If this Pokémon is in the Active Spot, draw 1 more card."
    'Gholdengo ex|Coin Bonus': {
      unavailable: (state, ctx) => needsDeck(state, ctx.player),
      use: (state, ctx) => {
        const count = ctx.target === 'active' ? 2 : 1;
        drawUpTo(state, ctx.player, count);
        log(
          state,
          `${ctx.player} used Coin Bonus and drew ${count} card${count === 1 ? '' : 's'}.`,
        );
      },
    },

    // "If this Pokémon is on your Bench, you may switch out your opponent's Active Pokémon to the Bench. (Your opponent
    // chooses the new Active Pokémon.) If you do, discard this Pokémon and all attached cards."
    'Iron Bundle|Hyper Blower': {
      unavailable: (state, ctx) => {
        if (ctx.target === 'active') return 'Only while this Pokémon is on your Bench';
        const { active, bench } = state.players[other(ctx.player)];
        if (!active || bench.length === 0) return 'Your opponent has no Benched Pokémon';
        const shield = abilityShield(state, active);
        return shield ? `Prevented by ${shield}` : null;
      },
      use: (state, ctx) => {
        const opponent = other(ctx.player);
        removeFromPlay(state, ctx.player, ctx.pokemon, 'discard');
        startChoice(state, {
          player: opponent,
          source: 'Hyper Blower',
          prompt: 'Hyper Blower switches out your Active Pokémon. Choose your new Active Pokémon.',
          options: benched(state, opponent),
          min: 1,
          max: 1,
          handler: 'bounceBack',
        });
      },
    },
  },

  onPlayAbilities: {
    // "Search your deck for up to 3 Basic [R] Energy cards and attach them to your Pokémon in any way you like."
    'Charizard ex|Infernal Reign': {
      trigger: 'evolve',
      unavailable: needsDeck,
      use: (state, player) =>
        beginSearch(
          state,
          deckSearch(player, 'Infernal Reign', {
            filter: { ...BASIC_ENERGY, type: 'Fire' },
            max: 3,
            destination: 'attach',
          }),
        ),
    },
  },

  searchHooks: {
    transformativeStart: (state, player, [cardId]) => {
      const side = state.players[player];
      const ditto = side.active;
      if (!ditto || !cardId) return;
      side.discard.push(ditto.card.id, ...ditto.evolvedFrom, ...ditto.energyCards, ...ditto.tools);
      side.active = newPokemon(CARD_DB[cardId], state);
      log(
        state,
        `${player} discarded ${ditto.card.name} and put ${CARD_DB[cardId].name} in its place.`,
      );
    },
  },

  choices: {
    turo: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind === 'pokemon') scoopUp(state, choice.player, pick.slot, 'discard');
      },
      // The one that gives the most Prizes for the damage on it; undamaged ones only as the last resort.
      bot: (state, choice) => {
        const alone = state.players[choice.player].bench.length === 0;
        const scores = choice.options.map((option) => {
          const pokemon = optionPokemon(state, option);
          if (!pokemon || (alone && option.kind === 'pokemon' && option.slot === 'active'))
            return -Infinity;
          return (
            (pokemon.card.prizeValue ?? 1) * pokemon.damageCounters * 1000 -
            newActiveScore(state, pokemon)
          );
        });
        return [Math.max(0, scores.indexOf(Math.max(...scores)))];
      },
    },

    sadaTargets: {
      resolve: (state, choice, picks) =>
        sadaStep(
          state,
          choice.player,
          choice.source,
          picks.flatMap((pick) => String(optionPokemon(state, pick)?.instanceId ?? '')),
          0,
          choice.then,
        ),
      // An attacker with the ex first, the Active one before the others.
      bot: (state, choice) =>
        choice.options
          .map((option, index) => ({
            index,
            value: optionPokemon(state, option)?.card.prizeValue ?? 1,
          }))
          .sort((a, b) => b.value - a.value)
          .slice(0, choice.max)
          .map((entry) => entry.index),
    },

    sadaEnergy: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'discard') return;
        const side = state.players[choice.player];
        const [id, ...rest] = String(choice.data?.left ?? '').split(',');
        const target = [side.active, ...side.bench].find(
          (pokemon) => pokemon && String(pokemon.instanceId) === id,
        );
        if (!target) return;
        const [energy] = side.discard.splice(pick.index, 1);
        target.energyCards.push(energy);
        log(state, `${choice.player} attached ${CARD_DB[energy].name} to ${target.card.name}.`);
        sadaStep(
          state,
          choice.player,
          choice.source,
          rest,
          Number(choice.data?.attached ?? 0) + 1,
          choice.then,
        );
      },
      // A type the Pokémon's attacks ask for and it doesn't have yet.
      bot: (state, choice) => {
        const id = String(choice.data?.left ?? '').split(',')[0];
        const side = state.players[choice.player];
        const target = [side.active, ...side.bench].find(
          (pokemon) => pokemon && String(pokemon.instanceId) === id,
        );
        const held = (target?.energyCards ?? []).map((energy) => CARD_DB[energy].provides);
        const wanted = (target?.card.attacks ?? []).flatMap((attack) =>
          attack.cost.filter((type) => type !== 'Colorless' && !held.includes(type)),
        );
        const at = choice.options.findIndex(
          (option) =>
            option.kind === 'discard' &&
            wanted.some((type) => CARD_DB[option.cardId].provides === type),
        );
        return [Math.max(at, 0)];
      },
    },

    vesselDiscard: {
      resolve: (state, choice, picks) => {
        discardPicked(state, choice, picks);
        beginSearch(
          state,
          deckSearch(choice.player, choice.source, {
            filter: BASIC_ENERGY,
            max: 2,
            destination: 'hand',
            reveal: true,
            then: choice.then,
          }),
        );
      },
      bot: (state, choice) => CHOICE_HANDLERS.ultraBallDiscard.bot!(state, choice),
    },

    superiorDiscard: {
      resolve: (state, choice, picks) => {
        const before = state.players[choice.player].discard.length;
        discardPicked(state, choice, picks);
        const options = discardOptions(state, choice.player, isBasicEnergy).filter(
          (option) => option.kind === 'discard' && option.index < before,
        );
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: 'Choose up to 4 Basic Energy cards from your discard pile to put into your hand.',
          options,
          min: 1,
          max: Math.min(4, options.length),
          handler: 'recoverToHand',
          then: choice.then,
        });
      },
      bot: (state, choice) => CHOICE_HANDLERS.ultraBallDiscard.bot!(state, choice),
    },

    flareBringer: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'pokemon') return;
        const options = discardOptions(state, choice.player, (id) =>
          isBasicEnergyOfType(id, 'Fire'),
        );
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: 'Choose up to 2 Basic [R] Energy cards from your discard pile.',
          options,
          min: 1,
          max: Math.min(2, options.length),
          handler: 'attachPicked',
          data: { slot: pick.slot === 'active' ? 'a' : String(pick.slot) },
          then: choice.then,
        });
      },
      // A Benched Pokémon with a big Fire attack; the line that becomes Charizard ex first.
      bot: (state, choice) => {
        const scores = choice.options.map((option) => {
          const pokemon = optionPokemon(state, option);
          const fire = pokemon?.card.type === 'Fire' || pokemon?.card.name === 'Charizard ex';
          return (
            (fire ? 1000 : 0) + (pokemon?.card.hp ?? 0) - 200 * (pokemon?.energyCards.length ?? 0)
          );
        });
        return [scores.indexOf(Math.max(...scores))];
      },
    },

    machineEvolution: {
      resolve: (state, choice, picks) =>
        searchInTurn(
          state,
          choice.player,
          choice.source,
          picks.flatMap((pick) => {
            const pokemon = optionPokemon(state, pick);
            return pokemon && pick.kind === 'pokemon'
              ? [
                  {
                    filter: { supertype: 'Pokemon' as const, evolvesFrom: pokemon.card.name },
                    max: 1,
                    destination: 'evolve' as const,
                    attachTo: pick.slot,
                  },
                ]
              : [];
          }),
          choice.then,
        ),
      // Pokémon the deck holds an Evolution for (the bot may look at its own deck), those with the biggest ones first.
      bot: (state, choice) => {
        const left = [...state.players[choice.player].deck];
        const ranked = choice.options
          .map((option, index) => {
            const name = optionPokemon(state, option)?.card.name;
            const next = left.filter((id) => name && CARD_DB[id].evolvesFrom === name);
            return { index, value: Math.max(-1, ...next.map((id) => CARD_DB[id].hp ?? 0)) };
          })
          .sort((a, b) => b.value - a.value);
        const useful = ranked.filter((entry) => entry.value >= 0);
        return (useful.length > 0 ? useful : ranked.slice(0, 1))
          .slice(0, choice.max)
          .map((entry) => entry.index);
      },
    },
  },
};
