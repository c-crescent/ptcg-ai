import type { Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { actingPlayer, greedyAction } from '../bot';
import { onePlanEach, planFor } from '../plan';
import { asRollout, inLiveGame, inRollout, outOfTime } from '../rollout';
import { because, note, quiet } from '../why';
import { Reader } from './board';
import dragapult from './dragapult.json';
import type { Court } from './judge';
import { Net, unpack } from './net';
import { judgedMove } from './pilot';

/** The decks whose pilot has been trained (docs/ai/pilot.md), with its net. */
const TRAINED = { 'Dragapult (New)': dragapult };
/** What one decision may take in a live game (ms); the rest of its time is the look-ahead's (`LOOKAHEAD_MS`). */
const LIVE_MS = 2000;
const courts = new Map<string, Court>();

const isTrained = (deck: string): deck is keyof typeof TRAINED => Object.hasOwn(TRAINED, deck);

function courtFor(deck: keyof typeof TRAINED): Court {
  const known = courts.get(deck);
  if (known) return known;
  const net = new Net(unpack(TRAINED[deck]));
  const policy: Court['policy'] = (state, who) =>
    asRollout(() => onePlanEach(() => greedyAction(state, who)));
  const court: Court = {
    mind: {
      net,
      reader: new Reader(TRAINED[deck].vocabulary),
      worlds: 1,
      width: 6,
      nodes: 300,
      answer: policy,
      actor: actingPlayer,
    },
    worth: net,
    policy,
    lines: 4,
    deals: 12,
    turns: 0,
    margin: 0.01,
    sure: 1.5,
  };
  courts.set(deck, court);
  return court;
}

/**
 * The self-taught pilot's move for a deck that has one, where a line it found is worth more than the usual play; null
 * where the usual play stands (docs/ai/pilot.md). Never inside a rollout: it is made of them.
 */
export function pilotLead(state: GameState, me: PlayerId): Action | null {
  if (inRollout() || (state.phase !== 'main' && state.phase !== 'promotion')) return null;
  const deck = planFor(state, me)?.deck;
  if (deck === undefined || !isTrained(deck)) return null;
  // (No time at all: the page's own thread is choosing, botClient.ts.)
  if (outOfTime()) return null;
  const court = { ...courtFor(deck), limit: inLiveGame() ? LIVE_MS : undefined };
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
