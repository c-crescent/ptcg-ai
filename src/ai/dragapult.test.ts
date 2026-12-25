import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState } from '../engine/actions';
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
import { chooseAction, chooseSetupAction, payRetreat } from './bot';
import {
  accelerateBeforeDraw,
  keyEvolutionAllowed,
  keyRecovery,
  supporterAttacks,
} from './keyAttack';
import { bestLine } from './koPlan';
import { earlyLead, energyByRule, idleSwap, mayEvolve, wantedSwap } from './moves';
import { attackerEnergy, boardRecovery, planFor } from './plan';
import { gustTarget, stallGust, trainersToPlay, trainerPriority } from './situation';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const FIRE = named('Fire Energy');
const PSYCHIC = named('Psychic Energy');
const DARKNESS = named('Darkness Energy');
const STRETCHER = named('Night Stretcher');
const mon = (name: string, energy: string[] = []): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: energy, turnPlayed: 0 });

const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
/** The bot's 3rd turn, playing Dragapult against Mega Lucario, with this board, hand and discard pile. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  discard: string[],
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Dragapult', player: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state.players.bot.discard = discard;
  const held = [...hand, ...discard, active.card.id, ...bench.map((p) => p.card.id)];
  const rest = deckOf('Dragapult').slice();
  for (const id of held) if (rest.includes(id)) rest.splice(rest.indexOf(id), 1);
  state.players.bot.deck = rest;
  state = withActive(state, 'player', mon('Riolu'));
  state = withBench(state, 'player', [mon('Solrock')]);
  state.deckLists = { player: deckOf('Mega Lucario'), bot: deckOf('Dragapult') };
  return state;
}

/** Play Night Stretcher and return the name of the card the bot takes back. */
function stretcherTakes(state: GameState): string {
  let next = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: STRETCHER });
  const before = next.players.bot.hand.slice();
  next = applyAction(next, chooseAction(next, 'bot'));
  const gained =
    next.players.bot.hand.find((id, i) => before[i] !== id) ?? next.players.bot.hand.at(-1)!;
  return CARD_DB[gained].name;
}

const plays = (state: GameState) => trainerPriority(state, 'bot', STRETCHER, true) !== null;

describe('Dragapult: Night Stretcher (the user: setup early on, Phantom Dive, Fezandipiti ex)', () => {
  it('takes back the Dragapult ex just Knocked Out, onto a Drakloak with Fire and Psychic', () => {
    const state = game(
      mon('Drakloak', [FIRE, PSYCHIC]),
      [mon('Munkidori', [DARKNESS])],
      [STRETCHER],
      [named('Dragapult ex'), named('Dreepy'), FIRE],
    );
    const plan = planFor(state, 'bot')!;
    expect(CARD_DB[keyRecovery(state, 'bot', plan)!].name).toBe('Dragapult ex');
    expect(plays(state)).toBe(true);
    expect(stretcherTakes(state)).toBe('Dragapult ex');
  });

  it('takes back the Energy that completes Phantom Dive with the turn attachment', () => {
    const state = game(
      mon('Dragapult ex', [FIRE]),
      [mon('Drakloak'), mon('Drakloak')],
      [STRETCHER],
      [named('Dreepy'), PSYCHIC, FIRE],
    );
    expect(plays(state)).toBe(true);
    expect(stretcherTakes(state)).toBe('Psychic Energy');
  });

  it('is held when Phantom Dive is in reach anyway and the board is complete', () => {
    const state = game(
      mon('Dragapult ex', [FIRE, PSYCHIC]),
      [mon('Dragapult ex'), mon('Drakloak'), mon('Munkidori', [DARKNESS])],
      [STRETCHER],
      [named('Dudunsparce ex'), DARKNESS, PSYCHIC],
    );
    const plan = planFor(state, 'bot')!;
    expect(keyRecovery(state, 'bot', plan)).toBeNull();
    expect(boardRecovery(state, 'bot', plan)).toBeNull();
    expect(plays(state)).toBe(false);
  });

  it('takes back a Basic for a lone Active (dpz-base 53: Dreepy alone, Budew in the discard)', () => {
    const state = game(mon('Dreepy'), [], [STRETCHER, DARKNESS], [named('Budew')]);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: STRETCHER });
    const next = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: STRETCHER });
    expect(next.players.bot.hand.map((id) => CARD_DB[id].name)).toContain('Budew');
  });

  it('takes back Fezandipiti ex after a Knock Out, to draw with Flip the Script', () => {
    const state = game(
      mon('Dragapult ex', [FIRE, PSYCHIC]),
      [mon('Drakloak')],
      [STRETCHER],
      [named('Fezandipiti ex'), DARKNESS],
    );
    state.knockedOutTurn = { ...state.knockedOutTurn, bot: state.turnNumber - 1 };
    expect(plays(state)).toBe(true);
    expect(stretcherTakes(state)).toBe('Fezandipiti ex');
  });

  it('does not count a Dragapult ex for the last Drakloak that could not attack (evolve only to attack)', () => {
    const lone = game(mon('Budew'), [mon('Drakloak')], [STRETCHER], [named('Dragapult ex')]);
    expect(boardRecovery(lone, 'bot', planFor(lone, 'bot')!)).toBeNull();
    const two = game(
      mon('Budew'),
      [mon('Drakloak'), mon('Drakloak')],
      [STRETCHER],
      [named('Dragapult ex')],
    );
    expect(CARD_DB[boardRecovery(two, 'bot', planFor(two, 'bot')!)!].name).toBe('Dragapult ex');
  });
});

describe('Dragapult: no Dreepy or Drakloak moved Active for a Knock Out (the user, seed 98192930)', () => {
  /** The bot's moves this turn, up to the attack or the end of the turn. */
  function turn(state: GameState) {
    const moves = [];
    for (let i = 0; i < 40; i += 1) {
      const action = chooseAction(state, 'bot');
      moves.push(action);
      if (action.type === 'Attack' || action.type === 'EndTurn') break;
      const next = applyAction(state, action);
      if (next === state) break;
      state = next;
    }
    return { moves, active: state.players.bot.active!.card.name };
  }
  const board = () => {
    const state = game(
      mon('Munkidori', [DARKNESS]),
      [mon('Drakloak', [FIRE, PSYCHIC]), mon('Budew')],
      [],
      [],
    );
    const opponent = withActive(state, 'player', mon('Dunsparce'));
    return withBench(opponent, 'player', [mon('Abra')]);
  };

  it('keeps the Drakloak with Fire and Psychic on the Bench rather than Dragon Headbutt a Dunsparce', () => {
    const { moves, active } = turn(board());
    expect(moves.some((m) => m.type === 'Retreat' && m.benchIndex === 0)).toBe(false);
    expect(active).not.toBe('Drakloak');
  });

  it('still does it for the last Prize', () => {
    const state = board();
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 1);
    const { moves, active } = turn(state);
    expect(active).toBe('Drakloak');
    expect(moves.at(-1)!.type).toBe('Attack');
  });
});

