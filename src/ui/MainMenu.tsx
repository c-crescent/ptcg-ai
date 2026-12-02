import { useEffect, useState, type ReactNode } from 'react';
import { useNarrow } from './usePortrait';
import { useGameStore, type View } from '../store/gameStore';

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function DecksIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden
    >
      <rect x="3" y="5" width="12" height="16" rx="2" />
      <path d="M9 3h10a2 2 0 0 1 2 2v14" />
    </svg>
  );
}

const ITEMS: { id: View; label: string; hint: string; icon: ReactNode }[] = [
  { id: 'play', label: 'Play', hint: 'Battle the AI', icon: <PlayIcon /> },
  { id: 'decks', label: 'Decks', hint: 'Build & edit', icon: <DecksIcon /> },
];

/** Full navigation panel. `className` positions it; `onNavigate` fires after a nav click. */
function ExpandedNav({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const view = useGameStore((s) => s.view);
  const setView = useGameStore((s) => s.setView);
  return (
    <aside className={className}>
      <div className="mb-14 select-none">
        <div className="text-[10px] font-semibold uppercase tracking-[0.35em] text-amber-400">
          Pokémon TCG
        </div>
        <div className="mt-1 text-2xl font-black uppercase leading-none tracking-tight">
          Sim<span className="text-slate-500"> / AI</span>
        </div>
      </div>

      <nav className="flex flex-col gap-2">
        {ITEMS.map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                onNavigate?.();
              }}
              className={`group relative flex flex-col items-start py-2 text-left transition-colors ${
                active ? 'text-white' : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              <span
                className={`absolute -left-6 top-1/2 h-9 w-1 -translate-y-1/2 rounded-r transition-all ${
                  active ? 'bg-amber-400' : 'bg-transparent group-hover:bg-white/20'
                }`}
              />
              <span className="text-4xl font-black uppercase leading-none tracking-tight">
                {item.label}
              </span>
              <span
                className={`mt-1 text-[10px] uppercase tracking-[0.25em] ${
                  active ? 'text-amber-400' : 'text-slate-600'
                }`}
              >
                {item.hint}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto text-[10px] uppercase tracking-[0.25em] text-slate-600">
        v0.1 · local
      </div>
    </aside>
  );
}

const EXPANDED_CLASS =
  'sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-white/5 bg-black/40 px-6 py-10 backdrop-blur-sm';

/** Board view: no sidebar in the layout; the logo slides a drawer in over the board. */
function BoardDrawer() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label="Pokémon TCG Simulator menu"
        aria-expanded={open}
        className="fixed left-2 top-2 z-50 flex h-7 w-7 items-center justify-center rounded-md bg-amber-400 text-slate-950 transition-colors hover:bg-amber-300"
      >
        <span className="text-sm font-black">P</span>
      </button>
      <div
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-30 bg-black/50 transition-opacity duration-200 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <div
        className={`fixed left-0 top-0 z-40 transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-hidden={!open}
      >
        <ExpandedNav
          className="flex h-screen w-64 flex-col border-r border-white/5 bg-[#080a0f]/95 px-6 py-10 backdrop-blur-sm"
          onNavigate={() => setOpen(false)}
        />
      </div>
    </>
  );
}

export function MainMenu() {
  const view = useGameStore((s) => s.view);
  const setView = useGameStore((s) => s.setView);
  // Phones: no room for a sidebar, so every view uses the drawer.
  const narrow = useNarrow();

  if (view === 'board' || narrow) return <BoardDrawer />;

  if (view !== 'play') {
    return (
      <aside className="sticky top-0 flex h-screen w-16 shrink-0 flex-col items-center border-r border-white/5 bg-black/40 py-6 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setView('decks')}
          aria-label="Pokémon TCG Simulator"
          className="mb-8 flex h-8 w-8 items-center justify-center rounded-md bg-amber-400 text-slate-950"
        >
          <span className="text-sm font-black">P</span>
        </button>
        <nav className="flex flex-col gap-2">
          {ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                title={item.label}
                aria-label={item.label}
                className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                  active
                    ? 'border-amber-400 bg-amber-400/10 text-amber-300'
                    : 'border-white/10 text-slate-400 hover:border-white/30 hover:text-white'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </nav>
        <div className="mt-auto text-[9px] uppercase tracking-widest text-slate-600">v0.1</div>
      </aside>
    );
  }

  return <ExpandedNav className={EXPANDED_CLASS} />;
}
