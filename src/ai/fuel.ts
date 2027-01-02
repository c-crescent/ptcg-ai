import { CARD_DB } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import { isBasicEnergyOfType } from '../engine/helpers';
import type { GameState, PlayerId } from '../engine/types';
import { holds } from './conditions';
import { bestLine } from './koPlan';
import { planFor } from './plan';

/**
 * A deck whose attack throws Energy from the hand (`fuelAttack`: Make It Rain) doesn't spend the Energy this turn's Knock Out
 * counts on. Seen twice in 20 games against Mega Absol Box and Raging Bolt Ogerpon (seed 7100, games 1 and 8): Boss's Orders brought
 * up a Mega Kangaskhan ex, then Lunar Cycle discarded the fifth Energy of its Knock Out for 3 Prizes; and the turn's
 * attachment put the one a Raging Bolt ex would have fallen to on a Solrock.
 */
const worse = (state: GameState, after: GameState, me: PlayerId): boolean => {
  const now = bestLine(state, me);
  if (!now) return false;
  const then = bestLine(after, me);
  return !then || then.prizes < now.prizes || (now.wins && !then.wins);
};

/** Whether Lunar Cycle's discard would lose this turn's Knock Out. (What it draws isn't known, so it doesn't count.) */
export function burnsFuel(state: GameState, me: PlayerId, abilityName: string): boolean {
  if (abilityName !== 'Lunar Cycle' || !planFor(state, me)?.fuelAttack) return false;
  const side = state.players[me];
  const at = side.hand.findIndex((id) => isBasicEnergyOfType(id, 'Fighting'));
  if (at < 0) return false;
  const hand = side.hand.filter((_, index) => index !== at);
  return worse(state, { ...state, players: { ...state.players, [me]: { ...side, hand } } }, me);
}

/** The move the bot chose, or the Knock Out's next one when it attaches Energy that Knock Out needs. */
export function keepFuel(
  state: GameState,
  me: PlayerId,
  action: Action,
  again: (state: GameState) => Action,
): Action {
  if (action.type !== 'AttachEnergy' || !CARD_DB[action.cardId].subtypes?.includes('Basic'))
    return action;
  if (!planFor(state, me)?.fuelAttack || !worse(state, applyAction(state, action), me))
    return action;
  return (
    bestLine(state, me)!.steps[0] ??
    again({ ...state, turnFlags: { ...state.turnFlags, energyAttached: true } })
  );
}

/**
 * A line of the self-taught pilot that attaches fuel to a Pokemon the plan's own rules don't give it to. Its net likes Energy in
 * play: of the 481 lines that replaced the plan's in 72 games, the 141 that added a Fighting Energy claimed 5.2 points each and
 * lost 4.8 ± 1.4 when both were played to the end of the game, the other 340 won 5.2 ± 1.2 (docs/ai/gholdengo-lunatone.md).
 */
export function wastesFuel(state: GameState, me: PlayerId, action: Action): boolean {
  if (action.type !== 'AttachEnergy' || !CARD_DB[action.cardId].subtypes?.includes('Basic'))
    return false;
  const plan = planFor(state, me);
  if (!plan?.fuelAttack) return false;
  const { name } = CARD_DB[action.cardId];
  const side = state.players[me];
  const onto = action.target === 'active' ? side.active : side.bench[action.target];
  return !plan.attach?.some(
    (rule) =>
      rule.card === name &&
      !!onto &&
      [rule.to].flat().includes(onto.card.name) &&
      holds(state, me, plan, rule.when),
  );
}
