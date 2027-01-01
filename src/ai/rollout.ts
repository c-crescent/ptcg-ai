import { cloneState } from '../engine/clone';
import { other } from '../engine/helpers';
import { shuffle } from '../engine/rng';
import type { GameState, PlayerId } from '../engine/types';

/** A state consistent with what `me` can see: the cards they can't see are dealt again. */
export function determinize(state: GameState, me: PlayerId, seed: number): GameState {
  const s = cloneState(state);
  s.rngState = seed;
  const opp = s.players[other(me)];
  const mine = s.players[me];
  const redeal = (pool: string[], parts: string[][]) => {
    const cards = shuffle(pool, s);
    let at = 0;
    for (const part of parts) {
      part.splice(0, part.length, ...cards.slice(at, at + part.length));
      at += part.length;
    }
  };
  redeal([...opp.hand, ...opp.deck, ...opp.prizes], [opp.hand, opp.deck, opp.prizes]);
  redeal([...mine.deck, ...mine.prizes], [mine.deck, mine.prizes]);
  return s;
}

let depth = 0;

/** Plays `fn` as a rollout: the bot leaves out its own look-aheads inside its moves (see `inRollout`). */
export function asRollout<T>(fn: () => T): T {
  depth += 1;
  try {
    return fn();
  } finally {
    depth -= 1;
  }
}

/**
 * Whether the move being decided is part of a rollout: thousands are played a game, so the bot skips the checks that
 * play its own moves out to refine a choice (a search saved for next turn, what a Trade discard costs the lines it may
 * open, the tutors' finds tried two deep). They took a third to a half of a rollout's time, for hands that are guesses.
 */
export const inRollout = (): boolean => depth > 0;

let live = false;
let stopAt = Infinity;

/**
 * Runs `fn` as the bot of a live game: it uses the reply look-ahead (lookahead.ts) whatever the `replyLookahead` switch
 * says, or the deck's pilot instead (pilot/lead.ts), for `ms` at most; when they are over the usual play stands. Self-play
 * leaves the look-ahead to the switch (it makes a batch about 6 times slower), and has no limit, so a run plays the same
 * on every machine.
 */
export function asLiveGame<T>(ms: number, fn: () => T): T {
  const before = { live, stopAt };
  live = true;
  stopAt = performance.now() + ms;
  try {
    return fn();
  } finally {
    ({ live, stopAt } = before);
  }
}

/** Whether the move being decided is for a live game (see `asLiveGame`). */
export const inLiveGame = (): boolean => live;

/** Whether the look-ahead has used up its time (see `asLiveGame`). */
export const outOfTime = (): boolean => stopAt !== Infinity && performance.now() >= stopAt;
