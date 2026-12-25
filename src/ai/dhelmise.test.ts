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

const DECK = 'Dhelmise';
const CLEFAIRY = "Lillie's Clefairy ex";
const TELEPATHIC = 'Telepathic Psychic Energy';
const PSYCHIC = 'Psychic Energy';
const FOUR = ['Shuppet', 'Shuppet', 'Poltchageist', 'Sinistcha'];
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
/** The deck's own printing: older cards share some of the names. */
const named = (name: string) =>
  deckOf(DECK).find((id) => CARD_DB[id].name === name) ??
  CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string, energy: string[] = [], damageCounters = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: energy.map(named), damageCounters });
const nameOf = (id: string) => CARD_DB[id].name;

/** The Dhelmise bot's turn, with `discard` in its discard pile and the rest of its list in the deck. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  discard: string[],
  theirs: PokemonInPlay[],
  { foe = 'Mega Excadrill', theirPrizes = 6 } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  // By name against the deck's own printings.
  const rest = deckOf(DECK).slice();
  const take = (name: string) =>
    rest.splice(
      rest.findIndex((id) => nameOf(id) === name),
      1,
    )[0];
  for (const p of [active, ...bench])
    for (const id of [p.card.id, ...p.energyCards]) take(nameOf(id));
  state = withHand(state, 'bot', hand.map(take));
  state.players.bot.discard = discard.map(take);
  state.players.bot.deck = rest;
  state = withActive(state, 'player', theirs[0]);
  state = withBench(state, 'player', theirs.slice(1));
  state.players.player.prizes = state.players.player.prizes.slice(0, theirPrizes);
  state.deckLists = { player: deckOf(foe), bot: deckOf(DECK) };
  return state;
}

/** The bot's moves until its turn is over, and the game after them. */
function play(state: GameState): { state: GameState; moves: Action[] } {
  const moves: Action[] = [];
  while (moves.length < 40 && state.turn === 'bot' && state.phase === 'main') {
    const move = chooseAction(state, 'bot');
    const next = applyAction(state, move);
    expect(next, JSON.stringify(move)).not.toBe(state);
    moves.push(move);
    state = next;
  }
  return { state, moves };
}

const count = (state: GameState) =>
  state.players.bot.discard.filter((id) =>
    ['Shuppet', 'Banette', 'Poltchageist', 'Sinistcha'].includes(nameOf(id)),
  ).length;
const inPlay = (state: GameState, name: string) =>
  [state.players.bot.active, ...state.players.bot.bench].filter((p) => p?.card.name === name)
    .length;
const played = (moves: Action[], name: string) =>
  moves.some((move) => move.type === 'UseTrainer' && nameOf(move.cardId) === name);
const prizesLeft = (state: GameState) => state.players.bot.prizes.length;
const LUCARIO = 'Mega Lucario ex';
/** 340 HP and no weakness to Psychic: 170 stays on it. */
const EXCADRILL = 'Mega Excadrill ex';
const ready = () => mon('Dhelmise', [PSYCHIC]);

