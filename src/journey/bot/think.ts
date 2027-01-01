import { expand } from '../../ai/pilot/expand';
import { deal, reveals, turnOver } from '../../ai/pilot/search';
import { applyAction, type Action } from '../../engine/actions';
import { actingPlayer } from '../../engine/acting';
import { other } from '../../engine/helpers';
import type { GameState, PlayerId } from '../../engine/types';
import { chance } from './value';

/**
 * The Journey bot's thinking. It plays its turn on in every way that looks good, on a few guesses at the hidden cards,
 * lets the opponent answer the best of them, and picks the move whose turns end best on average. It never looks at a card
 * a player couldn't see (`deal`).
 */

export interface Effort {
  /** Guesses at the hidden cards. */
  worlds: number;
  /** Positions kept at each step of the turn. */
  width: number;
  /** Moves tried on each guess. */
  nodes: number;
  /** First moves whose best turns get an answer from the opponent, on `replies` of the guesses. */
  finalists: number;
  replies: number;
  /** Lines of the answer played side by side, and moves tried for them. */
  replyWidth: number;
  replyNodes: number;
  /**
   * What hitting the opponent is worth over ending the turn without, when it is called even. (0.1 makes it always take the
   * Knock Out: 42.9% ± 2.7 against itself. Leaving a stuck Pokemon in front is often right.)
   */
  push: number;
}

/** How a live game is played, and the quicker play of test batches. */
export const LIVE: Effort = {
  worlds: 6,
  width: 8,
  nodes: 700,
  finalists: 4,
  replies: 4,
  replyWidth: 4,
  replyNodes: 160,
  push: 0.01,
};
export const QUICK: Effort = {
  worlds: 3,
  width: 5,
  nodes: 220,
  finalists: 3,
  replies: 2,
  replyWidth: 3,
  replyNodes: 80,
  push: 0.01,
};

/** What each further move costs: of two turns that end the same, the one with fewer moves is played. */
const MOVE_COST = 0.00025;
/** Seeing new cards first is worth a little: the guesses make it look free to put off. */
const LOOK_FIRST = 0.002;
/** How much the opponent's answer counts against the position before it. */
const REPLY_SHARE = 0.6;

const asks = (state: GameState): boolean =>
  !!(state.pendingChoice || state.pendingSearch || state.pendingAttach || state.pendingConfirm);

const moverAfter = (state: GameState): PlayerId =>
  state.promotionResume && state.promotionResume.kind !== 'continue'
    ? other(state.turn)
    : state.turn;

/** The best answer to a question or promotion, judged by the position right after it. */
export function quickAnswer(state: GameState, who: PlayerId): Action | null {
  let best: { action: Action; value: number } | null = null;
  for (const { action, next } of expand(state, who)) {
    const value = chance(next, who, next.phase === 'promotion' ? moverAfter(next) : next.turn);
    if (!best || value > best.value) best = { action, value };
  }
  return best?.action ?? null;
}

/** Plays on until it is `me` who decides, or the turn is over: the opponent's own choices are made for them. */
function settle(state: GameState, me: PlayerId): GameState {
  let at = state;
  for (let i = 0; i < 20 && at.phase !== 'game-over'; i += 1) {
    const who = actingPlayer(at);
    if (who === me || !(asks(at) || at.phase === 'promotion')) break;
    const answer = quickAnswer(at, who);
    const next = answer ? applyAction(at, answer) : at;
    if (next === at) break;
    at = next;
  }
  return at;
}

/** The rest of a turn played simply: the move that helps most, one after another, then the best attack. */
export function quickTurn(state: GameState, who: PlayerId): GameState {
  let at = state;
  for (let i = 0; i < 40; i += 1) {
    at = settle(at, who);
    if (at.phase === 'game-over' || actingPlayer(at) !== who) return at;
    if (at.turn !== who && !asks(at) && at.phase !== 'promotion') return at;
    const forced = asks(at) || at.phase === 'promotion';
    const now = forced ? -1 : chance(at, who, other(who));
    let best: { next: GameState; value: number } | null = null;
    let end: { next: GameState; value: number } | null = null;
    for (const { action, next } of expand(at, who)) {
      const ends = action.type === 'Attack' || action.type === 'EndTurn';
      const after = ends ? settle(next, who) : next;
      const value = chance(after, who, after.turn === who ? other(who) : after.turn);
      if (ends) {
        if (!end || value > end.value) end = { next: after, value };
      } else if (!best || value > best.value) best = { next: after, value };
    }
    if (best && (forced || best.value > now + MOVE_COST)) at = best.next;
    else if (end) at = end.next;
    else if (best) at = best.next;
    else return at;
  }
  return at;
}

