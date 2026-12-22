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
});
