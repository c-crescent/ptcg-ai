import { applyAction, createInitialState, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId } from '../../engine/types';
import { actingPlayer, greedyAction, payRetreat } from '../bot';
import { winChance } from '../evalModel';
import { determinize } from '../rollout';
import { usableAttacks } from '../situation';
import { actionText, describeMove, type MovePattern, type StartOptions } from './gameReplay';
import { turningPoints, winCurve } from './turningPoints';

/**
 * The blunder scan (offline only, never in play): at each of a player's main-phase decisions in a recorded game,
 * every legal move is played out by the greedy bot on both sides for a few turns, on guesses at the hidden cards,
 * and scored at the end: by the Prize difference (`score: 'prizes'`) or by the learned eval's win chance
 * (`'eval'`, evalModel.ts), which also sees what the Prizes don't (an attacker set up, a 2-Prize Pokemon exposed). The guesses are the same for every move (paired). A decision's
 * regret is the best move's mean minus the played move's: a large, consistent regret is a lead to read, not a verdict
 * (the bot plays the rest of each rollout, so a line it can't follow up scores low).
 * Run by scripts/oracle.mjs; its top turns show up in scripts/tune-digest.mjs.
 */

export interface OracleSettings {
  /** Guesses at the hidden cards for the moves that pass the screen. */
  seeds: number;
  /** Guesses for the first look at every move. */
  screenSeeds: number;
  /** How many moves besides the played one get the full `seeds` after the screen. */
  keep: number;
  /** Turns each rollout plays, this one included (3: through my next turn). */
  turns: number;
  /** What a rollout's end is worth: the Prize difference (default) or the eval's win chance (0..1). */
  score?: 'prizes' | 'eval';
  /**
   * Judge only the decisions of the game's `focus` turning points (the subject's turns after which the eval's win
   * chance fell most, turningPoints.ts), not every turn: about a third of the decisions or fewer. 0 or left out:
   * every turn.
   */
  focus?: number;
}

export const DEFAULT_SETTINGS: OracleSettings = { seeds: 12, screenSeeds: 3, keep: 3, turns: 3 };

const STEP_CAP = 400;
const WIN = 10;

const prizesTaken = (s: GameState, p: PlayerId) => 6 - s.players[p].prizes.length;
const opponentOf = (p: PlayerId): PlayerId => (p === 'player' ? 'bot' : 'player');

/**
 * The Prize difference for `me` (a won game counts WIN, a lost one -WIN), or with `eval` the win chance the eval
 * gives (a won game 1, a lost one 0).
 */
function score(s: GameState, me: PlayerId, by: 'prizes' | 'eval'): number {
  if (by === 'eval')
    return s.phase === 'game-over' ? (s.winner === me ? 1 : s.winner ? 0 : 0.5) : winChance(s, me);
  if (s.phase === 'game-over') return s.winner === me ? WIN : s.winner ? -WIN : 0;
  return prizesTaken(s, me) - prizesTaken(s, opponentOf(me));
}

/** `first`, then the greedy bot for both sides until `turns` turns have started after this one, on guess `seed`. */
export function rolloutValue(
  state: GameState,
  me: PlayerId,
  first: Action,
  seed: number,
  turns: number,
  by: 'prizes' | 'eval' = 'prizes',
): number {
  let s = determinize(state, me, seed);
  const stop = s.turnNumber + turns;
  let action: Action | null = first;
  for (let i = 0; i < STEP_CAP && s.phase !== 'game-over'; i += 1) {
    action ??= greedyAction(s, actingPlayer(s));
    const next = applyAction(s, action);
    action = null;
    if (next === s) break; // rejected: judge the position as it stands
    s = next;
    if (s.turnNumber >= stop && s.phase === 'main' && !s.pendingChoice && !s.pendingSearch) break;
  }
  return score(s, me, by);
}

/** True when `me` decides a main-phase move with nothing pending (the decisions the scan looks at). */
export function isTurnDecision(state: GameState, me: PlayerId): boolean {
  return (
    state.phase === 'main' &&
    state.turn === me &&
    actingPlayer(state) === me &&
    !state.pendingChoice &&
    !state.pendingSearch &&
    !state.pendingAttach &&
    !state.pendingConfirm
  );
}

