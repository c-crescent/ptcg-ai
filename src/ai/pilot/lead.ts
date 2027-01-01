import type { Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { actingPlayer, greedyAction } from '../bot';
import { onePlanEach, planFor } from '../plan';
import { asRollout, inLiveGame, inRollout, outOfTime } from '../rollout';
import { because, note, quiet } from '../why';
import { Reader } from './board';
import type { Court } from './judge';
import { Net, unpack, type PackedNet } from './net';
import { judgedMove } from './pilot';

/** The decks whose pilot has been trained (docs/ai/pilot.md), with its net: each a file of its own, loaded when needed. */
const TRAINED: Record<string, () => Promise<{ default: PackedNet }>> = {
  'Alakazam Dudunsparce (New)': () => import('./alakazam.json'),
  'Dragapult (New)': () => import('./dragapult.json'),
};
/** What one decision may take in a live game (ms); the rest of its time is the look-ahead's (`LOOKAHEAD_MS`). */
const LIVE_MS = 2000;
/** The decks whose net is loaded. */
const courts = new Map<string, Court>();

/** Loads the deck's net; null when it has none or it is there already. Until then the deck plays by its plan alone. */
export function loadPilot(deck: string | undefined): Promise<void> | null {
  if (deck === undefined || courts.has(deck) || !Object.hasOwn(TRAINED, deck)) return null;
  return TRAINED[deck]().then(({ default: packed }) => {
    courts.set(deck, courtOf(packed));
  });
}

function courtOf(packed: PackedNet): Court {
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
      // (Looked up when called: bot.ts imports this file, so it may not be loaded yet.)
      actor: (state) => actingPlayer(state),
    },
    worth: net,
    policy,
    lines: 4,
    deals: 12,
    turns: 0,
    margin: 0.01,
    sure: 1.5,
  };
}

// Self-play and the tests (Node) have every net from the start; in the browser the bot's worker loads the one it needs.
if (import.meta.env.SSR) await Promise.all(Object.keys(TRAINED).map(loadPilot));

/**
 * The self-taught pilot's move for a deck that has one, where a line it found is worth more than the usual play; null
 * where the usual play stands (docs/ai/pilot.md). Never inside a rollout: it is made of them.
 */
export function pilotLead(state: GameState, me: PlayerId): Action | null {
  if (inRollout() || (state.phase !== 'main' && state.phase !== 'promotion')) return null;
  const trained = courts.get(planFor(state, me)?.deck ?? '');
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
