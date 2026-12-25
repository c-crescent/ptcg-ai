import { applyAction, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId } from '../../engine/types';
import { bestLine } from '../koPlan';

import { preEvolutions } from '../plan';
import { inPlayOf } from './gameReplay';

/**
 * Checks of `misplays.ts` from the misplay review of Cynthia's Garchomp (2026-12-25): a search that takes an evolution
 * with nothing to evolve, and an evolution that loses the turn's Knock Out.
 */

/** Whether this evolution has a Pokemon of its line below it, in play, in hand or among the cards `with` it. */
function hasBase(state: GameState, me: PlayerId, id: string, others: string[]): boolean {
  const below = preEvolutions(CARD_DB[id].name);
  const hand = [...state.players[me].hand, ...others].map((x) => CARD_DB[x].name);
  // (In hand it takes the Basic: a Gabite held with no Gible is no base for Garchomp ex.)
  const basics = below.filter((name) => !preEvolutions(name).length);
  // (Or the Basic a Poffin in hand brings.)
  const deck = state.players[me].deck.map((x) => CARD_DB[x].name);
  if (hand.includes('Buddy-Buddy Poffin') && basics.some((name) => deck.includes(name)))
    return true;
  return (
    basics.some((name) => hand.includes(name)) ||
    inPlayOf(state, me).some((p) => below.includes(p.card.name))
  );
}

/**
 * The evolution this search takes to the hand with nothing to go on, and what it could have taken instead: an evolution
 * that has something to go on and isn't held yet, or a Basic it evolves from (with Bench space for it). Not Metallic Signal, which follows the
 * plan's list to the letter (the owner).
 */
export function deadFind(
  state: GameState,
  me: PlayerId,
  picks: number[],
): { took: string; over: string } | null {
  const { deck, hand } = state.players[me];
  if (state.pendingSearch?.source === 'Metallic Signal') return null;
  const taken = picks.map((i) => deck[i]);
  const evolves = (id: string) => !!CARD_DB[id].evolvesFrom;
  const dead = taken.find((id) => evolves(id) && !hasBase(state, me, id, taken));
  if (!dead) return null;
  const below = preEvolutions(CARD_DB[dead].name);
  const room = state.players[me].bench.length < state.players[me].benchLimit;
  const seen = new Set<string>(hand);
  const over = deck.find((id, index) => {
    if (seen.has(id) || taken.includes(id)) return false;
    seen.add(id);
    const useful = evolves(id)
      ? hasBase(state, me, id, [])
      : room && below.includes(CARD_DB[id].name);
    return (
      useful && applyAction(state, { type: 'ResolveSearch', player: me, picks: [index] }) !== state
    );
  });
  return over ? { took: CARD_DB[dead].name, over: CARD_DB[over].name } : null;
}

/** The Prizes of the Knock Out the bot had in reach before this evolution and no longer has after it. */
export function evolvedAway(state: GameState, me: PlayerId, action: Action): number {
  const before = bestLine(state, me)?.prizes ?? 0;
  if (!before) return 0;
  const after = bestLine(applyAction(state, action), me)?.prizes ?? 0;
  return after < before ? before : 0;
}