describe('the Dhelmise bot', () => {
  it('fills the discard pile with Gwynn, then hits for 170', () => {
    const { state } = play(
      game(
        ready(),
        [mon('Dhelmise')],
        ['Gwynn', 'Shuppet', 'Banette'],
        ['Shuppet', 'Poltchageist'],
        [mon(EXCADRILL)],
      ),
    );
    expect(count(state)).toBeGreaterThanOrEqual(4);
    expect(state.players.player.active!.damageCounters).toBe(17);
  });

  it('pays for Ultra Ball with the Pokemon that belong in the discard pile', () => {
    const start = game(
      ready(),
      [mon('Dunsparce')],
      ['Ultra Ball', 'Poltchageist', 'Sinistcha', "Boss's Orders", 'Night Stretcher'],
      ['Shuppet', 'Poltchageist'],
      [mon(EXCADRILL)],
    );
    const { state } = play(start);
    expect(count(state)).toBeGreaterThanOrEqual(4);
    expect(state.players.player.active!.damageCounters).toBe(17);
  });

  it('does not take back a Pokemon its attack counts on with Night Stretcher', () => {
    const { state } = play(
      game(
        ready(),
        [mon('Poltchageist')],
        ['Night Stretcher'],
        [...FOUR, 'Dhelmise'],
        [mon(EXCADRILL)],
      ),
    );
    expect(count(state)).toBeGreaterThanOrEqual(4);
    expect(state.players.player.active!.damageCounters).toBe(17);
  });

  // The owner's rule (2026-12-24): the first four discards come first, and Shuppet is not benched early.
  it('makes four discards in one turn when its cards allow it, and keeps Shuppet off the Bench', () => {
    const four = play(
      game(
        mon('Dhelmise'),
        [mon('Dhelmise')],
        ['Prism Tower', 'Gwynn', 'Shuppet', 'Sinistcha', 'Poké Pad', 'Poké Pad', PSYCHIC],
        [],
        [mon(EXCADRILL)],
      ),
    );
    expect(count(four.state)).toBeGreaterThanOrEqual(4);
    expect(four.state.players.player.active!.damageCounters).toBe(17);
    // The reported hand.
    const early = play(
      game(
        mon('Dhelmise'),
        [],
        [
          'Bloodmoon Ursaluna ex',
          'Ultra Ball',
          'Sinistcha',
          'Prism Tower',
          'Gwynn',
          'Dhelmise',
          'Shuppet',
        ],
        [],
        [mon(EXCADRILL)],
      ),
    );
    expect(inPlay(early.state, 'Shuppet')).toBe(0);
    expect(count(early.state)).toBeGreaterThanOrEqual(2);
  });

  // The owner's rule: a Pokemon stuck in front leaves for free with Latias ex, and the Energy stays for the attack.
  it('searches Latias ex with Telepathic when Bloodmoon Ursaluna ex or a Dhelmise is stuck in front', () => {
    for (const front of ['Bloodmoon Ursaluna ex', 'Shuppet', 'Dhelmise']) {
      const energy = front === 'Shuppet' ? [PSYCHIC] : [];
      const { state, moves } = play(
        game(
          mon(front, energy),
          [mon('Dhelmise'), mon('Poltchageist')],
          [TELEPATHIC],
          ['Shuppet', 'Poltchageist', 'Banette', 'Sinistcha'],
          [mon(EXCADRILL)],
        ),
      );
      expect(state.players.player.active!.damageCounters, front).toBe(17);
      expect(moves.at(-1)!.type, front).toBe('Attack');
      if (front === 'Bloodmoon Ursaluna ex') expect(inPlay(state, 'Latias ex')).toBe(1);
    }
  });

  it("benches Lillie's Clefairy ex for the Knock Out on Dragapult ex, and not without one", () => {
    const against = (theirs: string, foe: string) =>
      play(game(ready(), [mon('Dhelmise')], [CLEFAIRY], FOUR, [mon(theirs), mon(theirs)], { foe }))
        .state;
    const dragons = against('Dragapult ex', 'Dragapult');
    expect(prizesLeft(dragons)).toBe(4);
    expect(inPlay(dragons, CLEFAIRY)).toBe(1);
    expect(inPlay(against(LUCARIO, 'Mega Lucario'), CLEFAIRY)).toBe(0);
  });

  it('uses Matcha Spin when it takes Prizes, and Vengeful Anchor when it does nothing', () => {
    const board = (damage: number) =>
      play(
        game(
          mon('Sinistcha', [PSYCHIC]),
          [ready()],
          [],
          [...FOUR, 'Banette', 'Poltchageist'],
          [mon('Teal Mask Ogerpon ex', [], damage), mon('Teal Mask Ogerpon ex', [], damage)],
          { foe: 'Mega Venusaur' },
        ),
      ).state;
    expect(prizesLeft(board(17))).toBe(2);
    const early = play(
      game(mon('Sinistcha', [PSYCHIC]), [ready()], [], FOUR, [mon(EXCADRILL)]),
    ).state;
    expect(early.players.player.active!.damageCounters).not.toBe(4);
  });

  it('evolves into Dudunsparce ex against a board of Pokemon ex', () => {
    const ex = () => mon('Teal Mask Ogerpon ex');
    const { state } = play(
      game(
        mon('Poltchageist'),
        [mon('Dunsparce'), mon('Dhelmise')],
        ['Dudunsparce ex', PSYCHIC],
        ['Shuppet'],
        [ex(), ex(), ex(), ex()],
        { foe: 'Mega Venusaur' },
      ),
    );
    expect(prizesLeft(state)).toBe(4);
  });

  it("finishes a damaged Pokemon ex on the Bench with Boss's Orders", () => {
    const { state, moves } = play(
      game(ready(), [mon('Dhelmise')], ["Boss's Orders"], FOUR, [
        mon('Riolu'),
        mon(LUCARIO, [], 17),
      ]),
    );
    expect(played(moves, "Boss's Orders")).toBe(true);
    expect(prizesLeft(state)).toBe(3);
  });

  it('puts the next Energy on the undamaged of two Dhelmise', () => {
    const { state } = play(
      game(mon('Poltchageist'), [mon('Dhelmise', [], 3), mon('Dhelmise')], [PSYCHIC], FOUR, [
        mon(EXCADRILL),
      ]),
    );
    const powered = [state.players.bot.active!, ...state.players.bot.bench].find(
      (p) => p.energyCards.length > 0,
    );
    expect(powered?.damageCounters).toBe(0);
  });

  it('puts the next Energy on the Dhelmise behind, not on one that has its own', () => {
    const { state } = play(
      game(ready(), [mon('Poltchageist'), mon('Dhelmise')], [PSYCHIC], FOUR, [mon(EXCADRILL)]),
    );
    expect(
      state.players.bot.bench.find((p) => p.card.name === 'Dhelmise')!.energyCards,
    ).toHaveLength(1);
  });
});
