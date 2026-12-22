import { applyAction, type Action } from '../engine/actions';
import { CARD_DB } from '../cards/data';
import type { GameState, PlayerId } from '../engine/types';
import { actingPlayer, payRetreat } from './bot';
import { usableAttacks } from './situation';

/** True when `me` decides a main-phase move with nothing pending. */
export function isTurnDecision(state: GameState, me: PlayerId): boolean {
  return (
    state.phase === 'main' &&
    state.turn === me &&
    actingPlayer(state) === me &&
    !state.pendingChoice &&
    !state.pendingSearch &&
    !state.pendingAttach &&
    !state.pendingConfirm
  );
}

const slots = (state: GameState, me: PlayerId): ('active' | number)[] => [
  ...(state.players[me].active ? (['active'] as const) : []),
  ...state.players[me].bench.map((_, i) => i),
];

/**
 * Every move `me` can make now that the engine accepts, one per distinct outcome as a player reads it (two copies
 * of a card are one move; the same card onto two Pokemon of the same name are two). Retreats pay as the bot would.
 */
export function legalMoves(state: GameState, me: PlayerId): Action[] {
  const side = state.players[me];
  const tries: Action[] = [];
  const seen = new Set<string>();
  for (const cardId of side.hand) {
    const name = CARD_DB[cardId]?.name ?? cardId;
    if (seen.has(name)) continue;
    seen.add(name);
    tries.push(
      { type: 'PlayBasicToBench', player: me, cardId },
      { type: 'UseTrainer', player: me, cardId },
      { type: 'UseAbilityFromHand', player: me, cardId },
    );
    for (const target of slots(state, me))
      tries.push(
        { type: 'AttachEnergy', player: me, cardId, target },
        { type: 'AttachTool', player: me, cardId, target },
        { type: 'Evolve', player: me, cardId, target },
      );
  }
  for (const target of slots(state, me)) {
    const mon = target === 'active' ? side.active! : side.bench[target];
    (mon.card.abilities ?? []).forEach((_, abilityIndex) =>
      tries.push({ type: 'UseAbility', player: me, target, abilityIndex }),
    );
  }
  tries.push({ type: 'UseStadium', player: me });
  for (const entry of usableAttacks(state, me, false))
    tries.push({
      type: 'Attack',
      player: me,
      attackIndex: entry.index,
      ...(entry.benchSource !== undefined ? { benchSource: entry.benchSource } : {}),
    });
  side.bench.forEach((_, benchIndex) => {
    const retreat = { type: 'Retreat' as const, player: me, benchIndex };
    tries.push(payRetreat(state, retreat));
  });
  tries.push({ type: 'EndTurn', player: me });
  const out: Action[] = [];
  const keys = new Set<string>();
  for (const action of tries) {
    const key = JSON.stringify(
      'cardId' in action ? { ...action, cardId: CARD_DB[action.cardId]?.name } : action,
    );
    if (keys.has(key)) continue;
    let next: GameState;
    try {
      next = applyAction(state, action);
    } catch {
      continue;
    }
    if (next === state) continue;
    keys.add(key);
    out.push(action);
  }
  return out;
}
