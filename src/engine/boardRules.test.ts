import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { stadiumEffectUnavailableReason } from './abilities';
import { applyAction, canEvolve, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import { retreatCostOf } from './passives';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;
const stadium = (name: string) => cardNamed(name).id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  retreat: 0,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 10 }],
};

function game(active = makeMon(plain), bench: PokemonInPlay[] = [makeMon(plain)]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', bench);
  state = withActive(state, 'bot', makeMon(plain));
  state = withBench(state, 'bot', [makeMon(plain)]);
  return withHand(state, 'player', []);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState, attackIndex = 0) =>
  act(state, { type: 'Attack', player: 'player', attackIndex });
const retreat = (state: GameState) =>
  act(state, { type: 'Retreat', player: 'player', benchIndex: 0 });

describe('Gale Thrust (Mega Lopunny ex)', () => {
  const lopunny = cardNamed('Mega Lopunny ex', 'Gale Thrust');
  const index = lopunny.attacks!.findIndex((a) => a.name === 'Gale Thrust');
  const ready = () => makeMon(lopunny, { energyCards: energyFor(lopunny.attacks![index].cost) });
  const dealt = (state: GameState) => attack(state, index).players.bot.active!.damageCounters * 10;

  it('does 170 more after moving up from the Bench this turn', () => {
    expect(dealt(game(ready()))).toBe(60);
    expect(dealt(retreat(game(makeMon(plain), [ready()])))).toBe(230);
  });

  it('counts a promotion during your own turn, not one during the opponent’s', () => {
    const own = game(makeMon(plain), [ready()]);
    own.players.player.active = null;
    own.phase = 'promotion';
    own.pendingPromotions = ['player'];
    own.promotionResume = { kind: 'continue', player: 'player' };
    const promoted = act(own, { type: 'Promote', player: 'player', benchIndex: 0 });
    expect(dealt(promoted)).toBe(230);
    const theirs = structuredClone(own);
    theirs.turn = 'bot';
    theirs.promotionResume = { kind: 'checkup', player: 'bot' };
    const later = act(theirs, { type: 'Promote', player: 'player', benchIndex: 0 });
    expect(later.turn).toBe('player');
    expect(dealt(later)).toBe(60);
  });

  it('is not remembered next turn', () => {
    const moved = retreat(game(makeMon(plain), [ready()]));
    expect(dealt(nextTurn(nextTurn(moved)))).toBe(60);
  });

  it('a Buneary that moved and then evolved does not count', () => {
    const buneary = cardNamed('Buneary');
    let state = game(makeMon(plain), [makeMon(buneary, { energyCards: [fire, fire, fire] })]);
    state = withHand(retreat(state), 'player', [lopunny.id]);
    const evolved = act(state, {
      type: 'Evolve',
      player: 'player',
      cardId: lopunny.id,
      target: 'active',
    });
    expect(evolved.players.player.active!.movedActiveTurn).toBeUndefined();
  });
});

describe('Forest of Vitality', () => {
  const applin = cardNamed('Applin');
  const dipplin = cardNamed('Dipplin', 'Do the Wave');
  const hydrapple = cardNamed('Hydrapple ex');
  const fresh = (turn: number, inPlay = true) => {
    let state = game(makeMon(applin, { turnPlayed: turn }));
    state.stadium = inPlay ? stadium('Forest of Vitality') : null;
    state = withHand(state, 'player', [dipplin.id, hydrapple.id]);
    return state;
  };
  const evolve = (state: GameState, cardId: string) =>
    act(state, { type: 'Evolve', player: 'player', cardId, target: 'active' });

  it('lets a [G] Pokémon evolve twice the turn it was played', () => {
    expect(canEvolve(fresh(4, false), 'player', dipplin.id, 'active')).toBe(false);
    const once = evolve(fresh(4), dipplin.id);
    const twice = evolve(once, hydrapple.id);
    expect(twice.players.player.active!.card.name).toBe('Hydrapple ex');
  });

  it("not on a player's first turn, and not other types", () => {
    const first = fresh(4);
    first.turnNumber = 2;
    first.players.player.active!.turnPlayed = 2;
    expect(canEvolve(first, 'player', dipplin.id, 'active')).toBe(false);
    const beldum = game(makeMon(cardNamed('Charcadet'), { turnPlayed: 4 }));
    beldum.stadium = stadium('Forest of Vitality');
    const evolution = CARD_LIST.find((c) => c.evolvesFrom === 'Charcadet')!;
    const withCard = withHand(beldum, 'player', [evolution.id]);
    expect(canEvolve(withCard, 'player', evolution.id, 'active')).toBe(false);
  });
});

