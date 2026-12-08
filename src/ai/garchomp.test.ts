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

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string) => makeMon(CARD_DB[named(name)], { turnPlayed: 0 });
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** The bot's 3rd turn, Garchomp against Mega Lucario, with this board and hand (the rest in the deck). */
function game(active: string, bench: string[], hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: "Cynthia's Garchomp", player: 'Mega Lucario' };
  state = withActive(state, 'bot', mon(active));
  state = withBench(state, 'bot', bench.map(mon));
  state = withHand(state, 'bot', hand.map(named));
  const rest = deckOf("Cynthia's Garchomp").slice();
  for (const name of [active, ...bench, ...hand]) rest.splice(rest.indexOf(named(name)), 1);
  state.players.bot.deck = rest;
  return withActive(state, 'player', mon('Riolu'));
}

describe("Cynthia's Garchomp: Champion's Call", () => {
  it('takes a Gible for the Gabite stuck in hand before a Roserade (game 8, turn 5)', () => {
    const state = game(
      "Cynthia's Gabite",
      ["Cynthia's Roselia"],
      ["Cynthia's Gabite", "Cynthia's Gabite", "Cynthia's Garchomp ex"],
    );
    const searching = applyAction(state, {
      type: 'UseAbility',
      player: 'bot',
      target: 'active',
      abilityIndex: 0,
    });
    const action = chooseAction(searching, 'bot');
    const picks = action.type === 'ResolveSearch' ? action.picks : [];
    expect(picks.map((i) => CARD_DB[searching.players.bot.deck[i]].name)).toEqual([
      "Cynthia's Gible",
    ]);
  });
});

describe("Cynthia's Garchomp: Rare Candy", () => {
  it('is played onto a Gible with Garchomp ex in hand (it was held as a search that finds nothing)', () => {
    const state = game(
      "Cynthia's Gible",
      ["Cynthia's Gible"],
      ['Rare Candy', "Cynthia's Garchomp ex"],
    );
    const action = chooseAction(state, 'bot');
    expect(action.type === 'UseTrainer' && CARD_DB[action.cardId].name).toBe('Rare Candy');
  });
});

describe("Cynthia's Garchomp: Team Rocket's Petrel", () => {
  /** What Petrel takes, played from the hand, with this Energy on the Active Garchomp ex and damage on their Mega. */
  const petrelTakes = (energy: number, damage: number, mega = 'Mega Lucario') => {
    // (A full Bench, Roselia to add no damage: Poffin, while setting up, would come before the Gong.)
    const bench = [
      "Cynthia's Garchomp ex",
      "Cynthia's Gabite",
      "Cynthia's Gible",
      "Cynthia's Roselia",
      "Cynthia's Roselia",
    ];
    let state = game("Cynthia's Garchomp ex", bench, ["Team Rocket's Petrel"]);
    const fighting = state.players.bot.deck.filter((id) => CARD_DB[id].name === 'Fighting Energy');
    state.players.bot.active!.energyCards = fighting.slice(0, energy);
    state.players.bot.deck = state.players.bot.deck.filter(
      (id) => !fighting.slice(0, energy).includes(id),
    );
    state.turnFlags.energyAttached = energy > 0;
    state.deckNames = { ...state.deckNames, player: mega };
    state = withActive(
      state,
      'player',
      makeMon(CARD_DB[named(`${mega} ex`)], {
        damageCounters: damage,
        energyCards: Array(5).fill(named('Metal Energy')),
      }),
    );
    const petrel = state.players.bot.hand[0];
    const searching = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: petrel });
    const action = chooseAction(searching, 'bot');
    return action.type === 'ResolveSearch'
      ? CARD_DB[searching.players.bot.deck[action.picks[0]]].name
      : action.type;
  };
  it('takes Premium Power Pro for a Knock Out, else Fighting Gong for the Energy', () => {
    // (Corkscrew Dive's 100 + 30 Knocks Out a Mega Lucario ex with 120 HP left.)
    expect(petrelTakes(1, 22)).toBe('Premium Power Pro');
    expect(petrelTakes(0, 0)).toBe('Fighting Gong');
  });
  it("takes Power Weight against Mega Excadrill's one-hit Knock Out of Garchomp ex", () => {
    expect(petrelTakes(1, 0, 'Mega Excadrill')).toBe("Cynthia's Power Weight");
  });
});
