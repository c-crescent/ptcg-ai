import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { applyAction } from '../engine/actions';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import { legendaryHalf } from '../engine/legendary';
import type { GameState } from '../engine/types';
import { OPPONENT_DECKS } from '../opponents';
import {
  chooseAction,
  chooseAttachAction,
  chooseChoiceAction,
  choosePromotion,
  chooseSearchAction,
} from './bot';
import { holds } from './conditions';
import { megaRayquaza } from './strategy/megaRayquaza';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const FIRE = id('Fire Energy');
const LIGHTNING = id('Lightning Energy');
const mon = (name: string, energy: string[] = []) => makeMon(named(name), { energyCards: energy });

function board(hand: string[], hoOh: string[] = [], talon: string[] = []): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Rayquaza' };
  state = withActive(state, 'bot', mon('Talonflame ex', talon));
  state = withBench(state, 'bot', [
    mon("Ethan's Ho-Oh ex", hoOh),
    mon('Mega Kangaskhan ex'),
    mon('Latias ex'),
  ]);
  return withHand(state, 'bot', hand);
}

/** `board` with every board piece in play, so nothing is left to search for. */
const fullBoard = (hand: string[]) =>
  withBench(board(hand), 'bot', [
    mon("Ethan's Ho-Oh ex"),
    mon('Mega Kangaskhan ex'),
    mon('Latias ex'),
    mon('Mega Rayquaza ex'),
  ]);

/** The bot's turn, up to its attack or end of turn: the log of its moves, and the position after them. */
function turn(state: GameState): { log: string; after: GameState } {
  const lines: string[] = [];
  for (let i = 0; i < 20; i += 1) {
    const action =
      chooseSearchAction(state, 'bot') ??
      chooseChoiceAction(state, 'bot') ??
      chooseAttachAction(state, 'bot') ??
      chooseAction(state, 'bot');
    const next = applyAction(state, action);
    expect(next).not.toBe(state);
    state = next;
    lines.push(next.log.at(-1)!.toString());
    if (action.type === 'Attack' || action.type === 'EndTurn') break;
  }
  return { log: lines.join('\n'), after: state };
}

