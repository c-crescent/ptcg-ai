import { applyAction, type Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import type { Net } from './net';
import { expand } from './expand';
import { deal, reveals, sight, think, turnOver, type Mind } from './search';

/** How lines of play are judged: by playing on from each of them. */
export interface Court {
  /** Finds the lines (its net was taught which ends of a turn are good). */
  mind: Mind;
  /** The chance to win a position is worth at the start of my turn or after it (its net was taught by results). */
  worth: Net;
  /** Plays both sides on from a line, and gives the line the others have to beat. */
  policy: (state: GameState, who: PlayerId) => Action;
  /**
   * The moves of the usual line, where they are not the policy's: the plan as it really plays. (The policy is its quick
   * version, which doesn't look for a Knock Out through two searches: lines beat that one that lose to the real play.)
   */
  usual?: (state: GameState, me: PlayerId) => Action;
  /** Lines judged besides the usual one. */
  lines: number;
  /** Guesses at the hidden cards a line is played on from, at most. */
  deals: number;
  /** Turns played on after this one. */
  turns: number;
  /** A line replaces the usual one when it is worth this much more, */
  margin: number;
  /** and this many standard errors of the difference. */
  sure: number;
  /** Time for one decision (ms), half of it for finding lines; without it, no limit. */
  limit?: number;
}

/** The moves of a line up to the first card nobody knew, as far as the rules take them. */
function known(state: GameState, me: PlayerId, line: Iterable<Action>, actor: Mind['actor']) {
  const moves: Action[] = [];
  let at = state;
  for (const move of line) {
    const next = applyAction(at, move);
    if (next === at) break;
    moves.push(move);
    const shown = reveals(at, next);
    at = next;
    if (shown || next.phase !== state.phase || next.turn !== state.turn || actor(next) !== me)
      break;
  }
  return { moves, end: at };
}

export interface Verdict {
  moves: Action[];
  /** The line it was compared with: the usual one. */
  instead: Action[];
  /** The line is the usual one. */
  usual: boolean;
  /** What it is worth more than the usual one, and the standard error of that. */
  gain: number;
  error: number;
  /** Lines judged, and positions played on. */
  judged: number;
  played: number;
}

export function judge(state: GameState, me: PlayerId, court: Court): Verdict {
  const { mind, policy, worth } = court;
  const started = performance.now();
  const usual = known(
    state,
    me,
    (function* () {
      let at = state;
      for (let i = 0; i < 100; i += 1) {
        const move = (court.usual ?? policy)(at, me);
        yield move;
        at = applyAction(at, move);
      }
    })(),
    mind.actor,
  );
  const lines: Action[][] = [usual.moves];
  const verdict = (pick: number, gain = 0, error = 0, played = 0): Verdict => ({
    moves: lines[pick],
    instead: usual.moves,
    usual: pick === 0,
    gain,
    error,
    judged: lines.length,
    played,
  });
  const last = (moves: Action[]) => JSON.stringify(moves[moves.length - 1]);
  const seen = new Set([sight(usual.end, me)]);
  const offer = (moves: Action[]) => {
    const line = known(state, me, moves, mind.actor);
    // (Two orders of the same moves are one line.)
    const key = sight(line.end, me);
    if (
      !line.moves.length ||
      seen.has(key) ||
      (lines.length === 1 &&
        line.moves.length === 1 &&
        usual.moves.length === 1 &&
        last(line.moves) === last(usual.moves))
    )
      return;
    seen.add(key);
    lines.push(line.moves);
  };
  if (state.phase === 'promotion') for (const { action } of expand(state, me)) offer([action]);
  else {
    const thought = think(state, me, mind, started + (court.limit ?? Infinity) / 2);
    if (!thought) return verdict(0);
    for (const root of [...thought.roots].sort((a, b) => b.value - a.value))
      if (lines.length <= court.lines) offer(root.line);
  }
  if (lines.length < 2) return verdict(0);

  /** A line's worth on one guess at the hidden cards. */
  const playOn = (start: GameState, moves: Action[]): number => {
    let at = start;
    for (const move of moves) {
      const next = applyAction(at, move);
      if (next === at) break;
      at = next;
    }
    const until =
      state.turnNumber + court.turns + (state.turn === me || state.phase !== 'promotion' ? 0 : 1);
    for (let i = 0; i < 1500 && at.phase !== 'game-over'; i += 1) {
      const who = mind.actor(at);
      if (at.turnNumber > until && at.phase === 'main' && !at.pendingChoice && !at.pendingSearch)
        break;
      const next = applyAction(at, policy(at, who));
      if (next === at) break;
      at = next;
    }
    if (at.phase === 'game-over') return at.winner === me ? 1 : at.winner ? 0 : 0.5;
    return worth.value(
      mind.reader.read(at, me, at.turn !== me || turnOver(at, me, mind.actor(at))),
    );
  };
  const gains = lines.map(() => [] as number[]);
  let alive = lines.map((_, i) => i).slice(1);
  let played = 0;
  const stats = (i: number) => {
    const g = gains[i];
    const mean = g.reduce((a, b) => a + b, 0) / g.length;
    const spread = g.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, g.length - 1);
    return { mean, error: Math.sqrt((spread + 0.0004) / g.length) };
  };
  for (let world = 0; world < court.deals && alive.length; world += 1) {
    if (court.limit && performance.now() - started > court.limit) break;
    const start = deal(
      state,
      me,
      (Math.imul(state.rngState ^ 0x2545f491, 2654435761) + world * 104729) >>> 0,
    );
    const base = playOn(start, lines[0]);
    played += 1 + alive.length;
    for (const i of alive) gains[i].push(playOn(start, lines[i]) - base);
    // (Lines that have fallen behind are dropped, so that the time goes to the close ones.)
    if (world >= 1) {
      const best = Math.max(0, ...alive.map((i) => stats(i).mean));
      alive = alive.filter((i) => {
        const { mean, error } = stats(i);
        return mean + error > best && mean > (world >= 3 ? court.margin : 0);
      });
    }
  }
  let pick = 0;
  let gain = 0;
  let error = 0;
  for (const i of alive) {
    const one = stats(i);
    if (
      gains[i].length >= 4 &&
      one.mean > gain &&
      one.mean > court.margin &&
      one.mean > court.sure * one.error
    ) {
      pick = i;
      gain = one.mean;
      error = one.error;
    }
  }
  return verdict(pick, gain, error, played);
}
