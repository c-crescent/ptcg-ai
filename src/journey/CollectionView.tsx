import { useMemo, useState } from 'react';
import type { CardDef } from '../engine/types';
import { CloseButton } from '../ui/CloseButton';
import { useDialogFocus } from '../ui/useDialogFocus';
import { PageHeader } from '../ui/PageHeader';
import {
  CardFace,
  CardTile,
  FILTER_LABEL,
  FILTERS,
  findCards,
  type FilterKey,
} from '../ui/cardParts';
import { usePortrait } from '../ui/usePortrait';
import { useJourneyStore } from './journeyStore';
import { ProgressBar } from './parts';
import { PROMO_CARDS, SETS, SET_CARDS } from './pool';

type Show = 'all' | 'owned' | 'missing';
const SHOW: [Show, string][] = [
  ['all', 'All'],
  ['owned', 'Owned'],
  ['missing', 'Missing'],
];

/** Every card of the set by number, the owned ones in colour. */
export function CollectionView() {
  const owned = useJourneyStore((s) => s.save?.owned) ?? {};
  const portrait = usePortrait();
  const [show, setShow] = useState<Show>('all');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<FilterKey[]>([]);
  const [open, setOpen] = useState<CardDef | null>(null);
  const set = SETS[0];
  const cards = SET_CARDS[set.code];
  const have = cards.filter((card) => owned[card.id]).length;
  // (Found in the order of the set: the search only says which cards match.)
  const matching = useMemo(
    () =>
      new Set(findCards([...cards, ...PROMO_CARDS], query, filters, 'Name').map((card) => card.id)),
    [cards, query, filters],
  );
  const shown = (card: CardDef) =>
    matching.has(card.id) && (show === 'all' || (show === 'owned') === !!owned[card.id]);

  const grid = (list: readonly CardDef[]) => (
    <div
      className={`grid gap-2 ${
        portrait
          ? 'grid-cols-[repeat(auto-fill,minmax(88px,1fr))]'
          : 'grid-cols-[repeat(auto-fill,minmax(110px,1fr))]'
      }`}
    >
      {list.map((card) => (
        <div key={card.id} className="min-w-0">
          <CardTile
            card={card}
            badge={owned[card.id] ? `×${owned[card.id]}` : undefined}
            missing={!owned[card.id]}
            touch={portrait}
            onClick={() => setOpen(card)}
          />
          <div className="mt-0.5 flex items-baseline gap-1 text-[11px] text-slate-400">
            <span className="tabular-nums">{card.id.slice(card.id.indexOf('-') + 1)}</span>
            <span className="truncate">{card.name}</span>
            {!owned[card.id] && <span className="sr-only">not owned</span>}
          </div>
        </div>
      ))}
    </div>
  );
  const main = cards.filter(shown);
  const promos = PROMO_CARDS.filter(shown);
  const found = main.length + promos.length;
  const narrowed = query.trim() !== '' || filters.length > 0 || show !== 'all';

  return (
    <div className="space-y-4">
      <div className="max-w-xl space-y-3">
        <PageHeader
          name="Collection"
          title={set.name}
          detail={`${have} of ${cards.length} cards`}
        />
        <ProgressBar value={have} max={cards.length} label="Cards collected" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search cards…"
          type="search"
          enterKeyHint="search"
          aria-label="Search cards"
          className="ui-field min-h-11 text-base sm:min-h-9 sm:w-52 sm:py-1.5 sm:text-sm"
        />
        <div role="group" aria-label="Show" className="flex gap-2">
          {SHOW.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={show === key}
              onClick={() => setShow(key)}
              className="ui-chip min-h-10 touch-manipulation sm:min-h-9"
            >
              {label}
            </button>
          ))}
        </div>
        <span className="mx-1 hidden h-4 w-px bg-white/15 sm:block" aria-hidden />
        <div role="group" aria-label="Kind of card" className="flex flex-wrap gap-2">
          {FILTERS.filter((key) => !key.endsWith('Energy')).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filters.includes(key)}
              onClick={() =>
                setFilters((on) => (on.includes(key) ? on.filter((k) => k !== key) : [...on, key]))
              }
              className="ui-chip min-h-10 touch-manipulation sm:min-h-9"
            >
              {FILTER_LABEL[key] ?? key}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className={narrowed ? 'text-sm text-slate-400' : 'sr-only'}>
        {found} {found === 1 ? 'card' : 'cards'} shown
      </p>
      {grid(main)}
      {promos.length > 0 && (
        <section>
          <h2 className="ui-eyebrow mb-2">Only in the Battle Decks</h2>
          {grid(promos)}
        </section>
      )}
      {found === 0 && (
        <div className="py-6 text-center">
          <p className="text-sm text-slate-400">No cards match your search and filters.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilters([]);
              setShow('all');
            }}
            className="ui-btn-secondary mt-3 min-h-11"
          >
            Show all cards
          </button>
        </div>
      )}
      {open && <CardDialog card={open} count={owned[open.id] ?? 0} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** One card, large, with its text. */
export function CardDialog({
  card,
  count,
  onClose,
}: {
  card: CardDef;
  count: number;
  onClose: () => void;
}) {
  const box = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex outline-none items-center justify-center bg-black/70 p-3"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={card.name}
    >
      <div className="ui-panel flex max-h-[92dvh] w-full max-w-sm flex-col bg-surface p-3">
        <div className="flex items-center justify-between pb-2">
          <span className="text-sm text-slate-400">
            {card.rarity ?? 'Promo'} · {count === 0 ? 'not owned yet' : `${count} owned`}
          </span>
          <CloseButton onClick={onClose} className="!h-11 !w-11" />
        </div>
        <CardFace
          card={card}
          count={count}
          canAdd={false}
          countInvalid={false}
          onAdd={() => undefined}
          onRemove={() => undefined}
          readOnly
          sheet
        />
      </div>
    </div>
  );
}
