import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, canEvolve, type Action } from './actions';
import { CARD_DB } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { GameState, PlayerId } from './types';

const turnState = (): GameState => {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  state.players.player.hand = [];
  return state;
};
const answer = (state: GameState, picks: number[], player: PlayerId = 'player') => {
  const next = applyAction(state, { type: 'ResolveChoice', player, picks } as Action);
  expect(next).not.toBe(state);
  return next;
};
const names = (ids: string[]) => ids.map((id) => CARD_DB[id].name);
const tome = named('Transformation Tome').id;
/** Play the Tome; a choice with only one option is made for the player. */
const swap = (state: GameState): GameState => {
  let next = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: tome });
  while (next.pendingChoice) next = answer(next, [0]);
  return next;
};

describe('Tatsugiri: Attract Customers', () => {
  const setup = (active: boolean) => {
    let state = turnState();
    const tatsu = makeMon(named('Tatsugiri'));
    const filler = makeMon(named('Abra'));
    state = withActive(state, 'player', active ? tatsu : filler);
    state = withBench(state, 'player', active ? [] : [tatsu]);
    state.players.player.deck = [...Array(6).fill(basicEnergyOf('Fire')!.id), named('Dawn').id];
    state.players.player.deck.splice(2, 0, named('Hilda').id);
    return state;
  };
  const use = (state: GameState, target: 'active' | number) =>
    applyAction(state, { type: 'UseAbility', player: 'player', target, abilityIndex: 0 });

  it('looks at the top 6, takes a Supporter, and shuffles the rest', () => {
    let state = use(setup(true), 'active');
    expect(state.pendingSearch!.scope).toEqual({ kind: 'top', count: 6 });
    const hilda = state.players.player.deck.findIndex((id) => CARD_DB[id].name === 'Hilda');
    state = applyAction(state, { type: 'ResolveSearch', player: 'player', picks: [hilda] });
    expect(names(state.players.player.hand)).toEqual(['Hilda']);
    expect(state.players.player.deck).toHaveLength(7);
  });

  it('cannot take a card beyond the top 6, and may find nothing', () => {
    const state = use(setup(true), 'active');
    const dawn = state.players.player.deck.findIndex((id) => CARD_DB[id].name === 'Dawn');
    const refused = applyAction(state, { type: 'ResolveSearch', player: 'player', picks: [dawn] });
    expect(refused.players.player.hand).toEqual([]);
    const none = applyAction(state, { type: 'ResolveSearch', player: 'player', picks: [] });
    expect(none.pendingSearch).toBeNull();
    expect(none.players.player.hand).toEqual([]);
  });

  it('is used once per turn and only in the Active Spot', () => {
    const state = setup(true);
    const used = use(state, 'active');
    const done = applyAction(used, { type: 'ResolveSearch', player: 'player', picks: [] });
    expect(use(done, 'active')).toBe(done);
    const benched = setup(false);
    expect(use(benched, 0)).toBe(benched);
  });
});

describe("N's Darmanitan", () => {
  const attackWith = (attackName: string, discard: string[], bench = 2) => {
    const card = named("N's Darmanitan", attackName);
    const index = card.attacks!.findIndex((a) => a.name === attackName);
    let state = turnState();
    const plain = { ...named('Abra'), hp: 990, weakness: undefined };
    state = withActive(
      state,
      'player',
      makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
    );
    state = withActive(state, 'bot', makeMon(plain));
    state = withBench(
      state,
      'bot',
      Array.from({ length: bench }, () => makeMon(plain)),
    );
    state.players.bot.discard = discard;
    return applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
  };
  const fire = basicEnergyOf('Fire')!.id;

  it('Back Draft does 30 for each Basic Energy in the opponent discard pile', () => {
    const done = attackWith('Back Draft', [fire, fire, fire, named('Dawn').id]);
    expect(done.players.bot.active!.damageCounters).toBe(9);
    expect(attackWith('Back Draft', []).players.bot.active!.damageCounters).toBe(0);
  });

  it('Flamebody Cannon discards its Energy and does 90 to a Benched Pokémon', () => {
    const done = attackWith('Flamebody Cannon', []);
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(done.players.bot.active!.damageCounters).toBe(9);
    expect(done.pendingChoice!.options).toHaveLength(2);
    const after = answer(done, [1]);
    expect(after.players.bot.bench.map((p) => p.damageCounters)).toEqual([0, 9]);
    expect(after.turn).toBe('bot');
  });

  it('Flamebody Cannon still discards the Energy with an empty Bench', () => {
    const done = attackWith('Flamebody Cannon', [], 0);
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(done.pendingChoice).toBeNull();
    expect(done.turn).toBe('bot');
  });
});

