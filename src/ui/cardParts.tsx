import { useEffect, useRef, useState } from 'react';
import { damageLabel } from '../cards/data';
import { cardImageUrl } from '../cards/images';
import { BRACKET_TYPES, TypeBadge } from './TypeBadge';
import { CardName } from './Glyph';
import type { CardDef, EnergyType } from '../engine/types';

/**
 * The parts a list of cards is built from: the tile, the large card with its text, the filters and the sort orders. Used by
 * both deck builders (`src/views/DeckBuilder.tsx`) and the Journey's collection.
 */

export type SortKey = 'Name' | 'Type' | 'HP' | 'Category';
export type FilterKey =
  | 'Pokemon'
  | 'Trainer'
  | 'Energy'
  | 'Item'
  | 'Supporter'
  | 'Stadium'
  | 'Tool'
  | 'Basic Energy'
  | 'Special Energy';

export const SORT_OPTIONS: SortKey[] = ['Name', 'Type', 'HP', 'Category'];
export const FILTERS: FilterKey[] = [
  'Pokemon',
  'Trainer',
  'Energy',
  'Item',
  'Supporter',
  'Stadium',
  'Tool',
  'Basic Energy',
  'Special Energy',
];

export const FILTER_LABEL: Partial<Record<FilterKey, string>> = { Pokemon: 'Pokémon' };

export function matchesFilter(card: CardDef, key: FilterKey): boolean {
  const subtypes = card.subtypes ?? [];
  switch (key) {
    case 'Pokemon':
    case 'Trainer':
    case 'Energy':
      return card.supertype === key;
    case 'Basic Energy':
      return card.supertype === 'Energy' && subtypes.includes('Basic');
    case 'Special Energy':
      return card.supertype === 'Energy' && subtypes.includes('Special');
    default:
      return card.supertype === 'Trainer' && subtypes.includes(key);
  }
}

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

