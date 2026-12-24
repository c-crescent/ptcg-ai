/**
 * The player's match clock, as in Pokémon TCG Live: it runs only while they have a decision to make, and reaching zero
 * loses the match. It stands still during the bot's play and the board's animations, and while the board isn't on screen.
 * The bot has none: it takes a few seconds at most.
 */
import { create } from 'zustand';
import { actingPlayer } from '../ai/bot';
import { useGameStore, type MatchRef } from '../store/gameStore';
import { isAnimationBusy } from '../ui/animationQueue';

const KEY = 'ptcg.matchClock.v1';
const TICK_MS = 250;
/** A tick counts for no more than this: after the computer slept, the time asleep isn't the player's. */
const MAX_TICK_MS = 1_000;

/** The time left in the game on the board, in ms; null when it has no clock. */
export const useMatchClock = create<{ left: number | null }>(() => ({ left: null }));

const gameKey = (match: MatchRef): string => [match.tournament, match.round, match.index, match.game].join('/');

function readKept(match: MatchRef): number | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { game: string; left: number } | null;
    return kept?.game === gameKey(match) && typeof kept.left === 'number' ? kept.left : null;
  } catch {
    return null;
  }
}

function keep(match: MatchRef, left: number): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ game: gameKey(match), left }));
  } catch {
    // storage blocked: a reload gives the time back
  }
}

/** Forgets the time used in a game that is about to be played from its start. */
export function resetClock(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked: nothing is kept there
  }
}

/** Whether the player's time is running now. */
export function clockRuns(): boolean {
  const { state, view, replaySession } = useGameStore.getState();
  if (view !== 'board' || replaySession || state.phase === 'game-over' || isAnimationBusy()) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  // (The bot answers its part of the setup at once.)
  return state.phase === 'setup' || actingPlayer(state) === 'player';
}

let timer: ReturnType<typeof setInterval> | null = null;
let last = 0;

function tick(): void {
  const now = Date.now();
  const passed = Math.min(Math.max(now - last, 0), MAX_TICK_MS);
  last = now;
  const match = useGameStore.getState().battleDecks?.match;
  const { left } = useMatchClock.getState();
  if (!match || left === null || !clockRuns()) return;
  const next = Math.max(0, left - passed);
  useMatchClock.setState({ left: next });
  keep(match, next);
  if (next === 0) useGameStore.getState().dispatch({ type: 'Concede', player: 'player', reason: 'time' });
}

// A game with a clock came to the board (started, or resumed with the time it was left with), or left it.
useGameStore.subscribe(({ battleDecks }, previous) => {
  if (battleDecks === previous.battleDecks) return;
  if (timer !== null) clearInterval(timer);
  timer = null;
  const match = battleDecks?.match;
  if (match?.clock === undefined) {
    if (useMatchClock.getState().left !== null) useMatchClock.setState({ left: null });
    return;
  }
  useMatchClock.setState({ left: readKept(match) ?? match.clock });
  last = Date.now();
  timer = setInterval(tick, TICK_MS);
});
