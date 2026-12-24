import { useRef } from 'react';
import { useGameStore } from './store/gameStore';
import { MainMenu } from './ui/MainMenu';
import { usePortrait } from './ui/usePortrait';
import { PlayView } from './views/PlayView';
import { BoardView } from './views/BoardView';
import { HistoryView } from './views/HistoryView';
import { DeckView } from './views/DeckView';
import { TournamentView } from './views/TournamentView';

export default function App() {
  const view = useGameStore((s) => s.view);
  const decksNotSaved = useGameStore((s) => s.decksNotSaved);
  const dismissDecksNotSaved = useGameStore((s) => s.dismissDecksNotSaved);
  // Upright phones: a top bar holds the menu and log buttons above the board.
  const portrait = usePortrait();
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
    <div className="relative min-h-full bg-ink text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_8%,rgba(245,158,11,0.10),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(56,189,248,0.10),transparent_45%)]" />
      <div
        className={`relative flex ${view === 'board' ? 'h-dvh overflow-hidden' : 'min-h-screen'}`}
      >
        <MainMenu />
        <main
          className={`min-w-0 flex-1 ${
            view === 'board'
              ? portrait
                ? 'overflow-hidden px-1 pb-1 pt-9'
                : 'overflow-hidden px-6 py-2 md:px-10'
              : 'overflow-y-auto px-4 pb-8 pt-12 md:px-10 md:py-8'
          }`}
        >
          {view === 'play' ? (
            <PlayView />
          ) : view === 'decks' ? (
            <DeckView />
          ) : view === 'tournament' ? (
            <TournamentView />
          ) : view === 'history' ? (
            <HistoryView />
          ) : (
            <BoardView key={`${gameSeed}-${turnedOff.current}`} />
          )}
        </main>
      </div>
      {decksNotSaved && (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-lg items-center gap-3 rounded-lg border border-red-400/60 bg-slate-950 p-3 text-sm text-red-200"
        >
          <p className="flex-1">
            Your browser could not save your deck change: its storage is full or blocked. The change is lost when you
            close this page.
          </p>
          <button type="button" onClick={dismissDecksNotSaved} className="ui-btn-secondary">
            OK
          </button>
        </div>
      )}
    </div>
  );
}
