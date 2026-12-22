import { applyAction, createInitialState, type Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { actingPlayer, chooseAction } from '../bot';
import { setSwitches } from '../exp';
import { determinize } from '../rollout';
import { actionText, gameDecks, optionsFor, seating } from './gameReplay';

/**
 * What the switches of a run are worth, from a few games: at each of the subject's moves that the bot with the switches
 * off would have played differently, both moves are played on to the end of the game by that bot, on the same guesses at
 * the hidden cards. A game's gain is the sum over its changed plays of (win rate after the new move - after the old one).
 *
 * The mean of that sum over games is the win rate the switches add against the plain bot (the performance difference
 * lemma: the new player's games, each of its moves priced by the old player's play), so a few dozen games show which plays
 * gained and which lost. The total is rougher than 300 paired games (60 games: ±2 to ±4 points for replyLookahead).
 * It holds when only the subject had the switches (PAR_SIDE=subject). Run by scripts/audit.mjs.
 */

export interface Change {
  game: number;
  move: number;
  turn: number;
  was: string;
  now: string;
  /** Mean win rate after the new move minus after the old one, and its standard error. */
  gain: number;
  se: number;
}

const STEP_CAP = 4000;

/** 1 for a game `me` wins with this move and the plain bot on both sides from there, 0 for a loss, 0.5 for neither. */
function playOut(state: GameState, me: PlayerId, first: Action, seed: number): number {
  let s = determinize(state, me, seed);
  let action: Action | null = first;
  for (let i = 0; i < STEP_CAP && s.phase !== 'game-over'; i += 1) {
    const next = applyAction(s, action ?? chooseAction(s, actingPlayer(s)));
    action = null;
    if (next === s) break;
    s = next;
  }
  return s.phase === 'game-over' && s.winner ? Number(s.winner === me) : 0.5;
}

/** What `now` gains over `was`: both played out on the same `playouts` guesses, with its standard error. */
export function priceChange(
  state: GameState,
  me: PlayerId,
  was: Action,
  now: Action,
  playouts: number,
): { gain: number; se: number } {
  const diffs = Array.from({ length: playouts }, (_, i) => {
    const seed = ((state.rngState ^ 0x51ed270b) + i * 104729) >>> 0;
    return playOut(state, me, now, seed) - playOut(state, me, was, seed);
  });
  const gain = diffs.reduce((a, b) => a + b, 0) / playouts;
  const spread = diffs.reduce((sum, d) => sum + (d - gain) ** 2, 0);
  return { gain, se: Math.sqrt(spread / Math.max(1, playouts - 1) / playouts) };
}

/** The subject's changed plays in one recorded game, each priced on `playouts` guesses. */
export function auditGame(
  head: { deck: string; opp: string; seed: number },
  index: number,
  moves: Action[],
  playouts: number,
): Change[] {
  const before = setSwitches([]);
  try {
    const { seat } = seating(index);
    const changes: Change[] = [];
    let state = createInitialState(
      head.seed + index,
      optionsFor(gameDecks(head.deck, head.opp, index)),
    );
    moves.forEach((action, move) => {
      if (action.player === seat && state.phase !== 'setup' && actingPlayer(state) === seat) {
        const plain = chooseAction(state, seat);
        if (JSON.stringify(plain) !== JSON.stringify(action))
          changes.push({
            game: index,
            move,
            turn: state.turnNumber,
            was: actionText(state, plain),
            now: actionText(state, action),
            ...priceChange(state, seat, plain, action, playouts),
          });
      }
      const next = applyAction(state, action);
      if (next === state) throw new Error(`move ${move} is rejected: the engine has changed`);
      state = next;
    });
    return changes;
  } finally {
    setSwitches(before);
  }
}
