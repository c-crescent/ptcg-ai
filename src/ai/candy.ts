import { CARD_DB } from '../cards/data';
import { canPlayTrainer } from '../engine/actions';
import type { GameState, PlayerId } from '../engine/types';
import { noMoreOf } from './plan';
import type { DeckStrategy } from './strategy/types';

/**
 * Whether this Stage 2 card, once in hand, comes down this turn with the Rare Candy already there (`searchesForCandy` in the
 * plan). Without it a search for the Stage 2 counts as one for later: Charizard Pidgeot held Ultra Ball and Rare Candy for three
 * turns next to a charged Charmander (vs Gholdengo Lunatone seed 7101, turns 6 to 10).
 */
export function candyBrings(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
): boolean {
  const card = CARD_DB[cardId];
  if (!plan?.searchesForCandy || !card.evolvesFrom || noMoreOf(state, me, plan, card.name))
    return false;
  const side = state.players[me];
  const candy = side.hand.find((id) => CARD_DB[id].name === 'Rare Candy');
  if (!candy) return false;
  // (As if the two were the whole hand: Rare Candy can be played only when this card goes onto a Basic.)
  const only: GameState = {
    ...state,
    pendingSearch: null,
    pendingChoice: null,
    playZone: null,
    players: { ...state.players, [me]: { ...side, hand: [candy, cardId] } },
  };
  return canPlayTrainer(only, me, candy);
}