const slots = (state: GameState, me: PlayerId): ('active' | number)[] => [
  ...(state.players[me].active ? (['active'] as const) : []),
  ...state.players[me].bench.map((_, i) => i),
];

/**
 * Every move `me` can make now that the engine accepts, one per distinct outcome as a player reads it (two copies
 * of a card are one move; the same card onto two Pokemon of the same name are two). Retreats pay as the bot would.
 */
export function legalMoves(state: GameState, me: PlayerId): Action[] {
  const side = state.players[me];
  const tries: Action[] = [];
  const seen = new Set<string>();
  for (const cardId of side.hand) {
    const name = CARD_DB[cardId]?.name ?? cardId;
    if (seen.has(name)) continue;
    seen.add(name);
    tries.push(
      { type: 'PlayBasicToBench', player: me, cardId },
      { type: 'UseTrainer', player: me, cardId },
      { type: 'UseAbilityFromHand', player: me, cardId },
    );
    for (const target of slots(state, me))
      tries.push(
        { type: 'AttachEnergy', player: me, cardId, target },
        { type: 'AttachTool', player: me, cardId, target },
        { type: 'Evolve', player: me, cardId, target },
      );
  }
  for (const target of slots(state, me)) {
    const mon = target === 'active' ? side.active! : side.bench[target];
    (mon.card.abilities ?? []).forEach((_, abilityIndex) =>
      tries.push({ type: 'UseAbility', player: me, target, abilityIndex }),
    );
  }
  tries.push({ type: 'UseStadium', player: me });
  for (const entry of usableAttacks(state, me, false))
    tries.push({
      type: 'Attack',
      player: me,
      attackIndex: entry.index,
      ...(entry.benchSource !== undefined ? { benchSource: entry.benchSource } : {}),
    });
  side.bench.forEach((_, benchIndex) => {
    const retreat = { type: 'Retreat' as const, player: me, benchIndex };
    tries.push(payRetreat(state, retreat));
  });
  tries.push({ type: 'EndTurn', player: me });
  const out: Action[] = [];
  const keys = new Set<string>();
  for (const action of tries) {
    const key = moveKey(state, action);
    if (keys.has(key)) continue;
    let next: GameState;
    try {
      next = applyAction(state, action);
    } catch {
      continue;
    }
    if (next === state) continue;
    keys.add(key);
    out.push(action);
  }
  return out;
}

/** Two moves with the same key do the same thing as a player reads it. */
export function moveKey(state: GameState, action: Action): string {
  const where =
    'target' in action
      ? `@${action.target}`
      : 'benchIndex' in action
        ? `@${action.benchIndex}`
        : '';
  return `${actionText(state, action)}${where}`;
}

/** The pattern a puzzle would use for this move (its type and card names). */
export function movePattern(state: GameState, action: Action): MovePattern {
  const { type, card, attack, to } = describeMove(state, action);
  return {
    type,
    ...(card ? { card } : {}),
    ...(attack ? { attack } : {}),
    ...(to ? { to } : {}),
  };
}

export interface ScoredMove {
  text: string;
  /** Mean score over the guesses it was played on. */
  mean: number;
  /** Guesses it was played on. */
  n: number;
}

/** One decision the oracle doubts: the move played and the one it prefers. */
export interface Doubt {
  game: number;
  move: number;
  turn: number;
  turnStart: number;
  player: PlayerId;
  played: ScoredMove;
  best: ScoredMove;
  bestPattern: MovePattern;
  playedPattern: MovePattern;
  regret: number;
  /** Guesses on which the preferred move scored higher than the played one, and lower. */
  better: number;
  worse: number;
  /** The other moves that got the full look, best first. */
  others: ScoredMove[];
  /** Moves looked at. */
  moves: number;
}

/**
 * The oracle's view of one decision: null when the played move is among the best (or the only move). The guesses
 * come from the state's own rng, so the scan is the same every time it runs on the same build.
 */
