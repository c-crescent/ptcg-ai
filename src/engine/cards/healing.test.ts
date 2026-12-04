import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { CARD_LIST } from '../../cards/data';
import { canReturnFromDiscard } from '../helpers';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from '../testUtils';
import type { CardDef, GameState } from '../types';

const mon: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
};

function setup(
  name: string,
  { active = 0, bench = [] as number[], discard = [] as string[] } = {},
) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', makeMon(mon, { damageCounters: active }));
  state = withBench(
    state,
    'player',
    bench.map((damageCounters) => makeMon(mon, { damageCounters })),
  );
  state.players.player.hand = [id];
  state.players.player.discard = discard;
  return { state, id };
}
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: 'player', picks });
const damage = (state: GameState, slot: 'active' | number) =>
  (slot === 'active' ? state.players.player.active! : state.players.player.bench[slot])
    .damageCounters * 10;

describe('Poké Vital A', () => {
  it('heals 150 from a chosen damaged Pokémon, Active or Benched', () => {
    const { state, id } = setup('Poké Vital A', { active: 20, bench: [0, 5] });
    const asked = play(state, id);
    expect(asked.pendingChoice!.options).toHaveLength(2); // only damaged Pokémon
    const done = choose(asked, [1]);
    expect(damage(done, 1)).toBe(0); // the Benched one picked
    expect(damage(done, 'active')).toBe(200); // the Active one is untouched
  });

  it('heals 150, and keeps the rest of the damage', () => {
    const { state, id } = setup('Poké Vital A', { active: 20 });
    expect(damage(play(state, id), 'active')).toBe(50);
  });

  it('needs a damaged Pokémon', () => {
    const { state, id } = setup('Poké Vital A', { bench: [0] });
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/damaged/);
  });

  it("can't be put back into the hand from the discard pile", () => {
    expect(canReturnFromDiscard(cardNamed('Poké Vital A').id)).toBe(false);
    expect(canReturnFromDiscard(cardNamed('Tasty Rice Ball').id)).toBe(true);
  });

  it('the bot heals the most damaged Pokémon', () => {
    const { state, id } = setup('Poké Vital A', { active: 4, bench: [9, 2] });
    const asked = play(state, id);
    const done = applyAction(asked, chooseAction(asked, 'player'));
    expect(damage(done, 0)).toBe(0);
  });
});

describe('Tasty Rice Ball', () => {
  it('heals 30 from the Active Pokémon', () => {
    const { state, id } = setup('Tasty Rice Ball', { active: 12 });
    expect(damage(play(state, id), 'active')).toBe(90);
  });

  it('30 more for each other Tasty Rice Ball in the discard pile', () => {
    const rice = cardNamed('Tasty Rice Ball').id;
    const { state, id } = setup('Tasty Rice Ball', { active: 12, discard: [rice, rice] });
    expect(damage(play(state, id), 'active')).toBe(30);
  });

  it('the card being played does not count', () => {
    const { state, id } = setup('Tasty Rice Ball', { active: 12 });
    const done = play(state, id);
    expect(damage(done, 'active')).toBe(90);
    expect(done.players.player.discard).toContain(id);
  });

  it('needs damage on the Active Pokémon', () => {
    const { state, id } = setup('Tasty Rice Ball', { bench: [5] });
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/no damage/);
  });
});