describe("N's Castle", () => {
  it("gives N's Pokémon no Retreat Cost", () => {
    const state = game(makeMon(cardNamed("N's Zekrom")), [makeMon(plain)]);
    const cost = () => retreatCostOf(state, 'player', state.players.player.active!).cost;
    expect(cost()).toBeGreaterThan(0);
    state.stadium = stadium("N's Castle");
    expect(cost()).toBe(0);
  });
});

describe('Academy at Night', () => {
  it('puts a card from the hand on top of the deck, once a turn; the bot leaves it', () => {
    let state = withHand(game(), 'player', [fire, water]);
    state.stadium = stadium('Academy at Night');
    state.turnFlags.energyAttached = true;
    expect(chooseAction(state, 'player').type).not.toBe('UseStadium');
    state = act(state, { type: 'UseStadium', player: 'player' });
    const done = act(state, { type: 'ResolveChoice', player: 'player', picks: [1] });
    expect(done.players.player.deck[0]).toBe(water);
    expect(done.players.player.hand).toEqual([fire]);
    expect(stadiumEffectUnavailableReason(done, 'player')).toBe('Already used this turn');
  });
});

describe('Powerglass', () => {
  const glass = cardNamed('Powerglass').id;
  const holder = () => makeMon(plain, { tools: [glass] });
  const withDiscard = (active = holder()) => {
    const state = game(active);
    state.players.player.discard = [water];
    return state;
  };
  const answer = (state: GameState, picks: number[]) =>
    act(state, { type: 'ResolveChoice', player: state.pendingChoice!.player, picks });

  it('offers a Basic Energy when ending the turn and when attacking', () =>
    eachRow(['ending the turn', 'attacking'], (how) => {
      const state = withDiscard();
      const asked =
        how === 'attacking' ? attack(state) : act(state, { type: 'EndTurn', player: 'player' });
      expect(asked.pendingChoice).toMatchObject({ source: 'Powerglass', min: 0 });
      expect(asked.turn).toBe('player');
      const done = answer(asked, [0]);
      expect(done.players.player.active!.energyCards).toEqual([water]);
      expect(done.turn).toBe('bot');
      expect(answer(asked, []).turn).toBe('bot'); // may be declined
    }));

  it('only in the Active Spot, with something to take', () => {
    const benched = withDiscard(makeMon(plain));
    benched.players.player.bench = [holder()];
    expect(act(benched, { type: 'EndTurn', player: 'player' }).turn).toBe('bot');
    const nothing = game(holder());
    expect(act(nothing, { type: 'EndTurn', player: 'player' }).turn).toBe('bot');
  });

  it('asks after the opponent has replaced a Knocked Out Pokémon', () => {
    const state = withDiscard();
    state.players.bot.active!.damageCounters = 98;
    const attacked = attack(state);
    expect(attacked.phase).toBe('promotion');
    const promoted = act(attacked, { type: 'Promote', player: 'bot', benchIndex: 0 });
    expect(promoted.pendingChoice!.source).toBe('Powerglass');
    expect(answer(promoted, [0]).turn).toBe('bot');
  });
});
