import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/gameStore';
import { usePortrait } from '../ui/usePortrait';
import { BoardView } from '../views/BoardView';
import { resumeBattle, startBattle } from './battle';

export { resumeBattle, startBattle };

/** The board of the battle being played. It closes when the player leaves it, with the game kept for later. */
export function BattleScreen({ onLeave }: { onLeave: () => void }) {
  const view = useGameStore((s) => s.view);
  const setView = useGameStore((s) => s.setView);
  const seed = useGameStore((s) => s.state.seed);
  const animations = useGameStore((s) => s.animations);
  const portrait = usePortrait();
  // (Animations switched off: a fresh board, as in App.tsx, or what waited for its turn would stay hidden.)
  const wasOn = useRef(animations);
  const turnedOff = useRef(0);
  if (wasOn.current && !animations) turnedOff.current += 1;
  wasOn.current = animations;

  useEffect(() => {
    if (view !== 'board') onLeave();
  }, [view, onLeave]);

  // The browser's Back leaves the board, as the button does.
  useEffect(() => {
    const onAddress = () => {
      if (window.location.hash !== '#battle') setView('play');
    };
    window.addEventListener('hashchange', onAddress);
    return () => window.removeEventListener('hashchange', onAddress);
  }, [setView]);

  return (
    <div className="relative flex h-dvh overflow-hidden">
      <button
        type="button"
        onClick={() => setView('play')}
        aria-label="Back to the Journey"
        title="Back to the Journey. Your game is kept."
        className="ui-icon-btn fixed left-2 top-1 z-50 touch-manipulation after:absolute after:-inset-1.5"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4"
          aria-hidden
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <main
        className={`min-w-0 flex-1 overflow-hidden ${
          portrait ? 'px-1 pb-1 pt-9' : 'px-6 py-2 md:px-10'
        }`}
      >
        <BoardView key={`${seed}-${turnedOff.current}`} />
      </main>
    </div>
  );
}
