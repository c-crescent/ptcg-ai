import { useMemo, useState } from 'react';
import type { CardDef } from '../engine/types';
import { CloseButton } from '../ui/CloseButton';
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
          </div>
        </div>
      ))}
    </div>
  );
  const main = cards.filter(shown);
  const promos = PROMO_CARDS.filter(shown);

  return (
    <div className="space-y-4">
      <PageHeader name="Collection" title={set.name} detail={`${have} of ${cards.length} cards`} />
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search cards…"
          enterKeyHint="search"
          aria-label="Search cards"
          className="ui-field mr-1 w-52 py-1.5"
        />
        {SHOW.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={show === key}
            onClick={() => setShow(key)}
            className="ui-chip"
          >
            {label}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-white/15" aria-hidden />
        {FILTERS.filter((key) => !key.endsWith('Energy')).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={filters.includes(key)}
            onClick={() =>
              setFilters((on) => (on.includes(key) ? on.filter((k) => k !== key) : [...on, key]))
            }
            className="ui-chip"
          >
            {FILTER_LABEL[key] ?? key}
          </button>
        ))}
      </div>
      {grid(main)}
      {promos.length > 0 && (
        <section>
          <h2 className="ui-eyebrow mb-2">Only in the Battle Decks</h2>
          {grid(promos)}
        </section>
      )}
      {main.length + promos.length === 0 && (
        <p className="py-6 text-center text-sm text-slate-400">No cards match.</p>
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
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={card.name}
    >
      <div className="ui-panel flex max-h-[92dvh] w-full max-w-sm flex-col bg-surface p-3">
        <div className="flex items-center justify-between pb-2">
          <span className="text-sm text-slate-400">
            {card.rarity ?? 'Promo'} · {count === 0 ? 'not owned yet' : `${count} owned`}
          </span>
          <CloseButton onClick={onClose} />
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
