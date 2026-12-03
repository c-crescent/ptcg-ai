import { other } from '../../engine/actions';
import { remainingHp } from '../../engine/damage';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { hasEnergyToAttack } from '../plan';

/**
 * A position as numbers, from one player's side, for fitting an evaluation model on self-play (scripts/fit-eval.mjs).
 * Deck-agnostic: counts and totals only, so one fit can serve any deck. Taken at the end of a turn.
 */

const SIDE = [
  'prizes', // Prizes left
  'activeHp', // HP the Active has left (0: none)
  'activeEnergy', // Energy on the Active
  'bench', // Benched Pokemon
  'benchSmall', // Benched Pokemon with 60 HP or less left (the reach of a 6-counter spread)
  'benchEnergy', // Energy on the Bench
  'ex', // Pokemon ex in play
  'ready', // Pokemon in play with the Energy to attack
  'hand',
  'deck',
  'damage', // damage on all Pokemon in play
] as const;

export const FEATURES: string[] = [
  'turn',
  ...SIDE.map((name) => `me_${name}`),
  ...SIDE.map((name) => `opp_${name}`),
];

function side(state: GameState, who: PlayerId): number[] {
  const player = state.players[who];
  const bench = player.bench;
  const inPlay = [player.active, ...bench].filter((p): p is PokemonInPlay => p !== null);
  return [
    player.prizes.length,
    player.active ? remainingHp(player.active, state) : 0,
    player.active?.energyCards.length ?? 0,
    bench.length,
    bench.filter((p) => remainingHp(p, state) <= 60).length,
    bench.reduce((sum, p) => sum + p.energyCards.length, 0),
    inPlay.filter((p) => p.card.name.endsWith(' ex')).length,
    inPlay.filter((p) => hasEnergyToAttack(state, p)).length,
    player.hand.length,
    player.deck.length,
    inPlay.reduce((sum, p) => sum + p.damageCounters * 10, 0),
  ];
}

/** The position from `me`'s side, in the order of `FEATURES`. */
export const featuresOf = (state: GameState, me: PlayerId): number[] => [
  state.turnNumber,
  ...side(state, me),
  ...side(state, other(me)),
];
