import { useMemo, useState } from 'react';
import { useGameStore, type SavedDeck } from '../store/gameStore';
import { deckListText, readDeckList, unmatchedText } from '../cards/decklist';
import { deckProblem } from '../cards/deckRules';
import { OPPONENT_DECKS } from '../opponents';
import { hasCustomPlan } from '../ai/strategy/decks';
import { UnfinishedGame } from '../ui/UnfinishedGame';
import { useNarrow } from '../ui/usePortrait';

/** Which decks the left column offers the player: their saved ones, or the bot decks. */
type DeckTab = 'mine' | 'bot';

/** The opponent list: decks with their own AI first, each group still by name. */
const OPPONENT_LIST = [...OPPONENT_DECKS].sort(
  (a, b) => Number(hasCustomPlan(b.name)) - Number(hasCustomPlan(a.name)),
);

const HEADING = 'text-[11px] font-bold uppercase tracking-[0.2em]';

/** A selectable deck in one of the lists, with a button that shows its deck list. */
function DeckTile({
  name,
  detail,
  active,
  customAi = false,
  onSelect,
  onView,
}: {
  name: string;
  detail?: string;
  active: boolean;
  /** The bot plays this deck with its own plan, not just the general strategy. */
  customAi?: boolean;
  onSelect: () => void;
  onView: () => void;
}) {
  return (
    <li>
      <div className={`ui-row flex items-center ${active ? 'ui-row-active' : ''}`}>
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={active}
          className="flex min-w-0 flex-1 items-center px-3 py-2.5 text-left"
        >
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`truncate text-sm font-bold ${active ? 'text-amber-200' : 'text-slate-100'}`}
              >
                {name}
              </span>
              {customAi && (
                <span
                  title="The bot has a game plan written for this deck"
                  className="shrink-0 rounded-full border border-sky-400/50 bg-sky-400/10 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-sky-200"
                >
                  Custom AI
                </span>
              )}
            </div>
            {detail && <div className="truncate text-xs text-slate-400">{detail}</div>}
          </div>
        </button>
        <button
          type="button"
          onClick={onView}
          aria-label={`View ${name} deck list`}
          className="ui-icon-btn mr-2 h-7 w-7 bg-transparent shadow-none"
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
}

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
      : (OPPONENT_LIST[0]?.id ?? null);

  // The left column's bot decks keep their own selection: the deck highlighted on the open tab is played.
  const [tab, setTab] = useState<DeckTab>('mine');
  const [selectedBorrowedId, setSelectedBorrowedId] = useState<string | null>(null);
  const activeBorrowedId = selectedBorrowedId ?? OPPONENT_DECKS[0]?.id ?? null;

  const selectedPlayerDeck =
    (tab === 'mine'
      ? decks.find((deck) => deck.id === activeId)
      : OPPONENT_DECKS.find((deck) => deck.id === activeBorrowedId)) ?? null;
  const selectedBotDeck = OPPONENT_DECKS.find((deck) => deck.id === activeOpponentId) ?? null;

  const playerDeckProblem = selectedPlayerDeck && deckProblem(selectedPlayerDeck.cards);

  const [importOpen, setImportOpen] = useState(false);
  const [importName, setImportName] = useState('');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  /** The player was told about lines with no card: the next save leaves them out. */
  const [skipUnmatched, setSkipUnmatched] = useState(false);
  const [viewDeck, setViewDeck] = useState<Pick<SavedDeck, 'name' | 'cards'> | null>(null);
  const [copied, setCopied] = useState(false);

  const openImport = () => {
    setImportName('');
    setImportText('');
    setImportError(null);
    setSkipUnmatched(false);
    setViewDeck(null);
    setImportOpen(true);
  };

  const saveImport = () => {
    const { cards, unmatched } = readDeckList(importText);
    if (cards.length === 0) {
      setImportError('No recognizable cards found.');
      return;
    }
    if (unmatched.length > 0 && !skipUnmatched) {
      setImportError(unmatchedText(unmatched));
      setSkipUnmatched(true);
      return;
    }
    const id = createDeck(importName.trim() || 'Imported Deck', cards);
    if (id) setSelectedId(id);
    setImportOpen(false);
    setImportName('');
    setImportText('');
    setImportError(null);
  };

  const openViewDeck = (deck: Pick<SavedDeck, 'name' | 'cards'>) => {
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

  const narrow = useNarrow();

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 lg:h-[calc(100vh-4rem)]">
      {narrow ? (
        // Phones: the tagline shares the top row with the menu button.
        <header className="-mt-11 flex h-9 items-center pl-10">
          <h1 className="truncate text-sm font-bold text-slate-100">
            Pick your deck and an opponent
          </h1>
        </header>
      ) : (
        <header>
          <div className="ui-eyebrow text-amber-300">Play</div>
          <h1 className="text-lg font-bold text-slate-100">Pick your deck and an opponent</h1>
        </header>
      )}

      <UnfinishedGame slot="match" />
      <UnfinishedGame slot="battle" />

      <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {/* Left: the player's deck, one of their own or a bot deck */}
        <section className="ui-panel flex min-h-0 flex-col p-3">
          <div className="mb-3 flex h-8 items-center gap-2 px-1">
            <div
              role="tablist"
              aria-label="Your deck"
              className="flex h-full min-w-0 gap-3 2xl:gap-4"
            >
              {(
                [
                  ['mine', 'My decks', decks.length],
                  ['bot', 'Bot decks', OPPONENT_DECKS.length],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`whitespace-nowrap border-b-2 transition-colors ${HEADING} ${
                    tab === id
                      ? 'border-amber-400 text-slate-100'
                      : 'border-transparent text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {label}
                  <span className="hidden xl:inline">&nbsp;({count})</span>
                </button>
              ))}
            </div>
            {tab === 'mine' && (
              <button
                type="button"
                onClick={openImport}
                className="ui-btn-option ml-auto px-2.5 py-1 text-[11px] uppercase tracking-wide"
              >
                Import
              </button>
            )}
          </div>

          <div
            role="tabpanel"
            className="h-[28dvh] min-h-0 flex-none overflow-y-auto pr-1 scroll-autohide lg:h-auto lg:flex-1"
          >
            {tab === 'bot' ? (
              <ul className="space-y-2">
                {OPPONENT_DECKS.map((deck) => (
                  <DeckTile
                    key={deck.id}
                    name={deck.name}
                    active={deck.id === activeBorrowedId}
                    onSelect={() => setSelectedBorrowedId(deck.id)}
                    onView={() => openViewDeck(deck)}
                  />
                ))}
              </ul>
            ) : decks.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-white/15 p-6 text-center">
                <p className="text-sm text-slate-400">You don&apos;t have any saved decks yet.</p>
                <button type="button" onClick={() => setView('decks')} className="ui-btn-primary">
                  Build a deck
                </button>
              </div>
            ) : (
              <ul className="space-y-2">
                {decks.map((deck) => (
                  <DeckTile
                    key={deck.id}
                    name={deck.name}
                    detail={`${deck.cards.length} cards`}
                    active={deck.id === activeId}
                    onSelect={() => setSelectedId(deck.id)}
                    onView={() => openViewDeck(deck)}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Center: start battle */}
        <div className="flex flex-col items-center justify-center gap-2">
          <button
            type="button"
            aria-label="Start battle"
            onClick={() => {
              if (!selectedPlayerDeck || !selectedBotDeck) return;
              startBattle(
                selectedPlayerDeck.cards,
                selectedBotDeck.cards,
                selectedBotDeck.name,
                tab === 'mine' ? undefined : selectedPlayerDeck.name,
                undefined,
                tab === 'mine' ? selectedPlayerDeck.name : undefined,
              );
            }}
            disabled={
              !selectedPlayerDeck ||
              !selectedBotDeck ||
              playerDeckProblem !== null ||
              selectedBotDeck.cards.length === 0
            }
            className="ui-btn-primary px-5 py-3 text-sm lg:flex-col lg:gap-1 lg:px-4"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
            Battle
          </button>
          {playerDeckProblem && (
            <p role="status" className="text-center text-xs text-red-300 lg:max-w-32">
              This deck can&apos;t be played. {playerDeckProblem}
            </p>
          )}
        </div>

        {/* Right: bot deck selection */}
        <section className="ui-panel flex min-h-0 flex-col p-3">
          <div className="mb-3 flex h-8 items-center px-1">
            <h2 className={`${HEADING} text-slate-300`}>Opponent ({OPPONENT_DECKS.length})</h2>
          </div>

          <div className="max-h-[28dvh] min-h-0 flex-1 overflow-y-auto pr-1 scroll-autohide lg:max-h-none">
            {OPPONENT_DECKS.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
                No bot decks found.
              </div>
            ) : (
              <ul className="space-y-2">
                {OPPONENT_LIST.map((deck) => (
                  <DeckTile
                    key={deck.id}
                    name={deck.name}
                    active={deck.id === activeOpponentId}
                    customAi={hasCustomPlan(deck.name)}
                    onSelect={() => setSelectedOpponentId(deck.id)}
                    onView={() => openViewDeck(deck)}
                  />
                ))}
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
            className="ui-panel w-full max-w-lg bg-surface/95 p-4"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="ui-eyebrow text-slate-300">
                {viewing ? 'Deck list' : 'Quick import'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
                className="ui-icon-btn h-7 w-7 shadow-none"
              >
                ✕
              </button>
            </div>

            <label className="ui-eyebrow mt-3 block">Deck name</label>
            <input
              value={viewing ? (viewDeck?.name ?? '') : importName}
              onChange={(event) => setImportName(event.target.value)}
              readOnly={viewing}
              placeholder="Deck name"
              maxLength={60}
              className={`ui-field mt-1 ${
                viewing ? 'cursor-default opacity-80 focus:border-white/10' : ''
              }`}
            />

            <label className="ui-eyebrow mt-3 block">Deck list</label>
            <textarea
              value={viewing ? viewCards : importText}
              onChange={(event) => {
                setImportText(event.target.value);
                setImportError(null);
                setSkipUnmatched(false);
              }}
              readOnly={viewing}
              rows={12}
              spellCheck={false}
              placeholder="4 Abra TWM 80"
              className={`ui-field mt-1 resize-none p-2 font-mono text-xs ${
                viewing ? 'cursor-default opacity-80 focus:border-white/10' : ''
              }`}
            />
            {!viewing && importError && <p className="mt-1 text-xs text-red-400">{importError}</p>}

            <div className="mt-3 flex items-center gap-2">
              {viewing ? (
                <>
                  <button type="button" onClick={copyView} className="ui-btn-secondary">
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                  <button type="button" onClick={closeModal} className="ui-btn-primary ml-auto">
                    Close
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={closeModal} className="ui-btn-secondary ml-auto">
                    Cancel
                  </button>
                  <button type="button" onClick={saveImport} className="ui-btn-primary">
                    {skipUnmatched ? 'Save without them' : 'Save deck'}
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
