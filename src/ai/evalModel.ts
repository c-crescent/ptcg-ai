import { CARD_DB } from '../cards/data';
import { attackCostOf, energyOn } from '../engine/passives';
import type { GameState, PlayerId } from '../engine/types';
import { other, inPlay } from '../engine/helpers';
import { shortfall } from './plan';
import { prizeRoute } from './prizeMap';
import { remainingHp } from '../engine/damage';
import { threatTo } from './threat';
import weights from './evalWeights.json';

/**
 * A linear position score (win-probability logit) for `me`: each feature is mine minus theirs, scaled to about
 * -1..1. The weights are fitted by scripts/train-eval.mjs from self-play (it rewrites evalWeights.json).
 * FEATURE_NAMES in the JSON must match, or `evaluate` refuses the model.
 *
 * Besides the raw counts, the features the bot's own rules compute: the attacks the prize map needs to win
 * (`toWin`, prizeMap.ts), the attacks it takes to Knock Out the opposing Active (`activeHits`), the Pokemon that can
 * attack now (`ready`) or are one Energy short (`nearReady`), a Supporter in hand, whose turn it is (`toMove`), and
 * an Active the opponent's board can't Knock Out in one attack (`activeSafe`, threat.ts).
 */
export const FEATURE_NAMES = [
  'prizes',
  'activeHp',
  'energy',
  'bench',
  'hand',
  'hpLeft',
  'deck',
  'toWin',
  'activeHits',
  'ready',
  'nearReady',
  'supporter',
  'toMove',
  'activeSafe',
] as const;

/** The most attacks the race features count (a route that never gets there counts as this many). */
const MAX_ATTACKS = 8;

const side = (s: GameState, p: PlayerId) => {
  const mons = inPlay(s, p);
  const active = s.players[p].active;
  // (Damaging attacks only: a draw or a setup attack doesn't make an attacker.)
  const short = mons.map((m) =>
    Math.min(
      ...(m.card.attacks ?? [])
        .filter((a) => a.damage > 0)
        .map((a) => shortfall(energyOn(s, m), attackCostOf(s, m, a))),
    ),
  );
  const route = prizeRoute(s, p);
  const front = route.targets.find((t) => t.slot === 'active');
  return {
    prizes: 6 - s.players[p].prizes.length,
    activeHp: active ? 1 - (active.damageCounters * 10) / (active.card.hp ?? 100) : 0,
    energy: mons.reduce((n, m) => n + m.energyCards.length, 0),
    bench: s.players[p].bench.length,
    hand: s.players[p].hand.length,
    hpLeft: mons.reduce((n, m) => n + (m.card.hp ?? 0) - m.damageCounters * 10, 0),
    deck: s.players[p].deck.length,
    toWin: route.reaches ? Math.min(route.attacks, MAX_ATTACKS) : MAX_ATTACKS,
    activeHits: Math.min(front?.hits ?? MAX_ATTACKS, MAX_ATTACKS),
    ready: short.filter((n) => n === 0).length,
    nearReady: short.filter((n) => n === 1).length,
    supporter: s.players[p].hand.some((id) => CARD_DB[id]?.subtypes?.includes('Supporter')) ? 1 : 0,
    toMove: s.turn === p ? 1 : 0,
    activeSafe: active && threatTo(s, p, active) < remainingHp(active, s) ? 1 : 0,
  };
};

const SCALE: Record<(typeof FEATURE_NAMES)[number], number> = {
  prizes: 3,
  activeHp: 1,
  energy: 4,
  bench: 5,
  hand: 8,
  hpLeft: 400,
  deck: 20,
  toWin: MAX_ATTACKS,
  activeHits: MAX_ATTACKS,
  ready: 3,
  nearReady: 3,
  supporter: 1,
  toMove: 1,
  activeSafe: 1,
};

export function features(s: GameState, me: PlayerId): number[] {
  const a = side(s, me);
  const b = side(s, other(me));
  return FEATURE_NAMES.map((k) => (a[k] - b[k]) / SCALE[k]);
}

/** The weights match the features (checked when scoring, so scripts/train-eval.mjs can fit new ones). */
const fitted = weights.names.join() === FEATURE_NAMES.join();

export function evaluate(s: GameState, me: PlayerId): number {
  if (!fitted) throw new Error('evalWeights.json is out of date: node scripts/train-eval.mjs');
  return features(s, me).reduce((sum, x, i) => sum + x * weights.w[i], 0);
}

/** The win probability `evaluate` stands for. */
export const winChance = (s: GameState, me: PlayerId): number =>
  1 / (1 + Math.exp(-evaluate(s, me)));

const TO_MOVE = FEATURE_NAMES.indexOf('toMove');

/**
 * `winChance` with whose turn it is left out, so an even board reads 50% at the start of either player's turn (the
 * `toMove` weight alone turns 50% into about 63%). For comparing positions, not for the chance itself.
 */
export function boardChance(s: GameState, me: PlayerId): number {
  if (!fitted) throw new Error('evalWeights.json is out of date: node scripts/train-eval.mjs');
  const logit = features(s, me).reduce(
    (sum, x, i) => (i === TO_MOVE ? sum : sum + x * weights.w[i]),
    0,
  );
  return 1 / (1 + Math.exp(-logit));
}
