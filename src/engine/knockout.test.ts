import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { canAttack } from './actions';
import { actingPlayer, chooseAction, choosePromotion } from '../ai/bot';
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
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const basics = CARD_LIST.filter(isBasicPokemon);
const attackerCard = basics.find(
  (card) => (card.hp ?? 0) >= 100 && (card.attacks ?? []).some((attack) => attack.damage > 0),
)!;
const attackIndex = damagingAttack(attackerCard);
const withPrizeValue = (value: number): CardDef =>
  basics.find((card) => card.prizeValue === value)!;
const benchCard = basics.find((card) => card.id !== attackerCard.id && (card.hp ?? 0) > 0)!;

const attacker = (overrides: Partial<PokemonInPlay> = {}) =>
  makeMon(attackerCard, {
    energyCards: energyFor(attackerCard.attacks![attackIndex].cost),
    ...overrides,
  });
const doomed = (card: CardDef) => makeMon(card, { damageCounters: 999 });

/** The player's turn 4 (attacks legal); the bot's Active is `defender`, with `benchSize` benched. */
function battle(defender: CardDef, benchSize = 1): GameState {
  let state = advanceTo(mainState('bot'), 4);
  expect(state.turn).toBe('player');
  state = withActive(state, 'player', attacker());
  state = withActive(state, 'bot', doomed(defender));
  state = withBench(
    state,
    'bot',
    Array.from({ length: benchSize }, () => makeMon(benchCard)),
  );
  return state;
}

const attack = (state: GameState) =>
  apply(state, { type: 'Attack', player: 'player', attackIndex });

describe('Prize cards taken on a Knock Out', () => {
  it('takes 1, 2 or 3 Prize cards for a Pokemon with a Prize value of that size', () =>
    eachRow([1, 2, 3], (value) => {
      const card = withPrizeValue(value);
      expect(card, `a Basic Pokemon with prizeValue ${value}`).toBeDefined();
      const state = battle(card);
      const prizes = state.players.player.prizes.length;
      const hand = state.players.player.hand.length;
      const after = attack(state);
      expect(after.players.player.prizes).toHaveLength(prizes - value);
      // The Prize cards go into the attacker's hand.
      expect(after.players.player.hand).toHaveLength(hand + value);
    }));

  it('takes only what is left when there are fewer Prizes than the Prize value, and wins', () => {
    let state = battle(withPrizeValue(3));
    state = structuredClone(state);
    state.players.player.prizes = state.players.player.prizes.slice(0, 2);
    const after = attack(state);
    expect(after.players.player.prizes).toHaveLength(0);
    expect(after.phase).toBe('game-over');
    expect(after.winner).toBe('player');
  });

  it('wins on the last Prize even though the opponent still has Benched Pokemon', () => {
    let state = battle(withPrizeValue(1), 3);
    state = structuredClone(state);
    state.players.player.prizes = state.players.player.prizes.slice(0, 1);
    const after = attack(state);
    expect(after.phase).toBe('game-over');
    expect(after.winner).toBe('player');
    expect(after.pendingPromotions).toEqual([]); // the game ended, so no replacement is needed
  });

  it('uses the Prize value of the top card of an evolved Pokemon', () => {
    const evolved = CARD_LIST.find((c) => c.evolvesFrom && c.prizeValue === 2)!;
    let state = battle(evolved);
    state = withActive(
      state,
      'bot',
      makeMon(evolved, { damageCounters: 999, evolvedFrom: [basics[0].id] }),
    );
    const prizes = state.players.player.prizes.length;
    expect(attack(state).players.player.prizes).toHaveLength(prizes - 2);
  });
});

