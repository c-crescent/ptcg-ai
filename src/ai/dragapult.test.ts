import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/actions';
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
import { keyRecovery } from './keyAttack';
import { boardRecovery, planFor } from './plan';
import { trainerPriority } from './situation';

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
