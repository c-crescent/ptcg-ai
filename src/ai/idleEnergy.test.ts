import { expect } from 'vitest';
import { eachRow } from '../eachRow';
import { describe, it } from '../testGroup';
import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState } from '../engine/types';
import { OPPONENT_DECKS } from '../opponents';
import { applyAction } from '../engine/actions';
import { chooseAction } from './bot';
import { betterHome, idleEnergy } from './idleEnergy';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const energy = (types: string[]) => types.map((type) => named(`${type} Energy`));
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
type Mon = [name: string, ...energy: string[]];
const mon = ([name, ...types]: Mon) =>
  makeMon(CARD_DB[named(name)], { energyCards: energy(types), turnPlayed: 0 });

/** The bot's 3rd turn with this deck, board and hand, against a Riolu that is no threat. */
function game(deck: string, active: Mon, bench: Mon[], hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: deck, player: 'Mega Lucario' };
  state = withActive(state, 'bot', mon(active));
  state = withBench(state, 'bot', bench.map(mon));
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', mon(['Riolu']));
  state = withBench(state, 'player', [mon(['Solrock'])]);
  state.deckLists = { player: deckOf('Mega Lucario'), bot: deckOf(deck) };
  return state;
}

/** Plays the bot's turn out: what each Energy attached by hand went on. */
function attached(start: GameState, play: (state: GameState) => GameState): string[] {
  const out: string[] = [];
  let state = start;
  for (let i = 0; i < 40 && state.phase === 'main' && state.turn === 'bot'; i += 1) {
    const action = chooseAction(state, 'bot');
    if (action.type === 'AttachEnergy') {
      const { active, bench } = state.players.bot;
      const onto = action.target === 'active' ? active! : bench[action.target];
      out.push(`${CARD_DB[action.cardId].name} > ${onto.card.name}`);
    }
    if (action.type === 'EndTurn' || action.type === 'Attack') break;
    const next = play(state);
    if (next === state) break;
    state = next;
  }
  return out;
}

describe('Energy that does nothing where it goes (idleEnergy)', () => {
  it('knows when an attack, an evolution, an Ability or the retreat has a use for it', () => {
    eachRow(
      [
        // deck, the Active, the Energy, idle
        ['Dragapult', ['Dragapult ex', 'Fire'], 'Fire', true],
        ['Dragapult', ['Dragapult ex', 'Fire'], 'Psychic', false],
        ['Dragapult', ['Dragapult ex', 'Fire', 'Psychic'], 'Fire', true],
        ['Dragapult', ['Drakloak', 'Fire'], 'Fire', true],
        ['Dragapult', ['Dreepy', 'Fire'], 'Psychic', false],
        ['Dragapult', ['Munkidori', 'Psychic', 'Psychic'], 'Darkness', false],
        ['Dragapult', ['Munkidori', 'Psychic', 'Darkness'], 'Darkness', true],
        // A retreat would take its only Darkness, and Adrena-Brain with it.
        ['Dragapult', ['Munkidori', 'Darkness'], 'Darkness', false],
        // Its attack wants Fire and Water, and the deck has no Fire: nothing pays toward it.
        ['Mega Garchomp Z', ['Tatsugiri', 'Water'], 'Water', true],
        ['Mega Garchomp Z', ['Tatsugiri'], 'Water', false], // its retreat
        ['Mega Garchomp Z', ['Gible', 'Water', 'Fighting'], 'Water', false], // Sonic Edge's third
        [
          'Starmie Froslass',
          ['Mega Froslass ex', 'Water', 'Psychic', 'Darkness'],
          'Ignition',
          true,
        ],
        // Maximum Drilling wants 2 extra, Syrup Storm counts every Grass, Solar Transfer moves it on.
        ['Mega Excadrill', ['Mega Excadrill ex', 'Metal', 'Metal', 'Metal'], 'Metal', false],
        ['Hydrapple Meganium', ['Hydrapple ex', 'Grass', 'Grass', 'Grass'], 'Grass', false],
        ['Mega Venusaur', ['Mega Venusaur ex', 'Grass', 'Grass', 'Grass', 'Grass'], 'Grass', false],
      ] as [deck: string, active: Mon, type: string, idle: boolean][],
      (deck, active, type, idle) => {
        const card = named(`${type} Energy`);
        const state = game(deck, active, [['Budew']], [card]);
        expect(idleEnergy(state, 'bot', 'active', card)).toBe(idle);
      },
    );
  });
});

describe('Energy with a better home in play (betterHome, the strayEnergy check)', () => {
  it('names the attacker that was short', () => {
    const kang: Mon = ['Mega Kangaskhan ex', 'Grass', 'Psychic', 'Fighting'];
    const clefairy = "Lillie's Clefairy ex";
    eachRow(
      [
        // the Active, the Bench, where the Psychic goes, the one that was short
        [kang, [[clefairy]], 'active', clefairy],
        [['Mega Kangaskhan ex', 'Grass', 'Psychic'], [[clefairy]], 'active', null],
        [kang, [['Latias ex']], 'active', null],
        [kang, [['Meowth ex'], [clefairy]], 0, clefairy],
        [kang, [['Latias ex'], [clefairy]], 0, clefairy],
        [kang, [[clefairy]], 0, null],
      ] as [active: Mon, bench: Mon[], target: 'active' | number, short: string | null][],
      (active, bench, target, short) => {
        const card = named('Psychic Energy');
        const state = game('Basic Box', active, bench, [card]);
        expect(betterHome(state, 'bot', target, card)).toBe(short);
      },
    );
  });
});

describe('Spare Energy stays in hand (a tester: 2 Fire on a Dragapult)', () => {
  const plays = (state: GameState) => {
    const action = chooseAction(state, 'bot');
    return applyAction(state, action);
  };
  it('puts no second Fire on a Dragapult ex, not even before a shuffle', () => {
    for (const held of [['Fire Energy'], ['Fire Energy', "Lillie's Determination"]]) {
      const state = game('Dragapult', ['Dragapult ex', 'Fire'], [['Budew']], held.map(named));
      // (Before the shuffle only: what Lillie's draws may be of use.)
      const went = attached(state, (now) => {
        const next = plays(now);
        return next.turnFlags.supporterPlayed ? now : next;
      });
      expect(went).toEqual([]);
    }
  });
  it('still gives it to a Benched Drakloak that has none', () => {
    const state = game(
      'Dragapult',
      ['Dragapult ex', 'Fire', 'Psychic'],
      [['Drakloak']],
      energy(['Fire']),
    );
    expect(attached(state, plays)).toEqual(['Fire Energy > Drakloak']);
  });
  it('a deck without a plan feeds the line that attacks, not a Pokemon that never can', () => {
    const state = game(
      'Mega Garchomp Z',
      ['Tatsugiri'],
      [['Dreepy'], ['Gible']],
      [named('Fighting Energy')],
    );
    expect(attached(state, plays)).toEqual(['Fighting Energy > Gible']);
  });
});
