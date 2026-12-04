import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { CARD_LIST } from '../../cards/data';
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

const basic = (c: CardDef) => (c.subtypes ?? []).includes('Basic');
const pokemon = (test: (c: CardDef) => boolean): CardDef =>
  CARD_LIST.find((c) => c.supertype === 'Pokemon' && test(c))!;
const fireMon = pokemon((c) => basic(c) && c.type === 'Fire' && !c.tags?.length);
const colorless = pokemon((c) => basic(c) && c.type === 'Colorless');
const tera = pokemon((c) => c.tags?.includes('Tera') === true);
const future = pokemon((c) => c.name.startsWith('Iron '));
const metal = pokemon((c) => basic(c) && c.type === 'Metal');
const energy = (type: Parameters<typeof basicEnergyOf>[0]) => basicEnergyOf(type)!.id;
const fire = energy('Fire');
const water = energy('Water');
const metalEnergy = energy('Metal');
const grass = energy('Grass');

function setup(
  name: string,
  {
    active = fireMon,
    bench = [] as CardDef[],
    discard = [] as string[],
    deck = [] as string[],
  } = {},
) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', makeMon(active));
  state = withBench(
    state,
    'player',
    bench.map((card) => makeMon(card)),
  );
  state.players.player.hand = [id];
  state.players.player.discard = discard;
  state.players.player.deck = deck;
  return { state, id };
}
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: 'player', picks });
const take = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
const reason = (name: string, options?: Parameters<typeof setup>[1]) => {
  const { state, id } = setup(name, options);
  return trainerUnavailableReason(state, 'player', id);
};
const energyOf = (state: GameState, slot: 'active' | number) =>
  (slot === 'active' ? state.players.player.active! : state.players.player.bench[slot]).energyCards;

describe('Glass Trumpet', () => {
  const options = {
    active: tera,
    bench: [colorless, colorless, fireMon],
    discard: [fire, water, grass],
  };

  it('needs a Tera Pokémon in play, a Benched [C] Pokémon and Energy in the discard pile', () => {
    expect(reason('Glass Trumpet', options)).toBeNull();
    expect(reason('Glass Trumpet', { ...options, active: fireMon })).toMatch(/Tera/);
    expect(reason('Glass Trumpet', { ...options, bench: [fireMon] })).toMatch(/Benched \[C\]/);
    expect(reason('Glass Trumpet', { ...options, discard: [] })).toMatch(/No basic Energy/);
  });

  it('attaches a chosen Basic Energy to each of up to 2 Benched [C] Pokémon', () => {
    const { state, id } = setup('Glass Trumpet', options);
    const choosing = play(state, id);
    expect(choosing.pendingChoice!.options).toHaveLength(2); // only the [C] ones
    let next = choose(choosing, [0, 1]);
    next = choose(next, [1]); // water to the first
    next = choose(next, [1]); // then grass (now at index 1) to the second
    expect(energyOf(next, 0)).toEqual([water]);
    expect(energyOf(next, 1)).toEqual([grass]);
    expect(next.players.player.discard).toEqual(expect.arrayContaining([fire]));
    expect(next.pendingChoice).toBeNull();
  });

  it('with one target, one Energy', () => {
    const { state, id } = setup('Glass Trumpet', options);
    const next = choose(choose(play(state, id), [0]), [0]);
    expect(energyOf(next, 0)).toEqual([fire]);
    expect(next.pendingChoice).toBeNull();
  });

  it('stops when the discard pile runs out of Basic Energy', () => {
    const { state, id } = setup('Glass Trumpet', { ...options, discard: [fire] });
    const next = choose(choose(play(state, id), [0, 1]), [0]);
    expect(next.pendingChoice).toBeNull();
    expect(energyOf(next, 0)).toEqual([fire]);
    expect(energyOf(next, 1)).toEqual([]);
  });

  it('the bot answers every question', () => {
    const { state, id } = setup('Glass Trumpet', options);
    let next = play(state, id);
    for (let i = 0; i < 4 && (next.pendingChoice || next.pendingSearch); i += 1) {
      const after = applyAction(next, chooseAction(next, 'player'));
      expect(after).not.toBe(next);
      next = after;
    }
    expect(next.pendingChoice).toBeNull();
  });
});

