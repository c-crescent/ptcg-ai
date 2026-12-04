import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import { inflictStatus } from './status';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';
import { eachRow } from '../eachRow';

const grass = basicEnergyOf('Grass')!.id;
const grounds = cardNamed('Festival Grounds').id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
};
const dipplin = cardNamed('Dipplin', 'Do the Wave');

/** The player's turn 4: Dipplin with 2 Benched Pokémon (40 damage), Festival Grounds in play. */
function game({ defenderHp = 990, stadium = grounds as string | null } = {}): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon(dipplin, { energyCards: [grass] }));
  state = withBench(state, 'player', [makeMon(plain), makeMon(plain)]);
  state = withActive(state, 'bot', makeMon({ ...plain, hp: defenderHp }));
  state = withBench(state, 'bot', [makeMon(plain)]);
  state.stadium = stadium;
  state.stadiumOwner = stadium ? 'player' : null;
  return state;
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState) =>
  act(state, { type: 'Attack', player: 'player', attackIndex: 0 });
const answer = (state: GameState, yes: boolean) =>
  act(state, { type: 'ResolveConfirm', player: 'player', yes });
const dealt = (state: GameState) => state.players.bot.active!.damageCounters * 10;

describe('Festival Lead (Dipplin)', () => {
  it('asks at once, lets nothing else happen, and the second attack ends the turn', () => {
    const first = attack(game());
    expect(first.pendingConfirm).toMatchObject({ source: 'Do the Wave', attack: { again: true } });
    expect(first.turn).toBe('player');
    expect(applyAction(first, { type: 'EndTurn', player: 'player' })).toBe(first);
    const second = answer(first, true);
    expect(dealt(second)).toBe(80);
    expect(second.pendingConfirm).toBeNull(); // never a third
    expect(second.turn).toBe('bot');
  });

  it('may be declined', () => {
    const done = answer(attack(game()), false);
    expect(dealt(done)).toBe(40);
    expect(done.turn).toBe('bot');
  });

  it('after a Knock Out, asks once the opponent has chosen a new Active', () => {
    const first = attack(game({ defenderHp: 40 }));
    expect(first.phase).toBe('promotion');
    expect(first.pendingConfirm).toBeNull();
    const promoted = act(first, { type: 'Promote', player: 'bot', benchIndex: 0 });
    expect(promoted.pendingConfirm).toMatchObject({ attack: { again: true } });
    expect(dealt(answer(promoted, true))).toBe(40);
  });

  it('a Knock Out that wins the game asks nothing', () => {
    const state = game({ defenderHp: 40 });
    state.players.bot.bench = [];
    const done = attack(state);
    expect(done.phase).toBe('game-over');
    expect(done.pendingConfirm).toBeNull();
  });

  it('needs Festival Grounds, and is only for the turn', () => {
    expect(attack(game({ stadium: null })).turn).toBe('bot');
    const state = nextTurn(answer(attack(game()), true));
    expect(state.turnFlags.secondAttack).toBeUndefined();
  });

  it('the bot attacks twice', () => {
    const first = attack(game());
    expect(chooseAction(first, 'player')).toMatchObject({ type: 'ResolveConfirm', yes: true });
  });
});

describe('Festival Grounds', () => {
  it('stops and cures Special Conditions on Pokémon with Energy, on both sides', () => {
    const state = game();
    state.players.bot.active!.status = ['Poisoned'];
    expect(inflictStatus(state, 'player', 'Confused')).toBe(false);
    expect(inflictStatus(state, 'bot', 'Confused')).toBe(true); // no Energy
    state.players.bot.active!.energyCards = [grass];
    const done = attack(state);
    expect(done.players.bot.active!.status).toEqual([]);
    expect(dealt(done)).toBe(40); // no poison damage before the second attack or at the checkup
  });
});

describe("Rampaging Thunder: can't attack next turn", () => {
  const zekrom = cardNamed("N's Zekrom", 'Rampaging Thunder');
  const energy = (['Fire', 'Lightning', 'Lightning', 'Fire'] as const).map(
    (type) => basicEnergyOf(type)!.id,
  );

  it('its own attack and one copied by Night Joker', () =>
    eachRow(['its own', 'copied by Night Joker'], (how) => {
      let state = game({ stadium: null });
      if (how === 'its own') {
        state = withActive(state, 'player', makeMon(zekrom, { energyCards: energy }));
      } else {
        const dark = basicEnergyOf('Darkness')!.id;
        const zoroark = cardNamed("N's Zoroark ex", 'Night Joker');
        state = withActive(state, 'player', makeMon(zoroark, { energyCards: [dark, dark] }));
        state = withBench(state, 'player', [makeMon(zekrom)]);
      }
      const index = state.players.player.active!.card.attacks!.findIndex((a) =>
        ['Night Joker', 'Rampaging Thunder'].includes(a.name),
      );
      let done = act(state, { type: 'Attack', player: 'player', attackIndex: index });
      if (done.pendingChoice) {
        const pick = done.pendingChoice.options.findIndex(
          (o) => o.kind === 'attack' && zekrom.attacks![o.attackIndex].name === 'Rampaging Thunder',
        );
        done = act(done, { type: 'ResolveChoice', player: 'player', picks: [pick] });
      }
      expect(dealt(done)).toBe(250);
      const later = nextTurn(done);
      const again = applyAction(later, { type: 'Attack', player: 'player', attackIndex: index });
      expect(again).toBe(later);
      const after = nextTurn(nextTurn(later));
      expect(after.players.player.active!.effects ?? []).toEqual([]);
    }));
});
