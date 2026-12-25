import { energyFull } from './energyCap';
import { CARD_DB } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import { other } from '../engine/helpers';
import type { CardDef, GameState, PlayerId } from '../engine/types';
import { actingPlayer, greedyAction, heldBack } from './bot';
import { matches } from './conditions';
import { winChance } from './evalModel';
import { exp } from './exp';
import { idleOnLine } from './handAttack';
import { idleEnergy } from './idleEnergy';
import { isTurnDecision, legalMoves } from './legalMoves';
import { mayEvolve, mayUseAbility } from './moves';
import { planFor, reservations } from './plan';
import { asRollout, determinize, inLiveGame, outOfTime } from './rollout';
import { trainerPriority, usableAttacks } from './situation';
import { note, quiet } from './why';

/**
 * Looking at the opponent's reply before committing, for the decisions whose cost shows only on their turn: who is
 * promoted, and, before the turn's Energy goes on and before the turn ends, whether another move the plan allows would
 * leave a better position. On in live games (`asLiveGame`), and in self-play with the `replyLookahead` switch. Each option is played on by the greedy bot for both sides until
 * their reply is over, on guesses at the hidden cards (never their real hand), the same guesses for every option.
 *
 * The usual play stands unless another one is never worse on any guess, gains win chance (the learned eval) and wins
 * Prizes by it: takes more or gives up fewer over the reply. The eval alone isn't trusted: it likes a fuller Bench
 * whatever sits there, and changes it liked with no Prize in them were worth nothing when played out to the end.
 *
 * What keeps it cheap enough for batches (docs/ai/lookahead.md has the measurements):
 *  - My own turn is played out once per option, up to the first hidden card (`settle`); only what comes after it is
 *    played again for each guess. Options that end up in the same position are one option.
 *  - When their reply to the usual play takes no Prize there is nothing to fix, and no other option is tried.
 *  - An option is dropped when its position is worse than the usual play's before the opponent has even replied, and
 *    after that at the first guess it does worse on.
 *  - A rollout stops when their reply ends. Playing my next turn too took half as long again and told less.
 *  - The bot's own look-aheads are off inside a rollout (`inRollout`).
 * A live game also has a time limit (`asLiveGame`, set in bot.worker.ts): the usual play stands when it is up.
 */

/** Guesses at the reply, and after how many of them an option has to look promising to go on. */
const GUESSES = 6;
const SCREEN = 2;
/** How many options besides the usual play get a look at the reply. */
const KEEP = 2;
/** The win chance a change has to gain: after the screen, and in the end. */
const PROMISING = 0.02;
const MARGIN = 0.05;
const STEP_CAP = 400;

/** The decisions asked about. */
const ASKED = new Set<Action['type']>(['Promote', 'AttachEnergy', 'Attack', 'EndTurn']);

export interface Option {
  first: Action;
  text: string;
}

/** The other plays for a decision, the usual one first; just the usual one when the decision isn't asked about. */
export function optionsAt(state: GameState, me: PlayerId, usual: Action): Option[] {
  const { active, bench } = state.players[me];
  const nameAt = (at: 'active' | number) =>
    at === 'active' ? `${active?.card.name} (Active)` : `${bench[at]?.card.name} (Bench ${at + 1})`;
  /** One option per distinct Pokemon: two untouched copies are the same choice. */
  const distinct = (slots: ('active' | number)[], first: 'active' | number) => {
    const seen = new Set<string>();
    return [first, ...slots.filter((s) => s !== first)].filter((s) => {
      const pokemon = { ...(s === 'active' ? active : bench[s]), instanceId: '' };
      const key = `${s === 'active'}${JSON.stringify(pokemon)}`;
      return !seen.has(key) && !!seen.add(key);
    });
  };
  const legal = (option: Option) => applyAction(state, option.first) !== state;
  if (usual.type === 'Promote') {
    return distinct(
      bench.map((_, i) => i),
      usual.benchIndex,
    )
      .map((slot) => ({
        first: { ...usual, benchIndex: slot as number },
        text: `promote ${nameAt(slot)}`,
      }))
      .filter(legal);
  }
  // Before the turn's Energy goes on or the turn ends: every other move the plan allows. (Not the same Energy on another
  // Pokemon: that pays off over later turns, which the reply doesn't show, and measured worse.)
  if (
    ASKED.has(usual.type) &&
    isTurnDecision(state, me) &&
    applyAction(state, usual).winner !== me
  ) {
    const others = legalMoves(state, me).filter(
      (first) =>
        !(first.type === usual.type && first.type === 'AttachEnergy') &&
        JSON.stringify(first) !== JSON.stringify(usual) &&
        allowed(state, me, first),
    );
    return [usual, ...others].map((first) => ({ first, text: textOf(state, first) }));
  }
  return [{ first: usual, text: usual.type }];
}

