import { CARD_DB } from '../../cards/data';
import { applyAction, type Action } from '../../engine/actions';
import { cloneState } from '../../engine/clone';
import { other } from '../../engine/helpers';
import { shuffle } from '../../engine/rng';
import type { GameState, PlayerId } from '../../engine/types';
import type { Inputs, Reader } from './board';
import { expand } from './expand';
import type { Net } from './net';

/** What the pilot thinks with. */
export interface Mind {
  net: Net;
  reader: Reader;
  /** Guesses at the hidden cards each decision is thought through on. */
  worlds: number;
  /** Positions kept at each step of the turn. */
  width: number;
  /** Moves tried for each guess. */
  nodes: number;
  /** Think with one of the nets alone (training games, so that they differ). */
  only?: number;
  /** The other player's answer when a card asks them something in my turn. */
  answer: (state: GameState, who: PlayerId) => Action;
  /** Think on the cards as they really lie (after the fact, for lessons: never in play). */
  open?: boolean;
  /** Moves left out of the lines (`offPlan`, rules.ts). `next`: the position after the move. */
  skips?: (state: GameState, me: PlayerId, action: Action, next: GameState) => boolean;
  /** Is given every turn end that is found, with its worth. */
  collect?: (inputs: Inputs, value: number, end: GameState) => void;
  /** Who decides now. */
  actor: (state: GameState) => PlayerId;
}

/**
 * The game as `me` may imagine it: every card they can't see is dealt again. The cards a search is showing them stay
 * where they are (its answer names places in the deck).
 */
export function deal(state: GameState, me: PlayerId, seed: number): GameState {
  const s = cloneState({ ...state, log: [] });
  s.rngState = seed >>> 0;
  const search = s.pendingSearch;
  const shown = search && search.player === me ? search : null;
  const redeal = (owner: PlayerId, parts: ('hand' | 'deck' | 'prizes')[]) => {
    const p = s.players[owner];
    let from = 0;
    let to = p.deck.length;
    if (shown && (shown.deckOwner ?? me) === owner) {
      if (shown.scope.kind === 'top') from = Math.min(to, shown.scope.count);
      else if (shown.scope.kind === 'bottom') to = Math.max(0, to - shown.scope.count);
      else from = to;
    }
    const free = p.deck.slice(from, to);
    const lists = parts.filter((part) => part !== 'deck');
    // (A whole deck on show: what is not in it is known too, so nothing moves between them.)
    const cards = shuffle([...free, ...lists.flatMap((part) => p[part])], s);
    p.deck = [...p.deck.slice(0, from), ...cards.slice(0, free.length), ...p.deck.slice(to)];
    let at = free.length;
    for (const part of lists) {
      const n = p[part].length;
      p[part] = cards.slice(at, at + n);
      at += n;
    }
  };
  redeal(other(me), ['hand', 'deck', 'prizes']);
  redeal(me, ['deck', 'prizes']);
  return s;
}

const PLAYERS = ['player', 'bot'] as const;

/** Whether this move showed a card its player couldn't know: a draw, a flip, a shuffle, a deck looked at. */
export const reveals = (before: GameState, after: GameState): boolean =>
  before.rngState !== after.rngState ||
  (!!after.pendingSearch && !before.pendingSearch) ||
  PLAYERS.some(
    (p) =>
      before.players[p].deck.length !== after.players[p].deck.length ||
      before.players[p].prizes.length !== after.players[p].prizes.length,
  );

const asks = (s: GameState) =>
  !!(s.pendingChoice || s.pendingSearch || s.pendingAttach || s.pendingConfirm);

interface Node {
  state: GameState;
  root: number;
  value: number;
  action: Action;
  from: Node | null;
  /** Ending the turn here has been looked at. */
  ended?: boolean;
}

/** My turn is over: theirs has begun, or my attack leaves them to choose a new Active. */
export const turnOver = (state: GameState, me: PlayerId, actor: PlayerId): boolean =>
  state.phase === 'game-over' ||
  (actor !== me &&
    !asks(state) &&
    (state.turn !== me || state.turnFlags.attacked || state.phase === 'promotion'));

const outcome = (state: GameState, me: PlayerId) =>
  state.winner === me ? 1 : state.winner ? 0 : 0.5;

export interface Thought {
  action: Action;
  /** The moves planned from here, `action` first. */
  line: Action[];
  value: number;
  /** Every first move with the chance to win it leads to. */
  roots: { action: Action; value: number; line: Action[] }[];
}

const keyOf = (state: GameState, { at, x }: Inputs): string => {
  const flags = state.turnFlags;
  const ask = state.pendingChoice
    ? `${state.pendingChoice.handler}${JSON.stringify(state.pendingChoice.data ?? '')}${state.pendingChoice.options.length}`
    : state.pendingSearch
      ? state.pendingSearch.source
      : state.pendingAttach
        ? `${state.pendingAttach.cards}${state.pendingAttach.used}`
        : state.pendingConfirm
          ? 'confirm'
          : '';
  return `${at}|${x}|${flags.energyAttached}${flags.supporterPlayed}${flags.retreated}${flags.stadiumPlayed}${flags.abilitiesUsed.length}|${ask}|${state.playZone?.cardId ?? ''}`;
};

/**
 * Thinks one decision of my turn through to the turn's end, on several guesses at the hidden cards: from every first
 * move the turn is played on in all ways that look best to the net (a beam), and the move whose best turn ends are
 * worth most on average is chosen. At `stop` (`performance.now()`) it makes do with what it has found.
 */
