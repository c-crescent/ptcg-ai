import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_COPIES, MAX_DECK_SIZE, useGameStore } from '../store/gameStore';
import { checkDeckRules } from '../cards/deckRules';
import { CARD_LIST, CARD_DB, damageLabel } from '../cards/data';
import { cardImageUrl } from '../cards/images';
import { deckListText, parseDeckList } from '../cards/decklist';
import { OPPONENT_DECKS } from '../opponents';
import { BRACKET_TYPES, TypeBadge } from '../ui/TypeBadge';
import { CardName } from '../ui/Glyph';
import type { CardDef, EnergyType, Supertype } from '../engine/types';

type SortKey = 'Name' | 'Type' | 'HP' | 'Category';
type FilterKey = 'All' | Supertype;

const SORT_OPTIONS: SortKey[] = ['Name', 'Type', 'HP', 'Category'];
const FILTERS: FilterKey[] = ['All', 'Pokemon', 'Trainer', 'Energy'];

const TYPE_BAR: Record<EnergyType, string> = {
  Colorless: 'bg-slate-400',
  Fire: 'bg-orange-500',
  Water: 'bg-sky-500',
  Grass: 'bg-emerald-500',
  Lightning: 'bg-yellow-400',
  Psychic: 'bg-fuchsia-500',
  Fighting: 'bg-amber-600',
  Darkness: 'bg-violet-600',
  Metal: 'bg-slate-300',
  Dragon: 'bg-indigo-500',
};

function barColor(card: CardDef): string {
  if (card.supertype === 'Pokemon' && card.type) return TYPE_BAR[card.type];
  if (card.supertype === 'Energy' && card.provides) return TYPE_BAR[card.provides];
  return card.supertype === 'Trainer' ? 'bg-teal-400' : 'bg-slate-500';
}

function subtitle(card: CardDef): string {
  if (card.supertype === 'Pokemon') return `${card.hp ?? 0} HP`;
  if (card.supertype === 'Energy') return 'Energy';
  return 'Trainer';
}

/** Ability/effect text: colon-separated clauses on their own line, and each bullet on a new line. */
function formatEffect(text: string): string {
  return text
    .replace(/\s*:\s*/g, '\n')
    .replace(/\s*•\s*/g, '\n• ')
    .trim();
}

/**
 * Render effect text with inline type badges for [R]/[N]/[F]/… tokens.
 * When `highlightName` is set, the text before the first colon is treated as the
 * ability name and rendered larger + brighter on its own line.
 */
function renderEffectText(text: string, highlightName = false) {
  let body = text;
  let name: string | null = null;
  if (highlightName) {
    const colonIndex = text.indexOf(':');
    if (colonIndex !== -1) {
      name = text.slice(0, colonIndex).trim();
      body = text.slice(colonIndex + 1);
    }
  }

  const nodes = formatEffect(body)
    .split(/(\[[A-Z]\])/g)
    .map((part, index) => {
      const match = part.match(/^\[([A-Z])\]$/);
      if (match) {
        const type = BRACKET_TYPES[match[1]];
        if (type) return <TypeBadge key={index} type={type} compact />;
      }
      return part ? <span key={index}>{part}</span> : null;
    });

  if (name) {
    return [
      <span key="ability-name" className="text-[13px] font-semibold text-amber-300">
        {name}
      </span>,
      <br key="ability-break" />,
      ...nodes,
    ];
  }
  return nodes;
}

function MinusIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      className="h-3.5 w-3.5"
      aria-hidden
    >
      <path d="M5 12h14" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      className="h-3.5 w-3.5"
      aria-hidden
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
      aria-hidden
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function BurgerIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className="h-4 w-4"
      aria-hidden
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function CardTile({
  card,
  count,
  active,
  countBadge = 'corner',
  invalid = false,
  onIncrement,
  onDecrement,
  canIncrement = true,
  canDecrement = true,
  onClick,
  onAdd,
  onContextRemove,
}: {
  card: CardDef;
  count?: number;
  active?: boolean;
  countBadge?: 'corner' | 'center';
  /** The card breaks a deck rule (e.g. a second ACE SPEC): its count turns red. */
  invalid?: boolean;
  onIncrement?: () => void;
  onDecrement?: () => void;
  canIncrement?: boolean;
  canDecrement?: boolean;
  onClick: () => void;
  onAdd?: () => void;
  onContextRemove?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const imageSrc = cardImageUrl(card.imageUrl, 'SM');
  const showImage = Boolean(imageSrc) && !failed;
  const centerBadge = countBadge === 'center';
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onContextMenu={(event) => {
        if (onContextRemove) {
          event.preventDefault();
          onContextRemove();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
      className={`group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-md border bg-black/30 transition-colors ${
        active ? 'border-amber-400' : 'border-white/10 hover:border-white/40'
      }`}
    >
      {showImage ? (
        <>
          <img
            src={imageSrc}
            alt={card.name}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
          {!centerBadge && (
            <div className="pointer-events-none absolute left-1 right-6 top-1.5 hidden rounded bg-black/55 px-1 py-0.5 backdrop-blur-sm group-hover:block">
              <div className="line-clamp-2 text-[10px] font-semibold leading-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.95),0_0_6px_rgba(0,0,0,0.9)]">
                <CardName name={card.name} />
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={`h-1 w-full ${barColor(card)}`} />
          <div className="p-1.5">
            <div className="line-clamp-2 text-[10px] font-semibold leading-tight">
              <CardName name={card.name} />
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[9px] text-slate-400">
              {card.supertype === 'Energy' && card.provides ? (
                <TypeBadge type={card.provides} />
              ) : (
                subtitle(card)
              )}
            </div>
          </div>
        </>
      )}
      {count !== undefined && count > 0 && centerBadge && (
        <div className="group/ctrl absolute bottom-1.5 left-1/2 flex -translate-x-1/2 items-center gap-1">
          {onDecrement && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onDecrement();
              }}
              disabled={!canDecrement}
              aria-label={`Remove one ${card.name}`}
              className="invisible flex h-6 w-6 items-center justify-center rounded-md bg-surface text-white shadow-lg ring-1 ring-white/30 transition-colors hover:bg-white/10 group-hover/ctrl:visible disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MinusIcon />
            </button>
          )}
          <span
            className={`min-w-8 rounded-md border px-2 py-0.5 text-center text-sm font-bold text-white shadow-lg ${
              invalid ? 'border-red-400/70 bg-red-600' : 'border-white/25 bg-black/80'
            }`}
          >
            ×{count}
          </span>
          {onIncrement && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onIncrement();
              }}
              disabled={!canIncrement}
              aria-label={`Add one ${card.name}`}
              className="invisible flex h-6 w-6 items-center justify-center rounded-md bg-amber-400 text-slate-950 shadow-lg transition-colors hover:bg-amber-300 group-hover/ctrl:visible disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PlusIcon />
            </button>
          )}
        </div>
      )}
      {count !== undefined && count > 0 && !centerBadge && (
        <span className="absolute right-1 top-1.5 rounded bg-black/70 px-1 text-[9px] font-bold text-white">
          {count}
        </span>
      )}
      {onAdd && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onAdd();
          }}
          aria-label={`Add ${card.name}`}
          className="absolute bottom-1 right-1 hidden h-6 w-6 items-center justify-center rounded-md bg-amber-400 text-slate-950 shadow-lg ring-1 ring-amber-200 group-hover:flex"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            className="h-3.5 w-3.5"
            aria-hidden
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      )}
    </div>
  );
}

