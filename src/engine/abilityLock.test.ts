import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { abilityUnavailableReason } from './abilities';
import { applyAction } from './actions';
import { CARD_LIST } from '../cards/data';
import {
  abilitiesActive,
  attackCostOf,
  borrowedAttacks,
  energyOn,
  retreatCostOf,
} from './passives';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';

const grass = basicEnergyOf('Grass')!.id;
const withAbility = (name: string) =>
  CARD_LIST.find((c) => c.name === name && (c.abilities?.length ?? 0) > 0)!;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  abilities: undefined,
  tags: undefined,
};
const thorns = () => makeMon(withAbility('Iron Thorns ex'));
const watchtower = cardNamed("Team Rocket's Watchtower").id;

function game(active: PokemonInPlay, bench: PokemonInPlay[], defender = makeMon(plain)): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', bench);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', [makeMon(plain)]);
}
const works = (state: GameState, slot: number) =>
  abilitiesActive(state, state.players.player.bench[slot]);

describe('Initialization (Iron Thorns ex)', () => {
  const side = () => [
    makeMon(withAbility('Fezandipiti ex')),
    makeMon(withAbility('Iron Leaves ex')),
    makeMon(withAbility('Lunatone')),
  ];

  it('while Active (on either side), only Rule Box Pokémon that are not Future lose Abilities', () => {
    const state = game(makeMon(plain), side(), thorns());
    expect([0, 1, 2].map((slot) => works(state, slot))).toEqual([false, true, true]);
    expect(abilityUnavailableReason(state, 'player', 0, 0)).toContain('Initialization');
    expect(abilitiesActive(state, state.players.bot.active!)).toBe(true); // itself Future
  });

  it('does nothing from the Bench', () => {
    expect(works(game(makeMon(plain), side().concat(thorns())), 0)).toBe(true);
  });

  it('takes Memory Helix away from Mew ex', () => {
    const mew = makeMon(cardNamed('Mew ex'));
    const free = game(mew, [makeMon(plain)]);
    expect(borrowedAttacks(free, free.players.player.active!).length).toBeGreaterThan(0);
    const locked = game(mew, [makeMon(plain)], thorns());
    expect(borrowedAttacks(locked, locked.players.player.active!)).toEqual([]);
  });
});

describe("Team Rocket's Watchtower", () => {
  it('takes Abilities from Colorless Pokémon only, passive ones included', () => {
    const kanga = makeMon(withAbility('Mega Kangaskhan ex'));
    const meganium = makeMon(cardNamed('Meganium'));
    const state = game(kanga, [meganium], makeMon(plain));
    state.stadium = watchtower;
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toContain('Watchtower');
    expect(works(state, 0)).toBe(true); // Grass: Wild Growth still doubles
    state.players.player.active!.energyCards = [grass];
    expect(energyOn(state, state.players.player.active!)).toHaveLength(2);
  });

  it('stops an on-play Ability from being offered', () => {
    const meowth = withAbility('Meowth ex');
    let state = withHand(game(makeMon(plain), []), 'player', [meowth.id]);
    state.stadium = watchtower;
    state = applyAction(state, { type: 'PlayBasicToBench', player: 'player', cardId: meowth.id });
    expect(state.players.player.bench).toHaveLength(1);
    expect(state.pendingConfirm).toBeNull();
  });

  it('leaves the Retreat Cost passives of other types alone', () => {
    const state = game(makeMon(plain), [makeMon(cardNamed('Latias ex', 'Eon Blade'))]);
    state.stadium = watchtower;
    expect(retreatCostOf(state, 'player', state.players.player.active!).cost).toBe(0); // Skyliner
  });
});

describe('Damp (Psyduck)', () => {
  const psyduck = () => makeMon(withAbility('Psyduck'));
  const dusknoir = () => makeMon(withAbility('Dusknoir'));
  const reason = (state: GameState) => abilityUnavailableReason(state, 'player', 0, 0);

  it('takes away Abilities that Knock Out their user, from either side and from the Bench', () => {
    expect(reason(game(makeMon(plain), [dusknoir()])) ?? '').not.toContain('Damp');
    expect(reason(game(makeMon(plain), [dusknoir(), psyduck()]))).toContain('Damp');
    expect(reason(game(makeMon(plain), [dusknoir()], psyduck()))).toContain('Damp');
  });

  it('leaves every other Ability alone', () => {
    const state = game(makeMon(plain), [makeMon(withAbility('Fezandipiti ex')), psyduck()]);
    expect(reason(state) ?? '').not.toContain('Damp');
    expect(works(state, 0)).toBe(true);
  });
});

describe('Plasma Bane (Kyurem)', () => {
  const kyurem = cardNamed('Kyurem');
  const colress = cardNamed("Colress's Tenacity").id;
  const water = basicEnergyOf('Water')!.id;

  function frost(discard: { player?: string[]; bot?: string[] }) {
    const state = game(makeMon(kyurem, { energyCards: [water] }), []);
    state.players.player.discard = discard.player ?? [];
    state.players.bot.discard = discard.bot ?? [];
    return state;
  }
  const cost = (state: GameState) =>
    attackCostOf(state, state.players.player.active!, kyurem.attacks![0]);

  it("needs a Colress card in the opponent's discard pile, not its owner's", () => {
    expect(cost(frost({}))).toHaveLength(5);
    expect(cost(frost({ player: [colress] }))).toHaveLength(5);
    expect(cost(frost({ bot: [colress] }))).toEqual(['Colorless']);
  });

  it('lets Trifrost be used with one Energy', () => {
    const attack = { type: 'Attack', player: 'player', attackIndex: 0 } as const;
    const without = frost({});
    expect(applyAction(without, attack)).toBe(without);
    const after = applyAction(frost({ bot: [colress] }), attack);
    expect(after.players.player.active!.energyCards).toEqual([]);
    // Only two targets, so both are hit without asking.
    expect(after.players.bot.active!.damageCounters).toBe(11);
  });

  it('is not borrowed by Memory Helix along with the attack', () => {
    const state = game(makeMon(cardNamed('Mew ex')), [makeMon(kyurem)]);
    state.players.bot.discard = [colress];
    expect(cost(state)).toHaveLength(5);
  });
});
