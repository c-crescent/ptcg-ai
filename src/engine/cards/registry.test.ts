import { afterEach, describe, expect, it } from 'vitest';
import { ATTACK_EFFECTS, TRAINER_EFFECTS } from '../effects';
import { registerEffects } from './registry';

describe('effect registry', () => {
  afterEach(() => {
    delete ATTACK_EFFECTS['Test Card|Test Attack'];
    delete TRAINER_EFFECTS['Test Trainer'];
  });

  it('adds a module’s effects to the registries the engine reads', () => {
    registerEffects({
      attacks: { 'Test Card|Test Attack': { damage: () => 7 } },
      trainers: { 'Test Trainer': { play: () => {} } },
    });
    expect(ATTACK_EFFECTS['Test Card|Test Attack']).toBeDefined();
    expect(TRAINER_EFFECTS['Test Trainer']).toBeDefined();
  });

  it('refuses a key that already has an effect', () => {
    expect(() => registerEffects({ attacks: { 'Dipplin|Coated Attack': {} } })).toThrow(
      /Duplicate attack effect/,
    );
  });
});