describe('Batch B1: Potions and healing Supporters', () => {
  const typed = (type: CardDef['type'], name?: string): CardDef => ({
    ...mon,
    type,
    ...(name ? { name } : {}),
  });
  const put = (
    state: GameState,
    active: CardDef,
    counters: number,
    bench: [CardDef, number][] = [],
  ) => {
    state = withActive(state, 'player', makeMon(active, { damageCounters: counters }));
    return withBench(
      state,
      'player',
      bench.map(([card, damageCounters]) => makeMon(card, { damageCounters })),
    );
  };
  const unavailable = (state: GameState, id: string) =>
    trainerUnavailableReason(state, 'player', id);

  it('Potion heals 30 from a chosen Pokémon and needs damage', () => {
    const { state, id } = setup('Potion', { active: 5, bench: [5] });
    const asked = play(state, id);
    expect(damage(choose(asked, [1]), 0)).toBe(20);
    expect(damage(choose(asked, [1]), 'active')).toBe(50);
    expect(unavailable(setup('Potion').state, id)).toMatch(/damaged/);
  });

  it('Super Potion heals 60 and discards an Energy from that Pokémon', () => {
    const { state, id } = setup('Super Potion', { active: 8 });
    const fire = basicEnergyOf('Fire')!.id;
    const water = basicEnergyOf('Water')!.id;
    state.players.player.active!.energyCards = [fire, water];
    const asked = play(state, id);
    expect(damage(asked, 'active')).toBe(20);
    expect(asked.pendingChoice?.options).toHaveLength(2);
    const done = choose(asked, [1]);
    expect(done.players.player.active!.energyCards).toEqual([fire]);
    expect(done.players.player.discard).toContain(water);
  });

  it('Super Potion with a single Energy discards it without asking, and with none just heals', () => {
    const one = setup('Super Potion', { active: 8 });
    one.state.players.player.active!.energyCards = [basicEnergyOf('Fire')!.id];
    const done = play(one.state, one.id);
    expect(done.pendingChoice).toBeFalsy();
    expect(done.players.player.active!.energyCards).toEqual([]);
    const none = setup('Super Potion', { active: 8 });
    const healed = play(none.state, none.id);
    expect(damage(healed, 'active')).toBe(20);
    expect(healed.pendingChoice).toBeFalsy();
  });

  it('Dragon Elixir heals 60 from an Active [N] Pokémon only', () => {
    const { state, id } = setup('Dragon Elixir');
    expect(unavailable(put(state, typed('Dragon'), 0), id)).toMatch(/damaged/);
    expect(unavailable(put(state, typed('Fire'), 8), id)).toMatch(/damaged/);
    expect(damage(play(put(state, typed('Dragon'), 8), id), 'active')).toBe(20);
  });

  it("Arven's Sandwich heals 30, or 100 from an Arven's Pokémon", () => {
    const { state, id } = setup("Arven's Sandwich");
    expect(damage(play(put(state, mon, 15), id), 'active')).toBe(120);
    expect(
      damage(play(put(state, typed('Colorless', "Arven's Mabosstiff"), 15), id), 'active'),
    ).toBe(50);
    expect(unavailable(put(state, mon, 0), id)).toMatch(/no damage/);
  });

  it("Lumiose Galette heals 20 and removes a Special Condition of the player's pick", () => {
    const { state, id } = setup('Lumiose Galette', { active: 5 });
    state.players.player.active!.status = ['Poisoned', 'Burned'];
    const asked = play(state, id);
    expect(damage(asked, 'active')).toBe(30);
    const done = choose(asked, [1]);
    expect(done.players.player.active!.status).toEqual(['Poisoned']);
  });

  it('Lumiose Galette: a lone condition goes without asking; either damage or a condition is enough', () => {
    const { state, id } = setup('Lumiose Galette');
    expect(unavailable(state, id)).toMatch(/no damage or Special Condition/);
    state.players.player.active!.status = ['Asleep'];
    const done = play(state, id);
    expect(done.pendingChoice).toBeFalsy();
    expect(done.players.player.active!.status).toEqual([]);
  });

  it('Cook heals 70 from the Active Pokémon', () => {
    const { state, id } = setup('Cook', { active: 9 });
    expect(damage(play(state, id), 'active')).toBe(20);
    expect(unavailable(setup('Cook', { bench: [5] }).state, id)).toMatch(/no damage/);
  });

  it('Fennel heals 40 from each of your Pokémon', () => {
    const { state, id } = setup('Fennel', { active: 5, bench: [2, 0, 9] });
    const done = play(state, id);
    expect(
      [done.players.player.active!, ...done.players.player.bench].map((p) => p.damageCounters),
    ).toEqual([1, 0, 0, 5]);
    expect(unavailable(setup('Fennel').state, id)).toMatch(/damaged/);
  });

  it('Jacinthe heals 150 from a chosen [P] Pokémon', () => {
    const { state, id } = setup('Jacinthe');
    const ready = put(state, typed('Fire'), 20, [
      [typed('Psychic'), 20],
      [typed('Psychic'), 0],
    ]);
    const asked = play(ready, id);
    // Only one [P] Pokémon is damaged: no question.
    expect(asked.pendingChoice).toBeFalsy();
    expect(damage(asked, 0)).toBe(50);
    expect(unavailable(put(state, typed('Fire'), 20), id)).toMatch(/\[P\]/);
  });

  it("Clemont's Quick Wit heals 60 from each [L] Pokémon", () => {
    const { state, id } = setup("Clemont's Quick Wit");
    const ready = put(state, typed('Lightning'), 9, [
      [typed('Fire'), 9],
      [typed('Lightning'), 4],
    ]);
    const done = play(ready, id);
    expect(damage(done, 'active')).toBe(30);
    expect(damage(done, 0)).toBe(90);
    expect(damage(done, 1)).toBe(0);
  });

  it('Grisham heals 50 from every Pokémon of both players', () => {
    const { state, id } = setup('Grisham');
    let ready = put(state, mon, 8, [[mon, 3]]);
    ready = withActive(ready, 'bot', makeMon(mon, { damageCounters: 7 }));
    ready = withBench(ready, 'bot', [makeMon(mon, { damageCounters: 2 })]);
    const done = play(ready, id);
    expect(damage(done, 'active')).toBe(30);
    expect(damage(done, 0)).toBe(0);
    expect(done.players.bot.active!.damageCounters).toBe(2);
    expect(done.players.bot.bench[0].damageCounters).toBe(0);
  });

  it("Grisham is playable when only the opponent's Pokémon are damaged", () => {
    const { state, id } = setup('Grisham');
    const ready = withActive(state, 'bot', makeMon(mon, { damageCounters: 3 }));
    expect(unavailable(ready, id)).toBeNull();
    expect(unavailable(state, id)).toMatch(/No Pokémon/);
  });

  it('Pokémon Center Lady heals 60 and removes every Special Condition from 1 Pokémon', () => {
    const { state, id } = setup('Pokémon Center Lady', { active: 8 });
    state.players.player.active!.status = ['Poisoned', 'Burned'];
    const done = play(state, id);
    expect(damage(done, 'active')).toBe(20);
    expect(done.players.player.active!.status).toEqual([]);
    const clean = setup('Pokémon Center Lady');
    expect(unavailable(clean.state, clean.id)).toMatch(/damaged or has/);
    clean.state.players.player.active!.status = ['Confused'];
    expect(unavailable(clean.state, clean.id)).toBeNull();
  });

  it("Bianca's Devotion heals everything from a Pokémon with 30 HP or less left", () => {
    const { state, id } = setup("Bianca's Devotion");
    const low: CardDef = { ...mon, hp: 100 };
    const ready = put(state, low, 8, [
      [low, 7],
      [low, 2],
    ]);
    const asked = play(ready, id);
    expect(asked.pendingChoice?.options).toHaveLength(2);
    const done = choose(asked, [1]);
    expect(done.players.player.bench[0].damageCounters).toBe(0);
    expect(done.players.player.active!.damageCounters).toBe(8);
    expect(unavailable(put(state, low, 6), id)).toMatch(/30 HP/);
  });

  it('the bot plays the Potions and answers every choice legally', () => {
    for (const name of ['Potion', 'Jacinthe', 'Pokémon Center Lady', "Bianca's Devotion"]) {
      const { state, id } = setup(name, { active: 9, bench: [9] });
      state.players.player.bench[0].card = { ...mon, hp: 100, type: 'Psychic' };
      state.players.player.active!.card = { ...mon, hp: 100, type: 'Psychic' };
      const asked = play(state, id);
      expect(asked.pendingChoice).toBeTruthy();
      const done = applyAction(asked, chooseAction(asked, 'player'));
      expect(done.pendingChoice).toBeFalsy();
    }
  });
});
