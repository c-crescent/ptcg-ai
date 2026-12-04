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

function ReplayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M10 9l5 3-5 3z" fill="currentColor" />
    </svg>
  );
}

/** The brand mark: a card back's ring, as on the board. */
function Logo() {
  return (
    <span className="flex h-8 w-6 shrink-0 items-center justify-center rounded-md border border-white/15 bg-gradient-to-br from-slate-700 to-slate-900 shadow">
      <span className="h-2.5 w-2.5 rounded-full border border-amber-400/80" />
    </span>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4" aria-hidden>
      {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
    </svg>
  );
}

const ITEMS: { id: View; label: string; hint: string; icon: ReactNode }[] = [
  { id: 'play', label: 'Play', hint: 'Battle the AI', icon: <PlayIcon /> },
  { id: 'decks', label: 'Decks', hint: 'Build & edit', icon: <DecksIcon /> },
  { id: 'replay', label: 'Replay', hint: 'Watch a game log', icon: <ReplayIcon /> },
];

/** Full navigation panel. `className` positions it; `onNavigate` fires after a nav click. */
function ExpandedNav({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const view = useGameStore((s) => s.view);
  const setView = useGameStore((s) => s.setView);
  return (
    <aside className={className}>
      <div className="mb-8 flex select-none items-center gap-2.5 px-2">
        <Logo />
        <div>
          <div className="ui-eyebrow text-amber-300">Pokémon TCG</div>
          <div className="text-sm font-bold leading-tight text-slate-100">
            Sim <span className="text-slate-500">/ AI</span>
          </div>
        </div>
      </div>

      <nav className="flex flex-col gap-1">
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
              className={`flex items-center gap-3 rounded-lg border px-2 py-2 text-left transition-colors ${
                active
                  ? 'border-amber-400/60 bg-amber-400/10 text-amber-300'
                  : 'border-transparent text-slate-400 hover:border-white/15 hover:bg-white/5 hover:text-slate-100'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center">{item.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-bold uppercase tracking-wide">{item.label}</span>
                <span className={`block text-[11px] ${active ? 'text-amber-200/70' : 'text-slate-500'}`}>
                  {item.hint}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto px-2 text-[10px] uppercase tracking-wider text-slate-600">v0.1 · local</div>
    </aside>
  );
}

const EXPANDED_CLASS =
  'sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-white/10 bg-surface/80 px-3 py-5 backdrop-blur-sm';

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
        className={`ui-icon-btn fixed left-2 top-1 z-50 ${open ? 'border-amber-400/60 text-amber-300' : ''}`}
      >
        <MenuIcon open={open} />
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
          className="flex h-screen w-56 flex-col border-r border-white/10 bg-surface/95 px-3 pb-5 pt-12 backdrop-blur-sm"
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
      <aside className="sticky top-0 flex h-screen w-14 shrink-0 flex-col items-center border-r border-white/10 bg-surface/80 py-5 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setView('play')}
          aria-label="Pokémon TCG Simulator"
          className="mb-8"
        >
          <Logo />
        </button>
        <nav className="flex flex-col gap-1">
          {ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                title={item.label}
                aria-label={item.label}
                className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                  active
                    ? 'border-amber-400/60 bg-amber-400/10 text-amber-300'
                    : 'border-transparent text-slate-400 hover:border-white/15 hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </nav>
        <div className="mt-auto text-[9px] uppercase tracking-wider text-slate-600">v0.1</div>
      </aside>
    );
  }

  return <ExpandedNav className={EXPANDED_CLASS} />;
}
