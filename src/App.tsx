import { useGameStore } from './store/gameStore';
import { MainMenu } from './ui/MainMenu';
import { PlayView } from './views/PlayView';
import { BoardView } from './views/BoardView';
import { DeckView } from './views/DeckView';

export default function App() {
  const view = useGameStore((s) => s.view);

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
          {view === 'play' ? <PlayView /> : view === 'decks' ? <DeckView /> : <BoardView />}
        </main>
      </div>
    </div>
  );
}
