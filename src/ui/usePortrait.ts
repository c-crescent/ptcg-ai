import { useSyncExternalStore } from 'react';

/** A phone held upright: the board switches to its stacked portrait layout. */
export const PORTRAIT_QUERY = '(orientation: portrait) and (max-width: 820px)';

/** Too narrow for the menu sidebar (Tailwind's md breakpoint). */
export const NARROW_QUERY = '(max-width: 767px)';

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches,
    () => false,
  );
}

export function usePortrait(): boolean {
  return useMediaQuery(PORTRAIT_QUERY);
}

export function useNarrow(): boolean {
  return useMediaQuery(NARROW_QUERY);
}

/** A phone held sideways: the wide board layout, with little height to spare. */
export function useShort(): boolean {
  return useMediaQuery('(orientation: landscape) and (max-height: 500px)');
}
