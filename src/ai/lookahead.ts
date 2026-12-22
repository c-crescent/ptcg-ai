import { CARD_DB } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import { other } from '../engine/helpers';
import type { GameState, PlayerId } from '../engine/types';
import { actingPlayer, greedyAction } from './bot';
import { winChance } from './evalModel';
import { exp } from './exp';
import { determinize } from './rollout';
import { note, quiet } from './why';

/**
 * Looking at the opponent's reply before committing (the `replyLookahead` switch). Three decisions are asked, the ones
 * whose cost shows only on their turn: who is promoted, where the turn's Energy goes, and whether a Basic is benched
 * now. Each option is played on by the greedy bot for both sides, through their reply and the turn after it, on guesses
 * at the hidden cards (never their real hand), the same guesses for every option.
 *
 * The usual play stands unless another one earns the change twice: it looks best on a few guesses, and is then clearly
 * and consistently better on fresh ones (the first guesses would flatter whichever option they picked). The evidence
 * goes into the move's note (why.ts); scripts/tune-digest.mjs lists every changed play with it.
 */

/** Guesses for the first look at every option, and fresh ones to confirm the best of them. */
const SCREEN = 4;
const CONFIRM = 12;
/** Turns played on, this one included: a turn of theirs and one of mine come after or around the decision. */
const TURNS = 3;
/** The win chance a change has to gain on the fresh guesses. */
const MARGIN = 0.05;
/**
 * How many times more often a change has to do better than worse. (At 2, an 8 to 4 split put N Zoroark's turn-2 Energy
 * on Munkidori instead of the Zorua it needs to attack: seed 1003.)
 */
const CLEAR = 3;
const STEP_CAP = 400;

export interface Option {
  first: Action;
  text: string;
  /** The Basic held this turn while this option is played (see `isHeld`). */
  holds?: string;
}

/** Basics held for the turn: 'seed:player:turn:name'. Empty unless the look-ahead is on. */
const held = new Set<string>();
const holdKey = (state: GameState, me: PlayerId, name: string) =>
  `${state.seed}:${me}:${state.turnNumber}:${name}`;

/** Whether the look-ahead keeps this Basic in the hand this turn. */
export const isHeld = (state: GameState, me: PlayerId, name: string): boolean =>
  held.size > 0 && held.has(holdKey(state, me, name));

const holding = <T>(key: string | undefined, fn: () => T): T => {
  if (!key || held.has(key)) return fn();
  held.add(key);
  try {
    return fn();
  } finally {
    held.delete(key);
  }
};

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
  if (usual.type === 'AttachEnergy') {
    const energy = CARD_DB[usual.cardId].name;
    return distinct(['active', ...bench.map((_, i) => i)], usual.target)
      .map((target) => ({ first: { ...usual, target }, text: `${energy} on ${nameAt(target)}` }))
      .filter(legal);
  }
  if (usual.type === 'PlayBasicToBench' && bench.length > 0) {
    const { name } = CARD_DB[usual.cardId];
    const holds = holdKey(state, me, name);
    // (A copy of the state: what the bot remembers of this one was worked out with the Basic free to go down.)
    const first = holding(holds, () => quiet(() => greedyAction({ ...state }, me)));
    const again = first.type === 'PlayBasicToBench' && CARD_DB[first.cardId].name === name;
    const options: Option[] = [{ first: usual, text: `bench ${name}` }];
    return again ? options : [...options, { first, text: `keep ${name} in hand`, holds }];
  }
  return [{ first: usual, text: usual.type }];
}

interface End {
  win: number;
  mine: number;
  theirs: number;
}

const prizesTaken = (s: GameState, p: PlayerId) => 6 - s.players[p].prizes.length;

function playOn(state: GameState, me: PlayerId, option: Option, seed: number): End {
  let s = determinize(state, me, seed);
  const stop = s.turnNumber + TURNS;
  let action: Action | null = option.first;
  for (let i = 0; i < STEP_CAP && s.phase !== 'game-over'; i += 1) {
    const next = applyAction(s, action ?? greedyAction(s, actingPlayer(s)));
    action = null;
    if (next === s) break; // rejected: judge the position as it stands
    s = next;
    if (s.turnNumber >= stop && s.phase === 'main' && actingPlayer(s) === s.turn) break;
  }
  const win =
    s.phase === 'game-over' ? (s.winner === me ? 1 : s.winner ? 0 : 0.5) : winChance(s, me);
  const them = other(me);
  return {
    win,
    mine: prizesTaken(s, me) - prizesTaken(state, me),
    theirs: prizesTaken(s, them) - prizesTaken(state, them),
  };
}

const mean = (ends: End[], of: keyof End) => ends.reduce((sum, e) => sum + e[of], 0) / ends.length;
const percent = (n: number) => `${Math.round(n * 100)}%`;

/** The better option and the note that says why, or null when the usual play stands. */
export function better(
  state: GameState,
  me: PlayerId,
  options: Option[],
): { option: Option; why: string } | null {
  if (options.length < 2) return null;
  const ends = (option: Option, from: number, count: number) =>
    holding(option.holds, () =>
      quiet(() =>
        Array.from({ length: count }, (_, i) =>
          playOn(state, me, option, ((state.rngState ^ 0x9e3779b9) + (from + i) * 7919) >>> 0),
        ),
      ),
    );
  const [usual] = options;
  const screen = options.map((option) => mean(ends(option, 0, SCREEN), 'win'));
  const pick = screen.indexOf(Math.max(...screen));
  if (screen[pick] <= screen[0]) return null;
  const before = ends(usual, SCREEN, CONFIRM);
  const after = ends(options[pick], SCREEN, CONFIRM);
  const up = after.filter((e, i) => e.win > before[i].win + 1e-9).length;
  const down = after.filter((e, i) => e.win < before[i].win - 1e-9).length;
  if (mean(after, 'win') - mean(before, 'win') < MARGIN || up * 2 < CONFIRM || up < CLEAR * down)
    return null;
  const change = (of: 'mine' | 'theirs') =>
    `${mean(before, of).toFixed(1)} -> ${mean(after, of).toFixed(1)}`;
  return {
    option: options[pick],
    why:
      `look-ahead: ${options[pick].text} instead of ${usual.text}: ` +
      `win chance ${percent(mean(before, 'win'))} -> ${percent(mean(after, 'win'))}, ` +
      `better on ${up} of ${CONFIRM} guesses, worse on ${down}; ` +
      `Prizes we take ${change('mine')}, they take ${change('theirs')}`,
  };
}

const ASKED = new Set<Action['type']>(['Promote', 'AttachEnergy', 'PlayBasicToBench']);

/** The usual play, or a better one when their reply speaks clearly against it. */
export function afterReply(state: GameState, me: PlayerId, usual: Action): Action {
  if (!ASKED.has(usual.type)) return usual;
  // Look at the opponent's reply before promoting, attaching or benching. SLOW: a few games only, never a 300-game batch
  if (!exp('replyLookahead')) return usual;
  const options = optionsAt(state, me, usual);
  const found = better(state, me, options);
  if (!found) {
    if (options.length > 1) note('look-ahead agrees');
    return usual;
  }
  note(found.why);
  if (found.option.holds) {
    if (held.size > 500) held.clear();
    held.add(found.option.holds);
  }
  return found.option.first;
}