describe('choosing a replacement Active Pokemon', () => {
  it('pauses for the owner to choose; nothing else can happen meanwhile', () => {
    const state = attack(battle(withPrizeValue(1), 2));
    expect(state.phase).toBe('promotion');
    expect(state.pendingPromotions).toEqual(['bot']);
    expect(state.players.bot.active).toBeNull();
    expect(state.players.bot.bench).toHaveLength(2);
    expect(state.turn).toBe('player'); // the attacker's turn is not over yet

    expect(apply(state, { type: 'EndTurn', player: 'player' })).toBe(state);
    expect(apply(state, { type: 'Attack', player: 'player', attackIndex })).toBe(state);
    expect(canAttack(state, 'player')).toBe(false);
    // Only the owner can choose, and only a real Bench slot.
    expect(apply(state, { type: 'Promote', player: 'player', benchIndex: 0 })).toBe(state);
    expect(apply(state, { type: 'Promote', player: 'bot', benchIndex: 5 })).toBe(state);
  });

  it('puts the chosen Pokemon in the Active spot, then runs the checkup and starts the next turn', () => {
    let state = battle(withPrizeValue(1), 2);
    // The attacker is Poisoned: its checkup damage must happen AFTER the replacement is chosen.
    state = withActive(state, 'player', attacker({ status: ['Poisoned'] }));
    state = attack(state);
    expect(state.players.player.active!.damageCounters).toBe(0); // checkup has not run yet

    const second = state.players.bot.bench[1].instanceId;
    state = apply(state, { type: 'Promote', player: 'bot', benchIndex: 1 });
    expect(state.players.bot.active!.instanceId).toBe(second);
    expect(state.players.bot.bench).toHaveLength(1);
    expect(state.phase).toBe('main');
    expect(state.pendingPromotions).toEqual([]);
    expect(state.players.player.active!.damageCounters).toBe(1); // poison ticked once
    expect(state.turn).toBe('bot'); // and the bot's turn has begun
  });

  it('is skipped when the owner has no Bench: the attacker wins', () => {
    const after = attack(battle(withPrizeValue(1), 0));
    expect(after.phase).toBe('game-over');
    expect(after.winner).toBe('player');
  });

  it('also happens for a Knock Out at Pokemon Checkup, before the next turn starts', () => {
    let state = battle(withPrizeValue(1), 1);
    state = withActive(
      state,
      'bot',
      makeMon(withPrizeValue(1), { status: ['Poisoned'], damageCounters: 999 }),
    );
    state = nextTurn(state); // player ends their turn: checkup Knocks Out the bot's Active
    expect(state.phase).toBe('promotion');
    expect(state.turn).toBe('player'); // turn has not passed yet
    state = apply(state, { type: 'Promote', player: 'bot', benchIndex: 0 });
    expect(state.phase).toBe('main');
    expect(state.turn).toBe('bot');
  });

  it('lets both players choose when both Actives are Knocked Out at one checkup', () => {
    let state = battle(withPrizeValue(1), 1);
    const frail = (card: CardDef) => makeMon(card, { status: ['Poisoned'], damageCounters: 999 });
    state = withActive(state, 'player', frail(attackerCard));
    state = withActive(state, 'bot', frail(withPrizeValue(1)));
    state = withBench(state, 'player', [makeMon(benchCard)]);
    state = nextTurn(state);
    expect(state.phase).toBe('promotion');
    expect([...state.pendingPromotions].sort()).toEqual(['bot', 'player']);
    state = apply(state, { type: 'Promote', player: 'player', benchIndex: 0 });
    expect(state.phase).toBe('promotion'); // still waiting for the bot
    state = apply(state, { type: 'Promote', player: 'bot', benchIndex: 0 });
    expect(state.phase).toBe('main');
    expect(state.turn).toBe('bot');
  });
});

