import { CARD_DB } from '../cards/data';
import { applyAction, other } from '../engine/actions';
import { shuffle } from '../engine/rng';
import type { Action } from '../engine/actions';
import type { GameState, PlayerId } from '../engine/types';
import { winChance } from './evalModel';
import { threatCards } from './knowledge';

/**
 * Looking at the opponent's reply before committing: the decision is tried both ways, each is played on to the
 * start of the bot's next turn (the rest of this turn by the bot's own rules, then the opponent's whole turn by
 * theirs), and the one that leaves the bot better off is kept. The hidden cards are dealt again each time (the
 * opponent's hand, deck and Prizes from the cards the bot hasn't seen: what the bot may know, never their real
 * hand), the same deals for both choices.
 *
 * So far one decision is asked: whether to bench a Basic Pokemon when the opponent can spread damage onto the
 * Bench (see `skipBench`).
 */

/** Opponent turns played out per choice. */
export const SAMPLES = 4;
/** What a choice has to win by, in chance of winning, before it replaces the bot's usual one. */
const MARGIN = 0.02;
const MAX_STEPS = 500;
/** An attack that hits every Benched Pokemon, or puts damage counters on them (Phantom Dive); not a single snipe. */
const SPREADS =
  /damage counters on your opponent's Benched|damage to each of your opponent's|damage to each Benched/;

type Choose = (state: GameState, who: PlayerId) => Action;

/** Counts for the recorder (see tune/record.ts). */
export const stats = { asked: 0, skipped: 0, played: 0, failed: 0, attached: 0, moved: 0 };

let rolling = false;
/** Names the bot may not bench while a choice is being played out. */
const banned = new Set<string>();
/** Choices made this turn: 'me:turn:name' → don't bench. */
const decided = new Map<string, boolean>();

/** One game, one player, one turn (the seed tells games apart: a worker plays many in a row). */
const turnKey = (state: GameState, me: PlayerId) => `${state.seed}:${me}:${state.turnNumber}`;
const keyOf = (state: GameState, me: PlayerId, name: string) => `${turnKey(state, me)}:${name}`;

/** The memory is only for the turn at hand: forgotten once it grows. */
function forgetOld() {
  if (decided.size + attachments.size > 2000) {
    decided.clear();
    attachments.clear();
  }
}

/** Whether the bot must not bench this card now (a choice being tried, or one already made this turn). */
export const benchBanned = (state: GameState, me: PlayerId, name: string): boolean =>
  banned.has(name) || decided.get(keyOf(state, me, name)) === true;

/** The hidden cards dealt again: the opponent's hand, deck and Prizes; the bot's own deck and Prizes. */
export function deal(state: GameState, me: PlayerId, seed: number): GameState {
  const rng = { rngState: seed | 0 };
  const redeal = (who: PlayerId, withHand: boolean): GameState['players'][PlayerId] => {
    const side = state.players[who];
    const pool = shuffle([...(withHand ? side.hand : []), ...side.deck, ...side.prizes], rng);
    const hand = withHand ? pool.slice(0, side.hand.length) : side.hand;
    const rest = pool.slice(hand === side.hand ? 0 : hand.length);
    return {
      ...side,
      hand,
      prizes: rest.slice(0, side.prizes.length),
      deck: rest.slice(side.prizes.length),
    };
  };
  const them = other(me);
  return {
    ...state,
    rngState: (seed ^ 0x5bd1e995) | 0,
    players: { ...state.players, [them]: redeal(them, true), [me]: redeal(me, false) },
  };
}

/** Plays on, each side by its own rules, to the start of `me`'s next turn. Null when the game stalls. */
function playOut(start: GameState, me: PlayerId, choose: Choose): GameState | null {
  let state = start;
  const from = start.turnNumber;
  for (let steps = 0; steps < MAX_STEPS; steps += 1) {
    if (state.phase === 'game-over') return state;
    const who = actingPlayer(state);
    if (who === me && state.turn === me && state.turnNumber > from && state.phase === 'main')
      return state;
    const next = applyAction(state, choose(state, who));
    if (next === state) return null;
    state = next;
  }
  return null;
}

/** Whose answer the game waits for (the same as the bot's `actingPlayer`, without importing the bot). */
function actingPlayer(state: GameState): PlayerId {
  if (state.pendingSearch) return state.pendingSearch.player;
  if (state.pendingChoice) return state.pendingChoice.player;
  if (state.pendingAttach) return state.pendingAttach.player;
  if (state.pendingConfirm) return state.pendingConfirm.player;
  if (state.phase === 'promotion' && state.pendingPromotions.length > 0)
    return state.pendingPromotions[0];
  return state.turn;
}

