import { useState, type ReactNode } from 'react';

/**
 * The full-screen frame of an in-game popup: a light dim over the board (which still shows around the popup's own
 * opaque panel), with a button that hides the whole popup so the
 * board can be looked at (for example to decide what to pick), and brings it back again ("Return"). The popup keeps
 * its state while hidden. The button is pinned to the bottom right of the screen, a little in from the edge (the other buttons are on the right too), where it covers as little of the
 * board as possible, and the frame keeps that strip clear of the popup.
 */
export function PeekModal({
  label,
  onBackdropClick,
  children,
}: {
  label: string;
  /** A click on the backdrop itself (outside the popup's panel). */
  onBackdropClick?: () => void;
  children: ReactNode;
}) {
  const [peeking, setPeeking] = useState(false);
  return (
    <>
      {peeking ? null : (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 pb-14 sm:p-4 sm:pb-14"
          onClick={onBackdropClick}
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          {children}
        </div>
      )}
      <PeekButton peeking={peeking} onToggle={() => setPeeking((value) => !value)} />
    </>
  );
}

/**
 * The "View board" / "Return" button, pinned to the bottom right of the screen. PeekModal uses it, and so do the
 * prompt bars of card effects (which keep their picks while hidden).
 */
export function PeekButton({ peeking, onToggle }: { peeking: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={peeking}
      className="fixed bottom-4 right-6 z-[120] whitespace-nowrap rounded-full border border-amber-400/60 bg-surface px-4 py-2 text-xs font-bold uppercase tracking-wide text-amber-300 shadow-lg hover:bg-amber-400/10"
    >
      {peeking ? 'Return' : 'View board'}
    </button>
  );
}
