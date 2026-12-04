import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { canEvolve } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  apply,
  basicEnergyOf,
  damagingAttack,
  energyFor,
  isBasicPokemon,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState } from './types';

const byName = (name: string, basic?: boolean): CardDef =>
  CARD_LIST.find(
    (card) =>
      card.name === name &&
      card.supertype === 'Pokemon' &&
      (basic === undefined || isBasicPokemon(card) === basic),
  )!;

// A real two-card line, and a real three-card line, from the card data.
const stage1 = CARD_LIST.find(
  (card) => card.name === 'Ceruledge ex' && card.evolvesFrom === 'Charcadet',
)!;
const charcadet = byName('Charcadet', true);

const stage2 = CARD_LIST.find((card) => {
  if (!card.subtypes?.includes('Stage 2') || !card.evolvesFrom) return false;
  const middle = CARD_LIST.find(
    (c) => c.name === card.evolvesFrom && c.subtypes?.includes('Stage 1'),
  );
  return Boolean(middle?.evolvesFrom && byName(middle.evolvesFrom, true));
})!;
const middle = CARD_LIST.find(
  (c) => c.name === stage2.evolvesFrom && c.subtypes?.includes('Stage 1'),
)!;
const base = byName(middle.evolvesFrom!, true);

/** The player's turn 3 with a Charcadet in play since turn 1 and `hand` in hand. */
function evolveScenario(hand: string[]): GameState {
  let state = advanceTo(mainState('player'), 3);
  expect(state.turn).toBe('player');
  state = withActive(state, 'player', makeMon(charcadet, { turnPlayed: 1 }));
  return withHand(state, 'player', hand);
}

