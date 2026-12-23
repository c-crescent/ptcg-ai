import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState, PokemonInPlay } from '../engine/types';
import { chooseAction } from './bot';
import { celebiStep } from './solar';

const DECK = 'Hydrapple Meganium';
const OGERPON = 'Teal Mask Ogerpon ex';
const LUCARIO = 'Mega Lucario ex';
const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const GRASS = named('Grass Energy');
const mon = (name: string, energy = 0, damageCounters = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: Array(energy).fill(GRASS), damageCounters });
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** The bot's turn with Hydrapple Meganium; the deck holds `deck`, else what the list has left. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  { theirs = mon(LUCARIO), deck = null as string[] | null } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(named));
  const rest = deckOf(DECK).slice();
  const used = [...state.players.bot.hand, active.card.id, ...bench.map((p) => p.card.id)];
  for (const id of used) if (rest.includes(id)) rest.splice(rest.indexOf(id), 1);
  state.players.bot.deck = deck ? deck.map(named) : rest;
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', []);
  state.deckLists = { player: deckOf('Mega Lucario'), bot: deckOf(DECK) };
  return state;
}

/** The bot's moves until its turn or `limit` is over, and the game after them. */
function play(state: GameState, limit = 30): { state: GameState; moves: Action[] } {
  const moves: Action[] = [];
  while (moves.length < limit && state.turn === 'bot' && state.phase === 'main') {
    const move = chooseAction(state, 'bot');
    const next = applyAction(state, move);
    expect(next, JSON.stringify(move)).not.toBe(state);
    moves.push(move);
    state = next;
  }
  return { state, moves };
}

const names = (ids: string[]) => ids.map((id) => CARD_DB[id].name);

/** Where one Ripening Charge of the Active Hydrapple ex puts its Energy. */
function ripen(state: GameState): GameState {
  let next = applyAction(state, {
    type: 'UseAbility',
    player: 'bot',
    target: 'active',
    abilityIndex: 0,
  });
  expect(next.pendingChoice?.handler).toBe('ripeningCharge');
  next = applyAction(next, chooseAction(next, 'bot'));
  return next;
}

