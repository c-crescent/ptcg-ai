import { describe, expect, it } from 'vitest';
import {
  applyAction,
  attackUnavailableReason,
  canAttack,
  retreatUnavailableReason,
} from './actions';
import { computeAttackDamage } from './damage';
import { activeEffects, describeEffects } from './lasting';
import { chooseAction } from '../ai/bot';
import { inflictStatus } from './status';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState } from './types';

const named = (name: string, attackName?: string): CardDef => {
  const found = CARD_LIST.find(
    (c) => c.name === name && (!attackName || (c.attacks ?? []).some((a) => a.name === attackName)),
  );
  if (!found) throw new Error(`card not found: ${name}`);
  return found;
};
const fire = basicEnergyOf('Fire')!;
const metal = basicEnergyOf('Metal')!;
const psychic = basicEnergyOf('Psychic')!;
const tank = CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!;

/** The player's turn 4. */
const turnState = (): GameState => structuredClone(advanceTo(mainState('bot'), 4));

function attackWith(
  attackerName: string,
  attackName: string,
  energy: string[],
  state = turnState(),
) {
  const card = named(attackerName, attackName);
  let next = withActive(state, 'player', makeMon(card, { energyCards: energy }));
  next = withActive(next, 'bot', makeMon({ ...tank, weakness: undefined }));
  const attackIndex = card.attacks!.findIndex((a) => a.name === attackName);
  return applyAction(next, { type: 'Attack', player: 'player', attackIndex });
}

describe('damage reduction (Protect Charge, Iron Feathers)', () => {
  it("Protect Charge: 30 less damage during the opponent's next turn, then it is gone", () => {
    const after = attackWith('Genesect ex', 'Protect Charge', [metal.id, metal.id, metal.id]);
    expect(after.turn).toBe('bot');
    const genesect = after.players.player.active!;
    expect(genesect.effects).toHaveLength(1);
    expect(activeEffects(after, genesect)).toHaveLength(1);
    const attacker = makeMon(named('Beldum'));
    const hit = { name: 'Test', cost: [], damage: 100 };
    expect(computeAttackDamage(hit, attacker, genesect, after)).toBe(70); // 100 - 30
    expect(computeAttackDamage(hit, attacker, makeMon(named('Genesect ex')), after)).toBe(100);
    // The bot's turn ends: the effect goes with it.
    const later = nextTurn(after);
    expect(later.turn).toBe('player');
    expect(later.players.player.active!.effects).toEqual([]);
    expect(computeAttackDamage(hit, attacker, later.players.player.active!, later)).toBe(100);
  });

  it('applies after Weakness: 100 damage, weak to it, 60 less → 140', () => {
    const state = turnState();
    const genesect = makeMon({ ...named('Genesect ex'), weakness: 'Fire' });
    const attacker = makeMon(named('Charcadet')); // a Fire Pokémon
    const withEffect = withActive(
      attackWith('Empoleon ex', 'Iron Feathers', [metal.id, metal.id, metal.id], state),
      'player',
      genesect,
    );
    genesect.effects = [
      { kind: 'damageReduction', amount: 60, source: 'Iron Feathers', from: 5, until: 5 },
    ];
    expect(withEffect.turnNumber).toBe(5);
    expect(
      computeAttackDamage({ name: 'Test', cost: [], damage: 100 }, attacker, genesect, withEffect),
    ).toBe(140);
  });

  it('Iron Feathers puts a 60 reduction on Empoleon ex', () => {
    const after = attackWith('Empoleon ex', 'Iron Feathers', [metal.id, metal.id, metal.id]);
    expect(after.players.player.active!.effects?.[0]).toMatchObject({
      kind: 'damageReduction',
      amount: 60,
    });
  });
});

describe("Eon Blade (can't attack during your next turn)", () => {
  it("blocks attacks on the player's next turn only", () => {
    let state = attackWith('Latias ex', 'Eon Blade', [psychic.id, psychic.id, fire.id]);
    expect(state.players.player.active!.effects?.[0]).toMatchObject({
      kind: 'cantAttack',
      from: 6,
      until: 6,
    });
    state = nextTurn(state); // the bot's turn 5 ends
    expect(state.turnNumber).toBe(6);
    expect(canAttack(state, 'player')).toBe(false);
    expect(attackUnavailableReason(state, 'player', 0)).toBe("Can't attack (Eon Blade)");
    expect(applyAction(state, { type: 'Attack', player: 'player', attackIndex: 0 })).toBe(state);
    state = advanceTo(state, 8); // turn 6 ends, then turn 8 begins
    expect(state.players.player.active!.effects).toEqual([]);
    expect(canAttack(state, 'player')).toBe(true);
  });

  it('the bot does not try to attack with a Pokémon that cannot', () => {
    let state = advanceTo(mainState('player'), 4); // the bot's turn
    const latias = makeMon(named('Latias ex'), { energyCards: [psychic.id, psychic.id, fire.id] });
    latias.effects = [{ kind: 'cantAttack', source: 'Eon Blade', from: 4, until: 4 }];
    state = withActive(state, 'bot', latias);
    state = withActive(state, 'player', makeMon(named('Charcadet')));
    state = withHand(state, 'bot', []);
    expect(chooseAction(state, 'bot').type).not.toBe('Attack');
  });
});

