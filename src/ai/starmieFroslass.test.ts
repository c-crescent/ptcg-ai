import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from '../engine/actions';
import { shroudDamage } from '../engine/passives';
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
import { setSwitches } from './exp';
import { playTraced } from './tune/record';

const DECK = 'Starmie Froslass';
const STARMIE = 'Mega Starmie ex';
const MEGA_FROSLASS = 'Mega Froslass ex';
const WATER = 'Water Energy';
const LILLIES = "Lillie's Determination";
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
// (The deck's own printing first: some of these names have several.)
const named = (name: string) =>
  deckOf(DECK).find((id) => CARD_DB[id].name === name) ??
  CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string, energy: string[] = [], damageCounters = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: energy.map(named), damageCounters });

/** The Starmie Froslass bot's turn against Mega Lucario's deck, with the rest of its list in the deck. */
function game(
  mine: PokemonInPlay[],
  hand: string[],
  theirs: PokemonInPlay[],
  theirHand = 4,
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK };
  state = withActive(state, 'bot', mine[0]);
  state = withBench(state, 'bot', mine.slice(1));
  state = withHand(state, 'bot', hand.map(named));
  const rest = deckOf(DECK).slice();
  const used = [...state.players.bot.hand, ...mine.flatMap((p) => [p.card.id, ...p.energyCards])];
  for (const id of used) if (rest.includes(id)) rest.splice(rest.indexOf(id), 1);
  state.players.bot.deck = rest;
  state = withActive(state, 'player', theirs[0]);
  state = withBench(state, 'player', theirs.slice(1));
  state = withHand(state, 'player', Array(theirHand).fill(named('Fighting Energy')));
  state.deckLists = { player: deckOf('Mega Lucario'), bot: deckOf(DECK) };
  return state;
}

/** The bot's moves until its turn is over, and the game after them. */
function play(state: GameState): { state: GameState; moves: Action[] } {
  const moves: Action[] = [];
  while (moves.length < 60 && state.turn === 'bot' && state.phase === 'main') {
    const move = chooseAction(state, 'bot');
    const next = applyAction(state, move);
    expect(next, JSON.stringify(move)).not.toBe(state);
    moves.push(move);
    state = next;
  }
  return { state, moves };
}

const played = (moves: Action[], name: string) =>
  moves.some((move) => 'cardId' in move && CARD_DB[move.cardId]?.name === name);
const prizesTaken = (state: GameState, start: GameState) =>
  start.players.bot.prizes.length - state.players.bot.prizes.length;
const hpOf = (name: string) => CARD_DB[named(name)].hp!;

