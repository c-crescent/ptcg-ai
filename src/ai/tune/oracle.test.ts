import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import type { Action } from '../../engine/actions';
import { CARD_LIST } from '../../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../../engine/testUtils';
import type { CardDef, GameState } from '../../engine/types';
import { legalMoves } from '../legalMoves';
import { exp, muteSwitches, setSwitches } from '../exp';
import { priceChange } from './audit';
import { judgeDecision, moveKey } from './oracle';
import { evaluate, features } from '../evalModel';

/** A plain Basic: 100 HP, one 30-damage attack for one Colorless Energy. */
const plain = (hp = 100): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  name: 'Plain',
  hp,
  prizeValue: 1,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  retreat: 0,
  attacks: [{ name: 'Hit', cost: ['Colorless'], damage: 30 }],
});

/** The bot's turn: its powered Plain Active can take the last Prize from a 30-HP Active. */
function lastPrize(): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  const fire = basicEnergyOf('Fire')!.id;
  state = withActive(state, 'bot', makeMon(plain(), { energyCards: [fire] }));
  state = withBench(state, 'bot', [makeMon(plain())]);
  state = withHand(state, 'bot', [fire]);
  state = withActive(state, 'player', makeMon(plain(30)));
  state = withBench(state, 'player', [makeMon(plain())]);
  state.players.bot.prizes = state.players.bot.prizes.slice(0, 1);
  return state;
}

describe('oracle', () => {
  it('lists each legal move once', () => {
    const state = lastPrize();
    const keys = legalMoves(state, 'bot').map((a) => moveKey(state, a));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(
      expect.arrayContaining([
        'Attack Hit',
        'EndTurn',
        'AttachEnergy Fire Energy -> Plain@active',
        'AttachEnergy Fire Energy -> Plain@0',
        'Retreat -> Plain@0',
      ]),
    );
  });
  it('doubts passing up the winning attack, not taking it', () => {
    // (No Energy in hand: attaching first and then attacking would win just as well.)
    const state = withHand(lastPrize(), 'bot', []);
    const settings = { seeds: 4, screenSeeds: 2, keep: 2, turns: 2 };
    const pass: Action = { type: 'EndTurn', player: 'bot' };
    const doubt = judgeDecision(state, 'bot', pass, settings)!;
    expect(doubt.best.text).toBe('Attack Hit');
    expect(doubt.best.mean).toBe(10);
    expect(doubt.better).toBe(4);
    expect(doubt.playedPattern).toEqual({ type: 'EndTurn' });
    // Scored by the eval's win chance, the win is worth 1.
    expect(judgeDecision(state, 'bot', pass, { ...settings, score: 'eval' })!.best.mean).toBe(1);
    const attack: Action = { type: 'Attack', player: 'bot', attackIndex: 0 };
    expect(judgeDecision(state, 'bot', attack, settings)).toBeNull();
  });
  it('prices a changed play by the games won after it (audit)', () => {
    const state = withHand(lastPrize(), 'bot', []);
    const attack: Action = { type: 'Attack', player: 'bot', attackIndex: 0 };
    expect(priceChange(state, 'bot', attack, attack, 1)).toEqual({ gain: 0, se: 0 });
    const pass: Action = { type: 'EndTurn', player: 'bot' };
    expect(priceChange(state, 'bot', attack, pass, 2).gain).toBeLessThanOrEqual(0);
  });
  it('reads every switch as off while the side without them decides (PAR_SIDE)', () => {
    const name = 'oracleTestSwitch'; // (not a literal in the call, so the GUI skips it)
    const before = setSwitches([name]);
    try {
      expect(exp(name)).toBe(true);
      muteSwitches(true);
      expect(exp(name)).toBe(false);
    } finally {
      muteSwitches(false);
      setSwitches(before);
    }
  });
  it('scores a position the same from either side, the other way round', () => {
    const state = lastPrize();
    expect(features(state, 'bot').map((x) => -x + 0)).toEqual(
      features(state, 'player').map((x) => x + 0),
    );
    expect(evaluate(state, 'bot')).toBeCloseTo(-evaluate(state, 'player'));
    expect(evaluate(state, 'bot')).toBeGreaterThan(0);
  });
});