describe('effects end when the Pokémon moves to the Bench or evolves', () => {
  it('retreating clears them, so it can attack again after coming back', () => {
    let state = attackWith('Latias ex', 'Eon Blade', [psychic.id, psychic.id, fire.id]);
    state = nextTurn(state); // turn 6: the effect is in force
    state = withBench(state, 'player', [makeMon(named('Solrock'))]);
    expect(state.players.player.active!.effects).toHaveLength(1);
    state = applyAction(state, { type: 'Retreat', player: 'player', benchIndex: 0 }); // Skyliner: free
    expect(state.players.player.bench[0].card.name).toBe('Latias ex');
    expect(state.players.player.bench[0].effects).toEqual([]);
  });

  it("being switched to the Bench by an effect (Boss's Orders) clears them too", () => {
    const boss = named("Boss's Orders");
    let state = turnState();
    const stuck = makeMon(named('Charcadet'));
    stuck.effects = [{ kind: 'cantRetreat', source: 'Clutch', from: 4, until: 5 }];
    state = withActive(state, 'bot', stuck);
    state = withBench(state, 'bot', [makeMon(named('Solrock')), makeMon(named('Lunatone'))]);
    state = withHand(state, 'player', [boss.id]);
    state = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: boss.id });
    state = applyAction(state, { type: 'ResolveChoice', player: 'player', picks: [1] });
    const benched = state.players.bot.bench.find((p) => p.card.name === 'Charcadet')!;
    expect(benched.effects).toEqual([]);
  });

  it('evolving clears them', () => {
    const beldum = makeMon(named('Beldum'), { turnPlayed: 1 });
    beldum.effects = [
      { kind: 'damageReduction', amount: 30, source: 'Protect Charge', from: 4, until: 6 },
    ];
    let state = withActive(turnState(), 'player', beldum);
    const metang = named('Metang');
    state = withHand(state, 'player', [metang.id]);
    state = applyAction(state, {
      type: 'Evolve',
      player: 'player',
      cardId: metang.id,
      target: 'active',
    });
    expect(state.players.player.active!.card.name).toBe('Metang');
    expect(state.players.player.active!.effects).toEqual([]);
  });
});

describe("Clutch (the Defending Pokémon can't retreat)", () => {
  const clutch = named('Fletchinder', 'Clutch');
  const run = (defenderName: string) => {
    let state = withActive(
      turnState(),
      'player',
      makeMon(clutch, { energyCards: [fire.id, fire.id] }),
    );
    state = withActive(
      state,
      'bot',
      makeMon(named(defenderName), { energyCards: [fire.id, fire.id, fire.id, fire.id] }),
    );
    state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
    return applyAction(state, {
      type: 'Attack',
      player: 'player',
      attackIndex: clutch.attacks!.findIndex((a) => a.name === 'Clutch'),
    });
  };

  it('stops the defender retreating during its next turn, then wears off', () => {
    let state = run('Charcadet');
    expect(state.turn).toBe('bot');
    expect(retreatUnavailableReason(state, 'bot', 0)).toBe("Can't retreat (Clutch)");
    state = nextTurn(state);
    expect(state.players.bot.active!.effects).toEqual([]);
  });

  it("Emperor's Stance prevents it", () => {
    const state = run('Empoleon ex');
    expect(state.players.bot.active!.effects ?? []).toEqual([]);
    expect(state.log.join('\n')).toContain('was prevented');
  });
});

describe('describing effects', () => {
  it('says what, until when, and why', () => {
    const state = attackWith('Latias ex', 'Eon Blade', [psychic.id, psychic.id, fire.id]);
    const latias = state.players.player.active!;
    expect(describeEffects(state, 'player', latias)).toEqual([
      "Can't attack during your next turn (Eon Blade)",
    ]);
    const genesect = attackWith('Genesect ex', 'Protect Charge', [metal.id, metal.id, metal.id]);
    const line = describeEffects(genesect, 'player', genesect.players.player.active!)[0];
    expect(line).toContain('Takes 30 less damage');
    expect(line).toContain('Protect Charge');
  });
});

