import type { GameState, PlayerId } from './types';

/** Who must act next: a player who has to choose a new Active Pokemon, otherwise whoever's turn it is. */
export function actingPlayer(state: GameState): PlayerId {
  if (state.pendingSearch) return state.pendingSearch.player;
  if (state.pendingChoice) return state.pendingChoice.player;
  if (state.pendingAttach) return state.pendingAttach.player;
  if (state.pendingConfirm) return state.pendingConfirm.player;
  if (state.phase === 'promotion' && state.pendingPromotions.length > 0) {
    return state.pendingPromotions[0];
  }
  return state.turn;
}
