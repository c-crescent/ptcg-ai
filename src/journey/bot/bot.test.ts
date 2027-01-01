import { expect } from 'vitest';
import { CARD_DB } from '../../cards/data';
import { checkDeckRules } from '../../cards/deckRules';
import { applyAction, createInitialState } from '../../engine/actions';
import { makeMon, withActive, withBench } from '../../engine/testUtils';
import type { GameState } from '../../engine/types';
import { describe, it } from '../../testGroup';
import { BATTLE_DECKS } from '../battleDecks';
import { journeyCard } from '../pool';
import { RIVALS } from '../rivals';
import { journeyAction, setupAction } from './bot';
import { JOURNEY_PLANS, planFrom } from './plans';
import { PLANNED, plannedDeck, playGame } from './selfPlay';
import type { Effort } from './think';

/** As little thinking as makes whole turns: these games check the rules, not the play. */
const SMALL: Effort = {
  worlds: 1,
  width: 2,
  nodes: 40,
  finalists: 2,
  replies: 1,
  replyWidth: 1,
  replyNodes: 20,
  push: 0.01,
};

/** Nemona (the bot) against the Lucario Battle Deck, in Nemona's second turn. */
function nemonaTurn(): GameState {
  const nemona = plannedDeck('rival-nemona');
  const lucario = plannedDeck('battle-lucario');
  let state = createInitialState(5, {
    playerDeck: lucario.cards,
    botDeck: nemona.cards,
    deckNames: { player: lucario.id, bot: nemona.id },
  });
  state = applyAction(state, {
    type: 'ChooseFirst',
    player: state.setup!.coinWinner,
    first: 'bot',
  });
  for (const who of ['player', 'bot'] as const)
    for (let action = setupAction(state, who); action; action = setupAction(state, who))
      state = applyAction(state, action);
  for (const player of ['bot', 'player'] as const)
    state = applyAction(state, { type: 'EndTurn', player });
  expect(state.turn).toBe('bot');
  expect(state.phase).toBe('main');
  return state;
}

describe('Journey rivals and their game plans', () => {
  it('has five rivals with legal decks of Journey cards, the last one the boss', () => {
    expect(RIVALS).toHaveLength(5);
    expect(RIVALS.map((rival) => !!rival.boss)).toEqual([false, false, false, false, true]);
    for (const { name, cards } of RIVALS) {
      expect(cards, name).toHaveLength(60);
      expect(checkDeckRules(cards).issues, name).toEqual([]);
      expect(
        cards.filter((id) => !journeyCard(id)),
        name,
      ).toEqual([]);
    }
  });
  it('has a plan for every deck, which names only Pokemon that are in it', () => {
    expect(PLANNED).toHaveLength(BATTLE_DECKS.length + RIVALS.length);
    for (const plan of JOURNEY_PLANS) {
      const names = new Set(plannedDeck(plan.deck).cards.map((id) => CARD_DB[id].name));
      const named = [
        ...Object.keys(plan.attackers),
        ...Object.keys(plan.pieces ?? {}),
        ...plan.start,
      ];
      expect(
        named.filter((name) => !names.has(name)),
        plan.deck,
      ).toEqual([]);
    }
    expect(() => plannedDeck('no such deck')).toThrow();
  });
  it("fills in a short plan's numbers from its archetype", () => {
    const short = {
      deck: 'rival-new',
      plan: 'Attack early.',
      attackers: ['Pawmot', 'Miraidon ex', 'Miraidon', 'Rotom'],
      start: ['Miraidon'],
      goFirst: false,
    };
    expect(planFrom({ ...short, archetype: 'fast' })).toEqual({
      ...short,
      attackers: { Pawmot: 1.2, 'Miraidon ex': 1.15, Miraidon: 1, Rotom: 1 },
      others: 0.7,
    });
    expect(planFrom({ ...short, archetype: 'evolution' }).attackers.Pawmot).toBe(1.3);
  });
});

describe('Journey bot', () => {
  it('plays whole games with every deck, with legal moves only', () => {
    const pairs = [
      ['rival-nemona', 'battle-lucario'],
      ['rival-katy', 'battle-ampharos'],
      ['rival-miriam', 'rival-arven'],
      ['rival-youngster', 'battle-lucario'],
    ];
    pairs.forEach(([a, b], i) => {
      const game = playGame(a, b, 300 + i, { a: SMALL, b: SMALL });
      expect(game.rejected, `${a} v ${b}`).toBe(0);
      expect(game.how, `${a} v ${b}`).not.toBe('unfinished');
    });
  }, 30_000);
  it('retreats into the attacker that wins the game', () => {
    let state = nemonaTurn();
    const energy = 'SVE-4';
    state = withActive(state, 'bot', makeMon(CARD_DB['SVI-68'], { energyCards: [energy] }));
    state = withBench(state, 'bot', [
      makeMon(CARD_DB['SVI-81'], { energyCards: [energy, energy, energy] }),
    ]);
    state = withActive(state, 'player', makeMon(CARD_DB['SVI-124']));
    state = withBench(state, 'player', []);
    for (let i = 0; i < 12 && state.phase !== 'game-over'; i += 1) {
      const next = applyAction(state, journeyAction(state, 'bot', SMALL));
      expect(next).not.toBe(state);
      state = next;
    }
    expect(state.winner).toBe('bot');
  });
  it("does not look at the opponent's hand or at the order of the decks", () => {
    const state = nemonaTurn();
    const { player, bot } = state.players;
    const hidden = [...player.deck, ...player.hand, ...player.prizes];
    const turned: GameState = {
      ...state,
      players: {
        player: {
          ...player,
          hand: hidden.slice(0, player.hand.length),
          prizes: hidden.slice(player.hand.length, player.hand.length + player.prizes.length),
          deck: hidden.slice(player.hand.length + player.prizes.length),
        },
        bot: { ...bot, deck: [...bot.deck].reverse() },
      },
    };
    expect(journeyAction(turned, 'bot', SMALL)).toEqual(journeyAction(state, 'bot', SMALL));
  });
});
