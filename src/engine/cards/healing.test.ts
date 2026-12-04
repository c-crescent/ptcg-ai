import { describe, expect, it } from 'vitest';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { CARD_LIST } from '../../cards/data';
import { canReturnFromDiscard } from '../helpers';
import { advanceTo, cardNamed, mainState, makeMon, withActive, withBench } from '../testUtils';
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
