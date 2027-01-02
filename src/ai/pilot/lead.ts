import type { Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { actingPlayer, greedyAction } from '../bot';
import { exp } from '../exp';
import { onePlanEach, planFor } from '../plan';
import { asRollout, inLiveGame, inRollout, outOfTime } from '../rollout';
import { strategyFor } from '../strategy/decks';
import { because, note, quiet } from '../why';
import { ASC_NETS } from './ascNets';
import { Reader } from './board';
import type { Court } from './judge';
import { Net, unpack, type PackedNet } from './net';
import { judgedMove } from './pilot';
import { offPlan } from './rules';

/** The decks whose pilot has been trained (docs/ai/pilot.md), with its net: each a file of its own, loaded when needed. Without
 * its line here a deck plays by its plan alone, as before it had a pilot. (The ASC format's decks need no line: ascNets.ts.) */
export const TRAINED: Record<string, () => Promise<{ default: PackedNet }>> = {
  'Alakazam Dudunsparce': () => import('./alakazam.json'),
  Dragapult: () => import('./dragapult.json'),
  ...ASC_NETS,
};
/** What one decision may take in a live game (ms); the rest of its time is the look-ahead's (`LOOKAHEAD_MS`). */
const LIVE_MS = 2000;
/** The decks whose net is loaded. */
const courts = new Map<string, Court>();

/** Loads the net for a deck of this name; null when it has none or it is there already. Until then it plays by its plan alone. */
export function loadPilot(name: string | undefined): Promise<void> | null {
  const deck = name === undefined ? undefined : strategyFor(name)?.deck;
  if (deck === undefined || courts.has(deck) || !Object.hasOwn(TRAINED, deck)) return null;
  return TRAINED[deck]().then(({ default: packed }) => {
    courts.set(deck, courtOf(packed, Object.hasOwn(ASC_NETS, deck)));
  });
}

/** `real` (the ASC decks): lines keep to the plan's rules (rules.ts) and have to beat the plan as it plays, not its quick version (not measured for the two Delta Reign decks). */
function courtOf(packed: PackedNet, real: boolean): Court {
  const net = new Net(unpack(packed));
  const policy: Court['policy'] = (state, who) =>
    asRollout(() => onePlanEach(() => greedyAction(state, who)));
  return {
    mind: {
      net,
      reader: new Reader(packed.vocabulary),
      worlds: 1,
      width: 6,
      nodes: 300,
      answer: policy,
      ...(real ? { skips: offPlan(policy) } : {}),
      // (Looked up when called: bot.ts imports this file, so it may not be loaded yet.)
      actor: (state) => actingPlayer(state),
    },
    worth: net,
    policy,
    ...(real ? { usual: (state, who) => onePlanEach(() => greedyAction(state, who)) } : {}),
    lines: 4,
    deals: 12,
    turns: 0,
    margin: 0.01,
    sure: 1.5,
  };
}

// Self-play and the tests (Node) have every net from the start; in the browser the bot's worker loads the one it needs.
if (import.meta.env.SSR) await Promise.all(Object.keys(TRAINED).map(loadPilot));

let flying = false;

/** Runs `fn` with the pilots on outside a live game too (the tournament's other matches, a pilot's own measurements). */
export function withPilot<T>(fn: () => T): T {
  const before = flying;
  flying = true;
  try {
    return fn();
  } finally {
    flying = before;
  }
}

/** The pilot that plays this deck now; null for a deck without one, before its net is there, and where pilots are off. */
function pilotOf(state: GameState, me: PlayerId): Court | null {
  const trained = courts.get(planFor(state, me)?.deck ?? '');
  if (!trained) return null;
  // The self-taught pilots of Dragapult and Alakazam Dudunsparce, as in live games (13 to 25 s a game)
  return inLiveGame() || flying || exp('selfTaughtPilot') ? trained : null;
}

/**
 * Whether a pilot plays this deck now: the reply look-ahead is left out then (owner, 2027-01-01), as it adds nothing to
 * one (docs/ai/pilot.md).
 */
export const hasPilot = (state: GameState, me: PlayerId): boolean => pilotOf(state, me) !== null;

/**
 * The self-taught pilot's move for a deck that has one, where a line it found is worth more than the usual play; null
 * where the usual play stands (docs/ai/pilot.md). Never inside a rollout: it is made of them.
 * On in live games; self-play, tests and puzzles leave it to the `selfTaughtPilot` switch, as they do the look-ahead.
 */
export function pilotLead(state: GameState, me: PlayerId): Action | null {
  if (inRollout() || (state.phase !== 'main' && state.phase !== 'promotion')) return null;
  const trained = pilotOf(state, me);
  if (!trained) return null;
  // (No time at all: the page's own thread is choosing, botClient.ts.)
  if (outOfTime()) return null;
  const court = { ...trained, limit: inLiveGame() ? LIVE_MS : undefined };
  let text = '';
  const action = quiet(() =>
    judgedMove(state, me, court, ({ gain, error, usual }) => {
      if (!usual) text = `+${(100 * gain).toFixed(1)} ± ${(100 * error).toFixed(1)} points`;
    }),
  );
  if (!action) return null;
  if (text) note(text);
  return because('pilot: a better line', action);
}