describe('Dragapult: an idle Dunsparce makes way (whenIdle)', () => {
  // The deck's printing: free retreat (the JTG one costs 1).
  const dunsparce = (energy: string[] = []) =>
    makeMon(CARD_DB['TEF-128'], { energyCards: energy, turnPlayed: 0 });
  const swap = (
    active: PokemonInPlay,
    others: PokemonInPlay[] = [],
    hand: string[] = [],
    whenIdle = true,
  ) => {
    const state = game(active, [mon('Budew'), ...others], hand, []);
    const plan = planFor(state, 'bot')!;
    return idleSwap(state, 'bot', { ...plan, earlyLead: { ...plan.earlyLead!, whenIdle } });
  };

  it('does not retreat early into a Dragapult ex that could only Jet Headbutt', () => {
    const state = game(dunsparce(), [mon('Budew'), mon('Dragapult ex', [FIRE])], [], []);
    const plan = planFor(state, 'bot')!;
    const lead = { ...plan.earlyLead!, untilKeyReady: false };
    const idle = { ...plan, earlyLead: { ...lead, whenIdle: true } };
    const off = { ...plan, earlyLead: { ...lead, whenIdle: false } };
    expect(wantedSwap(state, 'bot', off)).toBe(1);
    expect(wantedSwap(state, 'bot', idle)).toBeNull();
    expect(idleSwap(state, 'bot', idle)).toBe(0);
  });

  it('into Budew only with the option on, with no attack to use and a free retreat', () => {
    expect(swap(dunsparce())).toBe(0);
    expect(swap(dunsparce(), [], [], false)).toBeNull();
    expect(swap(dunsparce([DARKNESS]))).toBeNull(); // Gnaw
    expect(swap(mon('Dreepy'))).toBeNull(); // retreat costs 1
  });

  it('not into Budew with Phantom Dive ready; into the Drakloak that can evolve and dive', () => {
    const PULT = named('Dragapult ex');
    expect(swap(dunsparce(), [mon('Dragapult ex', [FIRE, PSYCHIC])])).toBeNull();
    expect(swap(dunsparce(), [mon('Drakloak', [FIRE, PSYCHIC])], [PULT])).toBe(1);
    expect(swap(dunsparce(), [mon('Drakloak', [FIRE])], [PULT, PSYCHIC])).toBe(1);
    expect(swap(dunsparce(), [mon('Drakloak', [FIRE])], [PULT])).toBe(0); // no Psychic to add
    expect(swap(dunsparce(), [mon('Drakloak', [FIRE, PSYCHIC])])).toBe(0); // no Dragapult ex
  });
});

describe('Dragapult: the retreat into Budew is not paid with Fire or Psychic (dpl-base 28)', () => {
  const lead = (active: PokemonInPlay, hand: string[]) => {
    const state = game(active, [mon('Budew')], hand, []);
    return earlyLead(state, 'bot', planFor(state, 'bot')!, state.players.bot.active!);
  };
  it('pays only with an Energy Phantom Dive does not need', () => {
    expect(lead(mon('Drakloak'), [PSYCHIC, FIRE])).toBeNull();
    expect(lead(mon('Drakloak'), [PSYCHIC, DARKNESS])).toBe(0);
    expect(lead(mon('Dragapult ex', [FIRE]), [])).toBeNull();
    expect(lead(mon('Dragapult ex', [FIRE]), [DARKNESS])).toBe(0);
    expect(lead(mon('Dreepy', [DARKNESS]), [])).toBe(0);
    // Not to save Energy on one that falls next turn anyway (dpl-f1 3), nor with Fire or Psychic from the hand.
    expect(lead({ ...mon('Drakloak', [PSYCHIC]), damageCounters: 6 }, [])).toBe(0);
    expect(lead({ ...mon('Drakloak'), damageCounters: 6 }, [PSYCHIC])).toBeNull();
    const state = game(mon('Dragapult ex', [FIRE, DARKNESS]), [mon('Budew')], [], []);
    const paid = payRetreat(state, { type: 'Retreat', player: 'bot', benchIndex: 0 });
    expect(paid.type === 'Retreat' && paid.discardEnergy).toEqual([1]);
  });
});

describe('Dragapult: a 2-Prize starter leaves the Active before Mega Lucario ex evolves (dpl-base 29, 33, 37)', () => {
  it('retreats Fezandipiti ex into a Dreepy, the turn attachment paying', () => {
    const state = game(mon('Fezandipiti ex'), [mon('Dreepy')], [DARKNESS], []);
    state.players.player.active = mon('Riolu', [named('Fighting Energy')]);
    expect(wantedSwap(state, 'bot', planFor(state, 'bot')!)).toBe(0);
    const attach = chooseAction(state, 'bot');
    expect(attach).toMatchObject({ type: 'AttachEnergy', cardId: DARKNESS, target: 'active' });
  });
});

describe('Dragapult: Phantom Dive counts its Bench counters (dpl-base 39, 42)', () => {
  it('does not gust a damaged Riolu that the counters Knock Out from the Bench', () => {
    const riolu = { ...mon('Riolu'), damageCounters: 2 };
    const state = game(mon('Dragapult ex', [PSYCHIC]), [], [FIRE, named("Boss's Orders")], []);
    state.players.player.active = { ...mon('Mega Lucario ex'), damageCounters: 1 };
    state.players.player.bench = [riolu];
    // Jet Headbutt alone would gust it; with the Fire on, Phantom Dive takes it from the Bench.
    expect(gustTarget(state, 'bot')).toBeNull();
    expect(bestLine(state, 'bot')).toMatchObject({ prizes: 1, gust: null });
  });
});

