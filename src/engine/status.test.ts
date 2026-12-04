import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { canAttack } from './actions';
import { applyStatus, clearStatus, inflictStatus, isImmobilized } from './status';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  apply,
  damagingAttack,
  energyFor,
  isBasicPokemon,
  mainState,
  makeMon,
  nextTurn,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { GameState, PokemonInPlay, StatusCondition } from './types';

// A sturdy attacker with a damaging attack, and tough defenders for the tests.
const attackerCard = CARD_LIST.find(
  (card) =>
    isBasicPokemon(card) &&
    (card.hp ?? 0) >= 100 &&
    (card.attacks ?? []).some((attack) => attack.damage > 0),
)!;
const attackIndex = damagingAttack(attackerCard);
const sturdy = CARD_LIST.find((card) => isBasicPokemon(card) && (card.hp ?? 0) >= 200)!;

const attacker = (overrides: Partial<PokemonInPlay> = {}) =>
  makeMon(attackerCard, {
    energyCards: energyFor(attackerCard.attacks![attackIndex].cost),
    ...overrides,
  });

/** Both sides have a sturdy Active; it is `player`'s turn 4 (attacks are legal). */
function battle(
  playerStatus: StatusCondition[] = [],
  botStatus: StatusCondition[] = [],
): GameState {
  let state = advanceTo(mainState('bot'), 4);
  expect(state.turn).toBe('player');
  state = withActive(state, 'player', attacker({ status: playerStatus }));
  state = withActive(state, 'bot', makeMon(sturdy, { status: botStatus }));
  return state;
}

describe('applyStatus', () => {
  const mon = () => makeMon(sturdy);

  it('keeps only the most recent of Asleep / Confused / Paralyzed', () => {
    const pokemon = mon();
    applyStatus(pokemon, 'Asleep');
    applyStatus(pokemon, 'Paralyzed');
    expect(pokemon.status).toEqual(['Paralyzed']);
    applyStatus(pokemon, 'Confused');
    expect(pokemon.status).toEqual(['Confused']);
  });

  it('lets Burned and Poisoned stack with a rotated condition, without duplicates', () => {
    const pokemon = mon();
    applyStatus(pokemon, 'Burned');
    applyStatus(pokemon, 'Paralyzed');
    applyStatus(pokemon, 'Poisoned');
    applyStatus(pokemon, 'Poisoned');
    applyStatus(pokemon, 'Burned');
    expect([...pokemon.status].sort()).toEqual(['Burned', 'Paralyzed', 'Poisoned']);
    applyStatus(pokemon, 'Asleep'); // replaces Paralyzed, keeps the markers
    expect([...pokemon.status].sort()).toEqual(['Asleep', 'Burned', 'Poisoned']);
  });

  it('clearStatus removes everything; only Asleep and Paralyzed immobilise', () => {
    const pokemon = mon();
    applyStatus(pokemon, 'Poisoned');
    expect(isImmobilized(pokemon)).toBe(false);
    applyStatus(pokemon, 'Confused');
    expect(isImmobilized(pokemon)).toBe(false);
    applyStatus(pokemon, 'Asleep');
    expect(isImmobilized(pokemon)).toBe(true);
    clearStatus(pokemon);
    expect(pokemon.status).toEqual([]);
  });
});

