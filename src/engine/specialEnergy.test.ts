import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { abilityUnavailableReason } from './abilities';
import { applyAction, canPayCost, type Action } from './actions';
import { CARD_LIST } from '../cards/data';
import { effectiveHp, energyOn } from './passives';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';

const prism = cardNamed('Prism Energy').id;
const boomerang = cardNamed('Boomerang Energy').id;
const growing = cardNamed('Growing Grass Energy').id;
const grass = basicEnergyOf('Grass')!.id;
const water = basicEnergyOf('Water')!.id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
};
const stage1: CardDef = { ...plain, subtypes: ['Stage 1'] };

function game(active: PokemonInPlay, defender = makeMon(plain)): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', [makeMon(plain)]);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState, name: string) =>
  act(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: state.players.player.active!.card.attacks!.findIndex((a) => a.name === name),
  });

describe('Prism Energy', () => {
  const provided = (card: CardDef) => {
    const state = game(makeMon(card, { energyCards: [prism] }));
    return energyOn(state, state.players.player.active!);
  };

  it('counts as every type on a Basic Pokémon, Colorless otherwise', () => {
    expect(provided(plain)).toEqual(['Any']);
    expect(provided(stage1)).toEqual(['Colorless']);
  });

  it('pays one Energy of any type, and only one', () => {
    expect(canPayCost(['Any'], ['Fire'])).toBe(true);
    expect(canPayCost(['Any'], ['Fire', 'Water'])).toBe(false);
    // The exact type is used first, leaving the rainbow for the other.
    expect(canPayCost(['Any', 'Fire'], ['Fire', 'Water'])).toBe(true);
    expect(canPayCost(['Fire', 'Any'], ['Water', 'Fire'])).toBe(true);
  });

  it('drops to Colorless when the Pokémon evolves', () => {
    const charcadet = cardNamed('Charcadet');
    const evolution = CARD_LIST.find((c) => c.evolvesFrom === 'Charcadet')!;
    let state = game(makeMon(charcadet, { energyCards: [prism] }));
    state = withHand(state, 'player', [evolution.id]);
    const done = act(state, {
      type: 'Evolve',
      player: 'player',
      cardId: evolution.id,
      target: 'active',
    });
    expect(energyOn(done, done.players.player.active!)).toEqual(['Colorless']);
  });

  it('counts for "[D] Energy attached" and for type counts', () => {
    const munkidori = cardNamed('Munkidori');
    const state = game(makeMon(munkidori, { energyCards: [prism], damageCounters: 2 }));
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toBeNull();
    // Syrup Storm: 30 + 30 for each [G], the rainbow included (Hydrapple ex is Stage 2; the Prism is not on it).
    const hydrapple = cardNamed('Hydrapple ex', 'Syrup Storm');
    const storm = game(makeMon(hydrapple, { energyCards: [water, water] }));
    storm.players.player.bench = [makeMon(plain, { energyCards: [prism] })];
    expect(attack(storm, 'Syrup Storm').players.bot.active!.damageCounters).toBe(6);
  });

  it('is Metal to Metallic Hammer when Mew borrows it, and is discarded', () => {
    const metal = basicEnergyOf('Metal')!.id;
    const state = game(makeMon(cardNamed('Mew ex'), { energyCards: [metal, metal, metal, prism] }));
    state.players.player.bench = [makeMon(cardNamed('Metagross', 'Metallic Hammer'))];
    const index = state.players.player.bench[0].card.attacks!.findIndex(
      (a) => a.name === 'Metallic Hammer',
    );
    const asked = act(state, {
      type: 'Attack',
      player: 'player',
      attackIndex: index,
      benchSource: 0,
    });
    const done = act(asked, { type: 'ResolveConfirm', player: 'player', yes: true });
    expect(done.players.player.active!.energyCards).toHaveLength(1);
  });
});

describe('Growing Grass Energy', () => {
  it('gives a [G] Pokémon +20 HP for each, and nobody else', () => {
    const hp = (type: 'Grass' | 'Fire', energyCards: string[]) => {
      const state = game(makeMon({ ...plain, type, hp: 100 }, { energyCards }));
      return effectiveHp(state, state.players.player.active!);
    };
    expect(hp('Grass', [growing])).toBe(120);
    expect(hp('Grass', [growing, growing])).toBe(140);
    expect(hp('Fire', [growing])).toBe(100);
    expect(hp('Grass', [grass])).toBe(100);
  });

  it('is not Basic, so Wild Growth does not double it', () => {
    const state = game(makeMon(plain, { energyCards: [growing] }));
    state.players.player.bench = [makeMon(cardNamed('Meganium'))];
    expect(energyOn(state, state.players.player.active!)).toEqual(['Grass']);
  });
});

describe('Boomerang Energy', () => {
  const kyurem = cardNamed('Kyurem', 'Trifrost');
  const cost = energyFor(kyurem.attacks![0].cost);

  it('comes back after an attack discards it', () => {
    const done = attack(game(makeMon(kyurem, { energyCards: [...cost, boomerang] })), 'Trifrost');
    expect(done.players.player.active!.energyCards).toEqual([boomerang]);
    expect(done.players.player.discard).not.toContain(boomerang);
    expect(done.turn).toBe('bot');
  });

  it('is back before Handheld Fan looks, so the Fan can move it', () => {
    const state = game(
      makeMon(kyurem, { energyCards: [...cost, boomerang] }),
      makeMon(plain, { tools: [cardNamed('Handheld Fan').id] }),
    );
    state.players.player.bench = [makeMon(plain)];
    const done = attack(state, 'Trifrost');
    expect(done.players.player.bench[0].energyCards).toEqual([boomerang]);
  });

  it('comes back to Slowking when it copies the discard', () => {
    const slowking = cardNamed('Slowking', 'Seek Inspiration');
    const state = game(
      makeMon(slowking, { energyCards: [...energyFor(['Psychic', 'Colorless']), boomerang] }),
    );
    state.players.player.deck.unshift(kyurem.id);
    const done = attack(state, 'Seek Inspiration');
    expect(done.players.player.active!.energyCards).toEqual([boomerang]);
  });

  it('stays discarded when something else discards it', () => {
    const state = game(makeMon(plain, { energyCards: [boomerang] }));
    state.players.player.active!.card = { ...plain, retreat: 1 };
    state.players.player.bench = [makeMon(plain)];
    const done = act(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(done.players.player.discard).toContain(boomerang);
  });
});
