import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';

/** How long a prompt takes to fade out (see `.anim-presence-out` in index.css). */
const FADE_OUT_MS = 250;

/**
 * Fades its content in when it appears and out when it goes. The content is whatever the caller renders from the
 * game state, which is gone the moment the prompt is answered, so the last content shown is kept (and made
 * unclickable) for the length of the fade. Opacity only: a transform here would make `fixed` children position
 * against this wrapper. With animations off it simply shows and hides.
 *
 * The fade-out is decided while rendering, not in an effect: an effect would let one frame through with nothing
 * on screen (the prompt gone, then back again to fade out), which shows up as a flash.
 */
export function Presence({
  children,
  className = '',
}: {
  children: ReactNode | null;
  /** Extra classes for the wrapper: the fade is an animation, which makes the wrapper a stacking context, so a
   * full-screen popup passes a `z-index` here to stay above the board. */
  className?: string;
}) {
  const animations = useGameStore((s) => s.animations);
  const last = useRef<ReactNode>(null);
  const shownAt = useRef(0);
  const hiding = useRef(false);
  const [, rerender] = useState(0);
  const visible = children !== null && children !== undefined && children !== false;
  if (visible) {
    if (last.current === null || shownAt.current === 0) shownAt.current = Date.now();
    last.current = children;
    hiding.current = false;
  } else if (last.current !== null && !hiding.current) {
    hiding.current = true;
    // Content that was only there for an instant (it appeared for the commit before the animation queue could hold
    // it back) must not flash again as a fade-out.
    if (Date.now() - shownAt.current < 200) last.current = null;
    shownAt.current = 0;
  }
  useEffect(() => {
    if (visible || last.current === null) return;
    const timer = setTimeout(() => {
      last.current = null;
      hiding.current = false;
      rerender((count) => count + 1);
    }, FADE_OUT_MS);
    return () => clearTimeout(timer);
  }, [visible]);
  if (visible) {
    return (
      <div className={`${animations ? 'anim-presence-in' : ''} w-full ${className}`}>
        {children}
      </div>
    );
  }
  if (animations && last.current !== null) {
    return (
      <div aria-hidden className={`anim-presence-out pointer-events-none w-full ${className}`}>
        {last.current}
      </div>
    );
  }
  return null;
}
