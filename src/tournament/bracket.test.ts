import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { OPPONENT_DECKS } from '../opponents';
import { hasCustomPlan } from '../ai/strategy/decks';
import {
  champion, createTournament, currentRound, firstChooser, playerMatch, recordGame, recordResult, simulateGameRound, simulateRound, standing,
} from './bracket';

const pool = OPPONENT_DECKS.filter((d) => hasCustomPlan(d.name)).map((d) => ({ name: d.name, cards: d.cards }));

describe('tournament bracket', () => {
  it('seats 8 distinct decks with the player in, deterministically', () => {
    const t = createTournament(pool[0], pool, 42);
    expect(t.entrants.length).toBe(8);
    expect(new Set(t.entrants.map((e) => e.name)).size).toBe(8);
    expect(t.entrants.filter((e) => e.isPlayer).length).toBe(1);
    expect(t.entrants.filter((e) => !e.isPlayer).every((e) => hasCustomPlan(e.name))).toBe(true);
    expect(createTournament(pool[0], pool, 42)).toEqual(t);
    // A deck outside the pool is fine for the player.
    expect(createTournament({ name: 'Mine', cards: pool[0].cards }, pool, 1).entrants.length).toBe(8);
  });

  it('advances winners through three rounds', () => {
    let t = createTournament(pool[0], pool, 7);
    t = simulateRound(t);
    const mine = playerMatch(t)!;
    expect(mine.round).toBe(0);
    expect(t.rounds[0].filter((m) => m.winner !== null).length).toBe(3);
    t = recordResult(t, 0, mine.index, t.entrants.find((e) => e.isPlayer)!.id);
    expect(currentRound(t)).toBe(1);
    expect(t.rounds[1].length).toBe(2);
    for (let i = 0; i < 6 && champion(t) === null; i += 1) {
      const pm = playerMatch(t);
      t = simulateRound(t);
      if (pm) t = recordResult(t, pm.round, pm.index, t.entrants.find((e) => e.isPlayer)!.id);
    }
    expect(champion(t)?.isPlayer).toBe(true);
    expect(standing(t)).toBe('champion');
  });

  it('decides a best-of-3 match after two wins', () => {
    let t = createTournament(pool[0], pool, 9, 3);
    const m = t.rounds[0][0];
    expect(firstChooser(t.rounds[0][0], m.a)).toBeUndefined();
    t = recordGame(t, 0, 0, m.a);
    expect(t.rounds[0][0].winner).toBe(null);
    // The loser of the last game chooses who goes first in the next.
    expect(firstChooser(t.rounds[0][0], m.b)).toBe('player');
    expect(firstChooser(t.rounds[0][0], m.a)).toBe('bot');
    t = recordGame(t, 0, 0, m.b);
    expect(t.rounds[0][0].wins).toEqual([1, 1]);
    t = recordGame(t, 0, 0, m.b);
    expect(t.rounds[0][0].winner).toBe(m.b);
    expect(t.rounds[0][0].wins).toEqual([1, 2]);
  });

  it('moves the other best-of-3 series along one game at a time', () => {
    let t = createTournament(pool[0], pool, 11, 3);
    const mine = playerMatch(t)!.index;
    t = simulateGameRound(t);
    const others = t.rounds[0].filter((_, i) => i !== mine);
    expect(others.every((m) => (m.wins![0] + m.wins![1]) === 1)).toBe(true);
    expect(t.rounds[0][mine].wins).toBeUndefined();
    t = simulateRound(t);
    expect(t.rounds[0].filter((_m, i) => i !== mine).every((m) => m.winner !== null)).toBe(true);
    expect(t.rounds[0][mine].winner).toBe(null);
  });
});
