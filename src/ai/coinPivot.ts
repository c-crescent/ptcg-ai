import { abilityUnavailableReason } from '../engine/abilities';
import { applyAction, retreatUnavailableReason, type Action } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { retreatCostOf } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { bestLine } from './koPlan';
import { hasEnergyToAttack } from './plan';
import { threatTo } from './threat';

const COIN_BONUS = 'Coin Bonus';

const bonusOf = (pokemon: PokemonInPlay | null | undefined): number =>
  pokemon?.card.abilities?.findIndex((ability) => ability.name === COIN_BONUS) ?? -1;

/**
 * Gholdengo ex's Coin Bonus draws 2 in the Active Spot and 1 on the Bench. With a free retreat (Air Balloon) the Active one
 * draws its 2 and leaves for another that hasn't drawn, which draws 2 as well: 4 cards from two of them instead of 3 (owner,
 * 2027-01-01). Only when the one that comes up attacks as well this turn and is no easier to Knock Out.
 */
export function coinPivot(state: GameState, me: PlayerId): Action | null {
  const { active, bench, deck } = state.players[me];
  const own = bonusOf(active);
  if (!active || own < 0 || deck.length < 8 || state.turnFlags.retreated) return null;
  if (retreatCostOf(state, me, active).cost > 0) return null;
  const canDraw = (slot: 'active' | number, index: number) =>
    abilityUnavailableReason(state, me, slot, index) === null;
  const fresh = bench.flatMap((pokemon, index) => {
    const ability = bonusOf(pokemon);
    return ability >= 0 &&
      canDraw(index, ability) &&
      retreatUnavailableReason(state, me, index) === null
      ? [index]
      : [];
  });
  if (!fresh.length) return null;
  const pays = (pokemon: PokemonInPlay) => hasEnergyToAttack(state, pokemon);
  const safe = (pokemon: PokemonInPlay) =>
    threatTo(state, me, pokemon) < remainingHp(pokemon, state);
  const line = bestLine(state, me);
  const good = fresh.filter((index) => {
    const pokemon = bench[index];
    if (pays(active) && !pays(pokemon)) return false;
    if (remainingHp(pokemon, state) < remainingHp(active, state) && !safe(pokemon) && !line?.wins)
      return false;
    if (!line) return true;
    const after = applyAction(state, { type: 'Retreat', player: me, benchIndex: index });
    const then = after === state ? null : bestLine(after, me);
    return !!then && then.prizes >= line.prizes && (then.wins || !line.wins);
  });
  if (!good.length) return null;
  // (Its own 2 cards first.)
  if (canDraw('active', own))
    return { type: 'UseAbility', player: me, target: 'active', abilityIndex: own };
  const benchIndex = good.sort(
    (a, b) =>
      Number(pays(bench[b])) - Number(pays(bench[a])) ||
      remainingHp(bench[b], state) - remainingHp(bench[a], state),
  )[0];
  return { type: 'Retreat', player: me, benchIndex };
}