export function CheckIcon() {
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

export function BurgerIcon() {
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

export function CardTile({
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
  onLongPress,
  touch = false,
  badge,
  missing = false,
}: {
  card: CardDef;
  count?: number;
  /** Shown in the corner instead of the count ("2/3": in the deck, owned). */
  badge?: string;
  /** A card the player doesn't own (Journey Mode): greyed out. */
  missing?: boolean;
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
  /** Touch: held for about half a second (the tap itself does the main action). */
  onLongPress?: () => void;
  /** Touch layout: the +/- controls are always visible and 40px, since there is no hover. */
  touch?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longFired = useRef(false);
  const pressStart = useRef({ x: 0, y: 0 });
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  useEffect(() => cancelPress, []);
  const imageSrc = cardImageUrl(card.imageUrl, 'SM');
  const showImage = Boolean(imageSrc) && !failed;
  const centerBadge = countBadge === 'center';
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => {
        if (longFired.current) {
          longFired.current = false;
          return;
        }
        onClick();
      }}
      onPointerDown={
        onLongPress
          ? (event) => {
              if (event.pointerType === 'mouse') return;
              longFired.current = false;
              pressStart.current = { x: event.clientX, y: event.clientY };
              cancelPress();
              pressTimer.current = setTimeout(() => {
                longFired.current = true;
                pressTimer.current = null;
                onLongPress();
              }, 450);
            }
          : undefined
      }
      onPointerMove={
        onLongPress
          ? (event) => {
              if (
                pressTimer.current &&
                Math.hypot(
                  event.clientX - pressStart.current.x,
                  event.clientY - pressStart.current.y,
                ) > 10
              ) {
                cancelPress();
              }
            }
          : undefined
      }
      onPointerUp={onLongPress ? cancelPress : undefined}
      onPointerCancel={onLongPress ? cancelPress : undefined}
      onPointerLeave={onLongPress ? cancelPress : undefined}
      onContextMenu={(event) => {
        if (onLongPress) {
          event.preventDefault();
          return;
        }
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
      className={`group relative aspect-[3/4] cursor-pointer select-none overflow-hidden rounded-md border bg-black/30 transition-colors [-webkit-touch-callout:none] ${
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
            className={`absolute inset-0 h-full w-full object-cover ${
              missing ? 'opacity-40 grayscale' : ''
            }`}
          />
          {!centerBadge && (
            <div className="pointer-events-none absolute left-1 right-6 top-1.5 hidden rounded bg-black/55 px-1 py-0.5 backdrop-blur-sm group-hover:block">
              <div className="line-clamp-2 text-[11px] font-semibold leading-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.95),0_0_6px_rgba(0,0,0,0.9)]">
                <CardName name={card.name} />
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={`h-1 w-full ${barColor(card)}`} />
          <div className="p-1.5">
            <div className="line-clamp-2 text-[11px] font-semibold leading-tight">
              <CardName name={card.name} />
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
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
        <div
          className={`group/ctrl absolute flex gap-1 ${
            touch
              ? 'inset-1 items-end justify-between'
              : 'bottom-1.5 left-1/2 -translate-x-1/2 items-center'
          }`}
        >
          {onDecrement && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onDecrement();
              }}
              disabled={!canDecrement}
              aria-label={`Remove one ${card.name}`}
              className={`${
                touch ? 'h-9 w-9' : 'invisible h-6 w-6 group-hover/ctrl:visible'
              } flex touch-manipulation items-center justify-center rounded-md bg-surface text-white shadow-lg ring-1 ring-white/30 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40`}
            >
              <MinusIcon />
            </button>
          )}
          <span
            className={`rounded-md border text-center font-bold text-white shadow-lg ${
              touch
                ? 'absolute right-0 top-0 min-w-7 px-1.5 py-0.5 text-xs'
                : 'min-w-8 px-2 py-0.5 text-sm'
            } ${invalid ? 'border-red-400/70 bg-red-600' : 'border-white/25 bg-black/80'}`}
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
              className={`${
                touch ? 'h-9 w-9' : 'invisible h-6 w-6 group-hover/ctrl:visible'
              } flex touch-manipulation items-center justify-center rounded-md bg-amber-400 text-slate-950 shadow-lg transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40`}
            >
              <PlusIcon />
            </button>
          )}
        </div>
      )}
      {(badge !== undefined || (count !== undefined && count > 0)) && !centerBadge && (
        <span
          className={`absolute right-1 top-1.5 rounded bg-black/70 px-1 font-bold text-white ${
            touch ? 'text-xs' : 'text-[11px]'
          }`}
        >
          {badge ?? count}
        </span>
      )}
      {onAdd && !touch && (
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

export function CardFace({
  card,
  count,
  canAdd,
  countInvalid,
  onAdd,
  onRemove,
  readOnly = false,
  sheet = false,
}: {
  card: CardDef;
  count: number;
  canAdd: boolean;
  countInvalid: boolean;
  onAdd: () => void;
  onRemove: () => void;
  /** Viewing a bot deck: the count shows, the +/- buttons do not. */
  readOnly?: boolean;
  /** Bottom sheet on a phone: a shorter image and always-visible 44px controls. */
  sheet?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imageSrc = cardImageUrl(card.imageUrl, 'LG');
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden ui-well">
      <div className={`h-1.5 w-full shrink-0 ${barColor(card)}`} />
      <div className="shrink-0 p-3 pb-0">
        <div
          className={`group relative aspect-[3/4] overflow-hidden rounded-lg bg-white/5 ${
            sheet ? 'mx-auto h-[26dvh] w-auto' : 'w-full'
          }`}
        >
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
                className={`${
                  sheet ? 'h-11 w-11' : 'invisible h-7 w-7 group-hover:visible'
                } flex touch-manipulation items-center justify-center rounded-md bg-surface text-white shadow-lg ring-1 ring-white/30 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40`}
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
                className={`${
                  sheet ? 'h-11 w-11' : 'invisible h-7 w-7 group-hover:visible'
                } flex touch-manipulation items-center justify-center rounded-md bg-amber-400 text-slate-950 shadow-lg transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <PlusIcon />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-bold leading-tight">
            <CardName name={card.name} />
          </h3>
          {card.supertype === 'Pokemon' && (
            <span className="shrink-0 text-sm font-bold text-slate-300">{card.hp} HP</span>
          )}
        </div>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
          <span>
            {card.supertype === 'Pokemon' ? 'Pokémon' : card.supertype}
            {card.subtypes?.length ? ` · ${card.subtypes.join(' ')}` : ''}
          </span>
          {card.type && <TypeBadge type={card.type} />}
        </p>

        {card.text && (
          <p className="mt-3 whitespace-pre-line rounded-lg border border-white/10 bg-black/30 p-2.5 text-sm leading-snug text-slate-300">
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
                <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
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
                  <p className="mt-1 whitespace-pre-line text-sm leading-snug text-slate-300">
                    {renderEffectText(attack.text)}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : null}

        {card.supertype === 'Pokemon' && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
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
          <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 p-2.5 text-sm text-slate-300">
            <span>Provides</span>
            <TypeBadge type={card.provides ?? 'Colorless'} />
            <span>Energy.</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** The cards of a list that match the search text and any filter that is on, in the sort order. */
export function findCards(
  cards: readonly CardDef[],
  query: string,
  filters: readonly FilterKey[],
  sort: SortKey,
): CardDef[] {
  const text = query.trim().toLowerCase();
  let list = cards.filter(
    (card) => filters.length === 0 || filters.some((key) => matchesFilter(card, key)),
  );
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
      sorted.sort((a, b) => a.supertype.localeCompare(b.supertype) || a.name.localeCompare(b.name));
      break;
  }
  return sorted;
}