describe('Mega Rayquaza bot', () => {
  it('attaches by hand, then Golden Flame, then Energy Switch to attack with Talonflame', () => {
    const switching = id('Energy Switch');
    // Nothing on Talonflame: the hand's Lightning is one of the 2, Ho-Oh gives the other.
    const { after } = turn(board([LIGHTNING, FIRE, FIRE, switching]));
    expect(after.players.bot.active!.energyCards).toHaveLength(2);
  });

  it("puts Hero's Cape on Mega Rayquaza ex, or on the Active Talonflame ex", () => {
    const cape = id("Hero's Cape");
    const wearer = (state: GameState) => {
      const { active, bench } = turn(state).after.players.bot;
      return [active, ...bench].find((p) => p?.tools.includes(cape))?.card.name;
    };
    expect(wearer(fullBoard([cape]))).toBe('Mega Rayquaza ex');
    expect(wearer(board([cape]))).toBe('Talonflame ex');
  });

  it('plays Ultra Ball for a Talonflame ex that Excited Dive benches at once', () => {
    let state = board([id('Ultra Ball'), id('Switch'), id('Switch')]);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
    state = withBench(state, 'bot', [mon("Ethan's Ho-Oh ex"), mon('Latias ex')]);
    state.players.bot.deck = [FIRE, FIRE, FIRE, FIRE, id('Talonflame ex')];
    // (Run Errand doesn't reach it, and their deck can't lock Items: against one that can, no search waits.)
    state.deckLists = { ...state.deckLists!, player: [id('Ceruledge ex')] };
    const names = turn(state).after.players.bot.bench.map((p) => p.card.name);
    expect(names).toContain('Talonflame ex');
  });

  it('has both halves of Legendary Pyroduct in the deck, or it can never be played', () => {
    const { cards } = OPPONENT_DECKS.find((deck) => deck.name === 'Mega Rayquaza')!;
    const halves = cards.filter((card) => CARD_DB[card].name === 'Legendary Pyroduct');
    expect(new Set(halves.map(legendaryHalf))).toEqual(new Set(['left', 'right']));
  });

  it('plays no Crispin with no attacker out', () => {
    let state = board([id('Crispin')]);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
    expect(chooseAction(state, 'bot').type).not.toBe('UseTrainer');
  });

  it('wants Crispin or Energy Switch only when it sets up a Knock Out', () => {
    const wants = (hp: number) => {
      let state = board([], [FIRE], [FIRE]);
      const target = mon('Mega Kangaskhan ex');
      target.damageCounters = (300 - hp) / 10;
      state = withActive(state, 'player', target);
      return (['Crispin', 'Energy Switch'] as const).map((card) =>
        holds(state, 'bot', megaRayquaza, { energySetsUpKnockOut: card }),
      );
    };
    // Talonflame has 1 of 2: either card completes Talon Hunt's 150.
    expect(wants(150)).toEqual([true, true]);
    expect(wants(300)).toEqual([false, false]);
  });

  it("heals a hurt Active out of reach of Phantom Dive's counters", () => {
    let state = board([]);
    state = withActive(state, 'player', mon('Dragapult ex'));
    state.players.bot.active!.damageCounters = 23; // 50 of 280 left
    expect(holds(state, 'bot', megaRayquaza, { benchHealSaves: true })).toBe(true);
  });

  it('retreats to Kangaskhan to draw when nothing can attack', () => {
    let state = board([]);
    state = withActive(state, 'bot', mon('Latias ex'));
    state = withBench(state, 'bot', [mon('Talonflame ex'), mon('Mega Kangaskhan ex')]);
    const moves = turn(state).log;
    expect(moves).toContain('retreated to Mega Kangaskhan ex');
    expect(moves).toContain('Run Errand');
  });

  it('gusts the attacker still evolving over a same-Prize Active', () => {
    let state = board([id("Boss's Orders")], [], [FIRE, FIRE]);
    state = withActive(state, 'player', mon('Drilbur'));
    state = withBench(state, 'player', [mon('Charcadet')]);
    state.deckLists = { ...state.deckLists!, player: [id('Ceruledge ex')] };
    const moves = turn(state).log;
    expect(moves).toContain('Charcadet is now the Active');
    expect(moves).not.toContain('Drilbur was knocked out');
  });

  it('promotes Kangaskhan to draw next turn', () => {
    const state = board([]);
    state.phase = 'promotion';
    state.pendingPromotions = ['bot'];
    state.players.bot.active = null;
    // Ho-Oh, Kangaskhan, Latias on the Bench.
    expect(choosePromotion(state, 'bot')).toMatchObject({ benchIndex: 1 });
  });

  it('plays Crispin for the Knock Out on the Active', () => {
    // Storm Emerald: 4 Energy in play and 1 in hand is 250; Crispin makes it 300.
    let state = board([id('Crispin'), id("Boss's Orders"), LIGHTNING]);
    state = withActive(state, 'bot', mon('Mega Rayquaza ex', [LIGHTNING, LIGHTNING, FIRE]));
    state = withBench(state, 'bot', [mon("Ethan's Ho-Oh ex", [FIRE]), mon('Latias ex')]);
    state = withActive(state, 'player', mon("N's Zoroark ex"));
    state = withBench(state, 'player', [mon('Pecharunt ex')]);
    state.players.bot.deck = [FIRE, LIGHTNING];
    const moves = turn(state).log;
    expect(moves).not.toContain('is now the Active');
    expect(moves).toContain('prize');
  });

  it('powers Mega Rayquaza ex before a second Talonflame ex', () => {
    let state = board([LIGHTNING], [], [FIRE, FIRE]);
    state = withBench(state, 'bot', [mon('Talonflame ex'), mon('Mega Rayquaza ex', [FIRE, FIRE])]);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 1 });
  });

  it('retreats to Kangaskhan to draw and Switches the attacker back', () => {
    let state = board([id('Switch')], [], [FIRE, FIRE]);
    state = withActive(state, 'player', mon('Mega Kangaskhan ex'));
    const moves = turn(state).log;
    expect(moves).toContain('retreated to Mega Kangaskhan ex');
    expect(moves).toContain('Run Errand');
    expect(moves).toContain('Talon Hunt');
  });

  it('retreats Kangaskhan after drawing when it would be worn down', () => {
    let state = board([]);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
    state = withActive(state, 'player', mon('Dragapult ex', [FIRE, id('Psychic Energy')]));
    const moves = turn(state).log;
    expect(moves).toContain('Run Errand');
    expect(moves).toContain('retreated to');
    // Not to a Pokemon that Phantom Dive Knocks Out while Kangaskhan holds out.
    const hurt = mon('Latias ex');
    hurt.damageCounters = 10;
    state = withBench(state, 'bot', [hurt]);
    expect(turn(state).log).not.toContain('retreated to');
  });

  it('keeps Cyrano and Ultra Ball with nothing wanted to fetch', () => {
    const judge = id('Judge');
    expect(turn(fullBoard([id('Cyrano')])).log).not.toContain('Cyrano');
    expect(turn(fullBoard([id('Ultra Ball'), judge, judge])).log).not.toContain('Ultra Ball');
  });

  it('keeps its only Fire for the manual attachment', () => {
    const moves = turn(board([FIRE])).log;
    expect(moves).toContain('attached Fire Energy to');
    expect(moves).not.toContain('attached 1 Fire Energy'); // Golden Flame
  });

  it('benches Latias ex so that a charged Talonflame ex comes up for the Knock Out', () => {
    let state = withActive(board([id('Latias ex')]), 'bot', mon('Fezandipiti ex'));
    state = withBench(state, 'bot', [
      mon('Talonflame ex', [FIRE, FIRE]),
      mon('Mega Kangaskhan ex'),
    ]);
    state = withActive(state, 'player', mon('Meowth ex'));
    const { log } = turn(state);
    expect(log).toContain('retreated to Talonflame ex');
    expect(log).toContain('Talon Hunt');
  });
});
