import { describe, expect, it } from 'vitest';
import { applyAction, retreatUnavailableReason } from './actions';
import {
  abilitiesActive,
  attackEffectsPreventedReason,
  damagePreventedReason,
  effectiveHp,
  hasRuleBox,
  retreatCostOf,
} from './passives';
import { remainingHp } from './damage';
import { applyStatus, inflictStatus } from './status';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  mainState,
  makeMon,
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
const mon = (name: string, overrides = {}) => makeMon(named(name), overrides);

/** The player's turn 4 with an empty hand. */
function turnState(): GameState {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  state.players.player.hand = [];
  return state;
}
const withStadium = (state: GameState, name: string): GameState => {
  const copy = structuredClone(state);
  copy.stadium = named(name).id;
  copy.stadiumOwner = 'bot';
  return copy;
};

describe('rule boxes', () => {
  it('ex, Mega and Tera Pokémon have a Rule Box; plain Pokémon do not', () => {
    expect(hasRuleBox(named('Meowth ex'))).toBe(true);
    expect(hasRuleBox(named('Mega Kangaskhan ex'))).toBe(true);
    expect(hasRuleBox(named('Ceruledge ex'))).toBe(true);
    expect(hasRuleBox(named('Shaymin'))).toBe(false);
    expect(hasRuleBox({ ...named('Shaymin'), name: 'Pikachu V' })).toBe(true);
  });
});

describe('Gravity Mountain', () => {
  it('gives each Stage 2 Pokémon in play (both players) -30 HP while it is the Stadium', () => {
    const metagross = mon('Metagross');
    const state = withStadium(turnState(), 'Gravity Mountain');
    expect(effectiveHp(state, metagross)).toBe(150);
    expect(effectiveHp(state, mon('Metang'))).toBe(100); // Stage 1: no change
    expect(effectiveHp(state, mon('Beldum'))).toBe(70);
    expect(remainingHp(makeMon(named('Metagross'), { damageCounters: 5 }), state)).toBe(100);
    expect(effectiveHp({ ...state, stadium: null }, metagross)).toBe(180); // gone with the Stadium
  });

  it('Knocks Out a damaged Stage 2 at once when it is played, and the opponent takes the Prize', () => {
    const gravity = named('Gravity Mountain');
    let state = withActive(turnState(), 'player', mon('Charcadet'));
    state = withBench(state, 'bot', [mon('Solrock')]);
    state = withActive(state, 'bot', mon('Metagross', { damageCounters: 15 })); // 150 damage of 180 HP
    state = withHand(state, 'player', [gravity.id]);
    const prizes = state.players.player.prizes.length;
    const after = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: gravity.id });
    expect(after.stadium).toBe(gravity.id);
    expect(after.players.bot.active).toBeNull();
    expect(after.players.bot.discard).toContain(named('Metagross').id);
    expect(after.players.player.prizes.length).toBe(prizes - 1);
    expect(after.phase).toBe('promotion'); // the bot must choose a new Active
    expect(after.pendingPromotions).toEqual(['bot']);
    expect(after.turn).toBe('player');
    const resumed = applyAction(after, { type: 'Promote', player: 'bot', benchIndex: 0 });
    expect(resumed.phase).toBe('main');
    expect(resumed.turn).toBe('player'); // the turn simply goes on
  });

  it('Knocks Out a Benched Stage 2 too, even one of the player who played it', () => {
    const gravity = named('Gravity Mountain');
    let state = withActive(turnState(), 'player', mon('Charcadet'));
    state = withBench(state, 'player', [mon('Metagross', { damageCounters: 15 })]);
    state = withHand(state, 'player', [gravity.id]);
    const botPrizes = state.players.bot.prizes.length;
    const after = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: gravity.id });
    expect(after.players.player.bench).toHaveLength(0);
    expect(after.players.bot.prizes.length).toBe(botPrizes - 1);
    expect(after.phase).toBe('main');
  });

  it('can end the game: the opponent has no Pokémon left', () => {
    const gravity = named('Gravity Mountain');
    let state = withActive(turnState(), 'player', mon('Charcadet'));
    state = withBench(
      withActive(state, 'bot', mon('Metagross', { damageCounters: 15 })),
      'bot',
      [],
    );
    state = withHand(state, 'player', [gravity.id]);
    const after = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: gravity.id });
    expect(after.phase).toBe('game-over');
    expect(after.winner).toBe('player');
  });
});