describe('Pokemon Checkup', () => {
  it('Poisoned: 1 damage counter at every checkup, for both players', () => {
    let state = battle(['Poisoned'], ['Poisoned']);
    state = nextTurn(state); // the player's turn ends: checkup for BOTH Active Pokemon
    expect(state.players.player.active!.damageCounters).toBe(1);
    expect(state.players.bot.active!.damageCounters).toBe(1);
    state = nextTurn(state); // the bot's turn ends: another checkup
    expect(state.players.player.active!.damageCounters).toBe(2);
    expect(state.players.bot.active!.damageCounters).toBe(2);
  });

  it('Burned: 2 damage counters, then a flip: heads recovers, tails stays Burned', () => {
    let heads = battle(['Burned']);
    heads.rngState = rngFor('heads');
    heads = nextTurn(heads);
    expect(heads.players.player.active!.damageCounters).toBe(2);
    expect(heads.players.player.active!.status).toEqual([]);

    let tails = battle(['Burned']);
    tails.rngState = rngFor('tails');
    tails = nextTurn(tails);
    expect(tails.players.player.active!.damageCounters).toBe(2);
    expect(tails.players.player.active!.status).toEqual(['Burned']);
  });

  it('logs the checkup and its coin flips', () => {
    let state = battle(['Burned']);
    state.rngState = rngFor('tails');
    state = nextTurn(state);
    const log = state.log.join('\n');
    expect(log).toContain('Pokémon Checkup.');
    expect(log).toContain("player's");
    expect(log).toContain('is hurt by its burn (20 damage).');
    expect(log).toContain('Coin flip: tails.');
    expect(log).toContain('is still burned.');

    state = battle(['Asleep']);
    state.rngState = rngFor('heads');
    state = nextTurn(state);
    expect(state.log.join('\n')).toMatch(/Coin flip: heads\.\n.*woke up\./);
  });

  it('does not announce a checkup when nothing has a Special Condition', () => {
    const state = nextTurn(battle());
    expect(state.log).not.toContain('Pokémon Checkup.');
  });

  it('Asleep: flip at checkup, heads wakes it up', () => {
    let state = battle(['Asleep']);
    state.rngState = rngFor('tails');
    expect(nextTurn(state).players.player.active!.status).toEqual(['Asleep']);
    state = battle(['Asleep']);
    state.rngState = rngFor('heads');
    expect(nextTurn(state).players.player.active!.status).toEqual([]);
  });

  it("Paralyzed recovers after its owner's next turn, not at the opponent's checkup", () => {
    // The player's Pokemon is Paralyzed by an attack during the bot's turn.
    let state = battle();
    state = nextTurn(state); // end of the player's turn -> the bot's turn (turn 5)
    state = withActive(state, 'player', { ...state.players.player.active!, status: ['Paralyzed'] });
    state = nextTurn(state); // end of the BOT's turn: the player's Pokemon must stay Paralyzed
    expect(state.turn).toBe('player');
    expect(state.players.player.active!.status).toEqual(['Paralyzed']);
    // On its owner's turn it cannot attack or retreat.
    expect(canAttack(state, 'player')).toBe(false);
    // End of the OWNER's turn: it recovers.
    state = nextTurn(state);
    expect(state.players.player.active!.status).toEqual([]);
  });

  it('knocks out a Pokemon whose HP ran out from poison, and the opponent takes a Prize', () => {
    let state = battle();
    const frail = makeMon(sturdy, {
      status: ['Poisoned'],
      damageCounters: (sturdy.hp ?? 0) / 10 - 1,
    });
    state = withActive(state, 'bot', frail);
    state = withBench(state, 'bot', [makeMon(attackerCard)]);
    const prizesBefore = state.players.player.prizes.length;
    state = nextTurn(state);
    expect(state.players.bot.discard).toContain(sturdy.id);
    expect(state.players.player.prizes).toHaveLength(prizesBefore - (sturdy.prizeValue ?? 1));
    // The owner now chooses a replacement from the Bench (no automatic promotion).
    expect(state.phase).toBe('promotion');
    expect(state.pendingPromotions).toEqual(['bot']);
    expect(state.players.bot.active).toBeNull();
    state = apply(state, { type: 'Promote', player: 'bot', benchIndex: 0 });
    expect(state.players.bot.active!.card.id).toBe(attackerCard.id);
    expect(state.phase).toBe('main');
    expect(state.turn).toBe('bot'); // the next turn begins once the choice is made
  });
});

describe('Asleep and Paralyzed', () => {
  it('cannot attack or retreat', () => {
    for (const status of ['Asleep', 'Paralyzed'] as const) {
      let state = battle([status]);
      state = withBench(state, 'player', [makeMon(attackerCard)]);
      expect(canAttack(state, 'player')).toBe(false);
      expect(apply(state, { type: 'Attack', player: 'player', attackIndex })).toBe(state);
      expect(apply(state, { type: 'Retreat', player: 'player', benchIndex: 0 })).toBe(state);
    }
  });

  it('Poisoned, Burned and Confused can still attack and retreat', () => {
    for (const status of ['Poisoned', 'Burned', 'Confused'] as const) {
      const state = battle([status]);
      expect(canAttack(state, 'player')).toBe(true);
    }
  });
});

describe('Confused', () => {
  it('tails: the attack does not happen, the attacker takes 3 damage counters, turn ends', () => {
    let state = battle(['Confused']);
    state.rngState = rngFor('tails');
    const turnBefore = state.turnNumber;
    state = apply(state, { type: 'Attack', player: 'player', attackIndex });
    expect(state.players.player.active!.damageCounters).toBe(3);
    expect(state.players.bot.active!.damageCounters).toBe(0);
    expect(state.turn).toBe('bot'); // the failed attack still ends the turn
    expect(state.turnNumber).toBe(turnBefore + 1);
  });

  it('heads: the attack works normally', () => {
    let state = battle(['Confused']);
    state.rngState = rngFor('heads');
    state = apply(state, { type: 'Attack', player: 'player', attackIndex });
    expect(state.players.player.active!.damageCounters).toBe(0);
    expect(state.players.bot.active!.damageCounters).toBeGreaterThan(0);
  });

  it('can Knock Out the attacker itself, giving the opponent a Prize', () => {
    let state = battle();
    state = withActive(
      state,
      'player',
      attacker({ status: ['Confused'], damageCounters: (attackerCard.hp ?? 0) / 10 - 1 }),
    );
    state = withBench(state, 'player', [makeMon(attackerCard)]);
    state.rngState = rngFor('tails');
    const botPrizes = state.players.bot.prizes.length;
    state = apply(state, { type: 'Attack', player: 'player', attackIndex });
    expect(state.players.player.discard).toContain(attackerCard.id);
    expect(state.players.bot.prizes).toHaveLength(botPrizes - (attackerCard.prizeValue ?? 1));
  });
});

