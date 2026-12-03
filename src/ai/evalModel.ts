import type { GameState, PlayerId } from '../engine/types';
import model from './evalModel.json';
import { featuresOf } from './tune/features';

/**
 * The bot's chance of winning from a position, from a logistic regression fitted on self-play (see
 * scripts/fit-eval.mjs and src/ai/tune/features.ts). To refit: record games with scripts/tune-par.mjs, run
 * `node scripts/fit-eval.mjs <log>` and copy .tune/eval-model.json over src/ai/evalModel.json. The committed fit is
 * 2000 games of N Zoroark against Dragapult (held-out AUC 0.82, Prizes alone 0.74).
 */
export function winChance(state: GameState, me: PlayerId): number {
  if (state.phase === 'game-over') return state.winner === me ? 1 : 0;
  const x = featuresOf(state, me);
  let z = model.bias;
  for (let j = 0; j < x.length; j += 1)
    z += (model.weights[j] * (x[j] - model.mean[j])) / model.std[j];
  return 1 / (1 + Math.exp(-z));
}
