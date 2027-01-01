import { useEffect, useMemo, useRef, useState } from 'react';
import { CloseButton } from '../ui/CloseButton';
import {
  BurgerIcon,
  CardFace,
  CardTile,
  CheckIcon,
  FILTER_LABEL,
  FILTERS,
  SORT_OPTIONS,
  findCards,
  type FilterKey,
  type SortKey,
} from '../ui/cardParts';
import { DECK_SIZE, MAX_COPIES, checkDeckRules } from '../cards/deckRules';
import { CARD_DB } from '../cards/data';
import { deckListText, readDeckList, unmatchedText } from '../cards/decklist';
import { usePortrait } from '../ui/usePortrait';
import type { CardDef } from '../engine/types';

interface NamedDeck {
  id: string;
  name: string;
  cards: string[];
}

/** What the deck builder edits: the main game's decks (`DeckView.tsx`) or the Journey's (`src/journey/JourneyDecks.tsx`). */
export interface DeckBuilderSource {
  deck: string[];
  deckName: string;
  savedDecks: NamedDeck[];
  currentDeckId: string | null;
  deckBaseline: { name: string; cards: string[] };
  deckHistory: string[][];
  /** The cards to build with and to import. */
  cards: CardDef[];
  /** Decks to look at and copy: the bots' ones, or the Journey's Battle Decks. */
  botDecks: readonly NamedDeck[];
  /** What those are called in the deck menu and beside the name of an open one. */
  readOnlyLabel?: { group: string; tag: string };
  /** Journey Mode: how many copies of a card the player has (Infinity for Basic Energy). Without it, every card is there. */
  owned?: (card: CardDef) => number;
  addCard: (cardId: string) => void;
  removeCard: (cardId: string) => void;
  clearDeck: () => void;
  importDeckCards: (cards: string[]) => void;
  setDeckName: (name: string) => void;
  saveDeck: () => void;
  undoDeck: () => void;
  loadDeck: (id: string) => void;
  deleteDeck: (id: string) => void;
  newDeck: () => void;
  createDeck: (name: string, cards: string[]) => string | null;
}

/** "in the deck / owned"; only what is in the deck for Basic Energy. */
const ownedLabel = (owned: number, inDeck: number): string | undefined =>
  Number.isFinite(owned) ? `${inDeck}/${owned}` : undefined;