describe('Special Conditions end when a Pokemon leaves the Active spot', () => {
  it('retreating clears them', () => {
    let state = battle(['Poisoned', 'Confused']);
    state = withBench(state, 'player', [makeMon(attackerCard)]);
    const active = structuredClone(state.players.player.active!);
    active.card = { ...active.card, retreat: 0 };
    state = withActive(state, 'player', active);
    state = apply(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(state.players.player.bench[state.players.player.bench.length - 1].status).toEqual([]);
  });
});

describe('attacking ends the turn', () => {
  it('runs the checkup, passes the turn, resets flags and draws for the opponent', () => {
    let state = battle([], ['Poisoned']);
    const handBefore = state.players.bot.hand.length;
    state = apply(state, { type: 'Attack', player: 'player', attackIndex });
    expect(state.turn).toBe('bot');
    expect(state.turnFlags.attacked).toBe(false);
    expect(state.players.bot.hand).toHaveLength(handBefore + 1);
    // Poison ticked at the checkup that followed the attack, on top of the attack's damage.
    expect(state.players.bot.active!.damageCounters).toBeGreaterThanOrEqual(
      Math.round(attackerCard.attacks![attackIndex].damage / 10) + 1,
    );
  });

  it('does not pass the turn when the attack won the game', () => {
    let state = battle();
    state = withActive(state, 'bot', makeMon(sturdy, { damageCounters: 999 }));
    state = withBench(state, 'bot', []);
    state = apply(state, { type: 'Attack', player: 'player', attackIndex });
    expect(state.phase).toBe('game-over');
    expect(state.winner).toBe('player');
    expect(state.turn).toBe('player');
  });
});

describe('Benched Pokemon never have Special Conditions', () => {
  const benchWithStatus = (state: GameState) =>
    withBench(state, 'player', [
      makeMon(attackerCard, { status: ['Poisoned', 'Burned', 'Asleep'] }),
      makeMon(sturdy, { status: ['Confused'] }),
    ]);
  const benchStatuses = (state: GameState) =>
    ['player', 'bot'].flatMap((id) =>
      state.players[id as 'player' | 'bot'].bench.flatMap((pokemon) => pokemon.status),
    );

  it('clears any condition found on the Bench after the next action, whatever it is', () => {
    const state = benchWithStatus(battle());
    expect(benchStatuses(state)).not.toEqual([]); // the injected, illegal state
    expect(benchStatuses(nextTurn(state))).toEqual([]);
    expect(benchStatuses(apply(state, { type: 'Attack', player: 'player', attackIndex }))).toEqual(
      [],
    );
  });

  it("does not touch the Active Pokemon's conditions", () => {
    const state = benchWithStatus(battle(['Poisoned']));
    const after = apply(state, { type: 'Attack', player: 'player', attackIndex });
    // The Active (the attacker) keeps its Poison until the checkup resolves it.
    expect(after.players.player.active!.status).toContain('Poisoned');
  });

  it('inflictStatus only ever lands on the Active Pokemon', () => {
    const state = structuredClone(
      benchWithStatus(withActive(battle(), 'player', makeMon(attackerCard))),
    );
    for (const pokemon of state.players.player.bench) pokemon.status = [];
    expect(inflictStatus(state, 'player', 'Poisoned')).toBe(true);
    expect(state.players.player.active!.status).toEqual(['Poisoned']);
    expect(benchStatuses(state)).toEqual([]);
    // Same rules as applyStatus: the latest of Asleep/Confused/Paralyzed replaces the others.
    inflictStatus(state, 'player', 'Asleep');
    inflictStatus(state, 'player', 'Paralyzed');
    expect([...state.players.player.active!.status].sort()).toEqual(['Paralyzed', 'Poisoned']);
  });

  it('inflictStatus does nothing when there is no Active Pokemon', () => {
    const state = structuredClone(battle());
    state.players.bot.active = null;
    expect(inflictStatus(state, 'bot', 'Burned')).toBe(false);
  });

  it('a Pokemon that retreats to the Bench has none, and the one promoted from it starts clean', () => {
    let state = battle(['Poisoned', 'Burned', 'Confused']);
    const retreating = structuredClone(state.players.player.active!);
    retreating.card = { ...retreating.card, retreat: 0 };
    state = withActive(state, 'player', retreating);
    state = withBench(state, 'player', [makeMon(attackerCard)]);
    state = apply(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(benchStatuses(state)).toEqual([]);
    expect(state.players.player.active!.status).toEqual([]);
  });
});
