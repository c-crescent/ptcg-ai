import { describe, expect, it } from 'vitest';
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
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { chooseAction } from './bot';
import { holds } from './conditions';
import { knockOutCount, maySpend } from './handAttack';
import { alakazam } from './strategy/alakazam';

const DECK = 'Alakazam Dudunsparce';
const named = (name: string) =>
  CARD_LIST.find(
    (c) => c.name === name && OPPONENT_DECKS.find((d) => d.name === DECK)!.cards.includes(c.id),
  )?.id ?? CARD_LIST.find((c) => c.name === name)!.id;
const PSYCHIC = named('Psychic Energy');
const mon = (name: string, energy = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: Array(energy).fill(PSYCHIC) });
const dummy = (hp: number): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
  } as CardDef);

function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  theirHp: number,
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', dummy(theirHp));
  state = withBench(state, 'player', [dummy(990)]);
  return state;
}

const BALL = named('Poké Pad');
const DUNSPARCE = named('Dunsparce');

describe('the hand-size Knock Out count (Alakazam Dudunsparce)', () => {
  it('is the cards Powerful Hand needs: HP left / 20, rounded up', () => {
    const state = game(mon('Alakazam', 1), [], [], 130);
    expect(knockOutCount(state, 'bot', alakazam)).toBe(7);
    state.players.player.active!.damageCounters = 4;
    expect(knockOutCount(state, 'bot', alakazam)).toBe(5);
  });

  it('tells when the hand is short of it', () => {
    const hand = Array(5).fill(BALL);
    expect(
      holds(game(mon('Alakazam', 1), [], hand, 100), 'bot', alakazam, {
        handShortOfKnockOut: true,
      }),
    ).toBe(false);
    expect(
      holds(game(mon('Alakazam', 1), [], hand, 140), 'bot', alakazam, {
        handShortOfKnockOut: true,
      }),
    ).toBe(true);
  });

  it('keeps a Basic in hand when benching it would drop below the count', () => {
    const hand = [DUNSPARCE, ...Array(5).fill(PSYCHIC)];
    const tight = game(mon('Alakazam', 1), [], hand, 120); // 6 cards for 120: none to spare
    expect(maySpend(tight, 'bot', alakazam, DUNSPARCE)).toBe(false);
    const loose = game(mon('Alakazam', 1), [], hand, 100);
    expect(maySpend(loose, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('holds the hand for a Knock Out in two attacks, and no more', () => {
    // 340 HP: 17 cards for one attack, 9 for two.
    const nine = game(mon('Alakazam', 1), [], [DUNSPARCE, ...Array(8).fill(PSYCHIC)], 340);
    expect(maySpend(nine, 'bot', alakazam, DUNSPARCE)).toBe(false);
    const ten = game(mon('Alakazam', 1), [], [DUNSPARCE, ...Array(9).fill(PSYCHIC)], 340);
    expect(maySpend(ten, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('builds freely when even two attacks are out of reach', () => {
    const state = game(mon('Alakazam', 1), [], [DUNSPARCE, PSYCHIC], 340);
    expect(maySpend(state, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('has no floor before an Alakazam is in play (setup)', () => {
    const state = game(mon('Abra', 1), [], [DUNSPARCE], 300);
    expect(maySpend(state, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('always lets cards that refill the hand go', () => {
    const state = game(mon('Alakazam', 1), [], [named('Dawn'), named('Enriching Energy')], 300);
    expect(maySpend(state, 'bot', alakazam, named('Dawn'))).toBe(true);
    expect(maySpend(state, 'bot', alakazam, named('Enriching Energy'))).toBe(true);
  });

  it('attacks for the Knock Out with the whole hand kept', () => {
    const hand = [DUNSPARCE, ...Array(5).fill(PSYCHIC)];
    let state = game(mon('Alakazam', 1), [], hand, 120);
    state.turnFlags.energyAttached = true;
    for (let i = 0; i < 10 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      expect(action.type).not.toBe('PlayBasicToBench');
      state = applyAction(state, action);
      if (action.type === 'Attack') break;
    }
    expect(
      state.players.player.active === null || state.players.player.active.card.hp === 120,
    ).toBe(true);
    expect(state.players.bot.prizes.length).toBeLessThan(6);
  });
});
