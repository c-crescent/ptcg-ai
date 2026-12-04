import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from '../testUtils';
import type { GameState } from '../types';

const abra = cardNamed('Abra');
const kadabra = cardNamed('Kadabra');
const alakazam = cardNamed('Alakazam');

/** The player's turn with an Alakazam (from Abra and Kadabra) as Active. */
function setup() {
  let state = structuredClone(advanceTo(mainState('bot'), 6));
  const id = cardNamed('Strange Timepiece').id;
  const mon = makeMon(alakazam, { damageCounters: 3 });
  mon.evolvedFrom = [abra.id, kadabra.id];
  mon.turnPlayed = state.turnNumber - 2;
  mon.status = ['Confused'];
  mon.energyCards = [basicEnergyOf('Psychic')!.id];
  state = withActive(state, 'player', mon);
  state = withBench(state, 'player', [makeMon(abra)]);
  state.players.player.hand = [id];
  return { state, id };
}
const play = (state: GameState, id: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId: id });
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: 'player', picks });

describe('Strange Timepiece', () => {
  it('devolves by 1: the Stage 2 goes to the hand, damage and Energy stay, conditions end', () => {
    const { state, id } = setup();
    // The only evolved [P] Pokémon is chosen without asking; then how far.
    const asked = play(state, id);
    expect(asked.pendingChoice?.options).toHaveLength(2);
    const done = choose(asked, [0]);
    const mon = done.players.player.active!;
    expect(mon.card.name).toBe('Kadabra');
    expect(mon.evolvedFrom).toEqual([abra.id]);
    expect(mon.damageCounters).toBe(3);
    expect(mon.energyCards).toHaveLength(1);
    expect(mon.status).toEqual([]);
    expect(done.players.player.hand).toEqual([alakazam.id]);
  });

  it("devolves all the way to the Basic, and it can't evolve again this turn", () => {
    const { state, id } = setup();
    const done = choose(play(state, id), [1]);
    const mon = done.players.player.active!;
    expect(mon.card.name).toBe('Abra');
    expect(mon.evolvedFrom).toEqual([]);
    expect(done.players.player.hand.sort()).toEqual([alakazam.id, kadabra.id].sort());
    const again = applyAction(done, {
      type: 'Evolve',
      player: 'player',
      cardId: kadabra.id,
      target: 'active',
    });
    expect(again).toBe(done);
  });

  it('a Pokémon left with more damage than its HP is Knocked Out', () => {
    const { state, id } = setup();
    state.players.player.active!.damageCounters = (abra.hp ?? 50) / 10;
    const done = choose(play(state, id), [1]);
    expect(done.players.player.active?.card.name).not.toBe('Abra');
    expect(done.players.player.discard).toContain(abra.id);
  });

  it('needs an evolved [P] Pokémon', () => {
    const { state, id } = setup();
    state.players.player.active = makeMon(abra);
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/evolved \[P\]/);
  });

  it('the bot answers its choices', () => {
    const { state, id } = setup();
    const asked = play(state, id);
    const done = applyAction(asked, chooseAction(asked, 'player'));
    expect(done.pendingChoice).toBeFalsy();
    expect(done.players.player.active!.card.name).toBe('Kadabra');
  });
});