export function judgeDecision(
  state: GameState,
  me: PlayerId,
  played: Action,
  settings: OracleSettings = DEFAULT_SETTINGS,
): Omit<Doubt, 'game' | 'move' | 'turn' | 'turnStart' | 'player'> | null {
  const candidates = legalMoves(state, me);
  const playedKey = moveKey(state, played);
  const at = candidates.findIndex((a) => moveKey(state, a) === playedKey);
  if (at >= 0) candidates.splice(at, 1);
  candidates.unshift(played);
  if (candidates.length < 2) return null;
  const seeds = Array.from(
    { length: Math.max(settings.seeds, settings.screenSeeds) },
    (_, i) => ((state.rngState ^ 0x9e3779b9) + i * 7919) >>> 0,
  );
  const values = candidates.map(() => [] as number[]);
  const play = (k: number, upTo: number) => {
    for (let i = values[k].length; i < upTo; i += 1)
      values[k].push(
        rolloutValue(state, me, candidates[k], seeds[i], settings.turns, settings.score),
      );
  };
  const mean = (k: number) => values[k].reduce((a, b) => a + b, 0) / values[k].length;
  candidates.forEach((_, k) => play(k, settings.screenSeeds));
  const screened = candidates
    .map((_, k) => k)
    .slice(1)
    .sort((a, b) => mean(b) - mean(a))
    .slice(0, settings.keep);
  // Nothing beats the played move on the screen: no full look needed.
  if (screened.length === 0 || mean(screened[0]) <= mean(0) + 1e-9) return null;
  for (const k of [0, ...screened]) play(k, settings.seeds);
  const ranked = [...screened].sort((a, b) => mean(b) - mean(a));
  const best = ranked[0];
  const regret = mean(best) - mean(0);
  if (regret <= 1e-9) return null;
  let better = 0;
  let worse = 0;
  values[0].forEach((v, i) => {
    if (values[best][i] > v) better += 1;
    else if (values[best][i] < v) worse += 1;
  });
  const scored = (k: number): ScoredMove => ({
    text: actionText(state, candidates[k]),
    mean: +mean(k).toFixed(2),
    n: values[k].length,
  });
  return {
    played: scored(0),
    best: scored(best),
    playedPattern: movePattern(state, played),
    bestPattern: movePattern(state, candidates[best]),
    regret: +regret.toFixed(2),
    better,
    worse,
    others: ranked.slice(1).map(scored),
    moves: candidates.length,
  };
}

/**
 * Is a doubt worth listing: `minRegret` or more (a Prize with the Prize score, 0.1 win chance with the eval),
 * better on most guesses where the two differ.
 */
export const worthReading = (d: Doubt, minRegret = 1): boolean =>
  d.regret >= minRegret && d.better >= 2 * d.worse && d.better >= 3;

/**
 * The first moves of the turns `focus` keeps: the `count` turns of `who` after which its win chance fell most (any
 * fall, so a lost game always has one).
 */
export function focusTurns(
  seed: number,
  options: StartOptions,
  moves: Action[],
  who: PlayerId,
  count: number,
): Set<number> {
  return new Set(
    turningPoints(winCurve(seed, options, moves, who), count, 1e-9).map((t) => t.move),
  );
}

/**
 * Every main-phase decision of `who` in a recorded game (with `settings.focus`, those of its turning points only),
 * judged: the doubts, and how many decisions were looked at.
 */
export function scanGameOracle(
  game: number,
  seed: number,
  options: StartOptions,
  moves: Action[],
  who: PlayerId,
  settings: OracleSettings = DEFAULT_SETTINGS,
): { doubts: Doubt[]; decisions: number } {
  const doubts: Doubt[] = [];
  let decisions = 0;
  const focus = settings.focus ? focusTurns(seed, options, moves, who, settings.focus) : null;
  let state = createInitialState(seed, options);
  let turnKey = '';
  let turnStart = 0;
  for (let m = 0; m < moves.length; m += 1) {
    const action = moves[m];
    const key = `${state.turn}:${state.turnNumber}`;
    if (state.phase === 'main' && key !== turnKey) {
      turnKey = key;
      turnStart = m;
    }
    if (action.player === who && isTurnDecision(state, who) && (!focus || focus.has(turnStart))) {
      decisions += 1;
      const judged = judgeDecision(state, who, action, settings);
      if (judged)
        doubts.push({ game, move: m, turn: state.turnNumber, turnStart, player: who, ...judged });
    }
    const next = applyAction(state, action);
    if (next === state) throw new Error(`move ${m} is rejected: the engine has changed`);
    state = next;
  }
  return { doubts, decisions };
}

// (For scripts/oracle-worker.mjs, which loads only this file's build.)
export { setSwitches } from '../exp';
export { gameDecks, optionsFor, seating } from './gameReplay';