describe('Dragapult: Crispin for a Benched Dragapult ex the Active can retreat into (dpl-base 16)', () => {
  it('brings Phantom Dive this turn, so Crispin goes before Lillie\'s', () => {
    const crispin = named('Crispin');
    const state = game(
      mon('Munkidori', [DARKNESS]),
      [mon('Dragapult ex'), mon('Drakloak')],
      [crispin, named("Lillie's Determination")],
      [],
    );
    expect(supporterAttacks(state, 'bot', planFor(state, 'bot')!, crispin)).toBe(true);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: crispin });
  });
});

describe('Dragapult: 30 games read vs Mega Lucario (2026-12-13)', () => {
  const first = (state: GameState) => chooseAction(state, 'bot');
  // The deck's printing, which retreats for free.
  const dunsparce = () =>
    makeMon(CARD_DB[deckOf('Dragapult').find((id) => CARD_DB[id].name === 'Dunsparce')!], {
      turnPlayed: 0,
    });

  it('the last Drakloak, on the Bench, evolves to retreat in and Phantom Dive (seed 5016)', () => {
    const state = game(
      dunsparce(),
      [mon('Drakloak', [FIRE, PSYCHIC]), mon('Dreepy')],
      [named('Dragapult ex')],
      [],
    );
    let next = state;
    for (let step = 0; step < 8; step += 1) {
      const action = first(next);
      if (action.type === 'Attack') {
        expect(action.attackIndex).toBe(1);
        return;
      }
      next = applyAction(next, action);
    }
    throw new Error('no attack');
  });

  it('Meowth ex waits out the first turn, unless the Active would be alone (seeds 5018, 5022, 5028)', () => {
    const MEOWTH = named('Meowth ex');
    const benched = game(mon('Budew'), [mon('Dreepy')], [MEOWTH], []);
    benched.turnNumber = 1;
    expect(first(benched)).toMatchObject({ type: 'EndTurn' });
    const alone = game(mon('Budew'), [], [MEOWTH], []);
    alone.turnNumber = 1;
    expect(first(alone)).toMatchObject({ type: 'PlayBasicToBench', cardId: MEOWTH });
    // With a Poffin to fill the Bench, it goes first and Meowth ex stays in hand.
    const poffin = named('Buddy-Buddy Poffin');
    const filled = game(mon('Budew'), [], [MEOWTH, poffin], []);
    filled.turnNumber = 1;
    expect(first(filled)).toMatchObject({ type: 'UseTrainer', cardId: poffin });
  });

  it("no Fire onto a Pokemon that can't use it before Lillie's Determination (seeds 5004, 5011, 5021)", () => {
    const state = game(
      dunsparce(),
      [mon('Munkidori')],
      [FIRE, named("Lillie's Determination")],
      [],
    );
    expect(first(state)).toMatchObject({ type: 'UseTrainer' });
  });

  it('a stuck Active keeps the attachment for the retreat until Unfair Stamp has drawn (seed 6001)', () => {
    const state = game(
      mon('Munkidori'),
      [mon('Drakloak', [FIRE, PSYCHIC]), mon('Drakloak', [PSYCHIC])],
      [FIRE, named('Unfair Stamp')],
      [],
    );
    state.knockedOutTurn.bot = state.turnNumber - 1;
    let next = state;
    let action = first(next);
    for (let step = 0; step < 8 && action.type !== 'UseTrainer' && action.type !== 'AttachEnergy'; step += 1) {
      next = applyAction(next, action);
      action = first(next);
    }
    expect(action).toMatchObject({ type: 'UseTrainer' });
  });

  it('a stuck Active is then paid for and the Dragapult ex behind it dives (seed 6001)', () => {
    let next = game(
      mon('Munkidori'),
      [mon('Dragapult ex', [FIRE, PSYCHIC]), mon('Dreepy')],
      [DARKNESS],
      [],
    );
    for (let step = 0; step < 8; step += 1) {
      const action = first(next);
      if (action.type === 'Attack') {
        expect(action.attackIndex).toBe(1);
        return;
      }
      next = applyAction(next, action);
    }
    throw new Error('no attack');
  });

  it('Darkness is not thrown on a Pokemon that cannot use it before a shuffle (seeds 6005, 6010)', () => {
    const state = game(dunsparce(), [mon('Dreepy')], [DARKNESS, named("Lillie's Determination")], []);
    expect(first(state)).toMatchObject({ type: 'UseTrainer' });
  });

  it('Munkidori keeps its Darkness and pays the retreat with Psychic (seed 6017)', () => {
    const state = game(mon('Munkidori', [DARKNESS, PSYCHIC]), [mon('Dreepy')], [], []);
    const paid = payRetreat(state, { type: 'Retreat', player: 'bot', benchIndex: 0 });
    expect(paid).toMatchObject({ discardEnergy: [1] });
  });

  it('Munkidori pays with a second Darkness before its Psychic (seed 52000)', () => {
    const state = game(mon('Munkidori', [PSYCHIC, DARKNESS, DARKNESS]), [mon('Dreepy')], [], []);
    const paid = payRetreat(state, { type: 'Retreat', player: 'bot', benchIndex: 0 });
    expect(paid).toMatchObject({ discardEnergy: [2] });
  });

  it('after a Supporter, Meowth ex waits for next turn unless the Active would be alone', () => {
    const MEOWTH = named('Meowth ex');
    const state = game(mon('Budew'), [mon('Dreepy')], [MEOWTH], []);
    state.turnFlags.supporterPlayed = true;
    expect(first(state).type).not.toBe('PlayBasicToBench');
  });
});

describe('Dragapult: the starting Active', () => {
  const active = (opponent: string) => {
    let state = createInitialState(7, {
      playerDeck: deckOf(opponent),
      botDeck: deckOf('Dragapult'),
      deckNames: { player: opponent, bot: 'Dragapult' },
    });
    state = withHand(state, 'bot', ['Dreepy', 'Munkidori', 'Dunsparce', 'Budew'].map(named));
    const action = chooseSetupAction({ ...state, firstPlayer: 'bot' }, 'bot');
    return action?.type === 'SetActive' ? CARD_DB[action.cardId].name : null;
  };

  it('is Munkidori against Fighting attackers only', () => {
    expect(active('Mega Lucario')).toBe('Munkidori');
    expect(active('Mega Excadrill')).toBe('Budew');
  });
});

