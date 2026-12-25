import { freshTurnFlags, other } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import type { GameState, PlayerId } from '../engine/types';
import { bestLine } from './koPlan';
import { hasEnergyToAttack } from './plan';
import { threatNextTurn } from './threat';

/** How many Prizes may be left for the next turn to be worth planning a hand around. */
const LAST_PRIZES = 3;

const known = new WeakMap<GameState, Map<string, boolean>>();

/**
 * With this hand, the next turn takes the last Prizes, whoever the opponent sends up after this turn's Knock Out. The Active is
 * counted out when their reply Knocks it Out. Not their Trainers: a Judge or a gust may still break it.
 */
export function handWinsNextTurn(state: GameState, me: PlayerId, hand = state.players[me].hand): boolean {
  const cache = known.get(state) ?? new Map<string, boolean>();
  known.set(state, cache);
  const key = `${me}|${hand.join()}`;
  const found = cache.get(key);
  if (found !== undefined) return found;
  const wins = search(state, me, hand);
  cache.set(key, wins);
  return wins;
}

function search(state: GameState, me: PlayerId, hand: string[]): boolean {
  const side = state.players[me];
  const theirs = state.players[other(me)];
  if (!side.active || !theirs.active || !hasEnergyToAttack(state, side.active)) return false;
  const now = bestLine(state, me);
  if (now?.wins) return false;
  const left = side.prizes.length - (now?.prizes ?? 0);
  if (left > LAST_PRIZES) return false;
  const stays = threatNextTurn(state, me, side.active) < remainingHp(side.active, state);
  const mine = stays
    ? [{ active: side.active, bench: side.bench }]
    : side.bench.map((active, i) => ({ active, bench: side.bench.filter((_, at) => at !== i) }));
  const facing = now
    ? theirs.bench.map((active, i) => ({ active, bench: theirs.bench.filter((_, at) => at !== i) }))
    : [{ active: theirs.active, bench: theirs.bench }];
  if (facing.length === 0) return false;
  return facing.every((foe) =>
    mine.some((own) => {
      const next: GameState = {
        ...state,
        phase: 'main',
        turn: me,
        turnNumber: state.turnNumber + 2,
        turnFlags: freshTurnFlags(),
        players: {
          ...state.players,
          [me]: { ...side, ...own, hand, prizes: side.prizes.slice(0, left) },
          [other(me)]: { ...theirs, ...foe },
        },
      };
      return !!bestLine(next, me)?.wins;
    }),
  );
}
