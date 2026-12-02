import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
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

/**
 * Touch screens do not fire HTML5 drag events for a finger, so a hand card is dragged by hand: press it and
 * move (a tap still taps), a copy of the card follows the finger, and the drop targets are driven by
 * synthetic `dragenter` / `dragover` / `dragleave` / `drop` events sent to whatever is under the card, so
 * `useDropTarget` works the same for a finger and for a mouse.
 */
const MOVE_THRESHOLD = 8;
/** The card is drawn this far above the finger, so the finger does not hide where it will land. */
const LIFT = 56;
/** Set while a finger is (or just was) on a card; the browser's own drag, if it also starts, is ignored. */
let touchActive = false;
export const touchDragActive = () => touchActive;

function sendDragEvent(
  type: string,
  target: Element,
  x: number,
  y: number,
  transfer: DataTransfer,
  related: Element | null = null,
): boolean {
  return target.dispatchEvent(
    new DragEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      dataTransfer: transfer,
      relatedTarget: related,
    }),
  );
}

export function beginTouchDrag(
  event: ReactPointerEvent<HTMLElement>,
  cardId: string,
  hooks: { onStart: () => void; onEnd: () => void },
): void {
  if (event.pointerType !== 'touch' || !event.isPrimary) return;
  touchActive = true;
  const source = event.currentTarget;
  const startX = event.clientX;
  const startY = event.clientY;
  const rect = source.getBoundingClientRect();
  let ghost: HTMLElement | null = null;
  let over: Element | null = null;
  let accepts = false;
  const transfer = new DataTransfer();
  transfer.setData('text/plain', cardId);

  const place = (x: number, y: number) => {
    if (!ghost) return;
    ghost.style.left = `${x - rect.width / 2}px`;
    ghost.style.top = `${y - LIFT - rect.height / 2}px`;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < MOVE_THRESHOLD) return;
      ghost = source.cloneNode(true) as HTMLElement;
      Object.assign(ghost.style, {
        position: 'fixed',
        margin: '0',
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        pointerEvents: 'none',
        zIndex: '200',
        opacity: '0.92',
        transform: 'scale(1.1) rotate(-3deg)',
        boxShadow: '0 12px 30px rgb(0 0 0 / 0.6)',
      });
      document.body.appendChild(ghost);
      hooks.onStart();
    }
    place(e.clientX, e.clientY);
    const x = e.clientX;
    const y = e.clientY - LIFT;
    const target = document.elementFromPoint(x, y);
    if (target !== over) {
      if (over) sendDragEvent('dragleave', over, x, y, transfer, target);
      if (target) sendDragEvent('dragenter', target, x, y, transfer, over);
      over = target;
    }
    // Like a browser, a drop is only offered where the last dragover was cancelled (accepted).
    accepts = over ? !sendDragEvent('dragover', over, x, y, transfer) : false;
  };
  const finish = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    const dropped = ghost !== null;
    if (ghost && over) {
      if (accepts && e.type === 'pointerup') {
        sendDragEvent('drop', over, e.clientX, e.clientY - LIFT, transfer);
      } else {
        sendDragEvent('dragleave', over, e.clientX, e.clientY - LIFT, transfer);
      }
    }
    ghost?.remove();
    ghost = null;
    if (dropped) {
      hooks.onEnd();
      // The click that follows a drag's release is not a tap on the card.
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 400);
    }
    setTimeout(() => (touchActive = false), 500);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
}