describe('Dragapult: Buddy-Buddy Poffin', () => {
  it('goes before Poké Pad, which is left for a Drakloak (dpz-base 17, 29)', () => {
    const pad = named('Poké Pad');
    const poffin = named('Buddy-Buddy Poffin');
    const state = game(mon('Fezandipiti ex'), [], [pad, poffin], []);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: poffin });
  });

  it('takes only 1 Budew, even with room for a second (the user)', () => {
    const poffin = named('Buddy-Buddy Poffin');
    const state = game(mon('Dreepy'), [mon('Dreepy')], [poffin], []);
    state.turnNumber = 1; // the Budew preference is for turns 1-2
    const searching = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: poffin });
    const action = chooseAction(searching, 'bot');
    const taken = action.type === 'ResolveSearch' ? action.picks : [];
    const names = taken.map((i) => CARD_DB[searching.players.bot.deck[i]].name);
    expect(names.filter((n) => n === 'Budew')).toHaveLength(1);
  });
});

describe('Dragapult: the user’s turn-by-turn corrections', () => {
  it('uses Items before Unfair Stamp shuffles them away', () => {
    const state = game(
      mon('Dragapult ex'),
      [mon('Dreepy')],
      ['Unfair Stamp', 'Poké Pad'].map(named),
      [],
    );
    expect(trainersToPlay(state, 'bot', state.players.bot.hand)[0]).toBe(named('Poké Pad'));
  });

  it('leaves the last Bench space for the missing Munkidori rather than take a Dunsparce', () => {
    const poffin = named('Buddy-Buddy Poffin');
    const state = game(
      mon('Dreepy'),
      [mon('Drakloak'), mon('Dreepy'), mon('Dreepy')],
      [poffin],
      [],
    );
    const searching = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: poffin });
    const action = chooseAction(searching, 'bot');
    const taken = action.type === 'ResolveSearch' ? action.picks : [];
    expect(taken.map((i) => CARD_DB[searching.players.bot.deck[i]].name)).toEqual(['Budew']);
  });

  it('puts Phantom Dive counters to bring big Pokemon to 200 HP: 5 on Mega Skarmory ex, 1 on Genesect ex', () => {
    let state = game(mon('Dragapult ex', [FIRE, PSYCHIC]), [], [], []);
    const skarmory = mon('Mega Skarmory ex');
    skarmory.damageCounters = 1;
    state = withActive(state, 'player', mon('Mega Excadrill ex'));
    state = withBench(state, 'player', [mon('Metang'), mon('Genesect ex'), skarmory]);
    const dive = CARD_DB[named('Dragapult ex')].attacks!.findIndex(
      (a) => a.name === 'Phantom Dive',
    );
    state = applyAction(state, { type: 'Attack', player: 'bot', attackIndex: dive });
    while (state.pendingChoice) state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.player.bench.map((p) => p.damageCounters)).toEqual([0, 1, 6]);
  });

  it('overloads a Benched Knock Out with the counters left, against Munkidori, when the Active falls too', () => {
    // The user: counters left on the Bench are fuel for the opponent's Adrena-Brain to move back.
    const dive = CARD_DB[named('Dragapult ex')].attacks!.findIndex(
      (a) => a.name === 'Phantom Dive',
    );
    const diveWith = (third: string, activeName: string) => {
      let state = game(mon('Dragapult ex', [FIRE, PSYCHIC]), [], [], []);
      const zorua = mon("N's Zorua");
      zorua.damageCounters = 3; // 4 to Knock it Out, 2 left over
      state = withActive(state, 'player', mon(activeName));
      state = withBench(state, 'player', [zorua, mon("N's Zekrom"), mon(third)]);
      state = applyAction(state, { type: 'Attack', player: 'bot', attackIndex: dive });
      while (state.pendingChoice) state = applyAction(state, chooseAction(state, 'bot'));
      return state.players.player.bench.map((p) => p.damageCounters);
    };
    // Zorua takes all 6: nothing left for Munkidori to move back.
    expect(diveWith('Munkidori', "N's Zorua")).toEqual([0, 0]);
    // No Munkidori: the 2 left over set up the next Knock Out.
    expect(diveWith("N's Zorua", "N's Zorua").reduce((a, b) => a + b)).toBe(2);
    // The Active survives (Zoroark ex, 280 HP): the 2 still go on the Bench.
    expect(diveWith('Munkidori', "N's Zoroark ex").reduce((a, b) => a + b)).toBe(2);
  });

  it('burns a Poffin that would find nothing before Unfair Stamp shuffles it back', () => {
    const poffin = named('Buddy-Buddy Poffin');
    const state = game(
      mon('Dragapult ex', [FIRE, PSYCHIC]),
      [mon('Dreepy')],
      [named('Unfair Stamp'), poffin],
      [],
    );
    state.players.bot.deck = state.players.bot.deck.filter(
      (id) => CARD_DB[id].supertype !== 'Pokemon',
    );
    state.knockedOutTurn.bot = state.turnNumber - 1;
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: poffin });
  });
});

describe('Dragapult: a loaded Alakazam hand (tuning vs Alakazam, 2026-12-11)', () => {
  /** A Knock Out last turn, Stamp and 9 other cards in hand (a hand worth keeping), and this many cards in theirs. */
  const loaded = (cards: number) => {
    let state = game(
      mon('Munkidori'),
      [mon('Dreepy')],
      ['Unfair Stamp', ...Array(9).fill('Dudunsparce')].map(named),
      [],
    );
    state.deckNames = { bot: 'Dragapult', player: 'Alakazam Dudunsparce' };
    state.knockedOutTurn.bot = state.turnNumber - 1;
    state = withActive(state, 'player', mon('Alakazam'));
    state = withHand(state, 'player', Array(cards).fill(named('Hilda')));
    return state;
  };
  it('plays Unfair Stamp into 14 cards that Powerful Hand counts, even from a good hand', () => {
    expect(chooseAction(loaded(14), 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: named('Unfair Stamp'),
    });
  });
});

