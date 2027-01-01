import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * The keyboard in a dialog: focus goes into it when it opens (to the element marked `data-autofocus`, else the dialog
 * itself), Tab stays inside, Escape closes it, and focus returns to what opened it. The dialog needs `tabIndex={-1}`.
 */
export function useDialogFocus<T extends HTMLElement>(onClose: () => void): RefObject<T> {
  const dialog = useRef<T>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const opener = document.activeElement;
    const box = dialog.current;
    (box?.querySelector<HTMLElement>('[data-autofocus]') ?? box)?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
      if (event.key !== 'Tab' || !box) return;
      const stops = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const leaves = event.shiftKey ? at <= 0 : at < 0 || at === stops.length - 1;
      if (!leaves) return;
      event.preventDefault();
      stops.at(event.shiftKey ? -1 : 0)?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  return dialog;
}
