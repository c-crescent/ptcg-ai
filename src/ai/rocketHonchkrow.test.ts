import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST } from '../cards/data';
import { applyAction } from '../engine/actions';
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
    state.players.bot.deck = supporters('Petrel', 'Archer');
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id("Team Rocket's Proton"),
    });
  });
});
