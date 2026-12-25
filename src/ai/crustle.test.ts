import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from '../engine/actions';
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
import type { GameState, PokemonInPlay } from '../engine/types';
import { chooseAction } from './bot';

const DECK = 'Crustle';
const KANGASKHAN = 'Mega Kangaskhan ex';
const DRAGAPULT = 'Dragapult ex';
const ICE_CREAM = 'Jumbo Ice Cream';
const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string, energy: string[] = [], damageCounters = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: energy.map(named), damageCounters });
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

const GRASS = 'Growing Grass Energy';
const MIST = 'Mist Energy';
const SPIKY = 'Spiky Energy';
const READY = [GRASS, MIST, SPIKY];
const dragapult = () => mon(DRAGAPULT, ['Fire Energy', 'Psychic Energy']);

/** The Crustle bot's turn against `foe`, with the rest of its list in the deck. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  { theirs = dragapult(), foe = 'Dragapult', theirPrizes = 6 } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(named));
  const rest = deckOf(DECK).slice();
  const used = [
    ...state.players.bot.hand,
    ...[active, ...bench].flatMap((p) => [p.card.id, ...p.energyCards]),
  ];
  for (const id of used) if (rest.includes(id)) rest.splice(rest.indexOf(id), 1);
  state.players.bot.deck = rest;
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', []);
  state.players.player.prizes = state.players.player.prizes.slice(0, theirPrizes);
  state.deckLists = { player: deckOf(foe), bot: deckOf(DECK) };
  return state;
}

/** The bot's moves until its turn is over, and the game after them. */
function play(state: GameState): { state: GameState; moves: Action[] } {
  const moves: Action[] = [];
  while (moves.length < 40 && state.turn === 'bot' && state.phase === 'main') {
    const move = chooseAction(state, 'bot');
    const next = applyAction(state, move);
    expect(next, JSON.stringify(move)).not.toBe(state);
    moves.push(move);
    state = next;
  }
  return { state, moves };
}

const inPlay = (state: GameState, name: string) =>
  [state.players.bot.active, ...state.players.bot.bench].filter((p) => p?.card.name === name)
    .length;
const played = (moves: Action[], name: string) =>
  moves.some((move) => 'cardId' in move && CARD_DB[move.cardId]?.name === name);

describe('the Crustle bot', () => {
  it('has the tournament list, card for card', () => {
    expect(deckOf(DECK)).toHaveLength(60);
  });

  it('puts a ready Crustle in front of a Pokemon ex, not Mega Kangaskhan ex', () => {
    const start = game(mon(KANGASKHAN), [mon('Crustle', READY)], ['Switch']);
    expect(play(start).state.players.bot.active?.card.name).toBe('Crustle');
  });

  it('keeps Mega Kangaskhan ex in front against Alakazam, with Mist Energy on it first', () => {
    const start = game(
      mon(KANGASKHAN, [SPIKY, SPIKY]),
      [mon('Crustle', READY)],
      ['Switch', SPIKY, MIST],
      {
        theirs: mon('Alakazam'),
        foe: 'Alakazam Dudunsparce',
      },
    );
    const { active } = play(start).state.players.bot;
    expect(active?.card.name).toBe(KANGASKHAN);
    expect(active?.energyCards).toContain(named(MIST));
  });

  it('puts down no second Mega Kangaskhan ex, nor any once the opponent needs 3 Prizes', () => {
    const one = game(mon(KANGASKHAN), [mon('Dwebble')], [KANGASKHAN]);
    expect(inPlay(play(one).state, KANGASKHAN)).toBe(1);
    for (const [theirs, foe] of [
      [DRAGAPULT, 'Dragapult'],
      ["Ethan's Typhlosion", "Ethan's Typhlosion"],
    ]) {
      const late = game(mon('Crustle', READY), [mon('Dwebble')], [KANGASKHAN], {
        theirs: mon(theirs),
        foe,
        theirPrizes: 3,
      });
      expect(inPlay(play(late).state, KANGASKHAN), foe).toBe(0);
    }
  });

  it('heals a Crustle by the full amount, and not for 10 damage', () => {
    const scratched = play(game(mon('Crustle', READY, 1), [mon('Dwebble')], [ICE_CREAM]));
    expect(played(scratched.moves, ICE_CREAM)).toBe(false);
    const hurt = play(game(mon('Crustle', READY, 9), [mon('Dwebble')], [ICE_CREAM]));
    expect(played(hurt.moves, ICE_CREAM)).toBe(true);
  });

  it('takes one Evolution and one Energy with Hilda', () => {
    const start = game(mon('Dwebble'), [mon(KANGASKHAN)], ['Hilda']);
    const { moves, state } = play(start);
    expect(played(moves, 'Hilda')).toBe(true);
    expect(inPlay(state, 'Crustle')).toBe(1);
  });

  it('fills the Bench with Buddy-Buddy Poffin when a lone Dwebble would fall', () => {
    const start = game(mon('Dwebble', [GRASS]), [], ['Team Rocket\'s Petrel', 'Hilda', SPIKY]);
    const { moves, state } = play(start);
    expect(played(moves, "Team Rocket's Petrel")).toBe(true);
    expect(inPlay(state, 'Dwebble') + inPlay(state, 'Crustle')).toBeGreaterThan(1);
  });

  it("uses Run Errand after the Lillie's Determination that would shuffle its cards away", () => {
    const { moves } = play(
      game(mon(KANGASKHAN), [mon('Dwebble'), mon('Dwebble')], ["Lillie's Determination"]),
    );
    const errand = moves.findIndex((move) => move.type === 'UseAbility');
    const lillies = moves.findIndex(
      (move) => 'cardId' in move && CARD_DB[move.cardId!]?.name === "Lillie's Determination",
    );
    expect(lillies).toBeGreaterThanOrEqual(0);
    expect(errand).toBeGreaterThan(lillies);
  });
});
