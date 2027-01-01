import { expect } from 'vitest';
import { BOT_CARDS, CARD_DB } from '../cards/data';
import { applyAction } from '../engine/actions';
import { actingPlayer, chooseAction } from './bot';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState, PokemonInPlay } from '../engine/types';
import { botDeck } from '../opponents';
import { describe, it } from '../testGroup';
import { attackerEnergy } from './plan';
import { strategyFor } from './strategy/decks';

/** What the ASC decks' bots do with cards the Knock Out search doesn't know (tryPlays.ts). */

const named = (name: string) => BOT_CARDS.find((card) => card.name === name)!.id;
const mon = (name: string, overrides: Partial<PokemonInPlay> = {}) =>
  makeMon(CARD_DB[named(name)], { turnPlayed: 0, ...overrides });

/** The bot's 3rd turn with this deck, against Raging Bolt Ogerpon. */
function game(
  deck: string,
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  foe: PokemonInPlay,
  foeBench: PokemonInPlay[],
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: deck, player: 'Raging Bolt Ogerpon' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(named));
  state = withActive(state, 'player', foe);
  state = withBench(state, 'player', foeBench);
  state.players.bot.deck = botDeck(deck)!.cards.slice(0, 30);
  return state;
}

/** The bot plays its turn out; the Prizes it took and the moves it made. */
function play(state: GameState) {
  const moves: string[] = [];
  let now = state;
  for (
    let guard = 0;
    guard < 60 && !now.winner && now.turnNumber === state.turnNumber;
    guard += 1
  ) {
    const action = chooseAction(now, actingPlayer(now));
    if ('cardId' in action) moves.push(CARD_DB[action.cardId].name);
    const next = applyAction(now, action);
    expect(next, JSON.stringify(action)).not.toBe(now);
    now = next;
  }
  const left = (one: GameState) => one.players.bot.prizes.length;
  return { taken: left(state) - left(now), moves };
}

describe('plays tried out on a copy', () => {
  it('Psychic Embrace loads the Knock Out from the discard pile', () => {
    const state = game(
      'Gardevoir',
      mon('Scream Tail'),
      [mon('Gardevoir ex')],
      [],
      mon('Raging Bolt ex'),
      [mon('Hoothoot')],
    );
    state.players.bot.discard = Array<string>(6).fill(named('Psychic Energy'));
    expect(play(state).taken).toBe(1);
  });

  it('Counter Catcher brings up the Knock Out, and is kept when there is none', () => {
    const grimm = () =>
      mon("Marnie's Grimmsnarl ex", {
        energyCards: Array<string>(2).fill(named('Darkness Energy')),
      });
    const board = (bench: PokemonInPlay) => {
      const state = game(
        'Grimmsnarl Froslass',
        grimm(),
        [],
        ['Counter Catcher'],
        mon('Raging Bolt ex'),
        [bench],
      );
      state.players.player.prizes = state.players.player.prizes.slice(0, 3);
      return state;
    };
    const won = play(board(mon('Teal Mask Ogerpon ex', { damageCounters: 4 })));
    expect(won.taken).toBe(2);
    expect(won.moves).toContain('Counter Catcher');
    expect(play(board(mon('Raging Bolt ex'))).moves).not.toContain('Counter Catcher');
  });

  it("doesn't scoop up a healthy Pokémon with Professor Turo's Scenario", () => {
    const state = game(
      'Gardevoir',
      mon('Munkidori'),
      [mon('Gardevoir ex'), mon('Ralts')],
      ["Professor Turo's Scenario"],
      mon('Raging Bolt ex'),
      [],
    );
    expect(play(state).moves).not.toContain("Professor Turo's Scenario");
  });
});

describe('Luminous Energy', () => {
  it('is no step to an attack beside another Special Energy', () => {
    const state = game(
      'Dragapult Dusknoir',
      mon('Dragapult ex', { energyCards: [named('Luminous Energy')] }),
      [],
      ['Luminous Energy'],
      mon('Raging Bolt ex'),
      [],
    );
    const pick = attackerEnergy(state, 'bot', strategyFor('Dragapult Dusknoir')!);
    expect(pick?.target === 'active' && pick.cardId === named('Luminous Energy')).toBe(false);
  });
});