export function DeckBuilder({
  builder,
  height,
}: {
  builder: DeckBuilderSource;
  height?: { wide: string; portrait: string };
}) {
  const {
    deck: storeDeck,
    deckName,
    savedDecks,
    currentDeckId,
    deckBaseline,
    deckHistory,
    cards,
    botDecks,
    owned,
    readOnlyLabel = { group: 'Bot decks · read-only', tag: 'Bot · read-only' },
    addCard,
    removeCard,
    clearDeck,
    importDeckCards,
    setDeckName,
    saveDeck,
    undoDeck,
    loadDeck,
    deleteDeck,
    newDeck,
    createDeck,
  } = builder;
  // A bot deck open for viewing. It is shown instead of the deck being edited, which stays untouched in the store.
  const [botDeckId, setBotDeckId] = useState<string | null>(null);
  const botDeck = botDecks.find((candidate) => candidate.id === botDeckId) ?? null;
  const readOnly = botDeck !== null;
  const deck = botDeck ? botDeck.cards : storeDeck;
  const [showMissing, setShowMissing] = useState(false);

  const portrait = usePortrait();
  const [tab, setTab] = useState<'deck' | 'cards'>('deck');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetDrag, setSheetDrag] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const dragStartY = useRef(0);
  const [focusedId, setFocusedId] = useState<string | null>(deck[0] ?? null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('Name');
  // Toggle chips: a card shows if it matches any chip that is on; with none on, every card shows.
  const [filters, setFilters] = useState<FilterKey[]>([]);
  const toggleFilter = (key: FilterKey) =>
    setFilters((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    );

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(deckName);
  const cancelRenameRef = useRef(false);
  const [deckMenuOpen, setDeckMenuOpen] = useState(false);
  const deckMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!deckMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (deckMenuRef.current && !deckMenuRef.current.contains(event.target as Node)) {
        setDeckMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [deckMenuOpen]);

  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<'import' | 'export' | null>(null);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  /** The player was told about lines with no card: the next import leaves them out. */
  const [skipUnmatched, setSkipUnmatched] = useState(false);
  const [exportText, setExportText] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!optionsOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(event.target as Node)) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [optionsOpen]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const id of deck) map.set(id, (map.get(id) ?? 0) + 1);
    return map;
  }, [deck]);

  const nameCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const id of deck) {
      const name = CARD_DB[id]?.name;
      if (name) map.set(name, (map.get(name) ?? 0) + 1);
    }
    return map;
  }, [deck]);

  const deckEntries = useMemo(() => {
    const seen = new Set<string>();
    const entries: { id: string; card: CardDef; count: number }[] = [];
    for (const id of deck) {
      if (seen.has(id)) continue;
      seen.add(id);
      const card = CARD_DB[id];
      if (card) entries.push({ id, card, count: counts.get(id) ?? 0 });
    }
    return entries;
  }, [deck, counts]);

  const focused = focusedId ? CARD_DB[focusedId] : undefined;
  const focusedCount = focused ? (counts.get(focused.id) ?? 0) : 0;

  const { issues: ruleIssues, flaggedIds } = useMemo(() => {
    const report = checkDeckRules(deck);
    if (!owned) return report;
    // Journey Mode: an imported list may ask for more copies than the player owns.
    const issues = [...report.issues];
    const flagged = new Set(report.flaggedIds);
    let missing = 0;
    for (const [id, count] of counts) {
      const short = count - owned(CARD_DB[id]);
      if (short <= 0) continue;
      missing += short;
      flagged.add(id);
    }
    if (missing > 0) issues.push(`${missing} card${missing === 1 ? '' : 's'} you don't own`);
    return { issues, flaggedIds: flagged };
  }, [deck, counts, owned]);

  const hasBasic = deck.some((id) => {
    const card = CARD_DB[id];
    return card?.supertype === 'Pokemon' && (card.subtypes ?? []).includes('Basic');
  });
  const ready = deck.length === DECK_SIZE && hasBasic && ruleIssues.length === 0;

  const canAdd = (card: CardDef): boolean => {
    if (card.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic')) return true;
    if (owned && (counts.get(card.id) ?? 0) >= owned(card)) return false;
    return (nameCounts.get(card.name) ?? 0) < MAX_COPIES;
  };

  const results = useMemo(
    () =>
      findCards(
        owned && !showMissing
          ? cards.filter((card) => owned(card) > 0 || counts.has(card.id))
          : cards,
        query,
        filters,
        sort,
      ),
    [cards, owned, showMissing, counts, query, sort, filters],
  );

  const overBy = deck.length - DECK_SIZE;

  const dirty =
    deckName !== deckBaseline.name ||
    storeDeck.length !== deckBaseline.cards.length ||
    storeDeck.some((id, index) => id !== deckBaseline.cards[index]);
  const canUndo = deckHistory.length > 0;
  const currentSavedDeck = savedDecks.find((saved) => saved.id === currentDeckId);
  const currentDeckLabel = botDeck
    ? `${botDeck.name} (${botDeck.cards.length})`
    : currentSavedDeck
      ? `${currentSavedDeck.name} (${currentSavedDeck.cards.length})`
      : 'New Deck';

  // Viewing a bot deck never touches the deck being edited, so it needs no "discard changes?" check.
  const viewBotDeck = (id: string) => {
    setDeckMenuOpen(false);
    setBotDeckId(id);
    setEditingName(false);
    setFocusedId(botDecks.find((candidate) => candidate.id === id)?.cards[0] ?? null);
  };

  /** Saves a copy of the bot deck as one of the player's decks and opens it for editing. */
  const copyBotDeck = () => {
    if (!botDeck) return;
    if (
      dirty &&
      typeof window !== 'undefined' &&
      !window.confirm('Discard unsaved changes and open the copy?')
    ) {
      return;
    }
    const id = createDeck(botDeck.name, botDeck.cards);
    if (id === null) return;
    setBotDeckId(null);
    loadDeck(id);
  };

  const selectDeck = (id: string | null) => {
    setDeckMenuOpen(false);
    if (botDeckId !== null) setBotDeckId(null);
    if (id === currentDeckId) return;
    if (
      dirty &&
      typeof window !== 'undefined' &&
      !window.confirm('Discard unsaved changes and switch decks?')
    ) {
      return;
    }
    if (id === null) newDeck();
    else loadDeck(id);
  };

  const openExport = () => {
    setExportText(deckListText(deck));
    setCopied(false);
    setDialog('export');
    setOptionsOpen(false);
  };

  const openImport = () => {
    setImportText('');
    setImportError(null);
    setSkipUnmatched(false);
    setDialog('import');
    setOptionsOpen(false);
  };

  const handleImport = () => {
    const { cards: found, unmatched } = readDeckList(importText, cards);
    if (found.length === 0) {
      setImportError('No recognizable cards found in that list.');
      return;
    }
    if (unmatched.length > 0 && !skipUnmatched) {
      setImportError(unmatchedText(unmatched));
      setSkipUnmatched(true);
      return;
    }
    importDeckCards(found);
    setDialog(null);
    setImportText('');
    setImportError(null);
  };

  const copyExport = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard
        .writeText(exportText)
        .then(() => setCopied(true))
        .catch(() => setCopied(false));
    }
  };

  const commitDeckName = () => {
    const trimmed = draftName.trim();
    setDeckName(trimmed.length > 0 ? trimmed : 'New Deck');
    setEditingName(false);
  };

  const renderFilterChips = () =>
    FILTERS.map((option) => {
      const active = filters.includes(option);
      return (
        <button
          key={option}
          type="button"
          onClick={() => toggleFilter(option)}
          aria-pressed={active}
          className={`ui-chip touch-manipulation ${portrait ? 'h-10 px-4 text-sm' : ''}`}
        >
          {FILTER_LABEL[option] ?? option}
        </button>
      );
    });

  const missingChip = owned && (
    <button
      type="button"
      onClick={() => setShowMissing((shown) => !shown)}
      aria-pressed={showMissing}
      className={`ui-chip touch-manipulation ${portrait ? 'h-10 px-4 text-sm' : ''}`}
    >
      Show missing cards
    </button>
  );

  /** Focuses a card; on a phone it also opens the detail sheet. */
  const openDetail = (id: string) => {
    setFocusedId(id);
    if (portrait) setSheetOpen(true);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setSheetDrag(null);
  };

  const deckBad = overBy > 0 || ruleIssues.length > 0;
  const showSheet = portrait && sheetOpen && focused;

  return (
    <div
      className={`grid gap-3 ${height?.wide ?? 'lg:h-[calc(100vh-4rem)]'} lg:grid-cols-[280px_minmax(0,1fr)_330px] ${
        portrait
          ? `${height?.portrait ?? 'h-[calc(100dvh-5.5rem)]'} grid-rows-[auto_minmax(0,1fr)]`
          : ''
      }`}
    >
      {portrait && (
        <div role="tablist" className="ui-panel grid grid-cols-2 gap-1 p-1">
          {(['deck', 'cards'] as const).map((id) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(id)}
                className={`flex h-11 touch-manipulation items-center justify-center gap-2 rounded-md text-sm font-bold transition-colors ${
                  active ? 'bg-amber-400/15 text-amber-300' : 'text-slate-400'
                }`}
              >
                {id === 'deck' ? 'Deck' : 'Cards'}
                <span
                  className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
                    id === 'deck' && deckBad
                      ? 'bg-red-500/20 text-red-300'
                      : id === 'deck' && ready
                        ? 'bg-emerald-400/15 text-emerald-300'
                        : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {id === 'deck'
                    ? `${deck.length}/${DECK_SIZE}${deckBad ? ' ⚠' : ''}`
                    : results.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Left: focused card (a bottom sheet on a phone) */}
      {showSheet && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/70" onClick={closeSheet}>
          <div
            role="dialog"
            aria-label="Card detail"
            onClick={(event) => event.stopPropagation()}
            style={{
              transform: sheetDrag ? `translateY(${sheetDrag}px)` : undefined,
              transition: sheetDrag === null ? 'transform 150ms' : 'none',
            }}
            className="ui-panel flex max-h-[88dvh] w-full flex-col rounded-b-none bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <div
              className="-mt-1 flex h-8 shrink-0 touch-none items-center justify-center"
              onPointerDown={(event) => {
                dragStartY.current = event.clientY;
                event.currentTarget.setPointerCapture(event.pointerId);
                setSheetDrag(0);
              }}
              onPointerMove={(event) => {
                if (sheetDrag === null) return;
                setSheetDrag(Math.max(0, event.clientY - dragStartY.current));
              }}
              onPointerUp={() => ((sheetDrag ?? 0) > 80 ? closeSheet() : setSheetDrag(null))}
              onPointerCancel={() => setSheetDrag(null)}
            >
              <span className="h-1.5 w-12 rounded-full bg-white/25" />
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <CardFace
                key={focused.id}
                card={focused}
                count={focusedCount}
                canAdd={canAdd(focused)}
                countInvalid={overBy > 0 || flaggedIds.has(focused.id)}
                onAdd={() => addCard(focused.id)}
                onRemove={() => removeCard(focused.id)}
                readOnly={readOnly}
                sheet
              />
            </div>
            <button
              type="button"
              onClick={closeSheet}
              className="ui-btn-secondary mt-2 h-11 w-full shrink-0 touch-manipulation"
            >
              Done
            </button>
          </div>
        </div>
      )}
      <section className={`ui-panel flex min-h-0 flex-col p-3 ${portrait ? 'hidden' : ''}`}>
        <div className="flex items-center justify-between px-1 pb-2">
          <h2 className="ui-eyebrow">Card Detail</h2>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          {focused ? (
            <CardFace
              key={focused.id}
              card={focused}
              count={focusedCount}
              canAdd={canAdd(focused)}
              countInvalid={overBy > 0 || flaggedIds.has(focused.id)}
              onAdd={() => addCard(focused.id)}
              onRemove={() => removeCard(focused.id)}
              readOnly={readOnly}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
              Select a card to see its details.
            </div>
          )}
        </div>
      </section>

      {/* Middle: deck list */}
      <section
        className={`ui-panel flex min-h-0 flex-col p-3 lg:overflow-hidden ${
          portrait && tab !== 'deck' ? 'hidden' : ''
        }`}
      >
        <div
          className={`grid items-center gap-2 pb-2 ${portrait ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,280px)_minmax(0,1fr)_auto]'}`}
        >
          <div
            className={`flex min-w-0 items-center gap-2 ${
              portrait
                ? 'col-start-1 row-start-2 justify-start'
                : 'col-start-2 row-start-1 justify-center'
            }`}
          >
            {botDeck ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-bold text-slate-200">{botDeck.name}</span>
                <span className="ui-tag-amber">{readOnlyLabel.tag}</span>
              </span>
            ) : editingName ? (
              <input
                autoFocus
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                onFocus={(event) => event.target.select()}
                onBlur={() => {
                  if (cancelRenameRef.current) {
                    cancelRenameRef.current = false;
                    return;
                  }
                  commitDeckName();
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitDeckName();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    cancelRenameRef.current = true;
                    setEditingName(false);
                  }
                }}
                maxLength={40}
                aria-label="Deck name"
                className="w-44 min-w-0 rounded-lg border border-amber-400/70 bg-black/40 px-2 py-1 text-sm font-bold text-white outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  cancelRenameRef.current = false;
                  setDraftName(deckName);
                  setEditingName(true);
                }}
                title="Rename deck"
                className="group flex min-w-0 items-center gap-1.5"
              >
                <span className="truncate text-sm font-bold tracking-normal text-slate-200 group-hover:text-white">
                  {deckName}
                </span>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-amber-300"
                  aria-hidden
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            )}
            <span
              tabIndex={ruleIssues.length > 0 ? 0 : undefined}
              className={`group/limit relative shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                overBy > 0 || ruleIssues.length > 0
                  ? 'bg-red-500/20 text-red-300'
                  : ready
                    ? 'bg-emerald-400/15 text-emerald-300'
                    : 'bg-white/10 text-slate-300'
              }`}
            >
              {deck.length} / {DECK_SIZE}
              {ruleIssues.length > 0 && (
                <>
                  <span aria-hidden> ⚠</span>
                  {/* Floats below the counter on hover/focus, so nothing in the panel moves. */}
                  <span
                    role="status"
                    className="pointer-events-none absolute left-1/2 top-full z-30 mt-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-red-400/40 bg-surface px-2 py-1 text-xs font-semibold text-red-300 shadow-xl group-hover/limit:block group-focus/limit:block"
                  >
                    {ruleIssues.join(' · ')}
                  </span>
                </>
              )}
            </span>
          </div>

          <div
            ref={deckMenuRef}
            className="relative col-start-1 row-start-1 flex items-center justify-start"
          >
            <button
              type="button"
              onClick={() => setDeckMenuOpen((open) => !open)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDeckMenuOpen(false);
              }}
              aria-haspopup="listbox"
              aria-expanded={deckMenuOpen}
              className={`flex ${portrait ? 'w-full' : 'w-[280px]'} max-w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-surface px-3 py-2 text-sm text-slate-100 outline-none transition-colors hover:border-white/30 focus:border-amber-400/70`}
            >
              <span className="truncate">{currentDeckLabel}</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  deckMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            {deckMenuOpen && (
              <div
                role="listbox"
                className={`absolute top-full z-30 mt-1 ${portrait ? 'w-full' : 'w-[280px]'} max-w-full overflow-hidden ui-panel bg-surface/95`}
              >
                {savedDecks.map((saved) => (
                  <button
                    key={saved.id}
                    type="button"
                    role="option"
                    aria-selected={!readOnly && currentDeckId === saved.id}
                    onClick={() => selectDeck(saved.id)}
                    className={`ui-menu-item ${
                      !readOnly && currentDeckId === saved.id ? 'text-amber-300' : ''
                    }`}
                  >
                    <span className="truncate">
                      {saved.name} ({saved.cards.length})
                    </span>
                    {!readOnly && currentDeckId === saved.id && <CheckIcon />}
                  </button>
                ))}
                {savedDecks.length > 0 && <div className="my-1 h-px bg-white/10" aria-hidden />}
                <button
                  type="button"
                  role="option"
                  aria-selected={!readOnly && currentDeckId === null}
                  onClick={() => selectDeck(null)}
                  className={`ui-menu-item ${
                    !readOnly && currentDeckId === null ? 'text-amber-300' : ''
                  }`}
                >
                  <span className="truncate">New Deck</span>
                  {!readOnly && currentDeckId === null && <CheckIcon />}
                </button>
                {botDecks.length > 0 && (
                  <>
                    <div className="ui-eyebrow mt-1 border-t border-white/10 px-3 pb-1 pt-2">
                      {readOnlyLabel.group}
                    </div>
                    <div className="max-h-64 overflow-y-auto">
                      {botDecks.map((bot) => (
                        <button
                          key={bot.id}
                          type="button"
                          role="option"
                          aria-selected={botDeckId === bot.id}
                          onClick={() => viewBotDeck(bot.id)}
                          className={`ui-menu-item ${botDeckId === bot.id ? 'text-amber-300' : ''}`}
                        >
                          <span className="truncate">
                            {bot.name} ({bot.cards.length})
                          </span>
                          {botDeckId === bot.id && <CheckIcon />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div
            className={
              portrait
                ? 'contents'
                : 'col-start-3 row-start-1 flex items-center justify-end gap-1.5'
            }
          >
            <div
              className={
                portrait ? 'col-start-2 row-start-2 flex items-center gap-1.5' : 'contents'
              }
            >
              {readOnly ? (
                <button
                  type="button"
                  onClick={copyBotDeck}
                  title="Save a copy as one of your decks, to edit"
                  className={`ui-btn-primary py-1.5 ${portrait ? 'h-10 px-3' : ''}`}
                >
                  Copy to my decks
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={undoDeck}
                    disabled={!canUndo}
                    className={`ui-btn-secondary py-1.5 shadow-none ${
                      portrait ? 'h-10 touch-manipulation px-3' : ''
                    }`}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={saveDeck}
                    disabled={!dirty}
                    className={`ui-btn-primary py-1.5 ${
                      portrait ? 'h-10 touch-manipulation px-4' : ''
                    }`}
                  >
                    Save
                  </button>
                </>
              )}
            </div>
            <div
              ref={optionsRef}
              className={`relative ${portrait ? 'col-start-2 row-start-1 justify-self-end' : ''}`}
            >
              <button
                type="button"
                onClick={() => setOptionsOpen((open) => !open)}
                aria-label="Deck options"
                aria-haspopup="menu"
                aria-expanded={optionsOpen}
                className={`ui-icon-btn shadow-none ${
                  portrait ? 'h-11 w-11 touch-manipulation' : 'h-7 w-8'
                }`}
              >
                <BurgerIcon />
              </button>
              {optionsOpen && (
                <div
                  role="menu"
                  className={`absolute right-0 top-full z-30 mt-1 overflow-hidden ui-panel bg-surface/95 ${
                    portrait ? 'w-52' : 'w-44'
                  }`}
                >
                  {!readOnly && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        cancelRenameRef.current = false;
                        setDraftName(deckName);
                        setEditingName(true);
                      }}
                      className={`ui-menu-item ${portrait ? 'py-3' : ''}`}
                    >
                      Rename deck
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        clearDeck();
                        setOptionsOpen(false);
                      }}
                      className={`ui-menu-item ${portrait ? 'py-3' : ''}`}
                    >
                      Clear deck
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={openExport}
                    className={`ui-menu-item ${portrait ? 'py-3' : ''}`}
                  >
                    Export deck
                  </button>
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={openImport}
                        className={`ui-menu-item ${portrait ? 'py-3' : ''}`}
                      >
                        Import deck
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOptionsOpen(false);
                          if (!currentDeckId) return;
                          if (
                            typeof window !== 'undefined' &&
                            !window.confirm(
                              `Delete "${currentSavedDeck?.name ?? 'this deck'}"? This cannot be undone.`,
                            )
                          ) {
                            return;
                          }
                          deleteDeck(currentDeckId);
                        }}
                        disabled={currentDeckId === null}
                        className={`ui-menu-item border-t border-white/10 enabled:text-red-300 enabled:hover:bg-red-500/20 enabled:hover:text-red-200 ${portrait ? 'py-3' : ''}`}
                      >
                        Delete deck
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div
            className={`grid ${
              portrait
                ? 'grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1.5'
                : 'grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2'
            }`}
          >
            {deckEntries.map((entry) => (
              <CardTile
                key={entry.id}
                card={entry.card}
                count={entry.count}
                countBadge="center"
                invalid={flaggedIds.has(entry.id)}
                active={focusedId === entry.id}
                canIncrement={canAdd(entry.card)}
                canDecrement={entry.count > 0}
                onIncrement={readOnly ? undefined : () => addCard(entry.id)}
                onDecrement={readOnly ? undefined : () => removeCard(entry.id)}
                onContextRemove={readOnly ? undefined : () => removeCard(entry.id)}
                touch={portrait}
                onClick={() => openDetail(entry.id)}
              />
            ))}
            {deckEntries.length === 0 && (
              <p className="col-span-full py-6 text-center text-sm text-slate-400">
                Add cards from the list on the right.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Right: search / sort / filter + library */}
      <section
        className={`ui-panel flex min-h-0 flex-col p-3 lg:overflow-hidden ${
          portrait && tab !== 'cards' ? 'hidden' : ''
        }`}
      >
        {!portrait && (
          <div className="flex items-center justify-between px-1 pb-2">
            <h2 className="ui-eyebrow">Card List</h2>
            <span className="text-xs text-slate-400">{results.length} results</span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search cards…"
            enterKeyHint="search"
            className={`ui-field min-w-0 ${portrait ? 'h-11 flex-1' : 'py-1.5'}`}
          />
          {!portrait && (
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              aria-label="Sort by"
              className="ui-select shrink-0 py-1.5"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option} value={option} className="bg-surface">
                  {option}
                </option>
              ))}
            </select>
          )}
          {portrait && (
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="relative h-11 shrink-0 touch-manipulation rounded-lg border border-white/15 bg-black/30 px-3 text-sm font-semibold text-slate-200"
            >
              Filters
              {(sort !== 'Name' || filters.length > 0 || showMissing) && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-400" />
              )}
            </button>
          )}
        </div>

        {!portrait && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {renderFilterChips()}
            {missingChip}
          </div>
        )}

        <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
          <div
            className={`grid gap-1.5 ${
              portrait
                ? 'grid-cols-[repeat(auto-fill,minmax(88px,1fr))]'
                : 'grid-cols-[repeat(auto-fill,minmax(76px,1fr))]'
            }`}
          >
            {results.map((card) => (
              <CardTile
                key={card.id}
                card={card}
                count={counts.get(card.id)}
                badge={owned && ownedLabel(owned(card), counts.get(card.id) ?? 0)}
                missing={owned !== undefined && owned(card) === 0}
                active={focusedId === card.id}
                touch={portrait}
                onClick={() =>
                  portrait && !readOnly && canAdd(card)
                    ? (setFocusedId(card.id), addCard(card.id))
                    : openDetail(card.id)
                }
                onLongPress={portrait ? () => openDetail(card.id) : undefined}
                onAdd={!readOnly && canAdd(card) ? () => addCard(card.id) : undefined}
                onContextRemove={readOnly ? undefined : () => removeCard(card.id)}
              />
            ))}
            {results.length === 0 && (
              <p className="col-span-full py-4 text-center text-sm text-slate-400">
                {owned && !showMissing ? 'None of your cards match.' : 'No cards match.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {portrait && filtersOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-black/70"
          onClick={() => setFiltersOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Filters"
            onClick={(event) => event.stopPropagation()}
            className="ui-panel max-h-[88dvh] w-full overflow-y-auto rounded-b-none bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between pb-2">
              <h2 className="ui-eyebrow">Show</h2>
              {filters.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters([])}
                  className="touch-manipulation px-1 text-sm font-semibold text-amber-300"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2 pb-4">
              {renderFilterChips()}
              {missingChip}
            </div>
            <h2 className="ui-eyebrow pb-2">Sort by</h2>
            <div className="grid grid-cols-2 gap-2">
              {SORT_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setSort(option)}
                  aria-pressed={sort === option}
                  className="ui-chip h-11 touch-manipulation text-sm"
                >
                  {option}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              className="ui-btn-primary mt-3 h-11 w-full touch-manipulation"
            >
              Show {results.length} cards
            </button>
          </div>
        </div>
      )}

      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onPointerDown={() => setDialog(null)}
        >
          <div
            className="ui-panel w-full max-w-lg bg-surface/95 p-4"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-100">
                {dialog === 'import' ? 'Import deck' : 'Export deck'}
              </h2>
              <CloseButton onClick={() => setDialog(null)} />
            </div>

            {dialog === 'import' ? (
              <>
                <p className="mt-1 text-sm text-slate-400">
                  Paste a standard deck list — one card per line: quantity, name, SET, number.
                </p>
                <textarea
                  value={importText}
                  onChange={(event) => {
                    setImportText(event.target.value);
                    setImportError(null);
                    setSkipUnmatched(false);
                  }}
                  rows={12}
                  spellCheck={false}
                  placeholder="4 Abra TWM 80"
                  className="ui-field mt-3 resize-none p-2 font-mono text-xs"
                />
                {importError && <p className="mt-1 text-sm text-red-300">{importError}</p>}
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="ui-btn-secondary"
                  >
                    Cancel
                  </button>
                  <button type="button" onClick={handleImport} className="ui-btn-primary">
                    {skipUnmatched ? 'Import without them' : 'Import'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-slate-400">
                  Standard deck list for the current deck.
                </p>
                <textarea
                  readOnly
                  value={exportText}
                  rows={12}
                  spellCheck={false}
                  onFocus={(event) => event.target.select()}
                  className="ui-field mt-3 resize-none p-2 font-mono text-xs"
                />
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" onClick={copyExport} className="ui-btn-secondary">
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                  <button type="button" onClick={() => setDialog(null)} className="ui-btn-primary">
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
