import { afterEach, beforeEach, describe as group, expect, it as test, vi } from 'vitest';
import { describe, it } from '../testGroup';
import { OPPONENT_DECKS } from '../opponents';
import { hasCustomPlan } from '../ai/strategy/decks';
import { currentReplay, useGameStore } from '../store/gameStore';
import {
  MATCH_CLOCK, SWISS_EVENTS, bestOfIn, champion, createSwiss, currentRound, displayName, drop, isSwissRound, owedGame, playerMatch,
  recordGame, recordOwed, recordResult, roundName, standing, swissStandings, type BestOf, type Match, type Tournament,
} from './bracket';
import { useMatchClock } from './clock';
import { GAMER_TAGS } from './tags';
import { pairRound, seedCut, standings } from './swiss';
import { useTournamentStore } from './tournamentStore';

const pool = OPPONENT_DECKS.filter((d) => hasCustomPlan(d.name)).map((d) => ({ name: d.name, cards: d.cards }));
const [mine] = pool;
const swiss = (players: number, seed: number, bestOf: BestOf = 3) => createSwiss(mine, pool, seed, { players, bestOf, clock: true });
const me = (t: Tournament) => t.entrants.find((e) => e.isPlayer)!.id;

/** Plays the event to its end: the lower id wins, except that the player wins or loses as told. */
function playOut(t: Tournament, playerWins: (round: number) => boolean): Tournament {
  for (let guard = 0; guard < 500 && currentRound(t) !== null; guard += 1) {
    const owed = owedGame(t);
    const next = playerMatch(t);
    if (owed) t = recordOwed(t, owed, Math.min(owed.a.id, owed.b.id));
    else if (next) {
      const other = next.match.a === me(t) ? next.match.b : next.match.a;
      t = recordGame(t, next.round, next.index, playerWins(next.round) ? me(t) : other);
    }
  }
  return t;
}