export function think(state: GameState, me: PlayerId, mind: Mind, stop = Infinity): Thought | null {
  const { net, reader } = mind;
  const roots: { action: Action; sum: number; line: Action[]; shows: boolean }[] = [];
  const index = new Map<string, number>();
  for (let world = 0; world < mind.worlds; world += 1) {
    const start = mind.open
      ? state
      : deal(state, me, (Math.imul(state.rngState ^ 0x9e3779b9, 2654435761) + world * 7919) >>> 0);
    const best: { value: number; leaf: Node | null }[] = roots.map(() => ({
      value: -1,
      leaf: null,
    }));
    let beam: Node[] = [];
    let nodes = 0;
    const seen = new Set<string>();
    const visit = (from: Node | null, base: GameState, into: Node[]) => {
      for (const { action, next: reached } of expand(base, me, !from?.ended)) {
        if (mind.skips?.(base, me, action, reached)) continue;
        nodes += 1;
        let next = reached;
        let root = from?.root ?? -1;
        if (!from) {
          const key = JSON.stringify(action);
          root = index.get(key) ?? -1;
          if (root < 0) {
            if (world > 0) continue; // (Not an option on the first guess: a question answered by hidden cards.)
            index.set(key, (root = roots.length));
            roots.push({ action, sum: 0, line: [], shows: reveals(base, reached) });
            best.push({ value: -1, leaf: null });
          }
        }
        let who = mind.actor(next);
        for (let i = 0; i < 20 && next.phase !== 'game-over' && who !== me && asks(next); i += 1) {
          const after = applyAction(next, mind.answer(next, who));
          if (after === next) break;
          next = after;
          who = mind.actor(next);
        }
        const node: Node = { state: next, root, value: 0, action, from };
        if (turnOver(next, me, who)) {
          if (next.phase === 'game-over') node.value = outcome(next, me);
          else {
            const inputs = reader.read(next, me, true);
            node.value = net.value(inputs, mind.only);
            mind.collect?.(inputs, node.value, next);
          }
          if (node.value > best[root].value) best[root] = { value: node.value, leaf: node };
          continue;
        }
        if (who !== me) continue;
        // (A position is worth what ending the turn there is, so that end is looked at with it.)
        const open = !asks(next) && next.phase === 'main';
        const ended = open ? applyAction(next, { type: 'EndTurn', player: me }) : next;
        const ends = open && ended.phase !== 'game-over' && turnOver(ended, me, mind.actor(ended));
        const inputs = reader.read(ends ? ended : next, me, true);
        const key = keyOf(next, inputs);
        if (from) {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        const value = net.value(inputs, mind.only);
        if (ends) {
          mind.collect?.(inputs, value, ended);
          if (value > best[root].value)
            best[root] = {
              value,
              leaf: {
                state: ended,
                root,
                value,
                action: { type: 'EndTurn', player: me },
                from: node,
              },
            };
        }
        // (A question half answered is worth what the position before it was.)
        node.value = open ? value : Math.max(from?.value ?? 0, value);
        node.ended = ends;
        into.push(node);
      }
    };
    visit(null, start, beam);
    for (let depth = 0; depth < 40 && beam.length > 0 && performance.now() < stop; depth += 1) {
      const grown: Node[] = [];
      for (const node of beam) if (performance.now() < stop) visit(node, node.state, grown);
      grown.sort((a, b) => b.value - a.value);
      const kept = new Set<number>();
      const tight = nodes > mind.nodes;
      beam = grown.filter((node, i) => {
        const lead = !kept.has(node.root) && (!tight || best[node.root].leaf === null);
        if (!lead && (tight || i >= mind.width)) return false;
        kept.add(node.root);
        return true;
      });
    }
    best.forEach(({ value, leaf }, i) => {
      roots[i].sum += Math.max(0, value);
      if (world === 0)
        for (let node = leaf; node; node = node.from) roots[i].line.unshift(node.action);
    });
  }
  if (roots.length === 0) return null;
  const scored = roots.map(({ action, sum, line, shows }) => ({
    action,
    line,
    // (Guessing the cards makes seeing them look free to put off: between equals, look first.)
    value: sum / mind.worlds + (shows ? 0.002 : 0),
  }));
  const pick = scored.reduce((a, b) => (b.value > a.value ? b : a));
  return { action: pick.action, line: pick.line, value: pick.value, roots: scored };
}

/** The Pokemon to promote: the one whose position after it is worth most, on several guesses at the draw. */
export function promote(state: GameState, me: PlayerId, mind: Mind): Thought | null {
  const sums = new Map<string, { action: Action; sum: number }>();
  for (let world = 0; world < mind.worlds * 2; world += 1) {
    const start = deal(
      state,
      me,
      (Math.imul(state.rngState ^ 0x51ed270b, 2654435761) + world * 7919) >>> 0,
    );
    for (const { action, next } of expand(start, me)) {
      const value =
        next.phase === 'game-over'
          ? outcome(next, me)
          : mind.net.value(mind.reader.read(next, me, next.turn !== me), mind.only);
      const key = JSON.stringify(action);
      const one = sums.get(key) ?? { action, sum: 0 };
      one.sum += value;
      sums.set(key, one);
    }
  }
  const roots = [...sums.values()].map(({ action, sum }) => ({
    action,
    value: sum / (mind.worlds * 2),
    line: [action],
  }));
  if (roots.length === 0) return null;
  const pick = roots.reduce((a, b) => (b.value > a.value ? b : a));
  return { ...pick, roots };
}

/** The position as `me` sees it, as text: what a planned move was planned for. */
export function sight(state: GameState, me: PlayerId): string {
  return JSON.stringify([me, { ...state, log: [], deckLists: undefined }], (name, value) =>
    name === 'card' && value && CARD_DB[value.id] === value ? value.id : value,
  );
}
