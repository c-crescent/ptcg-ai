import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { inflictStatus } from './status';
import { advanceTo, basicEnergyOf, cardNamed, mainState, makeMon, withActive, withHand } from './testUtils';
import type { CardDef, GameState } from './types';

const water = basicEnergyOf('Water')!.id;
const bubbly = cardNamed('Bubbly Water Energy').id;
const froslass = cardNamed('Mega Froslass ex', 'Absolute Snow');
const big = (card: CardDef): CardDef => ({ ...card, hp: 990, weakness: undefined, resistance: undefined });
const target = big(cardNamed('Snorunt'));

/** The player's turn 4: Mega Froslass ex with 3 Energy against a 990-HP Snorunt. */
function game(defender: CardDef = target, defenderEnergy: string[] = []): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon(froslass, { energyCards: [water, water, water] }));
  return withActive(state, 'bot', makeMon(defender, { energyCards: defenderEnergy }));
}
const attack = (state: GameState, attackIndex: number) => {
  const next = applyAction(state, { type: 'Attack', player: 'player', attackIndex });
  expect(next).not.toBe(state);
  return next;
};

describe('Mega Froslass ex', () => {
  it('Resentful Refrain does 50 for each card in the opponent hand', () => {
    const hand = Array(4).fill(water);
    const state = attack(withHand(game(), 'bot', hand), 0);
    expect(state.players.bot.active!.damageCounters).toBe(20);
  });

  it('Resentful Refrain does nothing against an empty hand', () => {
    const state = attack(withHand(game(), 'bot', []), 0);
    expect(state.players.bot.active!.damageCounters).toBe(0);
  });

  it('Absolute Snow does 150 and puts the Defending Pokémon to sleep', () => {
    const state = attack(game(), 1);
    expect(state.players.bot.active!.damageCounters).toBe(15);
    // The Pokémon Checkup right after may wake it with a coin flip, so read the log.
    expect(state.log).toContain('Snorunt is now Asleep.');
  });
});

describe('Bubbly Water Energy', () => {
  it('keeps a Water Pokémon from being put to sleep', () => {
    const state = attack(game(big(froslass), [bubbly]), 1);
    expect(state.players.bot.active!.damageCounters).toBe(15);
    expect(state.players.bot.active!.status).toEqual([]);
    expect(state.log.some((line) => line.includes('is now Asleep'))).toBe(false);
  });

  it('does not protect a Pokémon that is not Water', () => {
    const lopunny = big(cardNamed('Mega Lopunny ex'));
    const state = attack(game(lopunny, [bubbly]), 1);
    expect(state.log).toContain('Mega Lopunny ex is now Asleep.');
  });

  it('provides Water Energy', () => {
    expect(cardNamed('Bubbly Water Energy').provides).toBe('Water');
  });

  it('cures a Water Pokémon of its Special Conditions once attached', () => {
    let state = structuredClone(advanceTo(mainState('player'), 3));
    state = withActive(state, 'player', makeMon(big(froslass)));
    inflictStatus(state, 'player', 'Poisoned');
    inflictStatus(state, 'player', 'Confused');
    expect(state.players.player.active!.status).toHaveLength(2);
    state = withHand(state, 'player', [bubbly]);
    state = applyAction(state, { type: 'AttachEnergy', player: 'player', cardId: bubbly, target: 'active' });
    expect(state.players.player.active!.energyCards).toContain(bubbly);
    expect(state.players.player.active!.status).toEqual([]);
  });
});
