import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState } from '../engine/types';
import { chooseAction } from './bot';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const supporters = (...names: string[]) => names.map((n) => id(`Team Rocket's ${n}`));

/** The bot's turn with a powered Honchkrow, against `theirs` Active and Bench. */
function table(hand: string[], theirs: string, bench: string[] = ['Solrock']): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: "Rocket's Honchkrow" };
  const krow = makeMon(named("Team Rocket's Honchkrow"), {
    energyCards: [id("Team Rocket's Energy")],
  });
  state = withActive(state, 'bot', krow);
  state = withBench(state, 'bot', [makeMon(named("Team Rocket's Murkrow"))]);
  state = withActive(state, 'player', makeMon(named(theirs)));
  state = withBench(
    state,
    'player',
    bench.map((n) => makeMon(named(n))),
  );
  return withHand(state, 'bot', hand);
}

/** The bot's moves until its turn ends. */
function play(state: GameState): GameState {
  for (let i = 0; i < 30 && state.turn === 'bot' && state.phase === 'main'; i += 1) {
    const next = applyAction(state, chooseAction(state, 'bot'));
    if (next === state) throw new Error('refused move');
    state = next;
  }
  return state;
}

describe("Rocket's Honchkrow bot", () => {
  it('discards for two hits when it cannot Knock Out, Proton first', () => {
    const done = play(
      table(supporters('Proton', 'Proton', 'Proton', 'Proton', 'Giovanni'), 'Mega Lucario ex', []),
    );
    // One Proton is the turn's Supporter. 340 HP, 4 left: 3 x 60 = 180 is half, and Giovanni is kept.
    expect(done.players.player.active!.damageCounters).toBe(18);
    expect(done.players.bot.hand).toContain(id("Team Rocket's Giovanni"));
  });

  it('gusts with Giovanni for a Knock Out', () => {
    const state = table(supporters('Giovanni', 'Proton', 'Proton'), 'Mega Lucario ex', ['Riolu']);
    // Giovanni switches our Active too: a second powered Honchkrow takes over.
    state.players.bot.bench = [structuredClone(state.players.bot.active!)];
    state.players.bot.bench[0].instanceId = 'second';
    expect(play(state).players.player.discard).toContain(id('Riolu'));
  });

  it('fetches Giovanni with Transceiver for a gust Knock Out', () => {
    const state = table(
      [id("Team Rocket's Transceiver"), ...supporters('Proton', 'Proton', 'Proton')],
      'Mega Lucario ex',
      ['Riolu'],
    );
    state.players.bot.bench = [structuredClone(state.players.bot.active!)];
    state.players.bot.bench[0].instanceId = 'second';
    state.players.bot.deck = supporters('Ariana', 'Giovanni');
    expect(play(state).players.player.discard).toContain(id('Riolu'));
  });

  it('counts the Supporter Transceiver can fetch toward a Knock Out', () => {
    // 110 HP: 2 cards. One is held, Transceiver brings the second.
    const state = table([id("Team Rocket's Transceiver"), ...supporters('Proton')], 'Solrock');
    state.turnFlags.supporterPlayed = true;
    state.players.bot.deck = supporters('Petrel');
    expect(play(state).players.player.discard).toContain(id('Solrock'));
  });

  it('plays Roto-Stick first when it could make a Knock Out', () => {
    const state = table([id('Roto-Stick'), ...supporters('Proton')], 'Solrock');
    state.players.bot.deck = supporters('Petrel', 'Archer');
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id('Roto-Stick'),
    });
  });

  it('counts Brave Bangle in a Giovanni Knock Out', () => {
    // 210 HP: 3 cards do 180, Bangle makes it 210.
    const state = table(
      [id('Brave Bangle'), ...supporters('Giovanni', 'Proton', 'Proton', 'Proton')],
      'Mega Lucario ex',
      ['Fezandipiti ex'],
    );
    state.players.bot.bench = [structuredClone(state.players.bot.active!)];
    state.players.bot.bench[0].instanceId = 'second';
    expect(play(state).players.player.discard).toContain(id('Fezandipiti ex'));
  });

  it('plays Ariana before Transceiver and Roto-Stick', () => {
    const state = table(
      [id("Team Rocket's Transceiver"), id('Roto-Stick'), ...supporters('Ariana', 'Proton')],
      'Solrock',
    );
    state.players.bot.deck = supporters('Petrel', 'Archer', 'Proton', 'Proton', 'Proton');
    // A third Pokemon, or Proton would be this turn's Supporter.
    state.players.bot.bench.push(makeMon(named("Team Rocket's Murkrow")));
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id("Team Rocket's Ariana"),
    });
  });

  it('puts Proton ahead of Ariana early with fewer than 3 Pokemon', () => {
    const state = table(supporters('Ariana', 'Proton'), 'Solrock');
    state.players.bot.deck = [...supporters('Petrel', 'Archer'), id("Team Rocket's Murkrow")];
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id("Team Rocket's Proton"),
    });
  });

  it('attaches the Energy that stays, and Ignition only to hit', () => {
    const bare = (hand: string[], active: string) =>
      withActive(table(hand, 'Mega Lucario ex'), 'bot', makeMon(named(active)));
    // Ignition first in hand: a Basic still gets Rocket's Energy.
    const early = play(
      bare([id('Ignition Energy'), id("Team Rocket's Energy")], "Team Rocket's Murkrow"),
    );
    expect(early.players.bot.hand).toContain(id('Ignition Energy'));
    expect(early.players.bot.hand).not.toContain(id("Team Rocket's Energy"));
    // No Supporter to discard: Rocket Feathers would do nothing, so Ignition stays.
    const dry = play(bare([id('Ignition Energy')], "Team Rocket's Honchkrow"));
    expect(dry.players.bot.hand).toContain(id('Ignition Energy'));
  });

  it('leaves Articuno and, with no Murkrow left, Proton alone', () => {
    const murkrow = makeMon(named("Team Rocket's Murkrow"), {
      energyCards: [id("Team Rocket's Energy")],
    });
    const state = withActive(table([], 'Mega Lucario ex'), 'bot', murkrow);
    // (A closed list, so no Veil target: the filler deck holds Abra.)
    delete state.deckLists;
    state.players.bot.deck = [
      ...supporters('Proton', 'Ariana'),
      id("Team Rocket's Porygon"),
      id("Team Rocket's Articuno"),
    ];
    const taken = (from: GameState, ask: Action) => {
      const asked = applyAction(from, ask);
      const action = chooseAction(asked, 'bot');
      if (action.type !== 'ResolveSearch') throw new Error(action.type);
      return action.picks.map((i) => asked.players.bot.deck[i]);
    };
    const [proton] = supporters('Proton');
    expect(
      taken(withHand(state, 'bot', [proton]), {
        type: 'UseTrainer',
        player: 'bot',
        cardId: proton,
      }),
    ).toEqual([id("Team Rocket's Porygon")]);
    expect(taken(state, { type: 'Attack', player: 'bot', attackIndex: 0 })).toEqual(
      supporters('Ariana'),
    );
    // Petrel is the Supporter, not a Proton with no Murkrow to find.
    const done = play(withHand(state, 'bot', supporters('Proton', 'Petrel')));
    expect(done.players.bot.discard).toContain(supporters('Petrel')[0]);
  });

  it('benches Articuno against anyone, before Ariana draws', () => {
    const state = table([id("Team Rocket's Articuno"), ...supporters('Ariana')], 'Solrock');
    delete state.deckLists;
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'PlayBasicToBench',
      cardId: id("Team Rocket's Articuno"),
    });
  });
});
