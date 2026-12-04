import { CARD_DB } from '../cards/data';
import {
  canAttachEnergy,
  canAttachTool,
  canEvolve,
  canPlayBasicToBench,
  canPlayTrainer,
  canSetActive,
  type Action,
} from '../engine/actions';
import { handAbilityName, handAbilityUnavailableReason } from '../engine/abilities';
import { heldAttachable } from '../engine/choice';
import type { GameState } from '../engine/types';

/**
 * What a hand card does when dropped on the board, decided by the same engine rules the reducer uses
 * (so a drop target only accepts a legal move). Pure functions: see dragdrop.tsx for the UI side.
 *  - Energy or a Pokemon Tool onto one of your Pokemon: attach it.
 *  - An Evolution card onto the Pokemon it evolves from: evolve.
 *  - A Basic Pokemon onto your Bench: bench it.
 *  - An Item or Supporter onto the play zone, a Stadium onto the Stadium zone: play it.
 *  - During setup, a Basic Pokemon onto your Active spot: make it your Active.
 */

/** Which hand cards can be picked up. */
export function isDraggable(cardId: string): boolean {
  const card = CARD_DB[cardId];
  return Boolean(card);
}

export function isStadiumCard(cardId: string): boolean {
  return Boolean(CARD_DB[cardId]?.subtypes?.includes('Stadium'));
}

/** Cards played by dragging them to the play zone: Items and Supporters (not Tools or Stadiums). */
export function isPlayZoneCard(cardId: string): boolean {
  const card = CARD_DB[cardId];
  return (
    card?.supertype === 'Trainer' && !isStadiumCard(cardId) && !card.subtypes?.includes('Tool')
  );
}

/** What dropping `cardId` here would do, or null if it would do nothing. */
export type DropAction = (state: GameState, cardId: string) => Action | null;

export const dropOnPokemon =
  (target: 'active' | number): DropAction =>
  (state, cardId) => {
    // Energy cards held by a card effect (Crispin, Metal Maker) are dragged as "held:<index>,<index>,...".
    if (cardId.startsWith('held:')) {
      const [card, ...others] = cardId.slice('held:'.length).split(',').map(Number);
      const held = state.pendingAttach;
      return held?.player === 'player' && [card, ...others].every((i) => heldAttachable(held, i))
        ? {
            type: 'ResolveAttach',
            player: 'player',
            card,
            target,
            ...(others.length > 0 ? { others } : {}),
          }
        : null;
    }
    if (canAttachEnergy(state, 'player', cardId, target)) {
      return { type: 'AttachEnergy', player: 'player', cardId, target };
    }
    if (canAttachTool(state, 'player', cardId, target)) {
      return { type: 'AttachTool', player: 'player', cardId, target };
    }
    if (canEvolve(state, 'player', cardId, target)) {
      return { type: 'Evolve', player: 'player', cardId, target };
    }
    return null;
  };

export const dropOnBench: DropAction = (state, cardId) => {
  if (canPlayBasicToBench(state, 'player', cardId)) {
    return { type: 'PlayBasicToBench', player: 'player', cardId };
  }
  // A card whose Ability puts it onto the Bench from the hand (Excited Dive), when its condition is met.
  if (handAbilityName(cardId) && handAbilityUnavailableReason(state, 'player', cardId) === null) {
    return { type: 'UseAbilityFromHand', player: 'player', cardId };
  }
  return null;
};

const playTrainer =
  (belongs: (cardId: string) => boolean): DropAction =>
  (state, cardId) =>
    belongs(cardId) && canPlayTrainer(state, 'player', cardId)
      ? { type: 'UseTrainer', player: 'player', cardId }
      : null;

/** The play zone: Items and Supporters are played by dropping them here. */
export const dropOnPlayZone = playTrainer(isPlayZoneCard);

/** The Stadium zone: a Stadium is played by dropping it where it will sit. */
export const dropOnStadium = playTrainer(isStadiumCard);

export const dropOnActiveSpot: DropAction = (state, cardId) =>
  canSetActive(state, 'player', cardId) ? { type: 'SetActive', player: 'player', cardId } : null;