describe('a Swiss event', () => {
  it('runs to its end at every size: no rematch, same records meet, the best go into the cut', () => {
    for (const { players, rounds, cut } of SWISS_EVENTS) {
      for (let seed = 1; seed <= 15; seed += 1) {
        const t = playOut(swiss(players, seed), (round) => (round + seed) % 3 !== 0);
        const swissPart = t.rounds.slice(0, rounds);
        const pairs = swissPart.flat().map((m) => [m.a, m.b].sort((a, b) => a - b).join('-'));
        expect(new Set(pairs).size).toBe((players / 2) * rounds);
        swissPart.forEach((round, i) => {
          expect(new Set(round.flatMap((m) => [m.a, m.b])).size).toBe(players);
          const points = new Map(standings(t.entrants.map((e) => e.id), t.rounds.slice(0, i)).map((r) => [r.id, r.points]));
          // Records with an odd number of players pair one down, and a small one can have only rematches left.
          const apart = round.map((m) => Math.abs(points.get(m.a)! - points.get(m.b)!));
          expect(apart.filter((points) => points > 0).length).toBeLessThanOrEqual(players / 4 + 1);
          expect(Math.max(...apart)).toBeLessThanOrEqual(6);
        });
        const ranked = swissStandings(t).map((row) => row.id);
        if (cut > 0) {
          expect(t.rounds[rounds].flatMap((m) => [m.a, m.b]).sort()).toEqual(ranked.slice(0, cut).sort());
          expect(t.rounds[rounds][0]).toMatchObject({ a: ranked[0], b: ranked[cut - 1] });
        } else expect(champion(t)!.id).toBe(ranked[0]);
        expect(champion(t)).not.toBeNull();
        expect(standing(t)).toBe(champion(t)!.isPlayer ? 'champion' : 'eliminated');
      }
    }
  });

  it('has the bots bring every deck once before one comes twice, and numbers the ones that do', () => {
    const t = swiss(32, 3);
    // (The player's own deck too: some bot also brings it.)
    const counts = pool.map((deck) => t.entrants.filter((e) => !e.isPlayer && e.name === deck.name).length);
    for (const players of [8, 16]) {
      expect(new Set(swiss(players, 3).entrants.map((e) => e.name)).size).toBe(players);
    }
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...counts)).toBe(2);
    expect(displayName(t, me(t))).toBe(mine.name);
    // The names are gamer tags; an event from before there were tags numbers its repeated decks.
    expect(new Set(GAMER_TAGS).size).toBe(60);
    const tagless = { ...t, entrants: t.entrants.map((e) => ({ ...e, tag: undefined })) };
    for (const [event, names] of [[t, GAMER_TAGS], [tagless, pool.flatMap((d) => [d.name, `${d.name} 1`, `${d.name} 2`])]] as const) {
      const shown = event.entrants.filter((e) => !e.isPlayer).map((e) => displayName(event, e.id));
      expect(new Set(shown).size).toBe(31);
      expect(shown.every((name) => names.includes(name))).toBe(true);
    }
    expect(swiss(32, 3)).toEqual(t);
  });

  it('names its rounds, and plays the cut best of 3 after single-game rounds', () => {
    const names = (players: number) => swiss(players, 1).rounds.map((_, i) => roundName(swiss(players, 1), i));
    expect(names(32).slice(4)).toEqual(['Swiss round 5', 'Quarterfinal', 'Semifinal', 'Final']);
    expect(names(16).slice(4)).toEqual(['Swiss round 5', 'Semifinal', 'Final']);
    const t = swiss(32, 1, 1);
    expect([bestOfIn(t, 0), bestOfIn(t, 5)]).toEqual([1, 3]);
  });

  it('has the others play without waiting for the player, who can drop out', () => {
    let t = swiss(32, 5);
    for (let owed = owedGame(t); owed; owed = owedGame(t)) t = recordOwed(t, owed, owed.b.id);
    expect(t.rounds[0].filter((m) => m.winner === null)).toHaveLength(1);
    // An answer that comes twice counts once.
    const again = { ...swiss(32, 5), rounds: t.rounds };
    expect(recordOwed(again, owedGame(swiss(32, 5))!, 0)).toBe(again);
    const wonFirst = playOut(recordResult(t, 0, playerMatch(t)!.index, me(t)), () => true);
    expect(standing(wonFirst)).not.toBe('playing');
    t = drop(t);
    expect(standing(t)).toBe('eliminated');
    expect(playerMatch(t)).toBeNull();
    t = playOut(t, () => true);
    expect(champion(t)!.isPlayer).toBe(false);
    expect(swissStandings(t).find((row) => row.id === me(t))).toMatchObject({ wins: 0, losses: 5 });
  });
});