function textOf(state: GameState, action: Action): string {
  const { active, bench } = state.players[action.player];
  const at = (slot: 'active' | number) => (slot === 'active' ? active : bench[slot])?.card.name;
  if (action.type === 'Attack') {
    const attack = usableAttacks(state, action.player, false).find(
      (entry) => entry.index === action.attackIndex && entry.benchSource === action.benchSource,
    );
    return `attack with ${attack?.attack.name}`;
  }
  if (action.type === 'Retreat') return `retreat into ${at(action.benchIndex)}`;
  const card = 'cardId' in action ? ` ${CARD_DB[action.cardId!]?.name}` : '';
  const onto = 'target' in action ? ` on ${at(action.target as 'active' | number)}` : '';
  return `${action.type}${card}${onto}`;
}

/**
 * The plan's own rules hold here too: they are rulings, not guesses the look-ahead may overrule (a reserved Energy, a
 * Pokemon that never retreats, a Basic kept off the Bench, a card with a `never` or `only` rule).
 */
export function allowed(state: GameState, me: PlayerId, action: Action): boolean {
  const plan = planFor(state, me);
  if (!plan) return true;
  const { active, bench } = state.players[me];
  switch (action.type) {
    case 'Attack':
      return usableAttacks(state, me).some(
        (entry) => entry.index === action.attackIndex && entry.benchSource === action.benchSource,
      );
    case 'Retreat':
      return !active || !plan.noRetreat?.includes(active.card.name);
    case 'PlayBasicToBench':
      return !heldBack(state, me, plan, CARD_DB[action.cardId]);
    case 'Evolve':
      return mayEvolve(state, me, plan, action.cardId, action.target);
    case 'UseTrainer':
      return trainerPriority(state, me, action.cardId, true) !== null;
    case 'UseAbility': {
      const pokemon = action.target === 'active' ? active : bench[action.target];
      return !!pokemon && mayUseAbility(state, me, plan, pokemon);
    }
    case 'AttachEnergy': {
      const onto = action.target === 'active' ? active : bench[action.target];
      if (!onto || plan.noEnergy?.includes(onto.card.name) || energyFull(state, me, plan, action.target)) return false;
      if (idleOnLine(state, me, plan, action)) return false;
      if (idleEnergy(state, me, action.target, action.cardId)) return false;
      const kept = reservations(plan).filter((rule) => matches(plan, rule.card!, action.cardId));
      return kept.length === 0 || kept.some((rule) => matches(plan, rule.to, onto.card.id));
    }
    default:
      return true;
  }
}

/** A position reached without seeing a hidden card, and the move that comes next (the bot's own when null). */
interface Settled {
  at: GameState;
  next: Action | null;
  /** An attack was made on the way, or comes next. */
  attacks: boolean;
}

const PLAYERS = ['player', 'bot'] as const;

/** Whether this move showed or moved a card its player couldn't know: a draw, a flip, a shuffle, a deck looked at. */
const showsHidden = (before: GameState, after: GameState): boolean =>
  before.rngState !== after.rngState ||
  (!!after.pendingSearch && !before.pendingSearch) ||
  PLAYERS.some(
    (p) =>
      before.players[p].deck.length !== after.players[p].deck.length ||
      before.players[p].prizes.length !== after.players[p].prizes.length,
  );

