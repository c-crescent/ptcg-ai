import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../ui/useDialogFocus';

/** Small pieces the Journey's screens share: icons, the progress bar and the question before something is lost. */

const ICONS = {
  home: 'M5 21V4M5 5h12l-2.5 4L17 13H5',
  shop: 'M5 8h14l-1 12H6L5 8ZM9 8V6a3 3 0 0 1 6 0v2',
  collection: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  decks: 'M8 3h11v14H8zM5 7v14h11',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  check: 'M20 6 9 17l-5-5',
};

export function Icon({
  name,
  className = 'h-5 w-5',
}: {
  name: keyof typeof ICONS;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** How much of something is done. The numbers stand in the text beside it. */
export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className="h-2 overflow-hidden rounded-full bg-white/10"
    >
      <div
        className="h-full origin-left bg-amber-400 transition-transform duration-500 motion-reduce:transition-none"
        style={{ transform: `scaleX(${max > 0 ? value / max : 0})` }}
      />
    </div>
  );
}

/** Asks before something is lost. The buttons say what they do; the safe one has the focus. */
export function ConfirmDialog({
  title,
  children,
  confirm,
  cancel,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const box = useDialogFocus<HTMLDivElement>(onCancel);
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={(event) => event.target === event.currentTarget && onCancel()}
    >
      <div
        ref={box}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-text"
        className="ui-panel w-full max-w-md bg-surface p-5 outline-none"
      >
        <h2 id="confirm-title" className="text-lg font-bold">
          {title}
        </h2>
        <p id="confirm-text" className="mt-1 text-sm text-slate-300">
          {children}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            data-autofocus
            onClick={onCancel}
            className="ui-btn-secondary min-h-11"
          >
            {cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="ui-btn min-h-11 border border-red-400/60 bg-red-500/15 text-red-200 hover:bg-red-500/30"
          >
            {confirm}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
