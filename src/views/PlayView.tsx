import { useMemo, useState } from 'react';
import { useGameStore, type SavedDeck } from '../store/gameStore';
import { deckListText, parseDeckList } from '../cards/decklist';
import { OPPONENT_DECKS } from '../opponents';

export function PlayView() {
  const savedDecks = useGameStore((s) => s.savedDecks);
  const setView = useGameStore((s) => s.setView);
  const createDeck = useGameStore((s) => s.createDeck);
  const startBattle = useGameStore((s) => s.startBattle);

  const decks = useMemo(
    () => [...savedDecks].sort((a, b) => a.name.localeCompare(b.name)),
    [savedDecks],
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId =
    selectedId && decks.some((deck) => deck.id === selectedId)
      ? selectedId
      : (decks[0]?.id ?? null);

  const [selectedOpponentId, setSelectedOpponentId] = useState<string | null>(null);
  const activeOpponentId =
    selectedOpponentId && OPPONENT_DECKS.some((deck) => deck.id === selectedOpponentId)
      ? selectedOpponentId
      : (OPPONENT_DECKS[0]?.id ?? null);

  const selectedPlayerDeck = decks.find((deck) => deck.id === activeId) ?? null;
  const selectedBotDeck = OPPONENT_DECKS.find((deck) => deck.id === activeOpponentId) ?? null;

  const [importOpen, setImportOpen] = useState(false);
  const [importName, setImportName] = useState('');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [viewDeck, setViewDeck] = useState<SavedDeck | null>(null);
  const [copied, setCopied] = useState(false);

  const openImport = () => {
    setImportName('');
    setImportText('');
    setImportError(null);
    setViewDeck(null);
    setImportOpen(true);
  };

  const saveImport = () => {
    const cards = parseDeckList(importText);
    if (cards.length === 0) {
      setImportError('No recognizable cards found.');
      return;
    }
    const id = createDeck(importName.trim() || 'Imported Deck', cards);
    if (id) setSelectedId(id);
    setImportOpen(false);
    setImportName('');
    setImportText('');
    setImportError(null);
  };

  const openViewDeck = (deck: SavedDeck) => {
    setViewDeck(deck);
    setImportOpen(false);
    setCopied(false);
  };

  const closeModal = () => {
    setImportOpen(false);
    setViewDeck(null);
    setImportError(null);
    setCopied(false);
  };

  const viewing = viewDeck !== null;
  const modalOpen = importOpen || viewing;
  const viewCards = viewDeck ? deckListText(viewDeck.cards) : '';

  const copyView = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard
        .writeText(viewCards)
        .then(() => setCopied(true))
        .catch(() => setCopied(false));
    }
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 lg:h-[calc(100vh-4rem)]">
      <header>
        <h1 className="text-3xl font-black uppercase tracking-tight">Play</h1>
        <p className="text-sm text-slate-400">Select a deck to battle with.</p>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
        {/* Left: user deck selection */}
        <section className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="mb-3 flex h-8 items-center px-1">
            <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-300">
              My decks ({decks.length})
            </h2>
            <button
              type="button"
              onClick={openImport}
              className="ml-auto rounded-md border border-amber-400/60 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-300 transition-colors hover:bg-amber-400/15"
            >
              Import
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {decks.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/10 p-6 text-center">
                <p className="text-sm text-slate-400">You don&apos;t have any saved decks yet.</p>
                <button
                  type="button"
                  onClick={() => setView('decks')}
                  className="rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-bold uppercase tracking-wide text-slate-950 transition-colors hover:bg-amber-300"
                >
                  Build a deck
                </button>
              </div>
            ) : (
              <ul className="space-y-2">
                {decks.map((deck) => {
                  const active = deck.id === activeId;
                  return (
                    <li key={deck.id}>
                      <div
                        className={`flex items-center rounded-xl border transition-colors ${
                          active
                            ? 'border-amber-400 bg-amber-400/10'
                            : 'border-white/10 bg-white/[0.02] hover:border-white/30'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedId(deck.id)}
                          aria-pressed={active}
                          className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3 text-left"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-base font-semibold text-slate-100">
                              {deck.name}
                            </div>
                            <div className="text-xs text-slate-400">{deck.cards.length} cards</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => openViewDeck(deck)}
                          aria-label={`View ${deck.name} deck list`}
                          className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/15 text-slate-300 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white"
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
                            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Center: start battle */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            aria-label="Start battle"
            onClick={() => {
              if (!selectedPlayerDeck || !selectedBotDeck) return;
              startBattle(selectedPlayerDeck.cards, selectedBotDeck.cards);
            }}
            disabled={
              !selectedPlayerDeck ||
              !selectedBotDeck ||
              selectedPlayerDeck.cards.length === 0 ||
              selectedBotDeck.cards.length === 0
            }
            className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg transition-transform hover:scale-105 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 h-7 w-7" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          </button>
        </div>

        {/* Right: bot deck selection */}
        <section className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="mb-3 flex h-8 items-center px-1">
            <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-300">
              Bot decks ({OPPONENT_DECKS.length})
            </h2>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {OPPONENT_DECKS.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-400">
                No bot decks found.
              </div>
            ) : (
              <ul className="space-y-2">
                {OPPONENT_DECKS.map((deck) => {
                  const active = deck.id === activeOpponentId;
                  return (
                    <li key={deck.id}>
                      <div
                        className={`flex items-center rounded-xl border transition-colors ${
                          active
                            ? 'border-amber-400 bg-amber-400/10'
                            : 'border-white/10 bg-white/[0.02] hover:border-white/30'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedOpponentId(deck.id)}
                          aria-pressed={active}
                          className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-base font-semibold text-slate-100">
                              {deck.name}
                            </div>
                            {deck.ai.tagline && (
                              <div className="truncate text-xs text-slate-400">
                                {deck.ai.tagline}
                              </div>
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => openViewDeck(deck)}
                          aria-label={`View ${deck.name} deck list`}
                          className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/15 text-slate-300 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white"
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
                            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onPointerDown={closeModal}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-white/10 bg-slate-900 p-4 shadow-2xl"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-300">
                {viewing ? 'Deck list' : 'Quick import'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
                className="text-slate-400 transition-colors hover:text-white"
              >
                ✕
              </button>
            </div>

            <label className="mt-3 block text-xs uppercase tracking-wide text-slate-400">
              Deck name
            </label>
            <input
              value={viewing ? (viewDeck?.name ?? '') : importName}
              onChange={(event) => setImportName(event.target.value)}
              readOnly={viewing}
              placeholder="Deck name"
              maxLength={60}
              className={`mt-1 w-full rounded-md border border-white/10 bg-black/40 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-amber-400/70 ${
                viewing ? 'cursor-default opacity-80 focus:border-white/10' : ''
              }`}
            />

            <label className="mt-3 block text-xs uppercase tracking-wide text-slate-400">
              Deck list
            </label>
            <textarea
              value={viewing ? viewCards : importText}
              onChange={(event) => {
                setImportText(event.target.value);
                setImportError(null);
              }}
              readOnly={viewing}
              rows={12}
              spellCheck={false}
              placeholder="4 Abra TWM 80"
              className={`mt-1 w-full resize-none rounded-md border border-white/10 bg-black/40 p-2 font-mono text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-amber-400/70 ${
                viewing ? 'cursor-default opacity-80 focus:border-white/10' : ''
              }`}
            />
            {!viewing && importError && <p className="mt-1 text-xs text-red-400">{importError}</p>}

            <div className="mt-3 flex items-center gap-2">
              {viewing ? (
                <>
                  <button
                    type="button"
                    onClick={copyView}
                    className="rounded-md border border-white/15 px-3 py-1.5 text-sm text-slate-200 transition-colors hover:bg-white/10"
                  >
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="ml-auto rounded-md bg-amber-400 px-3 py-1.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
                  >
                    Close
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="ml-auto rounded-md border border-white/15 px-3 py-1.5 text-sm text-slate-200 transition-colors hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveImport}
                    className="rounded-md bg-amber-400 px-3 py-1.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
                  >
                    Save deck
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