describe('the Starmie Froslass bot', () => {
  it('has the tournament list, card for card', () => {
    expect(deckOf(DECK)).toHaveLength(60);
  });

  it('counts Freezing Shroud: 10 for each Froslass, on Pokemon with an Ability but not on Froslass', () => {
    const state = game(
      [mon('Froslass'), mon('Froslass'), mon('Munkidori')],
      [],
      [mon('Lunatone'), mon('Riolu')],
    );
    expect(shroudDamage(state, state.players.player.active!)).toBe(20);
    expect(shroudDamage(state, state.players.player.bench[0])).toBe(0);
    expect(shroudDamage(state, state.players.bot.active!)).toBe(0);
    expect(shroudDamage(state, state.players.bot.bench[1])).toBe(20);
  });

  it("puts Jetting Blow's 50 where Freezing Shroud finishes the Knock Out", () => {
    // Lunatone at 60 left has an Ability: 50 and the Shroud's 10. Riolu, with less left than that, falls to neither.
    const lunatone = mon('Lunatone', [], (hpOf('Lunatone') - 60) / 10);
    const start = game(
      [mon(STARMIE, [WATER]), mon('Froslass')],
      [],
      [mon('Mega Lucario ex'), mon('Riolu'), lunatone],
    );
    expect(prizesTaken(play(start).state, start)).toBe(1);
  });

  it("puts Adrena-Brain's counters where they make Jetting Blow a Knock Out", () => {
    const riolu = mon('Riolu', [], (hpOf('Riolu') - 70) / 10);
    const start = game(
      [mon(STARMIE, [WATER], 3), mon('Munkidori', ['Darkness Energy'])],
      [],
      [mon('Mega Lucario ex'), mon('Solrock'), riolu],
    );
    expect(prizesTaken(play(start).state, start)).toBe(1);
  });

  it('puts Legacy Energy on the attacker instead of saving it', () => {
    const start = game([mon(STARMIE), mon('Snorunt')], ['Legacy Energy'], [mon('Mega Lucario ex')]);
    const { state } = play(start);
    expect(state.players.bot.active?.energyCards).toEqual([named('Legacy Energy')]);
    expect(state.players.player.active?.damageCounters).toBe(12);
  });

  it('plays Lucian for a large hand to Resentful Refrain into, not when it Knocks Out already', () => {
    const board = () => [mon(MEGA_FROSLASS, [WATER]), mon('Staryu')];
    const small = game(board(), ['Lucian'], [mon('Mega Lucario ex')], 2);
    expect(played(play(small).moves, 'Lucian')).toBe(true);
    // 5 cards already Knock Out Solrock.
    const enough = game(board(), ['Lucian'], [mon('Solrock')], 5);
    expect(played(play(enough).moves, 'Lucian')).toBe(false);
  });

  it('gets out of a hand with no Supporter: Ultra Ball, Meowth ex, Lillie’s Determination', () => {
    const start = game(
      [mon('Munkidori'), mon('Staryu')],
      ['Ultra Ball', 'Froslass', 'Yveltal', 'Risky Ruins'],
      [mon('Mega Lucario ex')],
    );
    expect(played(play(start).moves, "Lillie's Determination")).toBe(true);
  });

  /** The second player's first turn: nothing may evolve but by Salvatore. */
  const opening = (mine: PokemonInPlay[], hand: string[], theirs = [mon('Riolu')]): GameState => ({
    ...game(mine, hand, theirs),
    turnNumber: 2,
  });

  it('finds Salvatore with Meowth ex for the first Mega attack, the Energy ready too', () => {
    const attacks = (start: GameState) => {
      const { state, moves } = play(start);
      return played(moves, 'Salvatore') && moves.at(-1)!.type === 'Attack'
        ? state.players.bot.active?.card.name
        : null;
    };
    const active = [mon('Staryu'), mon('Munkidori')];
    // Meowth ex in hand, with Lillie's Determination there as well; then found by Ultra Ball.
    expect(attacks(opening(active, ['Meowth ex', WATER, LILLIES]))).toBe(STARMIE);
    expect(attacks(opening(active, ['Ultra Ball', WATER, 'Yveltal', 'Froslass']))).toBe(STARMIE);
    // Ignition Energy pays for Nebula Beam; the Staryu comes from the hand behind a free retreat.
    expect(attacks(opening([mon('Budew')], ['Staryu', 'Meowth ex', 'Ignition Energy']))).toBe(
      STARMIE,
    );
    // Snorunt is the one that can attack, though a Staryu waits on the Bench.
    expect(attacks(opening([mon('Snorunt', [WATER]), mon('Staryu')], ['Meowth ex']))).toBe(
      MEGA_FROSLASS,
    );
    // Without the Energy, or behind an Active that can't retreat, it sets up instead.
    expect(played(play(opening(active, ['Meowth ex'])).moves, 'Salvatore')).toBe(false);
    const stuck = opening([mon('Munkidori'), mon('Staryu')], ['Meowth ex', WATER]);
    expect(played(play(stuck).moves, 'Salvatore')).toBe(false);
  });

  it("plays Larry's Skill from a small hand that does nothing, not from one that attacks", () => {
    const stuck = game(
      [mon('Staryu'), mon('Snorunt')],
      ["Larry's Skill", 'Yveltal'],
      [mon('Mega Lucario ex')],
    );
    const { state, moves } = play(stuck);
    expect(played(moves, "Larry's Skill")).toBe(true);
    expect(state.players.bot.active?.card.name).toBe(STARMIE);
    expect(state.players.player.active?.damageCounters).toBe(12);
    const armed = game(
      [mon(STARMIE, [WATER]), mon('Munkidori')],
      ["Larry's Skill", 'Yveltal'],
      [mon('Mega Lucario ex')],
    );
    expect(played(play(armed).moves, "Larry's Skill")).toBe(false);
  });

  it('readies the Benched Staryu before Lillie’s, Night Stretcher for the Energy (readyBeforeDraw)', () => {
    const start = game(
      [mon('Snorunt', [WATER]), mon('Staryu')],
      [LILLIES, 'Darkness Energy', 'Night Stretcher'],
      [mon('Applin'), mon('Applin')],
    );
    // (A Pokemon in the discard pile too, so Night Stretcher asks.)
    start.players.bot.discard = [named('Munkidori')];
    const before = setSwitches(['readyBeforeDraw']);
    try {
      const moves = play(start).moves;
      const lillies = moves.findIndex((move) => 'cardId' in move && move.cardId === named(LILLIES));
      expect(moves.slice(0, lillies).map((move) => move.type)).toEqual([
        'Retreat',
        'UseTrainer',
        'ResolveChoice',
        'AttachEnergy',
      ]);
      expect(moves[lillies - 1]).toMatchObject({ cardId: named(WATER), target: 'active' });
      // Nothing to gain with no Mega Starmie ex left to find.
      const none = structuredClone(start);
      none.players.bot.deck = none.players.bot.deck.filter((id) => CARD_DB[id].name !== STARMIE);
      expect(play(none).moves.some((move) => move.type === 'Retreat')).toBe(false);
    } finally {
      setSwitches(before);
    }
  });

  it('attaches Ignition Energy only for the attack it pays', () => {
    const IGNITION = 'Ignition Energy';
    const attached = (start: GameState) =>
      play(start)
        .moves.filter((move) => move.type === 'AttachEnergy')
        .map((move) => CARD_DB[move.cardId].name);
    const theirs = [mon('Mega Lucario ex')];
    // Nebula Beam, with no other Energy.
    expect(attached(game([mon(STARMIE), mon('Staryu')], [IGNITION], theirs))).toEqual([IGNITION]);
    // Not on a Basic about to have its hand shuffled away.
    const basic = game([mon('Munkidori')], [LILLIES, IGNITION], theirs);
    basic.players.bot.deck = basic.players.bot.deck.filter((id) => id === named('Yveltal'));
    basic.players.bot.deck.push(...Array(20).fill(named("Boss's Orders")));
    const first = play(basic).moves;
    expect(first.findIndex((move) => 'cardId' in move && move.cardId === named(LILLIES))).toBe(0);
    // Jetting Blow takes 2 Prizes and the Water pays it; with a Water in hand too, that one goes on instead.
    const two = [mon('Applin'), mon('Applin')];
    expect(attached(game([mon(STARMIE, [WATER]), mon('Staryu')], [IGNITION], two))).toEqual([]);
    expect(attached(game([mon(STARMIE), mon('Staryu')], [IGNITION, WATER], two))).toEqual([WATER]);
  });

  it('fetches Crispin with Meowth ex so that a Mega attacks, not at their last 2 Prizes', () => {
    const start = game([mon(STARMIE), mon('Staryu')], ['Meowth ex'], [mon('Mega Lucario ex')]);
    const { moves } = play(start);
    expect(played(moves, 'Crispin') || played(moves, 'Hilda')).toBe(true);
    expect(moves[moves.length - 1].type).toBe('Attack');
    const late = structuredClone(start);
    late.players.player.prizes = late.players.player.prizes.slice(0, 2);
    expect(played(play(late).moves, 'Meowth ex')).toBe(false);
  });

  it('puts the Energy on a bare Mega, Legacy Energy on the one that attacks', () => {
    const target = (energy: string) => {
      const mine = [mon(MEGA_FROSLASS, [WATER]), mon(STARMIE)];
      const { moves } = play(game(mine, [energy], [mon('Mega Lucario ex')]));
      return moves.find((move) => move.type === 'AttachEnergy')?.target;
    };
    expect(target(WATER)).not.toBe('active');
    expect(target('Legacy Energy')).toBe('active');
  });

  it('evolves an Active that falls next turn before Lillie’s, not one that is safe', () => {
    const first = (theirs: PokemonInPlay) =>
      chooseAction(game([mon('Snorunt'), mon('Staryu')], [MEGA_FROSLASS, LILLIES], [theirs]), 'bot');
    expect(first(mon('Mega Lucario ex', ['Fighting Energy', 'Fighting Energy']))).toMatchObject({
      type: 'Evolve',
      target: 'active',
    });
    expect(first(mon('Riolu')).type).not.toBe('Evolve');
  });

  it("answers Crispin's search after its Knock Out line has searched the deck already", () => {
    // (Turn 6 of this game took a Crispin and a Lucian for Energy: `playTraced` throws on a rejected move.)
    expect(playTraced(DECK, 'Alakazam Dudunsparce', 31, 60000).rec.turns).toBeGreaterThan(6);
  });
});
