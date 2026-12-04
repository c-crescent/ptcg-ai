import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, trainerUnavailableReason, type Action } from './actions';
import { actingPlayer, chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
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
import type { CardDef, GameState, PlayerId } from './types';

const areaZero = cardNamed('Area Zero Underdepths').id;
const battleCage = cardNamed('Battle Cage').id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
};
const tera: CardDef = { ...plain, id: plain.id, name: 'Tera Test', tags: ['Tera'] };
const mons = (count: number, card = plain) => Array.from({ length: count }, () => makeMon(card));
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
/** Let whoever owes the discard pick the first ones. */
const discardFirst = (state: GameState) => {
  const choice = state.pendingChoice!;
  expect(choice.handler).toBe('benchTrim');
  const picks = Array.from({ length: choice.min }, (_, i) => i);
  return act(state, { type: 'ResolveChoice', player: choice.player, picks });
};

/** The player's turn 4 with Area Zero Underdepths in play (played by `owner`). */
function game(owner: PlayerId = 'player'): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon(tera));
  state = withBench(state, 'player', mons(5));
  state = withActive(state, 'bot', makeMon(plain));
  state = withBench(state, 'bot', mons(2));
  state = withHand(state, 'player', []);
  state.stadium = areaZero;
  state.stadiumOwner = owner;
  state.players.player.benchLimit = 8;
  return state;
}

describe('Area Zero Underdepths', () => {
  it('lets a player with a Tera Pokémon in play bench up to 8, and only them', () => {
    const basic = cardNamed('Solrock').id;
    let state = withHand(game(), 'player', [areaZero, basic, basic, basic, basic]);
    state.stadium = null;
    state = act(state, { type: 'UseTrainer', player: 'player', cardId: areaZero });
    expect(state.players.player.benchLimit).toBe(8);
    expect(state.players.bot.benchLimit).toBe(5);
    for (let i = 0; i < 3; i += 1) {
      state = act(state, { type: 'PlayBasicToBench', player: 'player', cardId: basic });
    }
    expect(state.players.player.bench).toHaveLength(8);
    expect(applyAction(state, { type: 'PlayBasicToBench', player: 'player', cardId: basic })).toBe(
      state,
    );
  });

  it('makes room for Buddy-Buddy Poffin on a Bench of 5', () => {
    const poffin = cardNamed('Buddy-Buddy Poffin').id;
    const state = withHand(game(), 'player', [poffin]);
    expect(trainerUnavailableReason(state, 'player', poffin)).toBeNull();
  });

  it('replaced: its player discards first, then the other, and no Prizes are taken', () => {
    let state = game('bot');
    state.players.bot.active = makeMon(tera);
    state.players.player.bench = mons(7);
    state.players.bot.bench = mons(6);
    state = withHand(state, 'player', [battleCage]);
    const asked = act(state, { type: 'UseTrainer', player: 'player', cardId: battleCage });
    expect(asked.pendingChoice).toMatchObject({ player: 'bot', min: 1 });
    const then = discardFirst(asked);
    expect(then.pendingChoice).toMatchObject({ player: 'player', min: 2 });
    const done = discardFirst(then);
    expect(done.players.player.bench).toHaveLength(5);
    expect(done.players.bot.bench).toHaveLength(5);
    expect(done.players.player.discard).toHaveLength(2);
    expect(done.players.player.prizes).toHaveLength(6);
    expect(done.players.bot.prizes).toHaveLength(6);
  });

  it('a Stadium that lowers HP: the Bench is cut before anything is Knocked Out', () => {
    // The Pokémon discarded to the limit gives no Prize even if the new Stadium would have Knocked it Out.
    const stage2 = { ...plain, hp: 30, subtypes: ['Stage 2'] };
    let state = game();
    // Gravity Mountain takes 30 HP from a Stage 2, so this one would be Knocked Out by it.
    state.players.player.bench = [makeMon(stage2), ...mons(5)];
    state = withHand(state, 'player', [cardNamed('Gravity Mountain').id]);
    const asked = act(state, {
      type: 'UseTrainer',
      player: 'player',
      cardId: cardNamed('Gravity Mountain').id,
    });
    expect(asked.pendingChoice!.handler).toBe('benchTrim');
    const done = discardFirst(asked);
    expect(done.players.bot.prizes).toHaveLength(6);
  });

  it('the only Tera Knocked Out: discard to 5 before choosing the new Active', () => {
    const state = game();
    state.turn = 'bot';
    const attacker = cardNamed('Solrock');
    state.players.bot.active = makeMon(
      { ...plain, attacks: [{ name: 'Hit', cost: [], damage: 990 }] },
      { energyCards: energyFor(attacker.attacks![0].cost) },
    );
    state.players.player.bench = mons(7);
    const asked = act(state, { type: 'Attack', player: 'bot', attackIndex: 0 });
    expect(asked.pendingChoice).toMatchObject({ player: 'player', min: 2 });
    expect(asked.phase).not.toBe('promotion');
    expect(asked.players.bot.prizes).toHaveLength(5); // the Knock Out came first
    const trimmed = discardFirst(asked);
    expect(trimmed.phase).toBe('promotion');
    expect(actingPlayer(trimmed)).toBe('player');
    const done = act(trimmed, { type: 'Promote', player: 'player', benchIndex: 0 });
    expect(done.players.player.bench).toHaveLength(4);
    expect(done.turn).toBe('player');
  });

  it('a Benched Tera Knocked Out: the Bench is cut before the turn passes', () => {
    const state = game();
    state.players.player.active = makeMon(
      { ...plain, attacks: [{ name: 'Hit', cost: [], damage: 10 }] },
      { damageCounters: 0 },
    );
    state.players.player.bench = [makeMon({ ...tera, hp: 10 }, { damageCounters: 1 }), ...mons(6)];
    const asked = act(state, { type: 'Attack', player: 'player', attackIndex: 0 });
    expect(asked.turn).toBe('player');
    expect(asked.pendingChoice).toMatchObject({ player: 'player', min: 1 });
    expect(discardFirst(asked).turn).toBe('bot');
  });

  it('the bot discards the least built-up Pokémon, and gets to promote afterwards', () => {
    let state = game();
    state.players.bot.active = makeMon(tera);
    state.players.bot.bench = mons(6);
    state.players.bot.bench[0].energyCards = [basicEnergyOf('Fire')!.id];
    state.players.bot.benchLimit = 8;
    state = withHand(state, 'player', [battleCage]);
    const asked = act(state, { type: 'UseTrainer', player: 'player', cardId: battleCage });
    // Only the bot is over: the player has exactly 5.
    expect(asked.pendingChoice!.player).toBe('bot');
    const done = applyAction(asked, chooseAction(asked, 'bot'));
    expect(done.players.bot.bench).toHaveLength(5);
    expect(done.players.bot.bench[0].energyCards).toHaveLength(1);
  });
});
