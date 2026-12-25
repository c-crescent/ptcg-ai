import { applyAction, canAttachEnergy, canEvolve, type Action } from '../engine/actions';
import { CARD_DB } from '../cards/data';
import { remainingHp } from '../engine/damage';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { knockOutNow } from './koPlan';
import { planFor } from './plan';
import type { DeckStrategy } from './strategy/types';
import { threatTo } from './threat';

/**
 * Ethan's Typhlosion, the owner (2026-12-25): never more than 1 Energy on an Ethan's Pokemon, not even to pay a retreat, and none on
 * a front Quilava that falls next turn while a Benched one of the line has none (`energyCap` in the plan). Many rules decide who
 * gets the turn's Energy, so the cap is asked of the move they agreed on, and by the Knock Out search and the look-ahead.
 */

type Spot = 'active' | number;

const at = (state: GameState, me: PlayerId, spot: Spot): PokemonInPlay | null | undefined =>
  spot === 'active' ? state.players[me].active : state.players[me].bench[spot];

/** This Pokemon has all the Energy the plan allows it. */
export function energyFull(state: GameState, me: PlayerId, plan: DeckStrategy | null, spot: Spot): boolean {
  const pokemon = plan?.energyCap && at(state, me, spot);
  return !!pokemon && plan!.energyCap!.cards.includes(pokemon.card.name) && pokemon.energyCards.length >= plan!.energyCap!.upTo;
}

/** The Active is an earlier stage that falls next turn, won't evolve this turn, and takes no Prize with this Energy. */
function lostInFront(state: GameState, me: PlayerId, plan: DeckStrategy, attach: Action): boolean {
  const { active, hand } = state.players[me];
  if (!active || !plan.energyCap!.notOnFalling.includes(active.card.name)) return false;
  if (threatTo(state, me, active) < remainingHp(active, state)) return false;
  if (hand.some((id) => CARD_DB[id].evolvesFrom === active.card.name && canEvolve(state, me, id, 'active'))) return false;
  return !knockOutNow(applyAction(state, attach), me);
}

/** The move the bot chose, or what it plays instead under the cap. `again`: its choice with the turn's Energy left in hand. */
export function underCap(
  state: GameState,
  me: PlayerId,
  action: Action,
  again: (state: GameState) => Action,
): Action {
  const plan = planFor(state, me);
  if (!plan?.energyCap || action.type !== 'AttachEnergy') return action;
  const full = energyFull(state, me, plan, action.target);
  if (!full && !(action.target === 'active' && lostInFront(state, me, plan, action))) return action;
  const { cardId } = action;
  const { bench } = state.players[me];
  const { fedFirst } = plan.energyCap;
  const home = bench
    .map((pokemon, index) => ({ index, rank: fedFirst.indexOf(pokemon.card.name), bare: pokemon.energyCards.length === 0 }))
    .filter(({ index, rank, bare }) => bare && rank >= 0 && canAttachEnergy(state, me, cardId, index))
    .sort((a, b) => a.rank - b.rank)[0];
  if (home) return { ...action, target: home.index };
  if (!full) return action;
  return again({ ...state, turnFlags: { ...state.turnFlags, energyAttached: true } });
}