describe("Acerola's Mischief (an effect that stays on the Pokémon)", () => {
  const acerola = named("Acerola's Mischief");
  const prizes = (n: number) => Array.from({ length: n }, () => fire.id);
  /** The player plays it protecting their Benched Solrock (the Active is a Charcadet). */
  const protectBenched = () => {
    let state = withActive(turnState(), 'player', makeMon(named('Charcadet')));
    state = withBench(state, 'player', [makeMon(named('Solrock')), makeMon(named('Lunatone'))]);
    state = withHand(state, 'player', [acerola.id]);
    state.players.bot.prizes = prizes(2);
    state = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: acerola.id });
    return applyAction(state, { type: 'ResolveChoice', player: 'player', picks: [1] }); // Solrock
  };

  it('can only be used when the opponent has 2 or fewer Prize cards', () => {
    let state = withHand(turnState(), 'player', [acerola.id]);
    state.players.bot.prizes = prizes(3);
    expect(applyAction(state, { type: 'UseTrainer', player: 'player', cardId: acerola.id })).toBe(
      state,
    );
    state = structuredClone(state);
    state.players.bot.prizes = prizes(2);
    expect(
      applyAction(state, { type: 'UseTrainer', player: 'player', cardId: acerola.id }),
    ).not.toBe(state);
  });

  it("protects the chosen Pokémon from the opponent's Pokémon ex, but not from other Pokémon", () => {
    const state = nextTurn(protectBenched()); // the opponent's next turn: the protection is in force
    const solrock = state.players.player.bench[0];
    expect(solrock.effects).toHaveLength(1);
    const hit = { name: 'Test', cost: [], damage: 100 };
    const exAttacker = makeMon(named('Meowth ex'));
    const plainAttacker = makeMon(named('Charcadet'));
    expect(computeAttackDamage(hit, exAttacker, solrock, state)).toBe(0);
    expect(computeAttackDamage(hit, plainAttacker, solrock, state)).toBeGreaterThan(0);
    expect(
      computeAttackDamage(hit, exAttacker, state.players.player.active!, state),
    ).toBeGreaterThan(0);
  });

  it("lasts through the opponent's next turn and then wears off", () => {
    let state = protectBenched();
    expect(state.players.player.bench[0].effects![0]).toMatchObject({
      from: 5,
      until: 5,
      keeps: true,
    });
    state = nextTurn(state); // the bot's turn 5 starts
    expect(state.players.player.bench[0].effects).toHaveLength(1);
    state = nextTurn(state); // turn 5 ends
    expect(state.players.player.bench[0].effects).toEqual([]);
  });

  it('stays when the Pokémon moves to the Bench or evolves (unlike effects of attacks)', () => {
    // Protect the Active, then swap it out with Switch: the effect is still on it.
    let state = withActive(turnState(), 'player', makeMon(named('Beldum'), { turnPlayed: 1 }));
    state = withBench(state, 'player', [makeMon(named('Solrock'))]);
    state = withHand(state, 'player', [acerola.id, named('Switch').id, named('Metang').id]);
    state.players.bot.prizes = prizes(1);
    state = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: acerola.id });
    state = applyAction(state, { type: 'ResolveChoice', player: 'player', picks: [0] }); // the Active Beldum
    state.players.player.active!.effects!.push({
      kind: 'cantRetreat',
      source: 'Clutch',
      from: 4,
      until: 5,
    });
    state = applyAction(state, {
      type: 'Evolve',
      player: 'player',
      cardId: named('Metang').id,
      target: 'active',
    });
    expect(state.players.player.active!.card.name).toBe('Metang');
    expect(state.players.player.active!.effects!.map((e) => e.kind)).toEqual(['preventFromEx']); // Clutch is gone
    state = applyAction(state, {
      type: 'UseTrainer',
      player: 'player',
      cardId: named('Switch').id,
    });
    expect(state.players.player.bench.find((p) => p.card.name === 'Metang')!.effects).toHaveLength(
      1,
    );
  });

  it("also stops the damage of an ex's attack that hits the Bench (Cruel Arrow)", () => {
    let state = withActive(turnState(), 'bot', makeMon(named('Charcadet')));
    const protectedMon = makeMon(named('Solrock'));
    protectedMon.effects = [
      { kind: 'preventFromEx', source: "Acerola's Mischief", from: 4, until: 4, keeps: true },
    ];
    state = withBench(state, 'bot', [protectedMon, makeMon(named('Lunatone'))]);
    const attacker = named('Fezandipiti ex', 'Cruel Arrow');
    state = withActive(
      state,
      'player',
      makeMon(attacker, { energyCards: [fire.id, fire.id, fire.id] }),
    );
    state = applyAction(state, {
      type: 'Attack',
      player: 'player',
      attackIndex: attacker.attacks!.findIndex((a) => a.name === 'Cruel Arrow'),
    });
    state = applyAction(state, { type: 'ResolveChoice', player: 'player', picks: [1] }); // the protected Solrock
    expect(state.players.bot.bench[0].damageCounters).toBe(0);
    expect(state.log.join('\n')).toContain("prevented (Acerola's Mischief)");
  });

  it("an ex's attack effects (a Special Condition) are prevented too", () => {
    const state = withActive(turnState(), 'bot', makeMon(named('Charcadet')));
    state.players.bot.active!.effects = [
      { kind: 'preventFromEx', source: "Acerola's Mischief", from: 4, until: 4, keeps: true },
    ];
    const withEx = withActive(state, 'player', makeMon(named('Meowth ex')));
    expect(inflictStatus(withEx, 'bot', 'Poisoned', 'player')).toBe(false);
    const withPlain = withActive(state, 'player', makeMon(named('Solrock')));
    expect(inflictStatus(withPlain, 'bot', 'Poisoned', 'player')).toBe(true);
  });
});