describe('Dragapult: no Dragapult ex in front of Alakazam without Phantom Dive (tuning vs Alakazam)', () => {
  it('keeps the Active Drakloak (1 Prize) unless the evolved ex can Phantom Dive', () => {
    const board = (energy: string[]) => {
      let state = game(
        mon('Drakloak', energy),
        [mon('Drakloak'), mon('Dreepy')],
        [named('Dragapult ex'), FIRE, PSYCHIC],
        [],
      );
      state.deckNames = { bot: 'Dragapult', player: 'Alakazam Dudunsparce' };
      state = withActive(state, 'player', mon('Kadabra'));
      return state;
    };
    const ex = named('Dragapult ex');
    const allowed = (state: GameState) =>
      keyEvolutionAllowed(state, 'bot', planFor(state, 'bot')!, ex, 'active');
    expect(allowed(board([]))).toBe(false);
    expect(allowed(board([FIRE]))).toBe(true); // Psychic in hand: Phantom Dive this turn
    let riolu = board([]);
    riolu.deckNames = { bot: 'Dragapult', player: 'Mega Lucario' };
    riolu = withActive(riolu, 'player', mon('Riolu'));
    expect(allowed(riolu)).toBe(true);
  });
});

describe('Dragapult: Risky Ruins replaces Battle Cage (tuning vs Alakazam)', () => {
  it('goes down over Battle Cage once a Dragapult ex is in play', () => {
    const state = game(mon('Dragapult ex', [FIRE, PSYCHIC]), [mon('Dreepy')], [named('Risky Ruins')], []);
    state.deckNames = { bot: 'Dragapult', player: 'Alakazam Dudunsparce' };
    state.stadium = named('Battle Cage');
    state.stadiumOwner = 'player';
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: named('Risky Ruins') });
  });
});

describe('Dragapult: Risky Ruins (the user: its counters on Munkidori are fuel for Adrena-Brain)', () => {
  it('goes down before a Munkidori from the hand is benched, but not with Budew in hand', () => {
    const ruins = named('Risky Ruins');
    const muncher = named('Munkidori');
    /** Which comes first this turn: 'ruins', 'munkidori', or 'neither'. */
    const first = (hand: string[]) => {
      let state = game(mon('Dreepy'), [], hand, []);
      for (let i = 0; i < 15 && state.turn === 'bot'; i += 1) {
        const action = chooseAction(state, 'bot');
        if (action.type === 'UseTrainer' && action.cardId === ruins) return 'ruins';
        if (action.type === 'PlayBasicToBench' && action.cardId === muncher) return 'munkidori';
        state = applyAction(state, action);
      }
      return 'neither';
    };
    expect(first([muncher, ruins])).toBe('ruins');
    expect(first([muncher, ruins, named('Budew')])).not.toBe('ruins');
  });
});

describe('Dragapult: Phantom Dive over a gust and Jet Headbutt (the user, 2026-12-25)', () => {
  it('plays Crispin, and Boss\'s Orders only for the last Prize', () => {
    const supporter = (prizes: number) => {
      const hand = [named('Crispin'), named("Boss's Orders")];
      let state = game(mon('Dragapult ex', [FIRE]), [mon('Drakloak')], hand, []);
      state = withActive(state, 'player', mon('Mega Lucario ex'));
      state = withBench(state, 'player', [mon('Riolu'), mon('Lunatone')]);
      state.players.player.bench[0].damageCounters = 2;
      state.players.bot.prizes = state.players.bot.prizes.slice(0, prizes);
      for (let i = 0; i < 20 && state.turn === 'bot'; i += 1) {
        const action = chooseAction(state, 'bot');
        if (action.type === 'UseTrainer') return CARD_DB[action.cardId].name;
        state = applyAction(state, action);
      }
      return null;
    };
    expect(supporter(6)).toBe('Crispin');
    expect(supporter(1)).toBe("Boss's Orders");
  });
});

describe('Dragapult: Dudunsparce ex only as a last resort (the user, 2026-12-25)', () => {
  it('evolves for a 2-Prize Knock Out or with nothing better, not over Phantom Dive or for a small hit', () => {
    const evolves = (front: string, back: string[], bench: PokemonInPlay[]) => {
      let state = game(mon('Dunsparce', [DARKNESS]), bench, [named('Dudunsparce ex')], []);
      state = withActive(state, 'player', mon(front));
      state = withBench(state, 'player', back.map((name) => mon(name)));
      for (let i = 0; i < 20 && state.turn === 'bot'; i += 1) {
        const action = chooseAction(state, 'bot');
        if (action.type === 'Evolve') return true;
        state = applyAction(state, action);
      }
      return false;
    };
    const dreepy = [mon('Dreepy')];
    const ready = [mon('Dragapult ex', [FIRE, PSYCHIC])];
    // Tenacious Tail: 60 for each opposing Pokemon ex.
    expect(evolves('Meowth ex', ['Genesect ex', 'Fezandipiti ex'], dreepy), '2 Prizes').toBe(true);
    expect(evolves('Solrock', ['Genesect ex', 'Fezandipiti ex'], dreepy), '1 Prize, nothing better').toBe(true);
    expect(evolves('Mega Lucario ex', ['Genesect ex'], dreepy), '120 and no other attack').toBe(true);
    expect(evolves('Solrock', ['Genesect ex', 'Fezandipiti ex'], ready), 'Phantom Dive').toBe(false);
    expect(evolves('Mega Lucario ex', [], dreepy), 'a hit for 60').toBe(false);
  });
});

