import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, canAttachEnergy, canPayCost } from './actions';
import {
  attackEffectsPreventedReason,
  damagePreventedReason,
  energyOn,
  retreatCostOf,
} from './passives';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';

const fire = basicEnergyOf('Fire')!;
const fighting = basicEnergyOf('Fighting')!;
const energy = (name: string) => named(name).id;

const wall = (type: CardDef['type'] = 'Water', overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type,
  weakness: undefined,
  resistance: undefined,
  tags: [],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});

const turn = (): GameState => structuredClone(advanceTo(mainState('bot'), 4));
function duel(attacker: ReturnType<typeof makeMon>, defender: ReturnType<typeof makeMon>) {
  let state = withActive(turn(), 'player', attacker);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', [makeMon(named('Solrock'))]);
}
const hit = (state: GameState, attackIndex = 0) =>
  applyAction(state, { type: 'Attack', player: 'player', attackIndex });

const bastiodon = named('Bastiodon'); // Hammer In: [M][M][C], 160, a [M] Pokémon
const metal = basicEnergyOf('Metal')!;
const hammer = () => [metal.id, metal.id, fire.id];

describe('Special Energy that provide Energy', () => {
  const state = turn();

  it("Ignition Energy: [C], or [C][C][C] on an Evolution; discarded at the end of its player's turn", () => {
    const basic = makeMon(named('Solrock'), { energyCards: [energy('Ignition Energy')] });
    expect(energyOn(state, basic)).toEqual(['Colorless']);
    const evolved = makeMon(named('Aggron'), { energyCards: [energy('Ignition Energy')] });
    expect(energyOn(state, evolved)).toEqual(['Colorless', 'Colorless', 'Colorless']);
    const board = withActive(state, 'player', basic);
    const after = applyAction(board, { type: 'EndTurn', player: 'player' });
    expect(after.players.player.active!.energyCards).toEqual([]);
    expect(after.players.player.discard).toContain(energy('Ignition Energy'));
  });

  it('Legacy Energy: every type, 1 at a time', () => {
    const mon = makeMon(named('Solrock'), { energyCards: [energy('Legacy Energy')] });
    expect(energyOn(state, mon)).toEqual(['Any']);
    expect(canPayCost(energyOn(state, mon), ['Water'])).toBe(true);
    expect(canPayCost(energyOn(state, mon), ['Water', 'Fire'])).toBe(false);
  });

  it('Neo Upper Energy: [C], or 2 of every type on a Stage 2 Pokémon', () => {
    const basic = makeMon(named('Solrock'), { energyCards: [energy('Neo Upper Energy')] });
    expect(energyOn(state, basic)).toEqual(['Colorless']);
    const stage2 = makeMon(named('Aggron'), { energyCards: [energy('Neo Upper Energy')] });
    expect(energyOn(state, stage2)).toEqual(['Any', 'Any']);
    expect(canPayCost(energyOn(state, stage2), ['Water', 'Fire'])).toBe(true);
  });

  it("Team Rocket's Energy: 2 in any combination of [P] and [D], only on a Team Rocket's Pokémon", () => {
    const rocket = makeMon(named("Team Rocket's Articuno"), {
      energyCards: [energy("Team Rocket's Energy")],
    });
    const provided = energyOn(state, rocket);
    expect(provided).toHaveLength(2);
    expect(canPayCost(provided, ['Psychic', 'Darkness'])).toBe(true);
    expect(canPayCost(provided, ['Darkness', 'Darkness'])).toBe(true);
    expect(canPayCost(provided, ['Psychic', 'Fire'])).toBe(false);
    expect(canPayCost([...provided, 'Fire'], ['Fire', 'Psychic', 'Darkness'])).toBe(true);

    let board = withActive(state, 'player', makeMon(named('Solrock')));
    board = withBench(board, 'player', [rocket]);
    board.players.player.hand = [energy("Team Rocket's Energy")];
    expect(canAttachEnergy(board, 'player', energy("Team Rocket's Energy"), 'active')).toBe(false);
    expect(canAttachEnergy(board, 'player', energy("Team Rocket's Energy"), 0)).toBe(true);
  });

  it("Team Rocket's Energy put on another Pokémon by an effect is discarded", () => {
    const board = withActive(
      turn(),
      'player',
      makeMon(named('Solrock'), { energyCards: [energy("Team Rocket's Energy"), fire.id] }),
    );
    const after = applyAction(board, { type: 'EndTurn', player: 'player' });
    expect(after.players.player.active!.energyCards).toEqual([fire.id]);
    expect(after.players.player.discard).toContain(energy("Team Rocket's Energy"));
  });
});