/** `first` and the bot's moves after it, up to the first one that shows a hidden card or that isn't mine. */
function settle(state: GameState, me: PlayerId, first: Action): Settled | null {
  let at = state;
  let next = first;
  let attacks = false;
  for (let i = 0; i < STEP_CAP; i += 1) {
    if (outOfTime()) throw new OutOfTime();
    const after = applyAction(at, next);
    if (after === at) return i === 0 ? null : { at, next: null, attacks };
    attacks ||= next.type === 'Attack';
    if (showsHidden(at, after)) return { at, next, attacks };
    at = after;
    if (at.phase === 'game-over' || actingPlayer(at) !== me) return { at, next: null, attacks };
    next = greedyAction(at, me);
  }
  return { at, next, attacks };
}

/** The same text for two settled positions that play on the same: the order of the Bench and of the hand aside. */
function keyOf({ at, next }: Settled): string {
  const moves = (action: Action | null) =>
    action && 'benchIndex' in action ? at.players[action.player].bench[action.benchIndex] : action;
  const plain = (name: string, value: unknown) =>
    name === 'log' || name === 'deckLists' || name === 'instanceId'
      ? undefined
      : name === 'card'
        ? `${(value as CardDef).id} ${(value as CardDef).name}`
        : name === 'bench' && Array.isArray(value)
          ? value.map((p) => JSON.stringify(p, plain)).sort()
          : name === 'hand' && Array.isArray(value)
            ? [...value].sort()
            : value;
  return JSON.stringify([at, moves(next)], plain);
}

interface End {
  win: number;
  mine: number;
  theirs: number;
}

/** Thrown when a live game's time for the look-ahead is up (`asLiveGame`). */
class OutOfTime extends Error {}

const prizesTaken = (s: GameState, p: PlayerId) => 6 - s.players[p].prizes.length;

/** The bot plays both sides from here until `done`, `next` first. */
function playUntil(
  from: GameState,
  next: Action | null,
  done: (s: GameState) => boolean,
): GameState {
  let s = from;
  let action = next;
  for (let i = 0; i < STEP_CAP && s.phase !== 'game-over'; i += 1) {
    if (outOfTime()) throw new OutOfTime();
    const after = applyAction(s, action ?? greedyAction(s, actingPlayer(s)));
    action = null;
    if (after === s) break; // rejected: judge the position as it stands
    s = after;
    if (s.phase === 'main' && actingPlayer(s) === s.turn && done(s)) break;
  }
  return s;
}

const worth = (s: GameState, me: PlayerId): number =>
  s.phase === 'game-over' ? (s.winner === me ? 1 : s.winner ? 0 : 0.5) : winChance(s, me);

const mean = (ends: End[], of: keyof End) => ends.reduce((sum, e) => sum + e[of], 0) / ends.length;
const percent = (n: number) => `${Math.round(n * 100)}%`;

