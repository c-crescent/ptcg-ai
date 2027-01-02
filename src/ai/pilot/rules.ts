import { CARD_DB } from '../../cards/data';
import type { Action } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { heldBack } from '../bot';
import { holds, matches } from '../conditions';
import { wastesFuel } from '../fuel';
import { bestLine } from '../koPlan';
import { mayUseAbility } from '../moves';
import { planFor } from '../plan';
import type { Mind } from './search';

const BOSS = "Boss's Orders";

/**
 * Moves an ASC deck's pilot leaves out of its lines: what the plan's own rules forbid (`benchOnly`, the `only` and `never`
 * of `uses`, an Attack's fuel), Boss's Orders that no Knock Out follows, and a search that the plan would take nothing
 * from. The owner's lost game of 2027-01-02 had all of them: a second Lunatone on the Bench and Superior Energy Retrieval
 * for one Energy on turn 2, Poke Pad for nothing on turns 6 and 8, Boss's Orders for 70 damage on turn 8.
 */
export function offPlan(answer: Mind['answer']): NonNullable<Mind['skips']> {
  return (state, me, action, next) => {
    const plan = planFor(state, me);
    if (!plan) return false;
    switch (action.type) {
      case 'AttachEnergy':
        return wastesFuel(state, me, action);
      case 'PlayBasicToBench':
        return heldBack(state, me, plan, CARD_DB[action.cardId]);
      case 'UseAbility': {
        const side = state.players[me];
        const user = action.target === 'active' ? side.active : side.bench[action.target];
        return !!user && !mayUseAbility(state, me, plan, user);
      }
      case 'UseTrainer': {
        const ruledOut = (plan.uses ?? []).some(
          (rule) =>
            (rule.use === 'only' || rule.use === 'never') &&
            matches(plan, rule.card, action.cardId) &&
            holds(state, me, plan, rule.when) === (rule.use === 'never'),
        );
        if (ruledOut) return true;
        if (CARD_DB[action.cardId].name === BOSS)
          return !bestLine(state, me)?.steps.some(
            (step) => step.type === 'UseTrainer' && CARD_DB[step.cardId].name === BOSS,
          );
        return findsNothing(next, me, answer);
      }
      case 'UseStadium':
        return findsNothing(next, me, answer);
      case 'ResolveChoice':
        return state.pendingChoice?.source === BOSS && !bestLine(next, me);
      default:
        return false;
    }
  };
}

/** The plan would take no card from the search that this opened. */
function findsNothing(next: GameState, me: PlayerId, answer: Mind['answer']): boolean {
  if (!next.pendingSearch || next.pendingSearch.player !== me) return false;
  const picked: Action = answer(next, me);
  return picked.type === 'ResolveSearch' && picked.picks.length === 0;
}