describe('Adrena-Brain (all of its counters go to 1 Pokemon)', () => {
  it('goes for the 2 Prizes that 3 counters take, not a 1-Prize Pokemon that falls to 1', () => {
    const munkidori = mon('Munkidori', [DARKNESS]);
    munkidori.damageCounters = 3;
    let state = game(munkidori, [mon('Dreepy')], [], []);
    const left = (name: string, hp: number) => {
      const pokemon = mon(name);
      pokemon.damageCounters = (pokemon.card.hp! - hp) / 10;
      return pokemon;
    };
    state = withBench(state, 'player', [
      left('Solrock', 10),
      left('Lunatone', 20),
      left('Fezandipiti ex', 30),
    ]);
    state = applyAction(state, { type: 'UseAbility', player: 'bot', target: 'active', abilityIndex: 0 });
    expect(state.pendingChoice?.handler).toBe('adrenaTarget');
    while (state.pendingChoice) state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.active!.damageCounters).toBe(0);
    expect(state.players.player.bench.map((p) => p.card.name)).toEqual(['Solrock', 'Lunatone']);
    expect(state.players.bot.prizes).toHaveLength(4);
  });

  it('leaves an Active the attack Knocks Out anyway, except against a deck that moves counters back', () => {
    const target = (opponent: string) => {
      const muncher = mon('Munkidori', [DARKNESS]);
      const pult = mon('Dragapult ex', [FIRE, PSYCHIC]);
      pult.damageCounters = 3;
      let at = game(pult, [muncher], [], []);
      at.deckNames = { bot: 'Dragapult', player: opponent };
      at.deckLists = { player: deckOf(opponent), bot: deckOf('Dragapult') };
      at = withBench(at, 'player', [mon('Mega Lucario ex')]);
      at = applyAction(at, { type: 'UseAbility', player: 'bot', target: 0, abilityIndex: 0 });
      while (at.pendingChoice) at = applyAction(at, chooseAction(at, 'bot'));
      const { active, bench } = at.players.player;
      return [active!, ...bench].find((p) => p.damageCounters === 3)?.card.name;
    };
    expect(target('Mega Lucario')).toBe('Mega Lucario ex');
    expect(target('N Zoroark')).toBe('Riolu'); // (their Munkidori would use the counters)
  });

  it("puts them where they land, not on a Pokemon with Hide 'n' Sneak or on the Bench under Battle Cage", () => {
    const muncher = mon('Munkidori', [DARKNESS]);
    muncher.damageCounters = 3;
    const lands = (state: GameState) => {
      let at = applyAction(state, { type: 'UseAbility', player: 'bot', target: 'active', abilityIndex: 0 });
      while (at.pendingChoice) at = applyAction(at, chooseAction(at, 'bot'));
      const { active, bench } = at.players.player;
      return [active, ...bench].filter((p) => p!.damageCounters === 3).map((p) => p!.card.name);
    };
    const hidden = withBench(game(muncher, [mon('Dreepy')], [], []), 'player', [mon('Poltchageist'), mon('Solrock')]);
    expect(lands(hidden)).toHaveLength(1);
    expect(lands(hidden)).not.toContain('Poltchageist');
    const caged = game(muncher, [mon('Dreepy')], [], []);
    caged.stadium = named('Battle Cage');
    caged.stadiumOwner = 'player';
    expect(lands(caged)).toEqual(['Riolu']);
  });
});

describe('Dragapult: Darkness Energy (the user: not on the Dragapult line)', () => {
  it('stays in hand rather than go on a Dreepy or Drakloak', () => {
    const state = game(mon('Budew'), [mon('Dreepy'), mon('Drakloak')], [DARKNESS], []);
    expect(chooseAction(state, 'bot').type).not.toBe('AttachEnergy');
  });

  it('puts Fire on the Benched Drakloak with Psychic, not the Active Dreepy with Psychic (dpz-base 0)', () => {
    const pult = named('Dragapult ex');
    const state = game(mon('Dreepy', [PSYCHIC]), [mon('Drakloak', [PSYCHIC]), mon('Dreepy')], [FIRE, pult], []);
    expect(attackerEnergy(state, 'bot', planFor(state, 'bot')!)).toMatchObject({ target: 0 });
  });

  it('puts Psychic on a Benched Dragapult ex that lacks one, not the Active Munkidori (dpz-base 44, 46)', () => {
    const muncher = mon('Munkidori', [DARKNESS]);
    for (const [on, hand] of [
      [[FIRE], [PSYCHIC, PSYCHIC]],
      [[], [PSYCHIC, FIRE]],
    ]) {
      const state = game(muncher, [mon('Dragapult ex', on), mon('Dreepy')], hand, []);
      expect(energyByRule(state, 'bot', planFor(state, 'bot')!)).toBeNull();
      expect(attackerEnergy(state, 'bot', planFor(state, 'bot')!)).toMatchObject({ target: 0 });
    }
    // With no Dragapult ex in play, Mind Bend still gets it.
    const state = game(muncher, [mon('Drakloak'), mon('Dreepy')], [PSYCHIC], []);
    expect(energyByRule(state, 'bot', planFor(state, 'bot')!)).toMatchObject({ target: 'active' });
  });

  it('stays off a Benched Dragapult ex for a Knock Out short of the game', () => {
    const state = game(mon('Budew'), [mon('Dragapult ex')], [DARKNESS], []);
    state.players.player.active!.damageCounters = 2;
    expect(bestLine(state, 'bot')).toBeNull();
    const last = structuredClone(state); // (bestLine is cached by state)
    last.players.bot.prizes = last.players.bot.prizes.slice(0, 1);
    expect(bestLine(last, 'bot')?.wins).toBe(true);
  });

  it('uses Recon Directive before the Drakloak evolves (the user)', () => {
    const pult = named('Dragapult ex');
    const state = game(mon('Drakloak', [FIRE, PSYCHIC]), [mon('Drakloak')], [pult], []);
    const plan = planFor(state, 'bot')!;
    expect(mayEvolve(state, 'bot', plan, pult, 'active')).toBe(false);
    state.turnFlags.abilitiesUsed = [
      'name:Recon Directive',
      `pokemon:${state.players.bot.active!.instanceId}:Recon Directive`,
    ];
    expect(mayEvolve(state, 'bot', plan, pult, 'active')).toBe(true);
  });

  it('keeps a Drakloak that would need it for Jet Headbutt, but evolves one with Psychic', () => {
    const pult = named('Dragapult ex');
    const evolves = (energy: string[], hand: string[]) => {
      const state = game(mon('Drakloak', energy), [mon('Drakloak')], [pult, ...hand], []);
      return keyEvolutionAllowed(state, 'bot', planFor(state, 'bot')!, pult, 'active');
    };
    expect(evolves([], [DARKNESS])).toBe(false);
    expect(evolves([PSYCHIC], [DARKNESS])).toBe(true);
  });

  it('lets a doomed Active Drakloak fall with another on the Bench, and saves a lone one', () => {
    const pult = named('Dragapult ex');
    const evolves = (bench: PokemonInPlay[]) => {
      const active = mon('Drakloak');
      active.damageCounters = 6; // 30 HP left: Riolu can finish it, not a Dragapult ex
      const state = game(active, bench, [pult, DARKNESS], []);
      state.players.player.active!.energyCards = [named('Fighting Energy')];
      return keyEvolutionAllowed(state, 'bot', planFor(state, 'bot')!, pult, 'active');
    };
    expect(evolves([mon('Drakloak')])).toBe(false);
    expect(evolves([mon('Budew')])).toBe(true);
  });

  it('goes on for a Jet Headbutt that takes the last Prize', () => {
    const pult = named('Dragapult ex');
    const state = game(mon('Drakloak'), [mon('Drakloak')], [pult, DARKNESS], []);
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 1);
    state.players.player.active!.damageCounters = 2; // Riolu within Jet Headbutt's 70
    expect(keyEvolutionAllowed(state, 'bot', planFor(state, 'bot')!, pult, 'active')).toBe(true);
    let next = state;
    for (let step = 0; step < 6 && !next.winner; step += 1) {
      next = applyAction(next, chooseAction(next, 'bot'));
    }
    expect(next.winner).toBe('bot');
  });
});