describe('winning and ties', () => {
  /** Both Actives die of poison at the checkup; `bench` says who still has a Pokemon to promote. */
  function mutualKnockOut(
    benched: Record<PlayerId, boolean>,
    prizesLeft?: Record<PlayerId, number>,
  ) {
    let state = advanceTo(mainState('bot'), 4);
    const frail = (card: CardDef) => makeMon(card, { status: ['Poisoned'], damageCounters: 999 });
    state = withActive(state, 'player', frail(attackerCard));
    state = withActive(state, 'bot', frail(withPrizeValue(1)));
    state = withBench(state, 'player', benched.player ? [makeMon(benchCard)] : []);
    state = withBench(state, 'bot', benched.bot ? [makeMon(benchCard)] : []);
    if (prizesLeft) {
      state = structuredClone(state);
      for (const id of ['player', 'bot'] as const) {
        state.players[id].prizes = state.players[id].prizes.slice(0, prizesLeft[id]);
      }
    }
    return nextTurn(state);
  }

  it('is a tie when both players have no Pokemon left at the same moment', () => {
    const state = mutualKnockOut({ player: false, bot: false });
    expect(state.phase).toBe('game-over');
    expect(state.tie).toBe(true);
    expect(state.winner).toBeNull();
  });

  it('is a tie when both take their last Prize at the same moment', () => {
    const state = mutualKnockOut({ player: true, bot: true }, { player: 1, bot: 1 });
    expect(state.phase).toBe('game-over');
    expect(state.tie).toBe(true);
    expect(state.winner).toBeNull();
  });

  it('goes to the player who wins in more ways than the opponent', () => {
    // The player takes their last Prize AND the bot has no Pokemon left (2 ways); the bot only
    // wins because the player has no Pokemon left (1 way).
    const state = mutualKnockOut({ player: false, bot: false }, { player: 1, bot: 6 });
    expect(state.phase).toBe('game-over');
    expect(state.tie).toBe(false);
    expect(state.winner).toBe('player');
  });

  it('loses when you cannot draw at the start of your turn', () => {
    let state = advanceTo(mainState('bot'), 4);
    state = structuredClone(state);
    state.players.bot.deck = [];
    state = nextTurn(state); // the player ends their turn; the bot must draw from an empty deck
    expect(state.phase).toBe('game-over');
    expect(state.winner).toBe('player');
    expect(state.tie).toBe(false);
  });
});

describe('tiebreaker game', () => {
  it('is flagged, and the first Prize card taken wins', () => {
    let state = mainState('bot', { tiebreaker: true });
    expect(state.tiebreaker).toBe(true);
    state = advanceTo(state, 4);
    state = withActive(state, 'player', attacker());
    state = withActive(state, 'bot', doomed(withPrizeValue(1)));
    state = withBench(state, 'bot', [makeMon(benchCard), makeMon(benchCard)]);
    const after = attack(state);
    expect(after.players.player.prizes).toHaveLength(5);
    expect(after.phase).toBe('game-over'); // 5 Prizes still left, but it was the first one taken
    expect(after.winner).toBe('player');
  });

  it('a normal game is not affected', () => {
    const state = mainState('bot');
    expect(state.tiebreaker).toBe(false);
    expect(state.tie).toBe(false);
  });
});

describe('bot choices', () => {
  it('promotes a Pokemon that can attack in preference to one that cannot', () => {
    let state = attack(battle(withPrizeValue(1), 0));
    // Re-run with the bot owning two bench options: one charged, one not.
    state = advanceTo(mainState('bot'), 4);
    state = withActive(state, 'player', attacker());
    state = withActive(state, 'bot', doomed(withPrizeValue(1)));
    state = withBench(state, 'bot', [
      makeMon(benchCard),
      makeMon(attackerCard, { energyCards: energyFor(attackerCard.attacks![attackIndex].cost) }),
    ]);
    state = attack(state);
    expect(state.phase).toBe('promotion');
    expect(actingPlayer(state)).toBe('bot');
    expect(choosePromotion(state, 'bot')).toEqual({
      type: 'Promote',
      player: 'bot',
      benchIndex: 1,
    });
    expect(choosePromotion(state, 'player')).toBeNull();
    expect(chooseAction(state, 'bot')).toEqual({ type: 'Promote', player: 'bot', benchIndex: 1 });
  });
});