function CardFace({
  card,
  count,
  canAdd,
  countInvalid,
  onAdd,
  onRemove,
  readOnly = false,
}: {
  card: CardDef;
  count: number;
  canAdd: boolean;
  countInvalid: boolean;
  onAdd: () => void;
  onRemove: () => void;
  /** Viewing a bot deck: the count shows, the +/- buttons do not. */
  readOnly?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imageSrc = cardImageUrl(card.imageUrl, 'LG');
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden ui-well">
      <div className={`h-1.5 w-full shrink-0 ${barColor(card)}`} />
      <div className="shrink-0 p-3 pb-0">
        <div className="group relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-white/5">
          {imageSrc && !failed ? (
            <img
              src={imageSrc}
              alt={card.name}
              loading="lazy"
              decoding="async"
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
              className={`h-full w-full object-contain transition-opacity duration-200 ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-4 text-center text-sm font-semibold text-slate-400">
              {card.name}
            </div>
          )}
          <div className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-2">
            {!readOnly && (
              <button
                type="button"
                onClick={onRemove}
                disabled={count === 0}
                aria-label={`Remove one ${card.name}`}
                className="invisible flex h-7 w-7 items-center justify-center rounded-md bg-surface text-white shadow-lg ring-1 ring-white/30 transition-colors hover:bg-white/10 group-hover:visible disabled:cursor-not-allowed disabled:opacity-40"
              >
                <MinusIcon />
              </button>
            )}
            <span
              className={`min-w-8 rounded-md border px-2 py-0.5 text-center text-sm font-bold shadow-lg ${
                countInvalid
                  ? 'border-red-400/70 bg-red-600 text-white'
                  : 'border-white/25 bg-black/80 text-white'
              }`}
            >
              {count}
            </span>
            {!readOnly && (
              <button
                type="button"
                onClick={onAdd}
                disabled={!canAdd}
                aria-label={`Add one ${card.name}`}
                className="invisible flex h-7 w-7 items-center justify-center rounded-md bg-amber-400 text-slate-950 shadow-lg transition-colors hover:bg-amber-300 group-hover:visible disabled:cursor-not-allowed disabled:opacity-40"
              >
                <PlusIcon />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-black leading-tight">
            <CardName name={card.name} />
          </h3>
          {card.supertype === 'Pokemon' && (
            <span className="shrink-0 text-sm font-bold text-slate-300">{card.hp} HP</span>
          )}
        </div>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] uppercase tracking-wide text-slate-500">
          <span>
            {card.supertype}
            {card.subtypes?.length ? ` · ${card.subtypes.join(' ')}` : ''}
          </span>
          {card.type && <TypeBadge type={card.type} />}
        </p>

        {card.text && (
          <p className="mt-3 whitespace-pre-line rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-slate-300">
            {renderEffectText(card.text, card.supertype === 'Pokemon')}
          </p>
        )}

        {card.supertype === 'Pokemon' && card.attacks?.length ? (
          <div className="mt-4 space-y-2">
            {card.attacks.map((attack) => (
              <div key={attack.name} className="rounded-lg border border-white/10 bg-black/30 p-2">
                <div className="flex justify-between text-sm">
                  <span className="font-semibold">{attack.name}</span>
                  <span className="font-bold">{damageLabel(attack) ?? 0}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
                  <span>Cost</span>
                  {attack.cost.length > 0 ? (
                    attack.cost.map((type, index) => (
                      <TypeBadge key={`${type}-${index}`} type={type} />
                    ))
                  ) : (
                    <span>—</span>
                  )}
                </div>
                {attack.text && (
                  <p className="mt-1 whitespace-pre-line text-xs text-slate-300">
                    {renderEffectText(attack.text)}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : null}

        {card.supertype === 'Pokemon' && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              Weakness {card.weakness ? <TypeBadge type={card.weakness} /> : '—'}
            </span>
            <span className="flex items-center gap-1">
              Resistance {card.resistance ? <TypeBadge type={card.resistance} /> : '—'}
            </span>
            <span>Retreat {card.retreat ?? 0}</span>
          </div>
        )}

        {card.supertype === 'Energy' && (
          <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-slate-300">
            <span>Provides</span>
            <TypeBadge type={card.provides ?? 'Colorless'} />
            <span>Energy.</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function DeckView() {
  const storeDeck = useGameStore((s) => s.deck);
  // A bot deck open for viewing. It is shown instead of the deck being edited, which stays untouched in the store.
  const [botDeckId, setBotDeckId] = useState<string | null>(null);
  const botDeck = OPPONENT_DECKS.find((candidate) => candidate.id === botDeckId) ?? null;
  const readOnly = botDeck !== null;
  const deck = botDeck ? botDeck.cards : storeDeck;
  const addCard = useGameStore((s) => s.addCard);
  const removeCard = useGameStore((s) => s.removeCard);
  const clearDeck = useGameStore((s) => s.clearDeck);
  const importDeckCards = useGameStore((s) => s.importDeckCards);
  const deckName = useGameStore((s) => s.deckName);
  const setDeckName = useGameStore((s) => s.setDeckName);
  const savedDecks = useGameStore((s) => s.savedDecks);
  const currentDeckId = useGameStore((s) => s.currentDeckId);
  const deckBaseline = useGameStore((s) => s.deckBaseline);
  const deckHistory = useGameStore((s) => s.deckHistory);
  const saveDeck = useGameStore((s) => s.saveDeck);
  const undoDeck = useGameStore((s) => s.undoDeck);
  const loadDeck = useGameStore((s) => s.loadDeck);
  const deleteDeck = useGameStore((s) => s.deleteDeck);
  const newDeck = useGameStore((s) => s.newDeck);
  const createDeck = useGameStore((s) => s.createDeck);

  const [focusedId, setFocusedId] = useState<string | null>(deck[0] ?? null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('Name');
  const [filter, setFilter] = useState<FilterKey>('All');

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

  const { issues: ruleIssues, flaggedIds } = useMemo(() => checkDeckRules(deck), [deck]);

  const hasBasic = deck.some((id) => {
    const card = CARD_DB[id];
    return card?.supertype === 'Pokemon' && (card.subtypes ?? []).includes('Basic');
  });
  const ready = deck.length === MAX_DECK_SIZE && hasBasic && ruleIssues.length === 0;

  const canAdd = (card: CardDef): boolean => {
    if (card.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic')) return true;
    return (nameCounts.get(card.name) ?? 0) < MAX_COPIES;
  };

  const results = useMemo(() => {
    const text = query.trim().toLowerCase();
    let list = CARD_LIST.filter((card) => filter === 'All' || card.supertype === filter);
    if (text) list = list.filter((card) => card.name.toLowerCase().includes(text));
    const sorted = list.slice();
    switch (sort) {
      case 'Name':
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'Type':
        sorted.sort(
          (a, b) => (a.type ?? '').localeCompare(b.type ?? '') || a.name.localeCompare(b.name),
        );
        break;
      case 'HP':
        sorted.sort((a, b) => (b.hp ?? 0) - (a.hp ?? 0));
        break;
      case 'Category':
        sorted.sort(
          (a, b) => a.supertype.localeCompare(b.supertype) || a.name.localeCompare(b.name),
        );
        break;
    }
    return sorted;
  }, [query, sort, filter]);

  const overBy = deck.length - MAX_DECK_SIZE;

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
    setFocusedId(OPPONENT_DECKS.find((candidate) => candidate.id === id)?.cards[0] ?? null);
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
    setDialog('import');
    setOptionsOpen(false);
  };

  const handleImport = () => {
    const cards = parseDeckList(importText);
    if (cards.length === 0) {
      setImportError('No recognizable cards found in that list.');
      return;
    }
    importDeckCards(cards);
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

  return (
    <div className="grid gap-3 lg:h-[calc(100vh-4rem)] lg:grid-cols-[280px_minmax(0,1fr)_330px]">
      {/* Left: focused card */}
      <section className="ui-panel flex min-h-0 flex-col p-3">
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
            <div className="rounded-lg border border-dashed border-white/15 p-6 text-center text-xs text-slate-500">
              Select a card to see its details.
            </div>
          )}
        </div>
      </section>

      {/* Middle: deck list */}
      <section className="ui-panel flex min-h-0 flex-col p-3 lg:overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pb-2">
          <div className="col-start-2 row-start-1 flex min-w-0 items-center justify-center gap-2">
            {botDeck ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-bold text-slate-200">{botDeck.name}</span>
                <span className="whitespace-nowrap rounded-full border border-amber-400/50 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  Bot · read-only
                </span>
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
                className="w-44 rounded-md border border-amber-400/60 bg-black/30 px-2 py-1 text-sm font-bold text-white outline-none"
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
                  className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-amber-300"
                  aria-hidden
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            )}
            <span
              tabIndex={ruleIssues.length > 0 ? 0 : undefined}
              className={`group/limit relative whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                overBy > 0 || ruleIssues.length > 0
                  ? 'bg-red-500/20 text-red-300'
                  : ready
                    ? 'bg-emerald-400/15 text-emerald-300'
                    : 'bg-white/10 text-slate-300'
              }`}
            >
              {deck.length} / {MAX_DECK_SIZE}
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
              className="flex w-[280px] max-w-full items-center justify-between gap-2 rounded-md border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-200 outline-none transition-colors hover:border-white/30 focus:border-amber-400/70"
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
                className="absolute top-full z-30 mt-1 w-[280px] max-w-full overflow-hidden ui-panel bg-surface/95"
              >
                {savedDecks.map((saved) => (
                  <button
                    key={saved.id}
                    type="button"
                    role="option"
                    aria-selected={!readOnly && currentDeckId === saved.id}
                    onClick={() => selectDeck(saved.id)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-white/10 hover:text-white ${
                      !readOnly && currentDeckId === saved.id ? 'text-amber-300' : 'text-slate-300'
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
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-white/10 hover:text-white ${
                    !readOnly && currentDeckId === null ? 'text-amber-300' : 'text-slate-300'
                  }`}
                >
                  <span className="truncate">New Deck</span>
                  {!readOnly && currentDeckId === null && <CheckIcon />}
                </button>
                {OPPONENT_DECKS.length > 0 && (
                  <>
                    <div className="ui-eyebrow mt-1 border-t border-white/10 px-3 pb-1 pt-2 text-[10px]">
                      Bot decks · read-only
                    </div>
                    <div className="max-h-64 overflow-y-auto">
                      {OPPONENT_DECKS.map((bot) => (
                        <button
                          key={bot.id}
                          type="button"
                          role="option"
                          aria-selected={botDeckId === bot.id}
                          onClick={() => viewBotDeck(bot.id)}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-white/10 hover:text-white ${
                            botDeckId === bot.id ? 'text-amber-300' : 'text-slate-400'
                          }`}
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

          <div className="col-start-3 row-start-1 flex items-center justify-end gap-1.5">
            {readOnly ? (
              <button
                type="button"
                onClick={copyBotDeck}
                title="Save a copy as one of your decks, to edit"
                className="ui-btn-primary py-1 text-[11px]"
              >
                Copy to my decks
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={undoDeck}
                  disabled={!canUndo}
                  className="ui-btn-secondary px-2 py-1 text-[11px] normal-case tracking-normal shadow-none disabled:opacity-40"
                >
                  Undo
                </button>
                <button
                  type="button"
                  onClick={saveDeck}
                  disabled={!dirty}
                  className="ui-btn-primary py-1 text-[11px]"
                >
                  Save
                </button>
              </>
            )}
            <div ref={optionsRef} className="relative">
              <button
                type="button"
                onClick={() => setOptionsOpen((open) => !open)}
                aria-label="Deck options"
                aria-haspopup="menu"
                aria-expanded={optionsOpen}
                className="ui-icon-btn h-[26px] w-8 rounded-md shadow-none"
              >
                <BurgerIcon />
              </button>
              {optionsOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-30 mt-1 w-44 overflow-hidden ui-panel bg-surface/95"
                >
                  {!readOnly && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        clearDeck();
                        setOptionsOpen(false);
                      }}
                      className="flex w-full items-center px-3 py-2 text-left text-sm text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      Clear deck
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={openExport}
                    className="flex w-full items-center px-3 py-2 text-left text-sm text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    Export deck
                  </button>
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={openImport}
                        className="flex w-full items-center px-3 py-2 text-left text-sm text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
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
                        className="flex w-full items-center border-t border-white/10 px-3 py-2 text-left text-sm text-red-400 transition-colors hover:bg-red-500/20 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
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
          <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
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
                onClick={() => setFocusedId(entry.id)}
              />
            ))}
            {deckEntries.length === 0 && (
              <p className="col-span-full py-6 text-center text-xs text-slate-500">
                Add cards from the list on the right.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Right: search / sort / filter + library */}
      <section className="ui-panel flex min-h-0 flex-col p-3 lg:overflow-hidden">
        <div className="flex items-center justify-between px-1 pb-2">
          <h2 className="ui-eyebrow">Card List</h2>
          <span className="text-[11px] text-slate-500">{results.length} results</span>
        </div>

        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search cards…"
          className="ui-field py-1.5"
        />

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {FILTERS.map((option) => {
            const active = filter === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setFilter(option)}
                className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  active
                    ? 'border-amber-400/60 bg-amber-400/10 text-amber-300'
                    : 'border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {option === 'Pokemon' ? 'Pokémon' : option}
              </button>
            );
          })}
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            className="ml-auto rounded-md border border-white/10 bg-black/30 px-2 py-1 text-[11px] text-slate-300 outline-none focus:border-amber-400/70"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option} value={option} className="bg-surface">
                {option}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">
            {results.map((card) => (
              <CardTile
                key={card.id}
                card={card}
                count={counts.get(card.id)}
                active={focusedId === card.id}
                onClick={() => setFocusedId(card.id)}
                onAdd={!readOnly && canAdd(card) ? () => addCard(card.id) : undefined}
                onContextRemove={readOnly ? undefined : () => removeCard(card.id)}
              />
            ))}
            {results.length === 0 && (
              <p className="col-span-full py-4 text-center text-xs text-slate-500">
                No cards match.
              </p>
            )}
          </div>
        </div>
      </section>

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
              <h2 className="ui-eyebrow text-slate-300">
                {dialog === 'import' ? 'Import deck' : 'Export deck'}
              </h2>
              <button
                type="button"
                onClick={() => setDialog(null)}
                aria-label="Close"
                className="text-slate-400 transition-colors hover:text-white"
              >
                ✕
              </button>
            </div>

            {dialog === 'import' ? (
              <>
                <p className="mt-1 text-xs text-slate-400">
                  Paste a standard deck list — one card per line: quantity, name, SET, number.
                </p>
                <textarea
                  value={importText}
                  onChange={(event) => {
                    setImportText(event.target.value);
                    setImportError(null);
                  }}
                  rows={12}
                  spellCheck={false}
                  placeholder="4 Abra TWM 80"
                  className="ui-field mt-3 resize-none p-2 font-mono text-xs"
                />
                {importError && <p className="mt-1 text-xs text-red-400">{importError}</p>}
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="ui-btn-secondary"
                  >
                    Cancel
                  </button>
                  <button type="button" onClick={handleImport} className="ui-btn-primary">
                    Import
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-1 text-xs text-slate-400">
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