describe('Special Energy that change damage', () => {
  it('Voltaic Lightning Energy: +20 damage from the [L] Pokémon it is on', () => {
    const electabuzz = named('Electabuzz'); // [L][L]: 40
    const lightning = energy('Voltaic Lightning Energy');
    const plain = hit(
      duel(makeMon(electabuzz, { energyCards: [lightning, lightning] }), makeMon(wall())),
      1,
    );
    expect(plain.players.bot.active!.damageCounters * 10).toBe(40 + 40);
    const other = hit(
      duel(
        makeMon({ ...electabuzz, type: 'Water' }, { energyCards: [lightning, lightning] }),
        makeMon(wall()),
      ),
      1,
    );
    expect(other.players.bot.active!.damageCounters * 10).toBe(40);
  });

  it('Spiky Energy: 2 damage counters on the Attacking Pokémon, even if the holder is Knocked Out', () => {
    const spiky = energy('Spiky Energy');
    const attacker = () => makeMon(bastiodon, { energyCards: hammer() });
    const alive = hit(duel(attacker(), makeMon(wall(), { energyCards: [spiky] })));
    expect(alive.players.player.active!.damageCounters).toBe(2);
    const dead = hit(
      duel(attacker(), makeMon(wall('Water', { hp: 100 }), { energyCards: [spiky, spiky] })),
    );
    expect(dead.players.player.active!.damageCounters).toBe(4);
    expect(dead.players.bot.active).toBeNull();
  });
});

describe('Special Energy that protect or move', () => {
  const state = turn();

  it('Magnetic Metal Energy: the [M] Pokémon has no Retreat Cost', () => {
    const metalMon = makeMon(bastiodon, { energyCards: [energy('Magnetic Metal Energy')] });
    expect(retreatCostOf(state, 'player', metalMon).cost).toBe(0);
    const other = makeMon(
      { ...bastiodon, type: 'Water' },
      { energyCards: [energy('Magnetic Metal Energy')] },
    );
    expect(retreatCostOf(state, 'player', other).cost).toBe(bastiodon.retreat);
  });

  it("Rocky Fighting Energy: the opponent's attack effects on the [F] Pokémon are prevented, damage is not", () => {
    const rocky = energy('Rocky Fighting Energy');
    const holder = makeMon(named('Binacle'), { energyCards: [rocky, fighting.id] });
    const attacker = makeMon(bastiodon);
    expect(attackEffectsPreventedReason(state, 'player', 'bot', holder, attacker)).toBe(
      'Rocky Fighting Energy',
    );
    expect(attackEffectsPreventedReason(state, 'bot', 'bot', holder, attacker)).toBeNull();
    expect(damagePreventedReason(state, 'player', 'bot', 'active', holder, attacker)).toBeNull();
    const notFighting = makeMon(wall('Water'), { energyCards: [rocky] });
    expect(attackEffectsPreventedReason(state, 'player', 'bot', notFighting, attacker)).toBeNull();
  });

  it('Shadowy Darkness Energy: no attack damage to the [D] Pokémon on the Bench', () => {
    const shadowy = energy('Shadowy Darkness Energy');
    const dark = makeMon(wall('Darkness'), { energyCards: [shadowy] });
    const attacker = makeMon(bastiodon);
    expect(damagePreventedReason(state, 'player', 'bot', 0, dark, attacker)).toBe(
      'Shadowy Darkness Energy',
    );
    expect(damagePreventedReason(state, 'player', 'bot', 'active', dark, attacker)).toBeNull();
    expect(damagePreventedReason(state, 'bot', 'bot', 0, dark, attacker)).toBeNull();
  });

  it("Nitro Fire Energy: discarded by its [R] Pokémon's attack, it goes to the hand afterwards", () => {
    const zygarde = { ...named('Mega Zygarde ex'), type: 'Fire' as const };
    const nitro = energy('Nitro Fire Energy');
    const holder = makeMon(zygarde, {
      energyCards: [fighting.id, fighting.id, fighting.id, fighting.id, nitro],
      tools: [named('Core Memory').id],
    });
    const after = hit(duel(holder, makeMon(wall())), zygarde.attacks!.length);
    expect(after.players.player.hand).toContain(nitro);
    expect(after.players.player.discard).not.toContain(nitro);
    expect(after.players.player.discard).toContain(fighting.id);
  });
});

describe('Legacy Energy prize effect', () => {
  const knockOut = (state: GameState) => hit(state);
  const holder = (hp = 100) =>
    makeMon(wall('Water', { hp }), { energyCards: [energy('Legacy Energy')] });

  it('the opponent takes 1 fewer Prize card, once per game for that player', () => {
    const attacker = () => makeMon(bastiodon, { energyCards: hammer() });
    const first = knockOut(duel(attacker(), holder()));
    expect(first.players.player.prizes.length).toBe(6); // 1 - 1 = none taken
    expect(first.legacyUsed?.bot).toBe(true);
    // A second Legacy Energy later gives nothing back.
    let again = withActive(duel(attacker(), holder()), 'bot', holder());
    again = { ...again, legacyUsed: first.legacyUsed };
    expect(knockOut(again).players.player.prizes.length).toBe(5);
  });

  it('does not apply to a Knock Out that is not from attack damage', () => {
    const state = withActive(
      turn(),
      'bot',
      makeMon(wall('Water', { hp: 100 }), {
        energyCards: [energy('Legacy Energy')],
        damageCounters: 10,
      }),
    );
    const after = applyAction(withBench(state, 'bot', [makeMon(named('Solrock'))]), {
      type: 'EndTurn',
      player: 'player',
    });
    expect(after.legacyUsed?.bot).toBeUndefined();
  });
});
