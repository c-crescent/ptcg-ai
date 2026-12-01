import { beforeEach, describe, expect, it } from 'vitest';
import { clearQueryHandlers, registerQueryHandler } from './query';
import { computeAttackDamage, isKnockedOut, remainingHp } from './damage';
import type { Attack, GameState, PokemonInPlay } from './types';

const state = {} as GameState;

function mon(overrides: Partial<PokemonInPlay> & Pick<PokemonInPlay, 'card'>): PokemonInPlay {
  return {
    instanceId: 'x',
    damageCounters: 0,
    energyCards: [],
    evolvedFrom: [],
    status: [],
    turnPlayed: 1,
    tools: [],
    ...overrides,
  };
}

function attack(overrides: Partial<Attack> = {}): Attack {
  return { name: 'Test', cost: [], damage: 30, ...overrides };
}

beforeEach(() => clearQueryHandlers());

describe('computeAttackDamage', () => {
  it('returns base damage with no modifiers', () => {
    const attacker = mon({ card: { id: 'a', name: 'A', supertype: 'Pokemon', type: 'Fire' } });
    const defender = mon({ card: { id: 'b', name: 'B', supertype: 'Pokemon' } });
    expect(computeAttackDamage(attack(), attacker, defender, state)).toBe(30);
  });

  it('doubles damage when the defender is weak to the attacker type', () => {
    const attacker = mon({ card: { id: 'a', name: 'A', supertype: 'Pokemon', type: 'Fire' } });
    const defender = mon({ card: { id: 'b', name: 'B', supertype: 'Pokemon', weakness: 'Fire' } });
    expect(computeAttackDamage(attack(), attacker, defender, state)).toBe(60);
  });

  it('subtracts resistance', () => {
    const attacker = mon({ card: { id: 'a', name: 'A', supertype: 'Pokemon', type: 'Fire' } });
    const defender = mon({
      card: { id: 'b', name: 'B', supertype: 'Pokemon', resistance: 'Fire' },
    });
    expect(computeAttackDamage(attack({ damage: 50 }), attacker, defender, state)).toBe(20);
  });

  it('ignores weakness when the attack says so', () => {
    const attacker = mon({ card: { id: 'a', name: 'A', supertype: 'Pokemon', type: 'Fire' } });
    const defender = mon({ card: { id: 'b', name: 'B', supertype: 'Pokemon', weakness: 'Fire' } });
    expect(computeAttackDamage(attack({ ignoreWeakness: true }), attacker, defender, state)).toBe(
      30,
    );
  });

  it('applies prevention hooks', () => {
    registerQueryHandler<number>('preventedDamages', () => 20);
    const attacker = mon({ card: { id: 'a', name: 'A', supertype: 'Pokemon', type: 'Fire' } });
    const defender = mon({ card: { id: 'b', name: 'B', supertype: 'Pokemon' } });
    expect(computeAttackDamage(attack(), attacker, defender, state)).toBe(10);
  });

  it('never returns negative damage', () => {
    registerQueryHandler<number>('preventedDamages', () => 999);
    const attacker = mon({ card: { id: 'a', name: 'A', supertype: 'Pokemon', type: 'Water' } });
    const defender = mon({ card: { id: 'b', name: 'B', supertype: 'Pokemon' } });
    expect(computeAttackDamage(attack(), attacker, defender, state)).toBe(0);
  });
});

describe('HP helpers', () => {
  it('computes remaining HP and knockout from damage counters', () => {
    const pokemon = mon({
      card: { id: 'a', name: 'A', supertype: 'Pokemon', hp: 60 },
      damageCounters: 5,
    });
    expect(remainingHp(pokemon)).toBe(10);
    expect(isKnockedOut(pokemon)).toBe(false);
    pokemon.damageCounters = 6;
    expect(isKnockedOut(pokemon)).toBe(true);
  });
});
