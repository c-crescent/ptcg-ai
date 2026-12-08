import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState, PokemonInPlay } from '../engine/types';
import { solarTargets } from './solar';

const GRASS = basicEnergyOf('Grass')!.id;
const FIGHTING = basicEnergyOf('Fighting')!.id;
const grass = (n: number) => Array(n).fill(GRASS);
const venusaur = (n: number, damageCounters = 0) =>
  makeMon(cardNamed('Mega Venusaur ex'), { energyCards: grass(n), damageCounters });
const ogerpon = (n = 0) => makeMon(cardNamed('Teal Mask Ogerpon ex'), { energyCards: grass(n) });

/** The bot's turn 2 against a Mega Lucario ex with 2 Energy (Mega Brave ready). */
function board(active: PokemonInPlay, bench: PokemonInPlay[], lucarioDamage = 0): GameState {
  let state = advanceTo(mainState('player'), 2);
  state = withHand(state, 'bot', []);
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withBench(state, 'player', []);
  const lucario = makeMon(cardNamed('Mega Lucario ex'), {
    energyCards: [FIGHTING, FIGHTING],
    damageCounters: lucarioDamage,
  });
  return withActive(state, 'player', lucario);
}

const wanted = (state: GameState) => Object.fromEntries(solarTargets(state, 'bot').want);

describe('Solar Transfer targets', () => {
  it('banks everything on an Active Venusaur with no Knock Out to make', () => {
    expect(wanted(board(venusaur(0), [ogerpon(5)]))).toEqual({ active: 5, 0: 0 });
  });

  it('gives an Active Ogerpon just the Energy its Knock Out needs, the rest to Venusaur', () => {
    // 280 left: 30 + 30 × (7 + 2) = 300.
    expect(wanted(board(ogerpon(0), [venusaur(9)], 6))).toEqual({ active: 7, 0: 2 });
  });

  it('spreads the bank onto Benched Ogerpon when Venusaur could be Knocked Out', () => {
    // 180 HP left against Mega Brave's 270: Venusaur keeps Jungle Dump's 4.
    expect(wanted(board(venusaur(6, 20), [ogerpon(), ogerpon()]))).toEqual({
      active: 4,
      0: 1,
      1: 1,
    });
  });
});