describe('Dragapult: Rosa’s Encouragement (the user: only Fire or Psychic, onto Dragapult ex)', () => {
  const rosa = named("Rosa's Encouragement");
  const position = (bench: PokemonInPlay[], discard: string[]) => {
    const state = game(mon('Dragapult ex', [FIRE, PSYCHIC]), bench, [rosa], discard);
    state.players.player.prizes = state.players.player.prizes.slice(0, 2); // behind, so Rosa is legal
    return state;
  };

  it('is held when it could only add Darkness, or nothing a Dragapult ex lacks', () => {
    for (const state of [
      position([mon('Dragapult ex')], [DARKNESS]),
      position([], [FIRE, PSYCHIC]),
    ]) {
      expect(trainerPriority(state, 'bot', rosa, true)).toBeNull();
    }
  });

  it('puts Fire and Psychic, not Darkness, on the Dragapult ex that lacks them', () => {
    let state = position([mon('Dragapult ex')], [DARKNESS, FIRE, PSYCHIC]);
    expect(trainerPriority(state, 'bot', rosa, true)).not.toBeNull();
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: rosa });
    while (state.pendingChoice) state = applyAction(state, chooseAction(state, 'bot'));
    const on = state.players.bot.bench[0].energyCards.map((id) => CARD_DB[id].name).sort();
    expect(on).toEqual(['Fire Energy', 'Psychic Energy']);
  });
});

describe("Dragapult: the user's game, seed 70101", () => {
  it('keeps Fire off Munkidori, but lets Psychic on for Mind Bend', () => {
    const state = game(mon('Budew'), [mon('Munkidori')], [FIRE], []);
    const energy = () => attackerEnergy(state, 'bot', planFor(state, 'bot')!);
    expect(energy()).toBeNull();
    state.players.bot.hand = [PSYCHIC];
    expect(energy()).toMatchObject({ target: 0 });
  });

  it("uses Boss's Orders to strand a Benched Pokemon during setup", () => {
    const boss = named("Boss's Orders");
    let state = game(mon('Budew'), [], [boss], []);
    state = withActive(state, 'player', mon('Fezandipiti ex', [FIRE, FIRE, FIRE]));
    state = withBench(state, 'player', [mon('Beldum'), mon('Mega Excadrill ex')]);
    expect(stallGust(state, 'bot')).toBe(1);
    expect(trainerPriority(state, 'bot', boss, true)).not.toBeNull();
    // Not when the Active's attack already takes a Prize (dpz-base 12: Jet Headbutt on the Zoroark ex won)
    state = withActive(state, 'bot', mon('Dragapult ex', [FIRE]));
    state.players.player.active!.damageCounters = 20;
    expect(stallGust(state, 'bot')).toBeNull();
  });
});

describe("Dragapult: the user's game, seed 70102", () => {
  const ROSA = named("Rosa's Encouragement");
  const CRISPIN = named('Crispin');

  it('plays Crispin before Budew retreats, then goes up into the Dragapult ex it armed (dpz-base 50)', () => {
    const board = [mon('Munkidori', [DARKNESS]), mon('Dragapult ex'), mon('Drakloak')];
    let state = game(mon('Budew'), board, [CRISPIN], []);
    // (Not on the Psychic-weak Riolu: Munkidori's Mind Bend would Knock it Out and the Knock Out line takes that.)
    state.players.player.active = mon('Mega Lucario ex');
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: CRISPIN });
    for (let i = 0; i < 12 && state.turn === 'bot' && !state.winner; i += 1) {
      const action = chooseAction(state, 'bot');
      if (action.type === 'Attack') break;
      state = applyAction(state, action);
    }
    expect(state.players.bot.active?.card.name).toBe('Dragapult ex');
  });

  it("does not Unfair Stamp away the Rosa's that brings Phantom Dive", () => {
    const stamp = named('Unfair Stamp');
    const state = game(mon('Dragapult ex', [PSYCHIC]), [mon('Dreepy')], [ROSA, stamp], [FIRE]);
    state.knockedOutTurn.bot = state.turnNumber - 1;
    state.players.player.prizes = state.players.player.prizes.slice(0, 1);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: ROSA });
  });

  it("keeps the Rosa's for a Benched Dragapult ex the turn's attachment can bring up", () => {
    const bench = [mon('Dragapult ex')];
    const hand = [ROSA, DARKNESS];
    const state = game(mon('Munkidori'), bench, hand, [FIRE, PSYCHIC]);
    state.players.player.prizes = state.players.player.prizes.slice(0, 1);
    const plan = planFor(state, 'bot')!;
    expect(supporterAttacks(state, 'bot', plan, ROSA)).toBe(true);
    state.turnFlags.energyAttached = true;
    expect(supporterAttacks(state, 'bot', plan, ROSA)).toBe(false);
  });

  it('promotes the Dreepy with no Energy', () => {
    const state = game(mon('Budew'), [mon('Dreepy', [FIRE, PSYCHIC]), mon('Dreepy')], [], []);
    state.players.bot.active = null;
    state.phase = 'promotion';
    state.pendingPromotions = ['bot'];
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Promote', benchIndex: 1 });
  });

  it('draws with Flip the Script before Crispin, unless Crispin is needed for Phantom Dive now', () => {
    const bench = [mon('Fezandipiti ex'), mon('Drakloak')];
    const state = game(mon('Budew'), bench, [CRISPIN], []);
    state.knockedOutTurn.bot = state.turnNumber - 1;
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseAbility', target: 0 });
    const plan = planFor(state, 'bot')!;
    expect(accelerateBeforeDraw(state, 'bot', plan, 3)).toBe(false);
    const diving = game(mon('Dragapult ex'), bench, [CRISPIN, FIRE], []);
    expect(accelerateBeforeDraw(diving, 'bot', planFor(diving, 'bot')!, 3)).toBe(true);
  });
});

