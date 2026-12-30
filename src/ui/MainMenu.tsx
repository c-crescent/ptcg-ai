import { useEffect, useState, type ReactNode } from 'react';
import { version } from '../../package.json';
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

function HistoryIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M10 9l5 3-5 3z" fill="currentColor" />
    </svg>
  );
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8M10 17h4" />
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
  { id: 'tournament', label: 'Tournament', hint: 'Swiss & knockout', icon: <TrophyIcon /> },
  { id: 'decks', label: 'Decks', hint: 'Build & edit', icon: <DecksIcon /> },
  { id: 'history', label: 'History', hint: 'Games & replays', icon: <HistoryIcon /> },
];

/**
 * Navigation panel. `expanded` only changes its width and fades the labels in or out, so the icons
 * stay put while it animates. `className` positions it; `onNavigate` fires after a nav click.
 */
function Nav({
  className,
  expanded,
  onToggle,
  onNavigate,
}: {
  className: string;
  expanded: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
}) {
  const view = useGameStore((s) => s.view);
  const setView = useGameStore((s) => s.setView);
  const fade = `whitespace-nowrap transition-opacity duration-200 ${expanded ? 'opacity-100 delay-75' : 'pointer-events-none opacity-0'}`;
  const brand = (
    <>
      <span className="flex h-8 w-[34px] shrink-0 items-center justify-center">
        <Logo />
      </span>
      <span className={`text-left ${fade}`}>
        <span className="ui-eyebrow block text-amber-300">Pokémon TCG</span>
        <span className="block text-sm font-bold leading-tight text-slate-100">
          Sim <span className="text-slate-400">/ AI</span>
        </span>
      </span>
    </>
  );
  const brandClass = 'mb-8 flex select-none items-center gap-3 rounded-lg';
  return (
    <aside className={className}>
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={expanded ? 'Collapse menu' : 'Expand menu'}
          aria-expanded={expanded}
          title={expanded ? 'Collapse menu' : 'Expand menu'}
          className={`${brandClass} hover:bg-white/5`}
        >
          {brand}
        </button>
      ) : (
        <div className={brandClass}>{brand}</div>
      )}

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
              title={expanded ? undefined : item.label}
              aria-label={item.label}
              className={`flex items-center gap-3 rounded-lg border py-1.5 text-left transition-colors ${
                active
                  ? 'border-amber-400/60 bg-amber-400/10 text-amber-300'
                  : 'border-transparent text-slate-400 hover:border-white/15 hover:bg-white/5 hover:text-slate-100'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center">{item.icon}</span>
              <span className={`min-w-0 ${fade}`}>
                <span className="block text-sm font-bold uppercase tracking-wide">{item.label}</span>
                <span className={`block text-xs ${active ? 'text-amber-200' : 'text-slate-400'}`}>
                  {item.hint}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className={`mt-auto px-1 text-xs text-slate-400 ${fade}`}>Version {version}</div>
    </aside>
  );
}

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
        <Nav
          expanded
          className="flex h-screen w-56 flex-col border-r border-white/10 bg-surface/95 px-3 pb-5 pt-12 backdrop-blur-sm"
          onNavigate={() => setOpen(false)}
        />
      </div>
    </>
  );
}

export function MainMenu() {
  const view = useGameStore((s) => s.view);
  // Phones: no room for a sidebar, so every view uses the drawer.
  const narrow = useNarrow();
  // Slim by default on every screen; the player opens the full panel by clicking the logo.
  const [expanded, setExpanded] = useState(false);

  if (view === 'board' || narrow) return <BoardDrawer />;

  return (
    <Nav
      expanded={expanded}
      onToggle={() => setExpanded((current) => !current)}
      className={`sticky top-0 flex h-screen shrink-0 flex-col overflow-hidden border-r border-white/10 bg-surface/80 px-[9px] py-5 backdrop-blur-sm transition-[width] duration-300 ease-in-out ${
        expanded ? 'w-56' : 'w-14'
      }`}
    />
  );
}
