import { expect } from 'vitest';
import { CARD_DB } from '../cards/data';
import { describe, it } from '../testGroup';
import { COPY_RULES, cloneState } from './clone';
import { cardNamed, mainState, makeMon, nextTurn, withActive, withBench } from './testUtils';
import type { GameState } from './types';

/** Paths in `copy` whose object is the very one at the same path in `original` (card definitions aside). */
function sharedPaths(original: unknown, copy: unknown, path: string, found: string[]): string[] {
  if (copy === null || typeof copy !== 'object') return found;
  if (Object.values(CARD_DB).includes(copy as never)) return found;
  if (copy === original) {
    found.push(path);
    return found;
  }
  for (const key of Object.keys(copy)) {
    const next = (original as Record<string, unknown>)?.[key];
    sharedPaths(next, (copy as Record<string, unknown>)[key], `${path}.${key}`, found);
  }
  return found;
}

/** A game with every field the copiers name holding an object. */
function fullGame(): GameState {
  const mon = (name: string) =>
    makeMon(cardNamed(name), {
      energyCards: ['e1'],
      evolvedFrom: ['basic'],
      status: ['Poisoned'],
      tools: ['tool'],
      effects: [{ kind: 'damageReduction', amount: 30, source: 'test', from: 1, until: 3 }],
      attackDamageTaken: { turn: 1, amount: 60 },
    });
  let state = mainState();
  state = withActive(state, 'player', mon('Pikachu ex'));
  state = withBench(state, 'player', [mon('Pikachu ex'), mon('Pikachu ex')]);
  state = withBench(state, 'bot', [mon('Pikachu ex')]);
  state = nextTurn(nextTurn(state));
  state.players.bot.stacked = { deck: ['a'], count: 1 };
  state.prizeLog = [{ player: 'player', turn: 1, count: 1 }];
  state.attackHits = [{ instanceId: 'x', damage: 10 }];
  state.knockedOutNames = [{ player: 'bot', name: 'Pikachu ex' }];
  state.attackLog = [{ player: 'player', name: 'Thunder', turn: 1 }];
  state.coinFlips = ['heads'];
  return state;
}

describe('cloneState', () => {
  it('copies every Pokemon and player field that can hold an object, and nothing else is shared', () => {
    const state = fullGame();
    // (The game above must fill every field the copiers name, or this test would not see one copied wrong.)
    for (const field of Object.keys(COPY_RULES.pokemon))
      expect(state.players.player.active, field).toHaveProperty(field);
    for (const field of Object.keys(COPY_RULES.player))
      expect(state.players.bot, field).toHaveProperty(field);
    const copy = cloneState(state);
    expect(JSON.stringify(copy)).toBe(JSON.stringify(state)); // the same content, keys in the same order
    const shared = sharedPaths(state, copy, 'state', []).filter(
      (path) => !COPY_RULES.appendOnly.has(path.split('.')[1]),
    );
    expect(shared).toEqual([]);
  });

  it('shares the append-only logs and the deck lists, which are replaced and never changed in place', () => {
    const state = fullGame();
    const copy = cloneState(state);
    for (const field of COPY_RULES.appendOnly) {
      const value = state[field as keyof GameState];
      if (value !== undefined) expect(copy[field as keyof GameState], field).toBe(value);
    }
  });
});
