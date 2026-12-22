import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState } from '../engine/types';
import { setSwitches } from './exp';
import { afterReply, allowed, better, optionsAt } from './lookahead';
import { asLiveGame } from './rollout';

const plain = (name: string, hp: number, damage: number): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  name,
  hp,
  prizeValue: 1,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  retreat: 3,
  attacks: [{ name: 'Hit', cost: ['Colorless'], damage }],
});
const fire = basicEnergyOf('Fire')!.id;

/** Their attack ran on the bot's Active: it promotes a frail Pokemon (the game's last Prize) or a sturdy one. */
function promoting(): GameState {
  let state = structuredClone(advanceTo(mainState('player'), 4));
  while (state.turn !== 'player') state = advanceTo(state, state.turnNumber + 1);
  state = withActive(state, 'player', makeMon(plain('Hitter', 300, 100), { energyCards: [fire] }));
  state = withBench(state, 'player', []);
  state = withHand(state, 'player', []);
  state = withHand(state, 'bot', []);
  state = withBench(state, 'bot', [
    makeMon(plain('Frail', 50, 10)),
    makeMon(plain('Frail', 50, 10)),
    makeMon(plain('Sturdy', 300, 10)),
  ]);
  state.players.bot.active = null;
  state.players.player.prizes = state.players.player.prizes.slice(0, 1);
  return {
    ...state,
    phase: 'promotion',
    pendingPromotions: ['bot'],
    promotionResume: { kind: 'checkup', player: 'player' },
  };
}
const frail = { type: 'Promote', player: 'bot', benchIndex: 0 } as const;

describe('reply look-ahead', () => {
  it('offers each different play once, the usual one first', () => {
    expect(optionsAt(promoting(), 'bot', frail).map((o) => o.text)).toEqual([
      'promote Frail (Bench 1)',
      'promote Sturdy (Bench 3)',
    ]);
  });
  it('replaces a promotion their reply punishes, with the evidence, and keeps a sound one', () => {
    const state = promoting();
    const options = optionsAt(state, 'bot', frail);
    const found = better(state, 'bot', options);
    expect(found?.option.first).toEqual({ ...frail, benchIndex: 2 });
    expect(found?.why).toMatch(
      /promote Sturdy .* instead of promote Frail .* they take 1\.0 -> 0\.0/,
    );
    expect(better(state, 'bot', [...options].reverse())).toBeNull();
  });
  it('asks before the turn ends about the moves left, and wants a Prize in a change', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 4));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    // They Knock Out the Active whatever we do. A fuller Bench is all there is to gain, and the eval alone would take it.
    const hitter = makeMon(plain('Hitter', 300, 100), { energyCards: [fire] });
    state = withActive(state, 'player', hitter);
    state = withBench(state, 'player', []);
    state = withHand(state, 'player', []);
    state = withActive(state, 'bot', makeMon(plain('Frail', 50, 10)));
    state = withBench(state, 'bot', [makeMon(plain('Idle', 300, 10))]);
    state = withHand(state, 'bot', [CARD_LIST.find((c) => c.name === 'Riolu')!.id]);
    const options = optionsAt(state, 'bot', { type: 'EndTurn', player: 'bot' });
    expect(options.map((o) => o.text)).toContain('PlayBasicToBench Riolu');
    expect(better(state, 'bot', options)).toBeNull();
  });
  it("never offers what the plan's rules forbid", () => {
    let state = structuredClone(advanceTo(mainState('bot'), 4));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'Slowking' };
    const kangaskhan = CARD_LIST.find((c) => c.name === 'Mega Kangaskhan ex')!;
    const slowpoke = CARD_LIST.find((c) => c.name === 'Slowpoke')!;
    state = withActive(state, 'bot', makeMon(kangaskhan));
    state = withBench(state, 'bot', [makeMon(slowpoke)]);
    const onto = (target: 'active' | number) =>
      allowed(state, 'bot', { type: 'AttachEnergy', player: 'bot', cardId: fire, target });
    expect([onto('active'), onto(0)]).toEqual([false, true]);
  });
  it('keeps the usual play when a live game runs out of time', () => {
    const before = setSwitches(['replyLookahead']);
    try {
      const state = promoting();
      expect(asLiveGame(0, () => afterReply(state, 'bot', frail))).toBe(frail);
      expect(afterReply(state, 'bot', frail)).toEqual({ ...frail, benchIndex: 2 });
    } finally {
      setSwitches(before);
    }
  });
  it('runs in a live game with the switch off, and in nothing else', () => {
    const before = setSwitches([]);
    try {
      const state = promoting();
      const live = asLiveGame(60_000, () => afterReply(state, 'bot', frail));
      expect(live).toEqual({ ...frail, benchIndex: 2 });
      expect(afterReply(state, 'bot', frail)).toBe(frail);
    } finally {
      setSwitches(before);
    }
  });
});
