import { describe, expect, it } from 'vitest';
import { applyAction } from './actions';
import { stadiumEffectName, stadiumEffectUnavailableReason } from './abilities';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState } from './types';

const named = (name: string): CardDef => {
  const found = CARD_LIST.find((c) => c.name === name);
  if (!found) throw new Error(`card not found: ${name}`);
  return found;
};
const community = named('Community Center');
const judge = named('Judge');
const use = (state: GameState, player: 'player' | 'bot' = 'player') =>
  applyAction(state, { type: 'UseStadium', player });

/** The player's turn 4 with Community Center in play and some damaged Pokémon. */
function board(): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state.stadium = community.id;
  state.stadiumOwner = 'bot'; // the opponent played it: either player may use it
  state = withActive(state, 'player', makeMon(named('Solrock'), { damageCounters: 3 }));
  state = withBench(state, 'player', [
    makeMon(named('Lunatone'), { damageCounters: 1 }),
    makeMon(named('Charcadet')),
  ]);
  return state;
}
const playSupporter = (state: GameState) =>
  applyAction(withHand(state, 'player', [judge.id]), {
    type: 'UseTrainer',
    player: 'player',
    cardId: judge.id,
  });

describe('Community Center (an activated Stadium effect)', () => {
  it('is only usable after a Supporter was played this turn', () => {
    const state = board();
    expect(stadiumEffectName(state)).toBe('Community Center');
    expect(stadiumEffectUnavailableReason(state, 'player')).toContain('Supporter');
    expect(use(state)).toBe(state);
    const after = playSupporter(state);
    expect(stadiumEffectUnavailableReason(after, 'player')).toBeNull();
  });

  it('heals 10 damage from each of your Pokémon, logs it, and does not end the turn', () => {
    const state = use(playSupporter(board()));
    const side = state.players.player;
    expect(side.active!.damageCounters).toBe(2);
    expect(side.bench.map((p) => p.damageCounters)).toEqual([0, 0]);
    expect(state.log.at(-1)).toContain('used Community Center and healed 10 damage from 2');
    expect(state.turn).toBe('player');
    // Only your own Pokémon.
    expect(state.players.bot.active!.damageCounters).toBe(
      board().players.bot.active!.damageCounters,
    );
  });

  it("can be used once during each player's turn, and again on the next turn", () => {
    let state = use(playSupporter(board()));
    expect(stadiumEffectUnavailableReason(state, 'player')).toBe('Already used this turn');
    expect(use(state)).toBe(state);
    state = nextTurn(state); // the bot's turn: its own use
    expect(state.turn).toBe('bot');
    state = nextTurn(state); // back to the player's next turn
    state = playSupporter(state);
    expect(stadiumEffectUnavailableReason(state, 'player')).toBeNull();
  });

  it("is refused when none of your Pokémon are damaged, or on the other player's turn", () => {
    const state = playSupporter(board());
    state.players.player.active!.damageCounters = 0;
    state.players.player.bench.forEach((p) => (p.damageCounters = 0));
    expect(stadiumEffectUnavailableReason(state, 'player')).toContain('damaged');
    const wrongTurn = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    wrongTurn.stadium = community.id;
    expect(stadiumEffectUnavailableReason(wrongTurn, 'player')).toBe('Not your turn');
  });

  it('other Stadiums have no effect to use', () => {
    const state = board();
    state.stadium = named('Jamming Tower').id;
    expect(stadiumEffectName(state)).toBeNull();
    expect(stadiumEffectUnavailableReason(state, 'player')).toContain('no effect');
  });

  it('the bot uses it right after playing a Supporter', () => {
    let state = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    state.stadium = community.id;
    state = withActive(state, 'bot', makeMon(named('Solrock'), { damageCounters: 2 }));
    state = withHand(state, 'bot', []);
    state.turnFlags.supporterPlayed = true;
    expect(chooseAction(state, 'bot')).toEqual({ type: 'UseStadium', player: 'bot' });
  });
});