/**
 * The opponent's turn in answer: the few best lines are played on side by side. (One move after another isn't enough: it
 * misses the Energy attached to pay for a retreat into the attacker, so that leaving a stuck Pokemon in front looked safe.)
 */
function replyTurn(state: GameState, who: PlayerId, width: number, limit: number): GameState {
  const start = settle(state, who);
  if (start.phase === 'game-over' || actingPlayer(start) !== who) return start;
  let best: { state: GameState; value: number } | null = null;
  let beam = [{ state: start, value: 0 }];
  const seen = new Set<string>();
  let nodes = 0;
  for (let depth = 0; depth < 25 && beam.length > 0; depth += 1) {
    const grown: typeof beam = [];
    for (const node of beam)
      for (const { action, next: reached } of expand(node.state, who)) {
        nodes += 1;
        const next = settle(reached, who);
        const mover = actingPlayer(next);
        if (next.phase === 'game-over' || turnOver(next, who, mover)) {
          const value =
            chance(next, who, next.turn === who ? other(who) : next.turn) -
            MOVE_COST * (action.type === 'EndTurn' ? depth : depth + 1);
          if (!best || value > best.value) best = { state: next, value };
          continue;
        }
        if (mover !== who) continue;
        const key = keyOf(next);
        if (seen.has(key)) continue;
        seen.add(key);
        const value = chance(next, who, other(who));
        grown.push({ state: next, value: asks(next) ? Math.max(value, node.value) : value });
      }
    grown.sort((a, b) => b.value - a.value);
    // (Past the limit one line is played to its end, if none has got there.)
    beam = grown.slice(0, nodes < limit ? width : best ? 0 : 1);
  }
  return best?.state ?? quickTurn(state, who);
}

interface Node {
  state: GameState;
  root: number;
  value: number;
  depth: number;
}

interface Root {
  action: Action;
  sum: number;
  worlds: number;
  shows: boolean;
  /** The best end of the turn found on each guess. */
  ends: (GameState | null)[];
}

const seedOf = (state: GameState, world: number): number =>
  (Math.imul(state.rngState ^ 0x9e3779b9, 2654435761) + world * 7919) >>> 0;

/**
 * The player's deck in an order that depends only on what is in it and on the guess. Two turns that leave the same cards
 * then draw the same next one, so that a useless shuffle doesn't look better or worse than none.
 */
function evenDraw(state: GameState, me: PlayerId, world: number): GameState {
  const copies = new Map<string, number>();
  const rank = (id: string): number => {
    const copy = copies.get(id) ?? 0;
    copies.set(id, copy + 1);
    let hash = 2166136261 ^ (world * 7919 + copy * 104729);
    for (let i = 0; i < id.length; i += 1) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
    return Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
  };
  const side = state.players[me];
  const deck = side.deck
    .map((id) => ({ id, rank: rank(id) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ id }) => id);
  return { ...state, players: { ...state.players, [me]: { ...side, deck } } };
}

/** Whether this turn did damage or took a Prize. */
function hurt(before: GameState, after: GameState, me: PlayerId): boolean {
  const total = (state: GameState) => {
    const { active, bench } = state.players[other(me)];
    return [active, ...bench].reduce((sum, one) => sum + (one?.damageCounters ?? 0), 0);
  };
  return (
    after.players[me].prizes.length < before.players[me].prizes.length ||
    total(after) > total(before)
  );
}