describe('Skyliner', () => {
  it('gives your Basic Pokémon in play no Retreat Cost', () => {
    let state = withActive(turnState(), 'player', mon('Meowth ex')); // Basic, retreat 1
    expect(retreatCostOf(state, 'player', state.players.player.active!).cost).toBe(1);
    state = withBench(state, 'player', [mon('Latias ex'), mon('Solrock')]);
    expect(retreatCostOf(state, 'player', state.players.player.active!)).toEqual({
      cost: 0,
      source: 'Skyliner',
    });
    // Stage 1 / 2 Pokémon keep their cost, and the opponent's Basic Pokémon are not helped.
    expect(retreatCostOf(state, 'player', mon('Metang')).cost).toBe(2);
    expect(retreatCostOf(state, 'bot', mon('Meowth ex')).cost).toBe(1);
  });

  it('lets a Basic Pokémon retreat with no Energy attached, discarding nothing', () => {
    let state = withActive(turnState(), 'player', mon('Meowth ex'));
    state = withBench(state, 'player', [mon('Latias ex')]);
    expect(retreatUnavailableReason(state, 'player', 0)).toBeNull();
    const after = applyAction(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(after.players.player.active!.card.name).toBe('Latias ex');
    expect(after.players.player.discard).toHaveLength(0);
    // Without Skyliner the same retreat needs Energy.
    const without = withBench(state, 'player', [mon('Solrock')]);
    expect(retreatUnavailableReason(without, 'player', 0)).toContain('Energy');
  });
});

describe('Flower Curtain and the Tera rule', () => {
  const shaymin = () => mon('Shaymin');

  it("prevents the opponent's attack damage to your Benched Pokémon without a Rule Box", () => {
    let state = turnState();
    state = withBench(state, 'bot', [shaymin(), mon('Solrock'), mon('Meowth ex')]);
    const bench = state.players.bot.bench;
    const reason = (slot: number) =>
      damagePreventedReason(state, 'player', 'bot', slot, bench[slot]);
    expect(reason(1)).toBe('Flower Curtain'); // Solrock: no Rule Box
    expect(reason(0)).toBe('Flower Curtain'); // Shaymin itself
    expect(reason(2)).toBeNull(); // Meowth ex has a Rule Box
    // Only attacks from the opponent, and only the Bench.
    expect(damagePreventedReason(state, 'bot', 'bot', 1, bench[1])).toBeNull();
    expect(damagePreventedReason(state, 'player', 'bot', 'active', bench[1])).toBeNull();
    // No Shaymin in play: no protection.
    expect(
      damagePreventedReason(
        withBench(state, 'bot', [mon('Solrock')]),
        'player',
        'bot',
        0,
        mon('Solrock'),
      ),
    ).toBeNull();
  });

  it('stops Cruel Arrow from hurting a protected Benched Pokémon, but not an ex', () => {
    const attacker = named('Fezandipiti ex', 'Cruel Arrow');
    const energy = [fire.id, fire.id, fire.id];
    const build = (benchOrder: string[]) => {
      let state = withActive(turnState(), 'player', makeMon(attacker, { energyCards: energy }));
      state = withActive(state, 'bot', mon('Charcadet'));
      state = withBench(state, 'bot', [shaymin(), ...benchOrder.map((name) => mon(name))]);
      return applyAction(state, {
        type: 'Attack',
        player: 'player',
        attackIndex: attacker.attacks!.findIndex((a) => a.name === 'Cruel Arrow'),
      });
    };
    // options: Active, Shaymin, then the others
    const hitSolrock = applyAction(build(['Solrock', 'Meowth ex']), {
      type: 'ResolveChoice',
      player: 'player',
      picks: [2],
    });
    expect(hitSolrock.players.bot.bench[1].damageCounters).toBe(0);
    expect(hitSolrock.log.join('\n')).toContain('prevented (Flower Curtain)');
    const hitEx = applyAction(build(['Solrock', 'Meowth ex']), {
      type: 'ResolveChoice',
      player: 'player',
      picks: [3],
    });
    expect(hitEx.players.bot.bench[2].damageCounters).toBe(10);
  });

  it('Tera Pokémon take no attack damage on the Bench, from either player', () => {
    const state = withBench(turnState(), 'player', [mon('Ceruledge ex')]);
    const tera = state.players.player.bench[0];
    expect(damagePreventedReason(state, 'bot', 'player', 0, tera)).toContain('Tera');
    expect(damagePreventedReason(state, 'player', 'player', 0, tera)).toContain('Tera');
    expect(damagePreventedReason(state, 'bot', 'player', 'active', tera)).toBeNull(); // Active: not protected
  });
});

describe("Emperor's Stance and Legendary Pyroduct", () => {
  it("prevents the effects of the opponent's attacks on Empoleon ex, not damage or its own player's", () => {
    const state = withActive(turnState(), 'bot', mon('Empoleon ex'));
    const empoleon = state.players.bot.active!;
    expect(attackEffectsPreventedReason(state, 'player', 'bot', empoleon)).toBe("Emperor's Stance");
    expect(attackEffectsPreventedReason(state, 'bot', 'bot', empoleon)).toBeNull();
    expect(attackEffectsPreventedReason(state, 'player', 'bot', mon('Metang'))).toBeNull();
  });

  it('a Special Condition from an attack does not land on it; other causes still work', () => {
    const state = withActive(turnState(), 'bot', mon('Empoleon ex'));
    expect(inflictStatus(state, 'bot', 'Poisoned', 'player')).toBe(false);
    expect(state.players.bot.active!.status).toEqual([]);
    // Poisoned by something that is not an attack by the opponent.
    expect(inflictStatus(state, 'bot', 'Poisoned')).toBe(true);
    expect(state.players.bot.active!.status).toEqual(['Poisoned']);
    applyStatus(state.players.bot.active!, 'Burned');
  });

  it('Legendary Pyroduct switches off the passive Abilities of Evolution Pokémon', () => {
    const state = withActive(turnState(), 'bot', mon('Empoleon ex'));
    const pyroduct = withStadium(state, 'Legendary Pyroduct');
    const empoleon = pyroduct.players.bot.active!;
    expect(abilitiesActive(pyroduct, empoleon)).toBe(false);
    expect(attackEffectsPreventedReason(pyroduct, 'player', 'bot', empoleon)).toBeNull();
    // A Basic Pokémon's passive Ability keeps working (Skyliner).
    const latias = withBench(pyroduct, 'player', [mon('Latias ex')]);
    expect(retreatCostOf(latias, 'player', mon('Meowth ex')).cost).toBe(0);
  });
});
