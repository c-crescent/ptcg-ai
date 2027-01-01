import { expand } from '../../ai/pilot/expand';
import { CARD_DB } from '../../cards/data';
import { applyAction, isBasicPokemon, type Action } from '../../engine/actions';
import { other } from '../../engine/helpers';
import type { GameState, PlayerId } from '../../engine/types';
import { outlookOf } from './plans';
import { type Effort, LIVE, promote, quickAnswer, think } from './think';

/** The Journey's bot: it searches its turns (think.ts) by a short game plan for each deck (plans.ts). */

const planOf = (state: GameState, me: PlayerId) =>
  outlookOf(state.deckNames?.[me], state.deckLists?.[me] ?? state.players[me].deck).plan;

/** The bot's next step of the setup, or null when it has none to take. */
export function setupAction(state: GameState, me: PlayerId): Action | null {
  const { setup } = state;
  if (state.phase !== 'setup' || !setup) return null;
  const plan = planOf(state, me);
  if (state.firstPlayer === null)
    return setup.coinWinner === me
      ? { type: 'ChooseFirst', player: me, first: (plan.goFirst ?? true) ? me : other(me) }
      : null;
  const stage = setup.stage[me];
  if (stage === 'ready') return null;
  if (stage === 'bonus' && setup.bonusDraws[me] > 0)
    return { type: 'DrawMulliganBonus', player: me, count: setup.bonusDraws[me] };
  const side = state.players[me];
  if (stage === 'place' && !side.active) {
    const rank = (id: string) => {
      const at = plan.start.indexOf(CARD_DB[id].name);
      // (Without a plan: the most HP, but not the one that gives up 2 Prizes.)
      return at >= 0 ? 1000 - at : (CARD_DB[id].hp ?? 0) - 100 * (CARD_DB[id].prizeValue ?? 1);
    };
    const basics = side.hand.filter((id) => isBasicPokemon(CARD_DB[id]));
    const cardId = basics.reduce((a, b) => (rank(b) > rank(a) ? b : a));
    return { type: 'SetActive', player: me, cardId };
  }
  // (The Bench is filled in the first turn, when a card more is known.)
  return { type: 'ConfirmSetup', player: me };
}

/** The bot's next move in a game that has begun. `stop` (`performance.now()`): when it has to be done. */
export function journeyAction(
  state: GameState,
  me: PlayerId,
  effort: Effort = LIVE,
  stop = Infinity,
  /** Is given the moves that were weighed, best first. */
  watch?: (considered: { action: Action; value: number }[]) => void,
): Action {
  const legal = (action: Action | null | undefined): action is Action =>
    !!action && applyAction(state, action) !== state;
  let action: Action | null;
  if (state.phase === 'promotion') action = promote(state, me, effort);
  else if (state.turn === me) {
    const thought = think(state, me, effort, stop);
    action = thought?.action ?? null;
    if (thought) watch?.(thought.considered);
  } else action = quickAnswer(state, me);
  if (legal(action)) return action;
  // (A question whose answer depends on a hidden card: any answer the game takes.)
  return expand(state, me)[0]?.action ?? { type: 'EndTurn', player: me };
}