/** The better option and the note that says why, or null when the usual play stands. */
export function better(
  state: GameState,
  me: PlayerId,
  options: Option[],
): { option: Option; why: string } | null {
  if (options.length < 2) return null;
  // (Their next whole turn is this turn's reply, or the one after mine when they are still in theirs.)
  const until = state.turnNumber + (state.turn === me ? 2 : 3);
  const guess = (i: number) => ((state.rngState ^ 0x9e3779b9) + i * 7919) >>> 0;
  const simulate = <T>(fn: () => T): T => quiet(() => asRollout(fn));
  /** An option with my own turn played out as far as it can be known, and its first guess up to their reply. */
  const start = (option: Option) => {
    const settled = quiet(() => settle(state, me, option.first));
    return settled && { option, settled, first: null as GameState | null, ends: [] as End[] };
  };
  type Tried = NonNullable<ReturnType<typeof start>>;
  /** My turn over on guess `i`, their reply to come. */
  const handOver = (one: Tried, i: number): GameState => {
    if (i === 0 && one.first) return one.first;
    const { at, next } = one.settled;
    const s = simulate(() =>
      playUntil(determinize(at, me, guess(i)), next, (now) => now.turnNumber >= until - 1),
    );
    if (i === 0) one.first = s;
    return s;
  };
  const before = (one: Tried) => worth(handOver(one, 0), me);
  const reply = (one: Tried, i: number) => {
    const from = handOver(one, i);
    const s = simulate(() => playUntil(from, null, (now) => now.turnNumber >= until));
    one.ends[i] = {
      win: worth(s, me),
      mine: prizesTaken(s, me),
      theirs: prizesTaken(s, other(me)),
    };
  };
  const usual = start(options[0]);
  if (!usual) return null;
  // Nothing to fix when their reply takes no Prize: most of the early game, and the cheapest way out.
  for (let i = 0; i < SCREEN; i += 1) reply(usual, i);
  const lost = prizesTaken(state, other(me));
  if (usual.ends.every((end) => end.theirs <= lost)) return null;
  const seen = new Set([keyOf(usual.settled)]);
  const candidates = options
    .slice(1)
    .flatMap((option) => start(option) ?? [])
    .filter(({ settled }) => {
      const key = keyOf(settled);
      return !seen.has(key) && !!seen.add(key);
    })
    // (An attack isn't given up to end the turn some other way: the eval undervalues what it does.)
    .filter(
      ({ settled }) =>
        !usual.settled.attacks || settled.attacks || settled.next?.type === 'UseTrainer',
    )
    .filter((one) => before(one) >= before(usual))
    .sort((a, b) => before(b) - before(a))
    .slice(0, KEEP);
  const gain = (one: Tried, of: (end: End) => number = (end) => end.win) =>
    one.ends.reduce((sum, e, i) => sum + of(e) - of(usual.ends[i]), 0) / one.ends.length;
  let left = candidates;
  for (let i = 0; i < GUESSES && left.length > 0; i += 1) {
    if (i >= SCREEN) reply(usual, i);
    for (const one of left) reply(one, i);
    left = left.filter(
      (one) =>
        one.ends[i].win >= usual.ends[i].win - 1e-9 && (i + 1 !== SCREEN || gain(one) > PROMISING),
    );
  }
  left = left.filter((one) => gain(one) >= MARGIN && gain(one, (e) => e.mine - e.theirs) > 0);
  if (left.length === 0) return null;
  const pick = left.reduce((best, one) => (gain(one) > gain(best) ? one : best));
  const up = pick.ends.filter((e, i) => e.win > usual.ends[i].win + 1e-9).length;
  const change = (of: keyof End, taken: number) =>
    `${(mean(usual.ends, of) - taken).toFixed(1)} -> ${(mean(pick.ends, of) - taken).toFixed(1)}`;
  return {
    option: pick.option,
    why:
      `look-ahead: ${pick.option.text} instead of ${usual.option.text}: ` +
      `win chance ${percent(mean(usual.ends, 'win'))} -> ${percent(mean(pick.ends, 'win'))}, ` +
      `better on ${up} of ${GUESSES} guesses, worse on none; ` +
      `Prizes we take ${change('mine', prizesTaken(state, me))}, ` +
      `they take ${change('theirs', prizesTaken(state, other(me)))}`,
  };
}

/** The usual play, or a better one when their reply speaks clearly against it. */
export function afterReply(state: GameState, me: PlayerId, usual: Action): Action {
  if (!ASKED.has(usual.type) || state.phase === 'setup') return usual;
  // The live bot's reply look-ahead, in self-play too: Always on (both sides) to confirm a winner; about 6x slower a side
  if (!inLiveGame() && !exp('replyLookahead')) return usual;
  const options = optionsAt(state, me, usual);
  let found: ReturnType<typeof better>;
  try {
    found = better(state, me, options);
  } catch (error) {
    if (!(error instanceof OutOfTime)) throw error;
    note('look-ahead out of time');
    return usual;
  }
  if (!found) {
    if (options.length > 1) note('look-ahead agrees');
    return usual;
  }
  note(found.why);
  return found.option.first;
}
