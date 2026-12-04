import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, trainerUnavailableReason, type Action } from './actions';
import { botChoicePicks } from './effects';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 50 }],
};
const fighter: CardDef = { ...plain, type: 'Fighting' };
const ex: CardDef = { ...plain, tags: ['ex'] };

function game(
  hand: string[],
  { active = makeMon(plain), defender = makeMon(plain) } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', [makeMon(plain)]);
  state = withActive(state, 'bot', defender);
  state = withBench(state, 'bot', [makeMon(plain)]);
  return withHand(
    state,
    'player',
    hand.map((name) => cardNamed(name).id),
  );
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const playAll = (state: GameState) =>
  state.players.player.hand.reduce(
    (current, cardId) => act(current, { type: 'UseTrainer', player: 'player', cardId }),
    state,
  );
const attack = (state: GameState) =>
  act(state, { type: 'Attack', player: 'player', attackIndex: 0 });
const dealt = (hand: string[], options?: Parameters<typeof game>[1]) =>
  attack(playAll(game(hand, options))).players.bot.active!.damageCounters * 10;

describe('turn-long damage boosts', () => {
  it('Premium Power Pro: +30 for your Fighting Pokémon, each copy, this turn only', () => {
    const active = () => makeMon(fighter);
    expect(dealt(['Premium Power Pro'], { active: active() })).toBe(80);
    expect(dealt(['Premium Power Pro', 'Premium Power Pro'], { active: active() })).toBe(110);
    expect(dealt(['Premium Power Pro'])).toBe(50); // not a Fighting Pokémon
    const later = nextTurn(playAll(game(['Premium Power Pro'], { active: active() })));
    expect(later.turnFlags.damageBoosts).toBeUndefined();
  });

  it('is added before Weakness', () => {
    const defender = makeMon({ ...plain, weakness: 'Fighting' });
    expect(dealt(['Premium Power Pro'], { active: makeMon(fighter), defender })).toBe(160);
  });

  it("Black Belt's Training: +40 against a Pokémon ex only", () => {
    expect(dealt(["Black Belt's Training"], { defender: makeMon(ex) })).toBe(90);
    expect(dealt(["Black Belt's Training"])).toBe(50);
  });

  it('does not add to an attack that does no damage', () => {
    const nothing = { ...fighter, attacks: [{ name: 'Wait', cost: [], damage: 0 }] };
    expect(dealt(['Premium Power Pro'], { active: makeMon(nothing) })).toBe(0);
  });

  it('Kieran: choose the damage (+30 against ex or V) or a switch', () => {
    const asked = playAll(game(['Kieran'], { defender: makeMon(ex) }));
    expect(asked.pendingChoice!.options).toHaveLength(2);
    const boost = act(asked, { type: 'ResolveChoice', player: 'player', picks: [1] });
    expect(attack(boost).players.bot.active!.damageCounters).toBe(8);
    expect(botChoicePicks(asked, asked.pendingChoice!)).toEqual([1]);
    const switching = act(asked, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(switching.players.player.active!.instanceId).not.toBe(
      asked.players.player.active!.instanceId,
    );
    expect(switching.turnFlags.damageBoosts).toBeUndefined();
    const v = { ...plain, name: 'Test VSTAR' };
    const against = playAll(game(['Kieran'], { defender: makeMon(v) }));
    const done = act(against, { type: 'ResolveChoice', player: 'player', picks: [1] });
    expect(attack(done).players.bot.active!.damageCounters).toBe(8);
  });

  it('Kieran with no Bench just boosts', () => {
    const state = game(['Kieran']);
    state.players.player.bench = [];
    const done = playAll(state);
    expect(done.pendingChoice).toBeNull();
    expect(done.turnFlags.damageBoosts).toHaveLength(1);
  });

  it('Binding Mochi: +40 only while its Pokémon is Poisoned and Tools work', () => {
    const mochi = cardNamed('Binding Mochi').id;
    const holder = (status: PokemonInPlay['status']) => makeMon(plain, { tools: [mochi], status });
    expect(dealt([], { active: holder(['Poisoned']) })).toBe(90);
    expect(dealt([], { active: holder([]) })).toBe(50);
    const jammed = game([], { active: holder(['Poisoned']) });
    jammed.stadium = cardNamed('Jamming Tower').id;
    expect(attack(jammed).players.bot.active!.damageCounters).toBe(5);
  });
});

describe('Briar', () => {
  const tera: CardDef = { ...plain, tags: ['Tera'] };
  const briarGame = (active: PokemonInPlay, hand = ['Briar']) => {
    const state = game(hand, { active, defender: makeMon({ ...plain, hp: 50 }) });
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 2);
    return state;
  };
  const taken = (state: GameState) => 6 - state.players.player.prizes.length;

  it('needs the opponent on exactly 2 Prize cards', () => {
    const state = game(['Briar']);
    const id = state.players.player.hand[0];
    expect(trainerUnavailableReason(state, 'player', id)).toContain('exactly 2');
  });

  it('1 more Prize for a Knock Out by a Tera Pokémon attack, and only then', () => {
    expect(taken(attack(playAll(briarGame(makeMon(tera)))))).toBe(2);
    expect(taken(attack(playAll(briarGame(makeMon(plain)))))).toBe(1);
    expect(taken(attack(briarGame(makeMon(tera), [])))).toBe(1);
  });
});

describe("a boost lasts for both of Festival Lead's attacks", () => {
  const dipplin = cardNamed('Dipplin', 'Do the Wave');
  /** Do the Wave with 2 on the Bench: 40, plus the boost against a Pokémon ex. */
  function festival(card: string, defenderHp = 990) {
    const grass = basicEnergyOf('Grass')!.id;
    const state = game([card], {
      active: makeMon(dipplin, { energyCards: [grass] }),
      defender: makeMon({ ...ex, hp: defenderHp }),
    });
    state.players.player.bench = [makeMon(plain), makeMon(plain)];
    state.players.bot.bench = [makeMon(ex)];
    state.stadium = cardNamed('Festival Grounds').id;
    state.stadiumOwner = 'player';
    let played = playAll(state);
    if (played.pendingChoice) {
      played = act(played, { type: 'ResolveChoice', player: 'player', picks: [1] }); // Kieran: damage
    }
    return attack(played);
  }
  const again = (state: GameState) =>
    act(state, { type: 'ResolveConfirm', player: 'player', yes: true });

  it('each boost card applies to both attacks', () =>
    eachRow(
      [
        ["Black Belt's Training", 80],
        ['Kieran', 70],
      ],
      (card, each) => {
        const first = festival(card);
        expect(first.players.bot.active!.damageCounters * 10).toBe(each);
        expect(again(first).players.bot.active!.damageCounters * 10).toBe(each * 2);
      },
    ));

  it('also against the new Active after the first attack Knocks Out', () => {
    // 80 only with the boost, so this Knock Out is the boost's doing too.
    const first = festival("Black Belt's Training", 80);
    expect(first.phase).toBe('promotion');
    const promoted = act(first, { type: 'Promote', player: 'bot', benchIndex: 0 });
    expect(again(promoted).players.bot.active!.damageCounters * 10).toBe(80);
  });
});