describe('evolution', () => {
  it('puts the Evolution on top, keeping damage, Energy and Tool and clearing conditions', () => {
    const fire = basicEnergyOf('Fire')!.id;
    let state = evolveScenario([stage1.id]);
    state = withActive(
      state,
      'player',
      makeMon(charcadet, {
        turnPlayed: 1,
        damageCounters: 3,
        energyCards: [fire, fire],
        tools: ['TOOL-1'],
        status: ['Poisoned', 'Asleep'],
      }),
    );
    state = withHand(state, 'player', [stage1.id]);

    state = apply(state, { type: 'Evolve', player: 'player', cardId: stage1.id, target: 'active' });
    const mon = state.players.player.active!;
    expect(mon.card.id).toBe(stage1.id);
    expect(mon.evolvedFrom).toEqual([charcadet.id]);
    expect(mon.damageCounters).toBe(3);
    expect(mon.energyCards).toEqual([fire, fire]);
    expect(mon.tools).toEqual(['TOOL-1']);
    expect(mon.status).toEqual([]);
    expect(mon.turnPlayed).toBe(state.turnNumber);
    expect(state.players.player.hand).not.toContain(stage1.id);
  });

  it('can evolve a Benched Pokemon', () => {
    let state = evolveScenario([stage1.id]);
    state = withBench(state, 'player', [makeMon(charcadet, { turnPlayed: 1 })]);
    state = apply(state, { type: 'Evolve', player: 'player', cardId: stage1.id, target: 0 });
    expect(state.players.player.bench[0].card.id).toBe(stage1.id);
  });

  it('needs an exact "Evolves from" name match and an Evolution card from the hand', () => {
    const state = evolveScenario([stage1.id, charcadet.id]);
    // Wrong target: a different Pokemon in the Active spot.
    const wrongTarget = withActive(
      state,
      'player',
      makeMon(byName('Solrock', true), { turnPlayed: 1 }),
    );
    expect(canEvolve(wrongTarget, 'player', stage1.id, 'active')).toBe(false);
    // A Basic Pokemon is not an Evolution card.
    expect(canEvolve(state, 'player', charcadet.id, 'active')).toBe(false);
    // Not in hand.
    expect(canEvolve(withHand(state, 'player', []), 'player', stage1.id, 'active')).toBe(false);
    // Empty target.
    expect(canEvolve(state, 'player', stage1.id, 3)).toBe(false);
    // The legitimate case.
    expect(canEvolve(state, 'player', stage1.id, 'active')).toBe(true);
  });

  it('is not allowed on the turn the Pokemon came into play', () => {
    let state = evolveScenario([stage1.id]);
    state = withActive(state, 'player', makeMon(charcadet, { turnPlayed: state.turnNumber }));
    expect(canEvolve(state, 'player', stage1.id, 'active')).toBe(false);
    expect(
      apply(state, { type: 'Evolve', player: 'player', cardId: stage1.id, target: 'active' }),
    ).toBe(state);
  });

  it('cannot evolve twice in one turn, but can on the next turn of that player', () => {
    let state = advanceTo(mainState('player'), 3);
    state = withActive(state, 'player', makeMon(base, { turnPlayed: 1 }));
    state = withHand(state, 'player', [middle.id, stage2.id]);
    state = apply(state, { type: 'Evolve', player: 'player', cardId: middle.id, target: 'active' });
    expect(state.players.player.active!.card.id).toBe(middle.id);
    // Stage 1 -> Stage 2 in the same turn is rejected: it is "new" in play.
    expect(canEvolve(state, 'player', stage2.id, 'active')).toBe(false);

    state = advanceTo(state, 5); // the player's next turn
    expect(state.turn).toBe('player');
    state = apply(state, { type: 'Evolve', player: 'player', cardId: stage2.id, target: 'active' });
    expect(state.players.player.active!.card.id).toBe(stage2.id);
    expect(state.players.player.active!.evolvedFrom).toEqual([base.id, middle.id]);
  });

  it("is not allowed on either player's first turn", () => {
    // Turn 1: the first player.
    let state = withActive(mainState('player'), 'player', makeMon(charcadet));
    state = withHand(state, 'player', [stage1.id]);
    expect(state.turnNumber).toBe(1);
    expect(canEvolve(state, 'player', stage1.id, 'active')).toBe(false);
    // Turn 2: the second player's first turn.
    state = withActive(nextTurn(state), 'bot', makeMon(charcadet));
    state = withHand(state, 'bot', [stage1.id]);
    expect(state.turnNumber).toBe(2);
    expect(canEvolve(state, 'bot', stage1.id, 'active')).toBe(false);
    // Turn 3 is fine.
    state = advanceTo(state, 3);
    state = withActive(state, 'player', makeMon(charcadet));
    state = withHand(state, 'player', [stage1.id]);
    expect(canEvolve(state, 'player', stage1.id, 'active')).toBe(true);
  });

  it('only the player whose turn it is can evolve', () => {
    let state = evolveScenario([stage1.id]);
    state = withActive(state, 'bot', makeMon(charcadet));
    state = withHand(state, 'bot', [stage1.id]);
    expect(canEvolve(state, 'bot', stage1.id, 'active')).toBe(false);
  });

  it('discards the whole stack, Energy and Tool when the evolved Pokemon is Knocked Out', () => {
    let state = advanceTo(mainState('bot'), 4);
    expect(state.turn).toBe('player');
    const attacker = byName('Solrock', true);
    const index = damagingAttack(attacker);
    state = withActive(
      state,
      'player',
      makeMon(attacker, { energyCards: energyFor(attacker.attacks![index].cost) }),
    );
    const fire = basicEnergyOf('Fire')!.id;
    state = withActive(
      state,
      'bot',
      makeMon(stage1, {
        damageCounters: 999,
        evolvedFrom: [charcadet.id],
        energyCards: [fire],
        tools: ['TOOL-9'],
      }),
    );
    state = withBench(state, 'bot', []);
    state = apply(state, { type: 'Attack', player: 'player', attackIndex: index });
    expect(state.players.bot.discard).toEqual(
      expect.arrayContaining([charcadet.id, stage1.id, fire, 'TOOL-9']),
    );
  });

  it('is done by the bot when it can', () => {
    let state = evolveScenario([stage1.id]);
    state = withHand(state, 'player', [stage1.id]);
    expect(chooseAction(state, 'player')).toEqual({
      type: 'Evolve',
      player: 'player',
      cardId: stage1.id,
      target: 'active',
    });
  });
});