describe('Dragapult: shielding the Bench (the user)', () => {
  const pult = named('Dragapult ex');
  const sniper = () => mon('Fezandipiti ex', [FIRE, FIRE, FIRE]);

  it('still retreats into Budew late, while no Dragapult ex can Phantom Dive', () => {
    const state = game(mon('Meowth ex', [FIRE]), [mon('Budew')], [], []);
    expect(wantedSwap(state, 'bot', planFor(state, 'bot')!)).toBe(0);
    // Not when a Benched Drakloak can come up, evolve and Phantom Dive: the retreat is for that.
    const dive = game(
      mon('Meowth ex', [FIRE]),
      [mon('Budew'), mon('Drakloak', [FIRE, PSYCHIC])],
      [pult],
      [],
    );
    expect(wantedSwap(dive, 'bot', planFor(dive, 'bot')!)).not.toBe(0);
  });

  it('evolves the last Benched Drakloak into Dragapult ex against a sniper', () => {
    let state = game(mon('Budew'), [mon('Drakloak')], [pult], []);
    const may = () => keyEvolutionAllowed(state, 'bot', planFor(state, 'bot')!, pult, 0);
    expect(may()).toBe(false);
    state = withActive(state, 'player', sniper());
    expect(may()).toBe(true);
  });

  it("Boss's Orders a non-sniper up in front of a sniping Active", () => {
    let state = game(mon('Budew'), [], [], []);
    state = withActive(state, 'player', sniper());
    state = withBench(state, 'player', [mon('Mega Excadrill ex', [FIRE, FIRE, FIRE])]);
    expect(stallGust(state, 'bot')).toBe(0);
  });
});

describe('Dragapult: game 814125276 (Garchomp, turns 11 and 13)', () => {
  it('Crushing Hammer takes the Neo Upper Energy, which alone pays Dragon Avenger, not the Fighting', () => {
    const NEO = named('Neo Upper Energy');
    const FIGHTING = named('Fighting Energy');
    let state = game(mon('Munkidori', [DARKNESS]), [mon('Dragapult ex')], [], []);
    state = withActive(state, 'player', mon('Mega Garchomp Z ex', [FIGHTING, NEO]));
    const options = [0, 1].map((index) => ({
      kind: 'energy' as const,
      owner: 'player' as const,
      slot: 'active' as const,
      index,
      cardId: [FIGHTING, NEO][index],
    }));
    state.pendingChoice = {
      player: 'bot',
      source: 'Crushing Hammer',
      prompt: '',
      options,
      min: 1,
      max: 1,
      handler: 'crushingHammer',
    };
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'ResolveChoice', picks: [1] });
  });

  it("Crispin's Energy goes to the bare Active Dragapult ex when the Fire in hand then brings Phantom Dive", () => {
    const crispin = named('Crispin');
    let state = game(
      mon('Dragapult ex'),
      [mon('Fezandipiti ex'), mon('Drakloak'), mon('Munkidori')],
      [FIRE, crispin],
      [],
    );
    // One Prize left for them, and a Mega Garchomp Z ex that Knocks Out whatever is Active.
    state.players.player.prizes = state.players.player.prizes.slice(0, 1);
    state = withActive(state, 'player', mon('Mega Garchomp Z ex', [named('Neo Upper Energy')]));
    state.players.player.discard = Array(11).fill(named('Dreepy'));
    for (let step = 0; step < 12; step += 1) {
      const action = chooseAction(state, 'bot');
      if (action.type === 'ResolveAttach') expect(action.target).toBe('active');
      if (action.type === 'Attack') {
        expect(action.attackIndex).toBe(1); // Phantom Dive
        return;
      }
      state = applyAction(state, action);
    }
    throw new Error('no attack');
  });

  it('a Dragapult ex that cannot Phantom Dive stays behind Munkidori rather than retreat in for 2 Prizes', () => {
    const state = game(
      mon('Munkidori', [DARKNESS]),
      [mon('Dragapult ex', [FIRE]), mon('Drakloak')],
      [],
      [],
    );
    state.players.player.prizes = state.players.player.prizes.slice(0, 3);
    state.players.player.discard = Array(11).fill(named('Dreepy'));
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 2);
    state.players.player.active = mon('Mega Garchomp Z ex', [named('Neo Upper Energy')]);
    const plan = planFor(state, 'bot')!;
    expect(wantedSwap(state, 'bot', plan)).toBeNull();
  });
  it('Phantom Dive over Mind Bend, unless their Active Knocks Dragapult ex Out and survives it (the user)', () => {
    const swap = (target: string, energy: string[], damage = 0) => {
      const state = game(
        mon('Munkidori', [DARKNESS, PSYCHIC]),
        [mon('Budew'), mon('Dragapult ex', [FIRE, PSYCHIC])],
        [],
        [],
      );
      state.players.player.active = { ...mon(target, energy), damageCounters: damage / 10 };
      return wantedSwap(state, 'bot', planFor(state, 'bot')!);
    };
    const metal = (count: number) => Array(count).fill(named('Metal Energy'));
    expect(swap('Fezandipiti ex', metal(3))).toBe(1);
    expect(swap('Mega Excadrill ex', metal(5))).toBeNull();
    expect(swap('Mega Excadrill ex', metal(5), 140)).toBe(1);
  });
  it('Drakloak from the hand evolves the Active Dreepy that holds the Energy, not a Benched one (game 3177510966)', () => {
    const state = game(
      mon('Dreepy', [PSYCHIC, FIRE]),
      [mon('Dreepy'), mon('Munkidori')],
      [named('Drakloak')],
      [],
    );
    const action = chooseAction(state, 'bot');
    expect(action).toMatchObject({ type: 'Evolve', target: 'active' });
  });

  it('benches Fezandipiti ex to draw with the opponent on their last Prize and the Active falling anyway', () => {
    let state = game(mon('Munkidori', [DARKNESS]), [mon('Drakloak')], [named('Fezandipiti ex')], []);
    state.players.player.prizes = state.players.player.prizes.slice(0, 1);
    state.players.player.active = mon('Mega Garchomp Z ex', [named('Neo Upper Energy')]);
    state.players.player.discard = Array(11).fill(named('Dreepy'));
    state.knockedOutTurn.bot = state.turnNumber - 1;
    state = withHand(state, 'bot', [named('Fezandipiti ex'), ...Array(5).fill(named('Poké Pad'))]);
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'PlayBasicToBench',
      cardId: named('Fezandipiti ex'),
    });
  });
});
