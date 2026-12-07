import { handOptions } from '../choice';
import { CARD_DB } from '../../cards/data';
import { handValue, startChoice, type TrainerEffect } from '../effects';
import {
  discardHand,
  drawUpTo,
  flipCoinLogged,
  hasRuleBox,
  inPlay,
  isAncient,
  log,
  noteHandToDeck,
  other,
  shuffleHandIntoDeck,
} from '../helpers';
import { shuffle } from '../rng';
import type { ChoiceOption, GameState, PendingChoice, PlayerId } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch B2: Trainers that draw, discard or shuffle hands ("Draw cards until you have 5", "Each player shuffles their
 * hand into their deck", ...). A card being played has already left the hand, so `hand.length` is the hand the
 * card's text talks about.
 */

const handOf = (state: GameState, player: PlayerId) => state.players[player].hand;
/** The cards in hand besides the one being played (it is still in the hand when its card is checked). */
const heldBesides = (state: GameState, player: PlayerId) => handOf(state, player).length - 1;
const deckOf = (state: GameState, player: PlayerId) => state.players[player].deck;
const isPokemon = (cardId: string) => CARD_DB[cardId]?.supertype === 'Pokemon';
const isRocket = (name: string) => name.startsWith("Team Rocket's ");
const plain = (cardId: string) => isPokemon(cardId) && !hasRuleBox(CARD_DB[cardId]);

/** Draw `count` and say so. */
function draw(state: GameState, player: PlayerId, count: number): void {
  const before = handOf(state, player).length;
  drawUpTo(state, player, count);
  log(state, `${player} drew ${handOf(state, player).length - before} cards.`);
}

/** "Draw cards until you have `target` cards in your hand." */
function drawUntil(state: GameState, player: PlayerId, target: number): void {
  draw(state, player, Math.max(0, target - handOf(state, player).length));
}

/** Move the cards at these hand positions to the discard pile. */
function discardFromHand(state: GameState, player: PlayerId, picks: ChoiceOption[]): string[] {
  const owner = state.players[player];
  const indices = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
  const cards = indices.map((index) => owner.hand[index]);
  owner.hand = owner.hand.filter((_, index) => !indices.includes(index));
  owner.discard.push(...cards);
  log(
    state,
    `${player} discarded ${cards.length} card${cards.length === 1 ? '' : 's'} from their hand.`,
  );
  return cards;
}

/** The cheapest cards in the hand to lose: Energy, then Trainers, then Pokémon. */
const cheapest = (_state: GameState, choice: PendingChoice): number[] =>
  choice.options
    .map((option, index) => ({
      index,
      value: option.kind === 'hand' ? handValue(option.cardId) : 9,
    }))
    .sort((a, b) => a.value - b.value)
    .slice(0, choice.min)
    .map((entry) => entry.index);

/** "Each player shuffles their hand into their deck." */
function shuffleBoth(state: GameState): void {
  for (const id of ['player', 'bot'] as const) shuffleHandIntoDeck(state, id);
  log(state, 'Each player shuffled their hand into their deck.');
}

/** Take 1 Prize card into the hand. */
function takePrize(state: GameState, player: PlayerId): void {
  const prize = state.players[player].prizes.pop();
  if (!prize) return;
  state.players[player].hand.push(prize);
  log(state, `${player} took a Prize card.`);
}

const needsDeck = (state: GameState, player: PlayerId): string | null =>
  deckOf(state, player).length > 0 ? null : 'Your deck is empty';

/** "Draw cards until you have `target`": playable only when it would draw something. */
const drawUntilEffect = (
  target: (state: GameState, player: PlayerId) => number,
): TrainerEffect => ({
  unavailable: (state, player) =>
    deckOf(state, player).length === 0
      ? 'Your deck is empty'
      : heldBesides(state, player) >= target(state, player)
        ? 'You already have enough cards in your hand'
        : null,
  play: (state, player) => drawUntil(state, player, target(state, player)),
});

/** The cost-discard Supporters: "You can use this card only if you discard another card from your hand." */
const discardOneThen = (
  mode: 'iris' | 'morty',
  none: (state: GameState, player: PlayerId) => string | null,
): TrainerEffect => ({
  unavailable: (state, player) =>
    heldBesides(state, player) === 0 ? 'You have no other card to discard' : none(state, player),
  play: (state, player, source) =>
    startChoice(state, {
      player,
      source,
      prompt: 'Choose a card from your hand to discard.',
      options: handOptions(state, player),
      min: 1,
      max: 1,
      handler: 'costDiscard',
      data: { mode },
    }),
});

/** Each player puts their shuffled hand on the bottom of their deck; true when either put any cards. */
function handsToBottom(state: GameState): boolean {
  let any = false;
  for (const id of ['player', 'bot'] as const) {
    const side = state.players[id];
    if (side.hand.length > 0) any = true;
    side.deck = [...side.deck, ...shuffle(side.hand, state)];
    side.hand = [];
    noteHandToDeck(state, id);
  }
  return any;
}

/** Hand Trimmer: the opponent discards down to 5 first, then the player does. */
function trimStep(state: GameState, owner: PlayerId, who: PlayerId, source: string): void {
  const excess = handOf(state, who).length - 5;
  if (excess > 0) {
    startChoice(state, {
      player: who,
      source,
      prompt: `Choose ${excess} card${excess === 1 ? '' : 's'} from your hand to discard (down to 5).`,
      options: handOptions(state, who),
      min: excess,
      max: excess,
      handler: 'trimDiscard',
      data: { owner, who },
    });
  } else if (who !== owner) {
    trimStep(state, owner, owner, source);
  }
}

export const effects: EffectModule = {
  trainers: {
    // "Draw a card for each of your Ancient Pokémon in play."
    'Awakening Drum': {
      unavailable: (state, player) =>
        deckOf(state, player).length === 0
          ? 'Your deck is empty'
          : inPlay(state, player).some((pokemon) => isAncient(pokemon.card))
            ? null
            : 'You have no Ancient Pokémon in play',
      play: (state, player) =>
        draw(state, player, inPlay(state, player).filter((p) => isAncient(p.card)).length),
    },

    'Hole-Digging Shovel': {
      unavailable: needsDeck,
      play: (state, player) => {
        const side = state.players[player];
        const cards = side.deck.splice(0, 2);
        side.discard.push(...cards);
        log(state, `${player} discarded the top ${cards.length} cards of their deck.`);
      },
    },

    // Only playable when the opponent has something to discard (owner decision on do-nothing cards).
    'Hand Trimmer': {
      unavailable: (state, player) =>
        handOf(state, other(player)).length > 5
          ? null
          : 'Your opponent has 5 or fewer cards in hand',
      play: (state, player, source) => trimStep(state, player, other(player), source),
    },

    'Meddling Memo': {
      unavailable: (state, player) =>
        handOf(state, other(player)).length > 0 ? null : 'Your opponent has no cards in hand',
      play: (state, player) => {
        const opponent = other(player);
        const side = state.players[opponent];
        const count = side.hand.length;
        side.deck = [...side.deck, ...shuffle(side.hand, state)];
        side.hand = [];
        noteHandToDeck(state, opponent);
        log(state, `${opponent} put ${count} cards from their hand on the bottom of their deck.`);
        draw(state, opponent, count);
      },
    },

    Carmine: {
      firstTurnSupporter: true,
      unavailable: needsDeck,
      play: (state, player) => {
        const side = state.players[player];
        log(state, `${player} discarded their hand (${side.hand.length} cards).`);
        discardHand(state, player);
        draw(state, player, 5);
      },
    },

    // "Discard up to 2 Pokémon that don't have a Rule Box ... draw 3 cards for each."
    Gwynn: {
      unavailable: (state, player) =>
        handOptions(state, player, plain).length > 0
          ? null
          : 'You have no Pokémon without a Rule Box in your hand',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: "Choose up to 2 Pokémon that don't have a Rule Box to discard.",
          options: handOptions(state, player, plain),
          min: 1,
          max: 2,
          handler: 'gwynnDiscard',
        }),
    },

    Harlequin: {
      unavailable: (state, player) =>
        (['player', 'bot'] as const).some(
          (id) =>
            (id === player ? heldBesides(state, id) : handOf(state, id).length) +
              deckOf(state, id).length >
            0,
        )
          ? null
          : 'There are no cards to shuffle or draw',
      play: (state, player) => {
        shuffleBoth(state);
        const heads = flipCoinLogged(state) === 'heads';
        draw(state, player, heads ? 5 : 3);
        draw(state, other(player), heads ? 3 : 5);
      },
    },

    "Iris's Fighting Spirit": discardOneThen('iris', (state, player) =>
      deckOf(state, player).length === 0
        ? 'Your deck is empty'
        : heldBesides(state, player) > 6
          ? 'You already have enough cards in your hand'
          : null,
    ),

    // "Put 2 cards from your hand on the bottom of your deck in any order. ... draw 4 cards."
    Kofu: {
      unavailable: (state, player) =>
        heldBesides(state, player) >= 2 ? null : 'You have fewer than 2 cards in your hand',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt:
            'Choose 2 cards to put on the bottom of your deck, in the order you pick them (the last goes lowest).',
          options: handOptions(state, player),
          min: 2,
          max: 2,
          handler: 'kofuBottom',
        }),
    },

    Lacey: {
      unavailable: (state, player) =>
        heldBesides(state, player) + deckOf(state, player).length > 0
          ? null
          : 'You have no cards to shuffle or draw',
      play: (state, player) => {
        shuffleHandIntoDeck(state, player);
        log(state, `${player} shuffled their hand into their deck.`);
        draw(state, player, state.players[other(player)].prizes.length <= 3 ? 8 : 4);
      },
    },

    // The opponent answers. (The bot says yes only when it isn't ahead on Prize cards.)
    "Lt. Surge's Bargain": {
      unavailable: () => null,
      play: (state, player, source) =>
        startChoice(state, {
          player: other(player),
          source,
          prompt: `May each player take a Prize card? If not, ${player} draws 4 cards.`,
          options: ['Yes', 'No'].map((label) => ({ kind: 'mode' as const, label })),
          min: 1,
          max: 1,
          handler: 'surgeAnswer',
          data: { owner: player },
        }),
    },

    Lucian: {
      unavailable: (state, player) =>
        heldBesides(state, player) + handOf(state, other(player)).length > 0
          ? null
          : 'Neither player has cards in hand',
      play: (state, player) => {
        if (!handsToBottom(state)) return;
        log(state, 'Each player put their hand on the bottom of their deck.');
        for (const id of [player, other(player)]) {
          const heads = flipCoinLogged(state) === 'heads';
          draw(state, id, heads ? 6 : 3);
        }
      },
    },

    "Morty's Conviction": discardOneThen('morty', (state, player) =>
      state.players[other(player)].bench.length === 0
        ? 'Your opponent has no Benched Pokémon'
        : deckOf(state, player).length === 0
          ? 'Your deck is empty'
          : null,
    ),

    // "Before drawing cards, you may discard any number of cards" (at least enough that something is drawn).
    Naveen: {
      unavailable: needsDeck,
      play: (state, player, source) => {
        const hand = handOf(state, player);
        if (hand.length === 0) {
          drawUntil(state, player, 5);
          return;
        }
        startChoice(state, {
          player,
          source,
          prompt: 'Choose any number of cards to discard, then draw until you have 5.',
          options: handOptions(state, player),
          min: Math.max(0, hand.length - 4),
          max: hand.length,
          handler: 'naveenDiscard',
        });
      },
    },

    "Team Rocket's Archer": {
      unavailable: (state, player) =>
        (state.knockedOutNames ?? []).some(
          (entry) =>
            entry.player === player && isRocket(entry.name) && entry.turn === state.turnNumber - 1,
        )
          ? null
          : "None of your Team Rocket's Pokémon were Knocked Out during your opponent's last turn",
      play: (state, player) => {
        shuffleBoth(state);
        draw(state, player, 5);
        draw(state, other(player), 3);
      },
    },

    // 8 when every Pokémon in play is a Team Rocket's Pokémon.
    "Team Rocket's Ariana": drawUntilEffect((state, player) =>
      inPlay(state, player).every((pokemon) => isRocket(pokemon.card.name)) ? 8 : 5,
    ),

    "Xerosic's Machinations": {
      unavailable: (state, player) =>
        handOf(state, other(player)).length > 3
          ? null
          : 'Your opponent has 3 or fewer cards in hand',
      play: (state, player, source) => {
        const opponent = other(player);
        const excess = handOf(state, opponent).length - 3;
        startChoice(state, {
          player: opponent,
          source,
          prompt: `Choose ${excess} cards from your hand to discard (down to 3).`,
          options: handOptions(state, opponent),
          min: excess,
          max: excess,
          handler: 'trimDiscard',
          data: { owner: player, who: opponent, final: 1 },
        });
      },
    },
  },

  choices: {
    // Hand Trimmer and Xerosic's Machinations.
    trimDiscard: {
      resolve: (state, choice, picks) => {
        discardFromHand(state, choice.player, picks);
        const owner = choice.data?.owner as PlayerId;
        if (!choice.data?.final && choice.player !== owner) {
          trimStep(state, owner, owner, choice.source);
        }
      },
      bot: cheapest,
    },

    // Iris's Fighting Spirit and Morty's Conviction: the discard is the cost.
    costDiscard: {
      resolve: (state, choice, picks) => {
        discardFromHand(state, choice.player, picks);
        if (choice.data?.mode === 'iris') {
          drawUntil(state, choice.player, 6);
        } else {
          draw(state, choice.player, state.players[other(choice.player)].bench.length);
        }
      },
      bot: cheapest,
    },

    gwynnDiscard: {
      resolve: (state, choice, picks) => {
        const cards = discardFromHand(state, choice.player, picks);
        draw(state, choice.player, 3 * cards.length);
      },
      // Both, when there are two: 3 cards for each.
      bot: (_state, choice) => choice.options.slice(0, choice.max).map((_, index) => index),
    },

    kofuBottom: {
      resolve: (state, choice, picks) => {
        const owner = state.players[choice.player];
        const indices = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
        owner.deck.push(...indices.map((index) => owner.hand[index]));
        owner.hand = owner.hand.filter((_, index) => !indices.includes(index));
        log(state, `${choice.player} put 2 cards from their hand on the bottom of their deck.`);
        draw(state, choice.player, 4);
      },
      bot: cheapest,
    },

    naveenDiscard: {
      resolve: (state, choice, picks) => {
        if (picks.length > 0) discardFromHand(state, choice.player, picks);
        drawUntil(state, choice.player, 5);
      },
      // Only what it has to (cards beyond 4 in hand).
      bot: cheapest,
    },

    surgeAnswer: {
      resolve: (state, choice, [pick]) => {
        const owner = choice.data?.owner as PlayerId;
        if (pick.kind === 'mode' && pick.label === 'Yes') {
          log(state, `${choice.player} agreed: each player takes a Prize card.`);
          takePrize(state, owner);
          takePrize(state, choice.player);
        } else {
          log(state, `${choice.player} refused.`);
          draw(state, owner, 4);
        }
      },
      // Yes when it is not ahead: it has as many Prize cards left as the player, or more.
      bot: (state, choice) => {
        const mine = state.players[choice.player].prizes.length;
        const theirs = state.players[other(choice.player)].prizes.length;
        return [mine >= theirs ? 0 : 1];
      },
    },
  },
};
