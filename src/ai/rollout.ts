import { cloneState } from '../engine/clone';
import { other } from '../engine/helpers';
import { shuffle } from '../engine/rng';
import type { GameState, PlayerId } from '../engine/types';

/** A state consistent with what `me` can see: the cards they can't see are dealt again. */
export function determinize(state: GameState, me: PlayerId, seed: number): GameState {
  const s = cloneState(state);
  s.rngState = seed;
  const opp = s.players[other(me)];
  const mine = s.players[me];
  const redeal = (pool: string[], parts: string[][]) => {
    const cards = shuffle(pool, s);
    let at = 0;
    for (const part of parts) {
      part.splice(0, part.length, ...cards.slice(at, at + part.length));
      at += part.length;
    }
  };
  redeal([...opp.hand, ...opp.deck, ...opp.prizes], [opp.hand, opp.deck, opp.prizes]);
  redeal([...mine.deck, ...mine.prizes], [mine.deck, mine.prizes]);
  return s;
}
