import { useRef } from 'react';
import { useGameStore } from './store/gameStore';
import { MainMenu } from './ui/MainMenu';
import { PlayView } from './views/PlayView';
import { BoardView } from './views/BoardView';
import { DeckView } from './views/DeckView';

export default function App() {
  const view = useGameStore((s) => s.view);
  // A new game starts a fresh board, so nothing from the last game (animations, ghosts, banners) is left on screen.
  const gameSeed = useGameStore((s) => s.state.seed);
  // Switching animations off also starts the board afresh: whatever was hidden or held back while waiting its turn
  // (cards, ghosts, a face-down card, a hidden deck count) would otherwise never get its turn and stay that way.
  const animations = useGameStore((s) => s.animations);
  const wasOn = useRef(animations);
  const turnedOff = useRef(0);
  if (wasOn.current && !animations) turnedOff.current += 1;
  wasOn.current = animations;

  return (
    <div className="relative min-h-full bg-[#080a0f] text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_8%,rgba(245,158,11,0.10),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(56,189,248,0.10),transparent_45%)]" />
      <div
        className={`relative flex ${view === 'board' ? 'h-screen overflow-hidden' : 'min-h-screen'}`}
      >
        <MainMenu />
        <main
          className={`min-w-0 flex-1 px-6 md:px-10 ${view === 'board' ? 'overflow-hidden py-2' : 'overflow-y-auto py-8'}`}
        >
          {view === 'play' ? (
            <PlayView />
          ) : view === 'decks' ? (
            <DeckView />
          ) : (
            <BoardView key={`${gameSeed}-${turnedOff.current}`} />
          )}
        </main>
      </div>
    </div>
  );
}