/** How the bot stands at the start of its next turn: its chance of winning by the fitted model (evalModel.ts). */
const score = winChance;

/**
 * Whether to leave this Basic in the hand. Asked only with a Pokemon on the Bench already and an opponent that
 * can spread damage onto it (Phantom Dive): there each small Basic benched is a Prize for them. The choice is made
 * once a turn for each name.
 */
export function skipBench(state: GameState, me: PlayerId, cardId: string, choose: Choose): boolean {
  if (rolling) return false;
  const name = CARD_DB[cardId].name;
  forgetOld();
  const key = keyOf(state, me, name);
  const known = decided.get(key);
  if (known !== undefined) return known;
  const spread = threatCards(state, me).some((card) =>
    card.attacks?.some((attack) => SPREADS.test(attack.text ?? '')),
  );
  if (!spread || state.players[me].bench.length === 0) return false;
  stats.asked += 1;
  rolling = true;
  let gain = 0;
  let n = 0;
  try {
    const bench: Action = { type: 'PlayBasicToBench', player: me, cardId };
    for (let k = 0; k < SAMPLES; k += 1) {
      const world = deal(state, me, state.rngState + (k + 1) * 0x9e3779b1);
      const played = applyAction(world, bench);
      if (played === world) continue;
      const withIt = playOut(played, me, choose);
      banned.add(name);
      const without = playOut(world, me, choose);
      banned.delete(name);
      if (!withIt || !without) {
        stats.failed += 1;
        continue;
      }
      gain += score(without, me) - score(withIt, me);
      n += 1;
    }
  } finally {
    rolling = false;
    banned.clear();
  }
  const skip = n > 0 && gain / n > MARGIN;
  decided.set(key, skip);
  stats.skipped += Number(skip);
  stats.played += Number(!skip);
  return skip;
}

/** Energy attachments decided this turn: 'me:turn' → the action to take. */
const attachments = new Map<string, Action>();
/** Targets tried for the turn's Energy, besides the usual one. */
const MAX_TARGETS = 3;

/**
 * Where the turn's Energy goes: the bot's usual attachment against the same card on each other Pokemon (the
 * Active first, then the Bench), each played on through the opponent's reply, kept unless another leaves the bot
 * better off by `MARGIN`. One choice a turn.
 */
export function attachChoice(
  state: GameState,
  me: PlayerId,
  usual: Action & { type: 'AttachEnergy' },
  choose: Choose,
): Action {
  if (rolling) return usual;
  forgetOld();
  const key = turnKey(state, me);
  // (Earlier this turn the pick may have gone stale: the card discarded, the Bench changed. Then the usual one.)
  const known = attachments.get(key);
  if (known) return applyAction(state, known) !== state ? known : usual;
  const side = state.players[me];
  const targets: ('active' | number)[] = ['active', ...side.bench.map((_, slot) => slot)];
  const options: Action[] = [
    usual,
    ...targets
      .filter((target) => target !== usual.target)
      .map((target): Action => ({ ...usual, target }))
      .filter((action) => applyAction(state, action) !== state)
      .slice(0, MAX_TARGETS),
  ];
  if (options.length < 2) return usual;
  stats.attached += 1;
  rolling = true;
  const totals = options.map(() => 0);
  let n = 0;
  try {
    for (let k = 0; k < SAMPLES; k += 1) {
      const world = deal(state, me, state.rngState + (k + 1) * 0x7f4a7c15);
      const outs = options.map((action) => {
        const next = applyAction(world, action);
        return next === world ? null : playOut(next, me, choose);
      });
      if (outs.some((out) => !out)) {
        stats.failed += 1;
        continue;
      }
      outs.forEach((out, i) => (totals[i] += score(out!, me)));
      n += 1;
    }
  } finally {
    rolling = false;
    banned.clear();
  }
  let best = 0;
  if (n > 0) for (let i = 1; i < options.length; i += 1) if (totals[i] > totals[best]) best = i;
  const pick = n > 0 && best > 0 && (totals[best] - totals[0]) / n > MARGIN ? options[best] : usual;
  stats.moved += Number(pick !== usual);
  attachments.set(key, pick);
  return pick;
}
