import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState } from '../engine/types';
import { chooseAction } from './bot';
import { blastsNextTurn } from './buddyLines';
import { planFor } from './plan';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string) => makeMon(CARD_DB[named(name)], { turnPlayed: 0 });
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** The bot's 3rd turn, Ethan's Typhlosion against Mega Lucario, with this board and hand (the rest in the deck). */
function game(active: string, bench: string[], hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: "Ethan's Typhlosion", player: 'Mega Lucario' };
  state = withActive(state, 'bot', mon(active));
  state = withBench(state, 'bot', bench.map(mon));
  state = withHand(state, 'bot', hand.map(named));
  const rest = deckOf("Ethan's Typhlosion").slice();
  for (const name of [active, ...bench, ...hand]) rest.splice(rest.indexOf(named(name)), 1);
  state.players.bot.deck = rest;
  return withActive(state, 'player', mon('Riolu'));
}

describe("Ethan's Typhlosion", () => {
  it('has its own plan', () => {
    expect(planFor(game("Ethan's Pichu", [], []), 'bot')).not.toBeNull();
  });

  it("Ethan's Adventure takes Cyndaquils and one Fire Energy, not three Fire (Mega Lucario game 2, turn 3)", () => {
    const state = game("Ethan's Pichu", ["Ethan's Cyndaquil"], ["Ethan's Adventure"]);
    const action = chooseAction(state, 'bot');
    expect(action).toMatchObject({ type: 'UseTrainer', cardId: named("Ethan's Adventure") });
    const searching = applyAction(state, action);
    const picked = chooseAction(searching, 'bot');
    const names =
      picked.type === 'ResolveSearch'
        ? picked.picks.map((i) => CARD_DB[searching.players.bot.deck[i]].name)
        : [];
    expect(names.filter((n) => n === 'Fire Energy').length).toBeLessThanOrEqual(1);
    expect(names).toContain("Ethan's Cyndaquil");
  });

  it('plays Rare Candy for the 1st Typhlosion only when no Quilava can be had', () => {
    const CANDY = ["Ethan's Typhlosion", 'Rare Candy'];
    /** Whether the turn plays Rare Candy with no Quilava in play; `gone` moves every Quilava from the deck to the discard pile. */
    const candies = (extra: string[], { gone = false } = {}) => {
      // (Two Cyndaquil: with one, Poké Pad takes the second first, and then Rare Candy is right.)
      const bench = ["Ethan's Cyndaquil", "Ethan's Cyndaquil"];
      let state = game('Victini', bench, [...CANDY, ...extra]);
      if (gone) {
        const side = state.players.bot;
        const quilava = named("Ethan's Quilava");
        side.discard.push(...side.deck.filter((id) => id === quilava));
        side.deck = side.deck.filter((id) => id !== quilava);
      }
      for (let i = 0; i < 40 && state.turn === 'bot' && state.phase === 'main'; i += 1) {
        const action = chooseAction(state, 'bot');
        if (action.type === 'UseTrainer' && action.cardId === named('Rare Candy')) {
          return !state.players.bot.bench.some((p) => p.card.name === "Ethan's Quilava");
        }
        if (action.type === 'EndTurn' || action.type === 'Attack') return false;
        const next = applyAction(state, action);
        expect(next, JSON.stringify(action)).not.toBe(state);
        state = next;
      }
      return false;
    };
    expect(candies([]), 'nothing finds one').toBe(true);
    expect(candies(["Ethan's Quilava"]), 'one in hand').toBe(false);
    expect(candies(['Poké Pad']), 'a search, one in the deck').toBe(false);
    expect(candies(['Poké Pad'], { gone: true }), 'a search, none in the deck').toBe(true);
    expect(candies(["Lana's Aid"], { gone: true }), 'a recovery, one in the discard pile').toBe(false);
  });

  it('holds Sacred Ash until 3 Pokemon are in the discard pile, then plays it', () => {
    const plays = (back: string[]) => {
      let state = game("Ethan's Typhlosion", ["Ethan's Quilava"], ['Sacred Ash']);
      const side = state.players.bot;
      side.discard = back.map(named);
      for (let i = 0; i < 40 && state.turn === 'bot' && state.phase === 'main'; i += 1) {
        const action = chooseAction(state, 'bot');
        if (action.type === 'UseTrainer' && action.cardId === named('Sacred Ash')) return true;
        if (action.type === 'EndTurn' || action.type === 'Attack') return false;
        state = applyAction(state, action);
      }
      return false;
    };
    expect(plays(['Victini', 'Shaymin'])).toBe(false);
    expect(plays(['Victini', 'Shaymin', "Ethan's Cyndaquil"])).toBe(true);
  });

  it("counts Lana's Aid for next turn's Buddy Blast, but not with an Adventure as well (one Supporter a turn)", () => {
    const waits = (hand: string[], discard: string[], deck: string[]) => {
      const state = game("Ethan's Pichu", ["Ethan's Quilava"], hand);
      state.players.bot.discard = discard.map(named);
      state.players.bot.deck = deck.map(named);
      return blastsNextTurn(state, 'bot', 0);
    };
    const parts = ["Ethan's Typhlosion", 'Fire Energy'];
    expect(waits(["Lana's Aid"], parts, []), 'both from the discard pile').toBe(true);
    expect(waits([], parts, []), 'nothing in hand').toBe(false);
    expect(
      waits(["Lana's Aid", "Ethan's Adventure"], ['Fire Energy'], ["Ethan's Typhlosion"]),
      'one part each way',
    ).toBe(false);
    expect(
      waits(["Lana's Aid", 'Poké Pad'], ['Fire Energy'], ["Ethan's Typhlosion"]),
      'an Item and the Supporter',
    ).toBe(true);
  });
});