describe("N's Darumaka", () => {
  it('attacks for plain damage', () => {
    const card = named("N's Darumaka");
    expect(card.attacks!.map((a) => [a.name, a.damage])).toEqual([
      ['Rolling Tackle', 20],
      ['Flare', 50],
    ]);
  });
});

describe('Transformation Tome', () => {
  const play = (state: GameState) =>
    applyAction(state, { type: 'UseTrainer', player: 'player', cardId: tome });
  const setup = (hand: string[], oldTurn: number, discard = [named('Abra').id]) => {
    let state = turnState();
    const old = makeMon(named("N's Darumaka"), {
      turnPlayed: oldTurn,
      damageCounters: 3,
      energyCards: [basicEnergyOf('Fire')!.id],
      status: ['Poisoned'],
    });
    state = withActive(state, 'player', old);
    state = withBench(state, 'player', []);
    state.players.player.hand = hand;
    state.players.player.discard = discard;
    return { state, old };
  };

  it('needs 2 copies, a Basic in the discard pile and a Basic in play', () => {
    const one = setup([tome], 1).state;
    expect(play(one)).toBe(one);
    const noDiscard = setup([tome, tome], 1, []).state;
    expect(play(noDiscard)).toBe(noDiscard);
  });

  it('discards both copies and swaps, keeping everything on the Pokémon', () => {
    const { state, old } = setup([tome, tome], 1);
    const oldCard = old.card.id;
    const done = swap(state);
    const mon = done.players.player.active!;
    expect(mon.card.name).toBe('Abra');
    expect(mon.damageCounters).toBe(3);
    expect(mon.energyCards).toEqual(old.energyCards);
    expect(mon.status).toEqual(['Poisoned']);
    expect(mon.turnPlayed).toBe(1);
    expect(done.players.player.hand).toEqual([]);
    expect(done.players.player.discard).toEqual(expect.arrayContaining([oldCard, tome, tome]));
    expect(names(done.players.player.discard)).not.toContain('Abra');
    expect(done.pendingChoice).toBeNull();
  });

  it('the new Basic can evolve at once if the old one was there since an earlier turn', () => {
    const { state } = setup([tome, tome], 1);
    const kadabra = named('Kadabra').id;
    const done = swap(state);
    done.players.player.hand.push(kadabra);
    expect(canEvolve(done, 'player', kadabra, 'active')).toBe(true);
  });

  it('cannot evolve at once if the old one was played this turn', () => {
    const { state } = setup([tome, tome], 4);
    const kadabra = named('Kadabra').id;
    const done = swap(state);
    done.players.player.hand.push(kadabra);
    expect(canEvolve(done, 'player', kadabra, 'active')).toBe(false);
  });

  it('evolves from the new species, not the old one', () => {
    const { state } = setup([tome, tome], 1);
    const darmanitan = named("N's Darmanitan").id;
    const done = swap(state);
    done.players.player.hand.push(darmanitan);
    expect(canEvolve(done, 'player', darmanitan, 'active')).toBe(false);
  });

  it('cannot swap a Pokémon with an Evolution on it', () => {
    const { state } = setup([tome, tome], 1);
    state.players.player.active!.evolvedFrom = [named("N's Darumaka").id];
    state.players.player.active!.card = named("N's Darmanitan");
    expect(play(state)).toBe(state);
  });
});