describe('Swiss standings and pairings', () => {
  const match = (a: number, b: number, winner: number | null): Match => ({ a, b, winner });

  it('splits level points by the opponents, counting each for at least 25%', () => {
    // After two rounds 0 is 2–0; 1 and 2 are 1–1; 3 is 0–2.
    const rows = standings([0, 1, 2, 3], [
      [match(0, 1, 0), match(2, 3, 2)],
      [match(0, 2, 0), match(1, 3, 1)],
    ]);
    expect(rows.map((row) => [row.id, row.points])).toEqual([[0, 6], [1, 3], [2, 3], [3, 0]]);
    expect(rows[0].opponents).toBeCloseTo(0.5);
    expect(rows[1].opponents).toBeCloseTo((1 + 0.25) / 2); // 3 has won nothing: 25%
    expect(rows[1].opponentsOpponents).toBeCloseTo((0.5 + 0.5) / 2);
  });

  it('settles a tie of two by the match between them', () => {
    // 0 and 1 each win once and lose once, against the same opposition: 1 beat 0.
    const rounds = [[match(0, 1, 1), match(2, 3, 2)], [match(0, 3, 0), match(1, 2, 2)]];
    const rows = standings([0, 1, 2, 3], rounds);
    const [zero, one] = [rows.findIndex((r) => r.id === 0), rows.findIndex((r) => r.id === 1)];
    if (rows[zero].opponents === rows[one].opponents) expect(one).toBeLessThan(zero);
    // One round only: the winner of the pair is always ahead.
    expect(standings([0, 1], [[match(0, 1, 1)]]).map((r) => r.id)).toEqual([1, 0]);
  });

  it('pairs down rather than repeat a match, and seeds the cut 1 to 8', () => {
    const played = [[match(0, 1, 0), match(2, 3, 2)], [match(0, 2, 0), match(1, 3, 1)]];
    const pairs = pairRound(standings([0, 1, 2, 3], played), played, 9);
    expect(pairs.map((pair) => [...pair].sort())).toEqual(expect.arrayContaining([[0, 3], [1, 2]]));
    expect(seedCut([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([[1, 8], [4, 5], [2, 7], [3, 6]]);
    expect(seedCut([1, 2, 3, 4])).toEqual([[1, 4], [2, 3]]);
  });
});

group('the match clock', () => {
  const game = () => useGameStore.getState();
  const cup = () => useTournamentStore.getState();
  const before = { game: game(), cup: cup() };
  let stored: Map<string, string>;
  beforeEach(() => {
    stored = new Map();
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
    game().setAnimations(false);
    // The others' first game is under way and never answered: these tests are about the player's own match.
    const t = swiss(8, 4);
    t.rounds[0] = t.rounds[0].map((m) => (m.a === me(t) || m.b === me(t) ? m : { ...m, winner: m.a }));
    useTournamentStore.setState({ tournament: t, finished: null, simulating: false });
    cup().playNext();
  });
  afterEach(() => {
    cup().abandon();
    useGameStore.setState(before.game, true);
    useTournamentStore.setState(before.cup, true);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const left = () => useMatchClock.getState().left!;

  test('runs while the player decides, stops off the board, and is kept with an unfinished game', () => {
    expect(left()).toBe(MATCH_CLOCK[3]);
    vi.advanceTimersByTime(60_000);
    expect(left()).toBe(MATCH_CLOCK[3] - 60_000);
    game().setView('tournament');
    vi.advanceTimersByTime(60_000);
    expect(left()).toBe(MATCH_CLOCK[3] - 60_000);
    // Watching a replay takes the game off the board; resuming brings its time back.
    useGameStore.setState({ battleDecks: null });
    expect(useMatchClock.getState().left).toBeNull();
    cup().resumeGame();
    expect(left()).toBe(MATCH_CLOCK[3] - 60_000);
  });

  test('carries over to the next game after a concession, and a given-up game is a loss', () => {
    vi.advanceTimersByTime(120_000);
    cup().forfeitGame();
    expect(game().view).toBe('tournament');
    const next = playerMatch(cup().tournament!)!;
    expect(next.match.clock).toBe(MATCH_CLOCK[3] - 120_000);
    expect(Math.max(...next.match.wins!)).toBe(1);
    expect(game().unfinished.match).toBeNull();
    cup().playNext();
    expect(left()).toBe(MATCH_CLOCK[3] - 120_000);
    expect(isSwissRound(cup().tournament!, next.round)).toBe(true);
  });

  test('loses the whole match at zero', () => {
    vi.advanceTimersByTime(MATCH_CLOCK[3]);
    expect(game().state).toMatchObject({ phase: 'game-over', winner: 'bot' });
    expect(currentReplay().actions[currentReplay().actions.length - 1]).toEqual({ type: 'Concede', player: 'player', reason: 'time' });
    const t = cup().tournament!;
    const own = t.rounds[0].find((m) => m.a === me(t) || m.b === me(t))!;
    expect(own.winner).not.toBeNull();
    expect(own.winner).not.toBe(me(t));
    expect(cup().finished).toMatchObject({ round: 0, won: false });
  });
});
