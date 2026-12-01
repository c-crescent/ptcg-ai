import { other } from '../engine/actions';
import { estimateAttackDamage } from '../engine/effects';
import { attackCostOf, effectiveHp, energyOn } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { isDamaged, shortfall } from './plan';

/** What the opponent's board could do back. */

/**
 * The most damage the opponent could do to this Pokemon as the Active in one turn, with any of their Pokemon
 * in play: attacks they have the Energy for, or are one Energy short of.
 */
export function threatTo(state: GameState, me: PlayerId, pokemon: PokemonInPlay): number {
  const them = other(me);
  const { active, bench } = state.players[them];
  let most = 0;
  for (const attacker of [active, ...bench]) {
    if (!attacker) continue;
    for (const attack of attacker.card.attacks ?? []) {
      if (shortfall(energyOn(state, attacker), attackCostOf(state, attacker, attack)) > 1) continue;
      const board = {
        ...state,
        players: {
          ...state.players,
          [me]: { ...state.players[me], active: pokemon },
          [them]: { ...state.players[them], active: attacker },
        },
      };
      const entry = { attack, source: attacker };
      most = Math.max(most, estimateAttackDamage(board, them, entry, 'active'));
    }
  }
  return most;
}

/**
 * A Mega Evolution Pokemon ex of the bot's that is low and that healing would save: from full HP nothing on
 * the opponent's board could Knock it Out in one turn. As its place ('active' or a Bench slot), or null.
 */
export function savedByHealing(state: GameState, me: PlayerId): 'active' | number | null {
  const { active, bench } = state.players[me];
  const spots = [active, ...bench];
  const index = spots.findIndex(
    (pokemon) =>
      !!pokemon?.card.tags?.includes('Mega') &&
      isDamaged(state, pokemon) &&
      threatTo(state, me, pokemon) < effectiveHp(state, pokemon),
  );
  return index < 0 ? null : index === 0 ? 'active' : index - 1;
}