describe('the Hydrapple Meganium plan', () => {
  it('searches with Traverse Time for what finishes Meganium', () => {
    let state = game(mon('Celebi', 1), [mon('Chikorita'), mon(OGERPON)], []);
    const attack = chooseAction(state, 'bot');
    expect(attack).toMatchObject({ type: 'Attack', attackIndex: 0 });
    state = applyAction(state, attack);
    for (let i = 0; i < 4 && (state.pendingSearch || state.pendingChoice); i += 1) {
      state = applyAction(state, chooseAction(state, 'bot'));
    }
    expect(names(state.players.bot.hand)).toEqual(
      expect.arrayContaining(['Bayleef', 'Meganium', 'Forest of Vitality']),
    );
  });

  describe("against Rocket's Honchkrow (owner, 2026-12-23)", () => {
    const facing = (state: GameState): GameState => ({
      ...withActive(state, 'player', mon("Team Rocket's Honchkrow")),
      deckLists: { player: deckOf("Rocket's Honchkrow"), bot: deckOf(DECK) },
    });

    const found = (hand: string[]) => {
      let state = facing(game(mon('Celebi', 1), [mon(OGERPON)], hand));
      state = applyAction(state, { type: 'Attack', player: 'bot', attackIndex: 0 });
      for (let i = 0; i < 4 && (state.pendingSearch || state.pendingChoice); i += 1) {
        state = applyAction(state, chooseAction(state, 'bot'));
      }
      return names(state.players.bot.hand);
    };

    it('searches for the Hydrapple ex line, or for Meganium when that completes it', () => {
      expect(found(['Grass Energy'])).toEqual(
        expect.arrayContaining(['Applin', 'Dipplin', 'Forest of Vitality']),
      );
      expect(found(['Bayleef', 'Grass Energy'])).toEqual(
        expect.arrayContaining(['Chikorita', 'Meganium', 'Forest of Vitality']),
      );
    });

    it('promotes a charged Meganium, worth 1 Prize, over Ogerpon ex', () => {
      let state = facing(game(mon('Celebi'), [mon(OGERPON, 3), mon('Meganium', 2)], []));
      state = withBench(state, 'player', [mon("Team Rocket's Honchkrow")]);
      state.players.bot.active = null;
      state = { ...state, turn: 'player', phase: 'promotion', pendingPromotions: ['bot'] };
      expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Promote', benchIndex: 1 });
    });

    it('keeps the first Hydrapple ex and Meganium lines off the Active Spot', () => {
      for (const start of ['Dipplin', 'Chikorita']) {
        const { moves } = play(facing(game(mon(OGERPON, 1), [mon(start)], ['Hydrapple ex'])));
        expect(moves.some((move) => move.type === 'Retreat')).toBe(false);
      }
    });
  });

  it('brings a Benched Celebi up to search until Meganium is in play', () => {
    const waiting = game(mon(OGERPON, 1), [mon('Celebi')], ['Grass Energy']);
    expect(celebiStep(waiting, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 0 });
    const done = game(mon(OGERPON, 1), [mon('Celebi'), mon('Meganium')], ['Grass Energy']);
    expect(celebiStep(done, 'bot')).toBeNull();
  });

  it('takes one Dipplin for one Applin', () => {
    let state = game(mon('Celebi', 1), [mon('Applin')], ['Meganium', 'Bayleef']);
    state = applyAction(state, { type: 'Attack', player: 'bot', attackIndex: 0 });
    for (let i = 0; i < 4 && (state.pendingSearch || state.pendingChoice); i += 1) {
      state = applyAction(state, chooseAction(state, 'bot'));
    }
    const dipplin = names(state.players.bot.hand).filter((name) => name === 'Dipplin');
    expect(dipplin.length).toBeLessThanOrEqual(1);
  });

  it('puts Ripening Charge on the Bench when the Active is about to be Knocked Out', () => {
    // Mega Brave's 270 takes the Active with 230 HP left; healing 30 doesn't save it.
    const theirs = makeMon(CARD_DB[named(LUCARIO)], {
      energyCards: Array(2).fill(named('Fighting Energy')),
    });
    const state = ripen(
      game(mon('Hydrapple ex', 1, 10), [mon('Meganium'), mon(OGERPON)], ['Grass Energy'], {
        theirs,
      }),
    );
    expect(state.players.bot.active!.energyCards).toHaveLength(1);
    expect(state.players.bot.bench[1].energyCards).toHaveLength(1);
  });

  it('puts Ripening Charge on the Active when the 30 healed saves it', () => {
    const theirs = makeMon(CARD_DB[named(LUCARIO)], {
      energyCards: Array(2).fill(named('Fighting Energy')),
    });
    // 260 HP left against 270: 290 after the healing.
    const state = ripen(
      game(mon('Hydrapple ex', 1, 7), [mon('Meganium'), mon(OGERPON)], ['Grass Energy'], {
        theirs,
      }),
    );
    expect(state.players.bot.active!.damageCounters).toBe(4);
  });

  it('dances with the only Grass in hand instead of attaching it', () => {
    const { moves } = play(
      game(mon('Chikorita'), [mon(OGERPON)], ['Grass Energy'], { deck: ['Judge'] }),
    );
    const first = moves.find((m) => m.type === 'UseAbility' || m.type === 'AttachEnergy');
    expect(first?.type).toBe('UseAbility');
  });

  it('plays Bug Catching Set for a Grass that only Teal Dance can still attach', () => {
    const state = game(mon(OGERPON), [], ['Bug Catching Set'], {
      deck: Array(10).fill('Grass Energy'),
    });
    state.turnFlags = { ...state.turnFlags, energyAttached: true };
    const { moves } = play(state);
    expect(moves.map((m) => m.type)).toEqual(expect.arrayContaining(['UseTrainer', 'UseAbility']));
  });

  it('holds Forest of Vitality until it evolves something', () => {
    const { moves } = play(
      game(mon(OGERPON), [mon(OGERPON)], ['Forest of Vitality'], { deck: ['Judge'] }),
    );
    expect(moves.some((m) => m.type === 'UseTrainer')).toBe(false);
  });

  it('searches with Celebi rather than hit for 30, with Meganium out too', () => {
    const state = game(mon('Celebi', 1), [mon('Meganium'), mon('Applin')], []);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Attack', attackIndex: 0 });
  });

  it('hides Ogerpon ex from Typhlosion only once it is a Stage away', () => {
    const facing = (theirs: string) => {
      const state = game(mon(OGERPON, 1), [mon('Chikorita')], [], {
        theirs: mon(theirs),
        deck: ['Judge'],
      });
      state.deckLists = { player: deckOf("Ethan's Typhlosion"), bot: deckOf(DECK) };
      return play(state).moves.some((m) => m.type === 'Retreat');
    };
    expect(facing("Ethan's Cyndaquil")).toBe(false);
    expect(facing("Ethan's Quilava")).toBe(true);
  });

  it('takes the Knock Out that needs both Grass in hand on the board', () => {
    // Syrup Storm: 30 + 60 for each of 3 Grass is Fezandipiti ex's 210, with one of them on Hydrapple ex itself.
    const theirs = mon('Fezandipiti ex');
    const state = game(
      mon('Hydrapple ex', 0),
      [mon('Meganium'), mon(OGERPON, 1)],
      ['Grass Energy', 'Grass Energy'],
      { theirs, deck: ['Judge'] },
    );
    expect(play(state).state.players.player.active).toBeNull();
  });

  it('plays Night Stretcher for the Grass Ripening Charge still attaches, for the Knock Out', () => {
    // Syrup Storm does 150 with 2 Grass in play, and Fezandipiti ex's 210 with a third.
    const state = game(
      mon('Hydrapple ex', 1),
      [mon('Meganium'), mon(OGERPON, 1)],
      ['Night Stretcher'],
      { theirs: mon('Fezandipiti ex'), deck: ['Judge'] },
    );
    state.players.bot.discard = [GRASS];
    state.turnFlags = { ...state.turnFlags, energyAttached: true };
    expect(play(state).state.players.player.active).toBeNull();
  });

  it('keeps the Grass that pays the retreat into a big hit from Teal Dance', () => {
    const theirs = makeMon(CARD_DB[named(LUCARIO)], {
      energyCards: Array(2).fill(named('Fighting Energy')),
    });
    const state = game(
      mon('Chikorita'),
      [mon(OGERPON), mon(OGERPON, 2)],
      ['Grass Energy', 'Grass Energy'],
      { theirs, deck: ['Judge'] },
    );
    const { moves } = play(state);
    expect(moves.some((m) => m.type === 'Retreat')).toBe(true);
    expect(moves.at(-1)?.type).toBe('Attack');
  });

  it('promotes the attacker that survives the reply, of two that Knock Out', () => {
    let state = game(mon(OGERPON), [mon(OGERPON, 3), mon('Hydrapple ex', 2), mon('Meganium')], [], {
      theirs: mon('Solrock'),
    });
    // Mega Brave's 270 takes Ogerpon ex, not Hydrapple ex.
    state = withBench(state, 'player', [
      makeMon(CARD_DB[named(LUCARIO)], { energyCards: Array(2).fill(named('Fighting Energy')) }),
    ]);
    state.players.bot.active = null;
    state = { ...state, turn: 'player', phase: 'promotion', pendingPromotions: ['bot'] };
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Promote', benchIndex: 1 });
  });
});