const sides = ['player', 'bot'] as const;
/** The same text for positions that play on the same, whatever order they were reached in. */
function keyOf(state: GameState): string {
  const mon = (p: GameState['players']['player']['active']) =>
    p
      ? `${p.card.id}.${p.damageCounters}.${[...p.energyCards].sort()}.${p.tools}.${p.status}.${p.turnPlayed}.${p.effects?.length ?? 0}`
      : '-';
  const { turnFlags: f } = state;
  return [
    ...sides.map((id) => {
      const s = state.players[id];
      return `${mon(s.active)}|${s.bench.map(mon).sort().join()}|${[...s.hand].sort()}|${s.deck.length}|${s.prizes.length}`;
    }),
    `${f.energyAttached}${f.supporterPlayed}${f.retreated}${f.stadiumPlayed}${f.abilitiesUsed}`,
    state.stadium,
    state.pendingChoice ? JSON.stringify(state.pendingChoice) : '',
    state.pendingSearch ? state.pendingSearch.source : '',
    state.pendingAttach ? JSON.stringify(state.pendingAttach) : '',
    state.pendingConfirm ? state.pendingConfirm.source : '',
    state.playZone?.cardId,
  ].join('~');
}

/** The move the turn goes on with, or null when there is nothing to choose from. */
export function think(
  state: GameState,
  me: PlayerId,
  effort: Effort,
  stop = Infinity,
): { action: Action; value: number; considered: { action: Action; value: number }[] } | null {
  const them = other(me);
  const roots: Root[] = [];
  const index = new Map<string, number>();
  const late = () => stop !== Infinity && performance.now() >= stop;

  for (let world = 0; world < effort.worlds && !(world > 0 && late()); world += 1) {
    const start = deal(state, me, seedOf(state, world));
    const best = roots.map(() => ({ value: -1, end: null as GameState | null }));
    const seen = new Set<string>();
    let nodes = 0;
    const luck = seedOf(state, world + 1000);
    const visit = (from: Node | null, at: GameState, into: Node[]) => {
      // (The same luck for every move on one guess: otherwise the search finds the order of play in which the coin falls
      // heads, and plays cards only to flip it again.)
      const base = { ...at, rngState: luck };
      for (const { action, next: reached } of expand(base, me)) {
        nodes += 1;
        // (A search of the deck that can find nothing. It is known what is left there, but for the Prizes.)
        if (
          reached.pendingSearch &&
          !base.pendingSearch &&
          (action.type === 'UseAbility' || action.type === 'UseTrainer') &&
          expand(reached, me).every(
            ({ action: one }) => one.type === 'ResolveSearch' && one.picks.length === 0,
          )
        )
          continue;
        let root = from?.root ?? -1;
        if (!from) {
          const key = JSON.stringify(action);
          root = index.get(key) ?? -1;
          if (root < 0) {
            if (world > 0) continue;
            root = roots.length;
            index.set(key, root);
            roots.push({
              action,
              sum: 0,
              worlds: 0,
              // (A search shows nothing that isn't known to be in the deck.)
              shows: reveals(base, reached) && !reached.pendingSearch,
              ends: [],
            });
            best.push({ value: -1, end: null });
          }
        }
        // (Attaching the turn's Energy is always fine: no reason to keep it.)
        const depth = (from?.depth ?? 0) + (action.type === 'AttachEnergy' ? 0 : 1);
        const next = settle(reached, me);
        const who = actingPlayer(next);
        if (next.phase === 'game-over' || turnOver(next, me, who)) {
          const value =
            chance(next, me, next.turn === me ? them : next.turn) -
            MOVE_COST * (action.type === 'EndTurn' ? depth - 1 : depth);
          if (value > best[root].value) best[root] = { value, end: next };
          continue;
        }
        if (who !== me) continue;
        const key = `${from ? '' : root}${keyOf(next)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // (A half answered question is worth at least what the position before it was.)
        const value = chance(next, me, them);
        into.push({
          state: next,
          root,
          value: asks(next) ? Math.max(value, from?.value ?? 0) : value,
          depth,
        });
      }
    };
    let beam: Node[] = [];
    visit(null, start, beam);
    for (let depth = 0; depth < 40 && beam.length > 0; depth += 1) {
      const grown: Node[] = [];
      for (const node of beam) visit(node, node.state, grown);
      grown.sort((a, b) => b.value - a.value);
      const tight = nodes > effort.nodes || late();
      const kept = new Set<number>();
      // (Every first move keeps its best line: all of them have to reach the end of the turn to be compared.)
      beam = grown.filter((node, i) => {
        const lead = !kept.has(node.root) && (!tight || best[node.root].end === null);
        if (!lead && (tight || i >= effort.width)) return false;
        kept.add(node.root);
        return true;
      });
    }
    best.forEach(({ value, end }, i) => {
      roots[i].ends[world] = end;
      if (!end) return;
      roots[i].sum += value;
      roots[i].worlds += 1;
    });
  }
  const scored = roots
    .filter((root) => root.worlds > 0)
    .map((root) => ({
      root,
      action: root.action,
      value: root.sum / root.worlds + (root.shows ? LOOK_FIRST : 0),
    }))
    .sort((a, b) => b.value - a.value);
  if (scored.length === 0) {
    const action = quickAnswer(state, me);
    return action && { action, value: 0, considered: [] };
  }

  // The opponent answers the best few, on the same guesses for each.
  const finalists = scored
    .slice(0, effort.finalists)
    .filter((one) => one.value > scored[0].value - 0.12);
  if (finalists.length > 1 && effort.replies > 0) {
    for (const one of finalists) {
      let sum = 0;
      let count = 0;
      for (let world = 0; world < effort.replies; world += 1) {
        const end = one.root.ends[world];
        if (!end || late()) continue;
        const after =
          end.phase === 'game-over' || end.turn === me
            ? end
            : replyTurn(
                { ...evenDraw(end, me, world), rngState: seedOf(state, world + 2000) },
                end.turn,
                effort.replyWidth,
                effort.replyNodes,
              );
        const settled = settle(after, me);
        sum += chance(settled, me, settled.turn);
        if (hurt(state, end, me)) sum += effort.push / REPLY_SHARE;
        count += 1;
      }
      if (count === effort.replies)
        one.value = (1 - REPLY_SHARE) * one.value + REPLY_SHARE * (sum / count);
      else return { ...sensible(state, finalists[0], scored), considered: scored };
    }
    finalists.sort((a, b) => b.value - a.value);
  }
  return { ...sensible(state, finalists[0], scored), considered: scored };
}

/** So close that the guesses at the hidden cards decide, not the move. */
const CLOSE = 0.004;
const CLOSE_SEARCH = 0.012;

/** Of moves too close to call, the one a player would make: the Energy before the turn ends, a card rather than none. */
function sensible<T extends { action: Action; value: number }>(
  state: GameState,
  chosen: T,
  others: T[],
): T {
  const { action, value } = chosen;
  const pick = (test: (one: Action) => boolean, close: number) =>
    others
      .filter((one) => test(one.action) && one.value >= value - close)
      .sort((a, b) => b.value - a.value)[0] ?? chosen;
  if (action.type === 'EndTurn' || action.type === 'Attack')
    return pick((one) => one.type === 'AttachEnergy', CLOSE);
  if (action.type === 'ResolveSearch' && action.picks.length === 0 && state.pendingSearch)
    return pick((one) => one.type === 'ResolveSearch' && one.picks.length > 0, CLOSE_SEARCH);
  return chosen;
}

/** Who to send up after a Knock Out: each is tried with the turn that follows. */
export function promote(state: GameState, me: PlayerId, effort: Effort): Action | null {
  let best: { action: Action; value: number } | null = null;
  const sums = new Map<string, { action: Action; sum: number }>();
  for (let world = 0; world < effort.replies + 1; world += 1)
    for (const { action, next } of expand(deal(state, me, seedOf(state, world)), me)) {
      let value = chance(next, me, next.turn);
      if (next.phase !== 'game-over') {
        const after = settle(quickTurn(next, next.turn), me);
        value = 0.4 * value + 0.6 * chance(after, me, after.turn);
      }
      const key = JSON.stringify(action);
      const one = sums.get(key) ?? { action, sum: 0 };
      one.sum += value;
      sums.set(key, one);
    }
  for (const { action, sum } of sums.values())
    if (!best || sum > best.value) best = { action, value: sum };
  return best?.action ?? null;
}