describe('Reboot Pod', () => {
  it('an Energy for each Future Pokémon, the player choosing which', () => {
    const { state, id } = setup('Reboot Pod', {
      active: future,
      bench: [fireMon, future],
      discard: [fire, water, grass],
    });
    let next = play(state, id);
    next = choose(next, [2]);
    next = choose(next, [0]);
    expect(energyOf(next, 'active')).toEqual([grass]);
    expect(energyOf(next, 1)).toEqual([fire]);
    expect(energyOf(next, 0)).toEqual([]);
    expect(next.pendingChoice).toBeNull();
  });

  it('needs a Future Pokémon and a Basic Energy in the discard pile', () => {
    expect(reason('Reboot Pod', { discard: [fire] })).toMatch(/Future/);
    expect(reason('Reboot Pod', { active: future, discard: [] })).toMatch(/No basic Energy/);
  });
});

describe('Philippe', () => {
  const options = {
    active: fireMon,
    bench: [metal],
    discard: [metalEnergy, fire, metalEnergy, metalEnergy],
  };

  it('needs a [M] Pokémon and basic [M] Energy in the discard pile', () => {
    expect(reason('Philippe', options)).toBeNull();
    expect(reason('Philippe', { ...options, bench: [] })).toMatch(/\[M\] Pokémon/);
    expect(reason('Philippe', { ...options, discard: [fire] })).toMatch(/\[M\] Energy/);
  });

  it('attaches up to 2 basic [M] Energy to one [M] Pokémon', () => {
    const { state, id } = setup('Philippe', options);
    const choosing = play(state, id);
    // (The only [M] Pokémon is chosen for the player.)
    expect(choosing.pendingChoice!.options).toHaveLength(3);
    const next = choose(choosing, [0, 2]);
    expect(energyOf(next, 0)).toEqual([metalEnergy, metalEnergy]);
    expect(next.players.player.discard).toContain(fire);
  });

  it('the bot takes 2', () => {
    const { state, id } = setup('Philippe', options);
    let next = play(state, id);
    for (let i = 0; i < 3 && next.pendingChoice; i += 1)
      next = applyAction(next, chooseAction(next, 'player'));
    expect(energyOf(next, 0)).toHaveLength(2);
  });
});

describe('Energy Coin', () => {
  const run = (seed: number) => {
    const { state, id } = setup('Energy Coin', { deck: [fire, water, fireMon.id] });
    state.rngState = seed;
    return play(state, id);
  };
  const results = Array.from({ length: 80 }, (_, i) => run(i + 1));

  it('only two heads let it search', () => {
    const searched = results.filter((state) => state.pendingSearch);
    expect(searched.length).toBeGreaterThan(5);
    expect(searched.length).toBeLessThan(results.length - 5);
    for (const state of results.filter((s) => !s.pendingSearch)) {
      expect(state.pendingAttach).toBeNull();
    }
  });

  it('a Basic Energy found is attached to a Pokémon of the player’s choosing', () => {
    const state = results.find((s) => s.pendingSearch)!;
    expect(state.pendingSearch).toMatchObject({ destination: 'attach' });
    const held = take(state, [1]);
    expect(held.pendingAttach).toMatchObject({ cards: [water], count: 'one' });
    const done = applyAction(held, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 'active',
    });
    expect(energyOf(done, 'active')).toEqual([water]);
    expect(done.players.player.hand).toEqual([]);
  });

  it('finding nothing attaches nothing', () => {
    const state = results.find((s) => s.pendingSearch)!;
    const done = take(state, []);
    expect(done.pendingAttach).toBeNull();
  });
});

describe("Misty's Vitality", () => {
  const options = {
    active: fireMon,
    bench: [fireMon],
    deck: [water, water, fire, water, water, water],
  };

  it('attaches up to 4 Basic Water Energy to the chosen Pokémon, then the turn ends', () => {
    const { state, id } = setup("Misty's Vitality", options);
    const asked = play(state, id);
    expect(asked.pendingChoice!.options).toHaveLength(2);
    const looking = choose(asked, [1]);
    expect(looking.pendingSearch).toMatchObject({ destination: 'attach', attachTo: 0, max: 4 });
    const done = take(looking, [0, 1, 3, 4]);
    expect(energyOf(done, 0)).toEqual([water, water, water, water]);
    expect(energyOf(done, 'active')).toEqual([]);
    expect(done.turn).toBe('bot');
  });

  it('the turn ends even when no Water Energy is found', () => {
    const { state, id } = setup("Misty's Vitality", { ...options, deck: [fire] });
    expect(take(choose(play(state, id), [0]), []).turn).toBe('bot');
  });

  it('the bot answers both questions', () => {
    const { state, id } = setup("Misty's Vitality", options);
    let next = play(state, id);
    for (let i = 0; i < 2; i += 1) {
      const after = applyAction(next, chooseAction(next, 'player'));
      expect(after).not.toBe(next);
      next = after;
    }
    expect(next.turn).toBe('bot');
  });
});
