import { describe, expect, it } from 'vitest';
import { CARD_DB } from '../cards/data';
import { applyAction, createInitialState } from '../engine/actions';
import { isBasicPokemon } from '../engine/helpers';
import type { GameState, PlayerId } from '../engine/types';
import { OPPONENT_DECKS } from '../opponents';
import { actingPlayer, chooseAction, runBotSetup } from './bot';
import { winChance } from './evalModel';
import { attachChoice, deal, skipBench, stats } from './lookahead';

const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** A game of N Zoroark (the bot's seat) against Dragapult, played to the first of its main phases with a Basic to bench. */
function benchingState(opponent = 'Dragapult'): { state: GameState; me: PlayerId; basic: string } {
  const me: PlayerId = 'player';
  let state = createInitialState(7, {
    playerDeck: deckOf('N Zoroark'),
    botDeck: deckOf(opponent),
    deckNames: { player: 'N Zoroark', bot: opponent },
  });
  state = applyAction(state, { type: 'ChooseFirst', player: state.setup!.coinWinner, first: me });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  for (let steps = 0; steps < 2000 && state.phase !== 'game-over'; steps += 1) {
    const side = state.players[me];
    const basic = side.hand.find((id) => isBasicPokemon(CARD_DB[id]));
    if (
      state.turn === me &&
      state.phase === 'main' &&
      actingPlayer(state) === me &&
      side.bench.length > 0 &&
      basic
    )
      return { state, me, basic };
    state = applyAction(state, chooseAction(state, actingPlayer(state)));
  }
  throw new Error('no such position came up');
}

describe('reply lookahead', () => {
  it('deals the hidden cards again without changing what is known', () => {
    const { state, me } = benchingState();
    const dealt = deal(state, me, 123);
    const them: PlayerId = me === 'player' ? 'bot' : 'player';
    const key = (ids: string[]) => ids.slice().sort().join();
    for (const who of [me, them]) {
      const before = state.players[who];
      const after = dealt.players[who];
      expect(after.hand.length).toBe(before.hand.length);
      expect(after.deck.length).toBe(before.deck.length);
      expect(after.prizes.length).toBe(before.prizes.length);
      expect(key([...after.hand, ...after.deck, ...after.prizes])).toBe(
        key([...before.hand, ...before.deck, ...before.prizes]),
      );
    }
    expect(dealt.players[me].hand).toEqual(state.players[me].hand);
    expect(dealt.players[them].hand).not.toEqual(state.players[them].hand);
    expect(dealt.players[me].active).toBe(state.players[me].active);
  });

  it('plays both choices on through the reply, leaves the position alone and decides once a turn', () => {
    const { state, me, basic } = benchingState();
    const before = JSON.stringify(state);
    const asked = stats.asked;
    const first = skipBench(state, me, basic, chooseAction);
    expect(typeof first).toBe('boolean');
    expect(stats.asked).toBe(asked + 1);
    expect(stats.failed).toBe(0);
    expect(JSON.stringify(state)).toBe(before);
    // The same turn and name: the answer is remembered, nothing is played out again.
    expect(skipBench(state, me, basic, chooseAction)).toBe(first);
    expect(stats.asked).toBe(asked + 1);
  });

  it('asks nothing against a deck that cannot spread damage', () => {
    const { state: none, me, basic } = benchingState('Mega Lucario');
    const asked = stats.asked;
    expect(skipBench(none, me, basic, chooseAction)).toBe(false);
    expect(stats.asked).toBe(asked);
  });

  it('scores a position as a chance of winning, higher with more Prizes taken', () => {
    const { state, me } = benchingState();
    const p = winChance(state, me);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
    const ahead = {
      ...state,
      players: {
        ...state.players,
        [me]: { ...state.players[me], prizes: state.players[me].prizes.slice(2) },
      },
    } as GameState;
    expect(winChance(ahead, me)).toBeGreaterThan(p);
  });

  it("tries the turn's Energy on each Pokemon, leaves the position alone and decides once a turn", () => {
    const { state, me } = benchingState();
    const energy = state.players[me].hand.find((id) => CARD_DB[id].supertype === 'Energy');
    if (!energy) return; // no Energy in this deal: nothing to place
    const usual = { type: 'AttachEnergy', player: me, cardId: energy, target: 'active' } as const;
    const before = JSON.stringify(state);
    const asked = stats.attached;
    const pick = attachChoice(state, me, usual, chooseAction);
    expect(pick.type).toBe('AttachEnergy');
    expect(applyAction(state, pick)).not.toBe(state);
    expect(stats.attached).toBe(asked + 1);
    expect(stats.failed).toBe(0);
    expect(JSON.stringify(state)).toBe(before);
    expect(attachChoice(state, me, usual, chooseAction)).toBe(pick);
    expect(stats.attached).toBe(asked + 1);
  });

  it('does not carry a choice from one game into the next', () => {
    const { state, me } = benchingState();
    const energy = state.players[me].hand.find((id) => CARD_DB[id].supertype === 'Energy');
    if (!energy) return;
    const usual = { type: 'AttachEnergy', player: me, cardId: energy, target: 'active' } as const;
    attachChoice(state, me, usual, chooseAction);
    const asked = stats.attached;
    // The same turn and player in another game (a worker plays many in a row): decided afresh.
    attachChoice({ ...state, seed: (state.seed ?? 0) + 1 }, me, usual, chooseAction);
    expect(stats.attached).toBe(asked + 1);
  });
});
