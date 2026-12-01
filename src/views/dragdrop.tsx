import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type DragEvent,
} from 'react';
import { useGameStore } from '../store/gameStore';
import type { DropAction } from './dropActions';
export {
  dropOnActiveSpot,
  dropOnBench,
  dropOnPlayZone,
  dropOnPokemon,
  dropOnStadium,
  isDraggable,
  isPlayZoneCard,
  isStadiumCard,
  type DropAction,
} from './dropActions';

/**
 * Drag and drop for the player's hand. A card is picked up from the hand; every place it could go
 * lights up, and dropping it there plays it. What a drop does is decided by the same engine rules
 * the reducer uses, so a drop target only highlights (and only accepts) a legal move:
 *  - Energy or a Pokemon Tool onto one of your Pokemon: attach it.
 *  - An Evolution card onto the Pokemon it evolves from: evolve.
 *  - A Basic Pokemon onto your Bench: bench it.
 *  - During setup, a Basic Pokemon onto your Active spot: make it your Active.
 * Retreating is not done by dragging (it needs choices; it lives in the Active Pokemon's popup).
 */

export interface DragContextValue {
  /** Card id of the hand card being dragged, if any. */
  dragging: string | null;
  setDragging: (cardId: string | null) => void;
}

export const DragContext = createContext<DragContextValue>({
  dragging: null,
  setDragging: () => {},
});

/**
 * Makes an element a drop target. `valid` is true while a card that could legally be dropped here is
 * being dragged; `over` while it is also under the pointer. Spread `handlers` on the element. A target
 * that cannot take the card does not call preventDefault, so the drop bubbles to the one behind it
 * (e.g. a Basic dropped on a benched Pokemon lands on the Bench).
 */
export function useDropTarget(getAction: DropAction) {
  const { dragging, setDragging } = useContext(DragContext);
  const state = useGameStore((s) => s.state);
  const dispatch = useGameStore((s) => s.dispatch);
  const [over, setOver] = useState(false);

  useEffect(() => {
    if (dragging === null) setOver(false);
  }, [dragging]);

  const action = dragging !== null ? getAction(state, dragging) : null;
  const valid = action !== null;

  return {
    valid,
    over: over && valid,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (!valid) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      },
      onDragEnter: () => {
        if (valid) setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        if (!(event.currentTarget as Node).contains(event.relatedTarget as Node | null))
          setOver(false);
      },
      onDrop: (event: DragEvent) => {
        if (!action) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        setDragging(null);
        dispatch(action);
      },
    },
  };
}

/** Outline for a drop target: faint while a legal card is being dragged, bright under the pointer. */
export function dropHighlight(valid: boolean, over: boolean): CSSProperties {
  if (!valid) return {};
  return {
    outline: over ? '2px solid rgb(251 191 36)' : '2px solid rgb(251 191 36 / 0.4)',
    outlineOffset: 2,
    borderRadius: 8,
    backgroundColor: over ? 'rgb(251 191 36 / 0.12)' : undefined,
  };
}
