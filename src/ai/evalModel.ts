import type { GameState, PlayerId } from '../engine/types';
import { other, inPlay } from '../engine/helpers';
import weights from './evalWeights.json';

/**
 * A linear position score (win-probability logit) for `me`: each feature is mine minus theirs, scaled to about
 * -1..1. The weights are fitted by scripts/train-eval.mjs from self-play (it rewrites evalWeights.json); the
 * committed ones are a hand-set start. FEATURE_NAMES in the JSON must match, or the model is refused.
 */
export const FEATURE_NAMES = [
  'prizes',
  'activeHp',
  'energy',
  'bench',
  'hand',
  'hpLeft',
  'deck',
] as const;

const side = (s: GameState, p: PlayerId) => {
  const mons = inPlay(s, p);
  const active = s.players[p].active;
  return {
    prizes: 6 - s.players[p].prizes.length,
    activeHp: active ? 1 - (active.damageCounters * 10) / (active.card.hp ?? 100) : 0,
    energy: mons.reduce((n, m) => n + m.energyCards.length, 0),
    bench: s.players[p].bench.length,
    hand: s.players[p].hand.length,
    hpLeft: mons.reduce((n, m) => n + (m.card.hp ?? 0) - m.damageCounters * 10, 0),
    deck: s.players[p].deck.length,
  };
};

const SCALE = { prizes: 3, activeHp: 1, energy: 4, bench: 5, hand: 8, hpLeft: 400, deck: 20 };

export function features(s: GameState, me: PlayerId): number[] {
  const a = side(s, me);
  const b = side(s, other(me));
  return FEATURE_NAMES.map((k) => (a[k] - b[k]) / SCALE[k]);
}

if (weights.names.join() !== FEATURE_NAMES.join())
  throw new Error('evalWeights.json is out of date: retrain');

export const evaluate = (s: GameState, me: PlayerId): number =>
  features(s, me).reduce((sum, x, i) => sum + x * weights.w[i], 0);
