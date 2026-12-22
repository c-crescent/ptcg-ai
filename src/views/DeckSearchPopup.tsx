import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { useGameStore } from '../store/gameStore';
import { isAnimationBusy, useAnimationsBusy } from '../ui/animationQueue';
import { Presence } from '../ui/Presence';
import { CARD_DB } from '../cards/data';
import { cardImageUrl } from '../cards/images';
import {
  compatibleModes,
  matchesFilter,
  searchChoices,
  searchLimits,
  sortChoices,
  distinctKey,
  type SearchChoice,
} from '../engine/search';
import type { CardFilter, PendingSearch } from '../engine/types';
import { PeekModal } from '../ui/PeekModal';
import { usePortrait } from '../ui/usePortrait';
import { CardPopup } from './PokemonPopup';

/** Card height in the carousel (smaller than it was, so more cards are in view). */
const CARD_HEIGHT = '22vh';

function describeScope(search: PendingSearch): string {
  const deck =
    search.deckOwner && search.deckOwner !== search.player ? "your opponent's deck" : 'your deck';
  if (search.scope.kind === 'all') return `Search ${deck}`;
  return `Look at the ${search.scope.kind} ${search.scope.count} cards of ${deck}`;
}

function describeRest(search: PendingSearch): string | null {
  if (search.destination === 'hold') {
    return 'Then you attach one to a Pokémon and put the other into your hand. Your deck is shuffled.';
  }
  if (search.destination === 'attach') {
    if (search.attachEach) {
      return search.attachEach.length > 1
        ? 'One is attached to each of the Pokémon you chose, in the order you chose them. Your deck is shuffled.'
        : 'It is attached to the Pokémon you chose. Your deck is shuffled.';
    }
    return search.attachTo === undefined
      ? 'Then you attach it to one of your Pokémon. Your deck is shuffled.'
      : 'Then they are attached to the Pokémon you chose. Your deck is shuffled.';
  }
  if (search.max === 0) return null;
  if (search.destination === 'top' && search.rest !== 'shuffle') {
    return 'The first one you choose is the top card.';
  }
  if (search.destination === 'top') {
    return 'Your deck is shuffled, then these go on top: the first one you choose is the top card.';
  }
  if (search.rest === 'shuffle') {
    return search.deckOwner && search.deckOwner !== search.player
      ? "Your opponent's deck is shuffled afterwards."
      : 'Your deck is shuffled afterwards.';
  }
  if (search.rest === 'bottom') return 'The cards you don’t take go to the bottom of your deck.';
  if (search.rest === 'shuffleBottom') {
    return 'The cards you don’t take are shuffled and go to the bottom of your deck.';
  }
  if (search.rest === 'discard') return 'The cards you don’t take are discarded.';
  return null;
}

function CarouselCard({
  choice,
  position,
  selected,
  order,
  onToggle,
  onInfo,
  grid,
}: {
  /** In the portrait grid the card fills its cell instead of having a fixed height. */
  grid?: boolean;
  choice: SearchChoice;
  /** Where the card is in the deck, shown when only the top or bottom is looked at. */
  position: string | null;
  selected: boolean;
  /** The pick's place in the order chosen, when that order matters. */
  order: number | null;
  onToggle: () => void;
  onInfo: () => void;
}) {
  const card = CARD_DB[choice.cardId];
  const src = cardImageUrl(card?.imageUrl, 'LG');
  return (
    <div
      data-valid={choice.valid}
      data-selected={selected}
      className={`relative transition-transform duration-150 ${
        grid ? 'w-full' : 'shrink-0 snap-center'
      } ${selected ? '-translate-y-1' : ''}`}
      style={grid ? { aspectRatio: '5 / 7' } : { height: CARD_HEIGHT, aspectRatio: '5 / 7' }}
    >
      <button
        type="button"
        onClick={choice.valid ? onToggle : undefined}
        aria-pressed={choice.valid ? selected : undefined}
        aria-disabled={!choice.valid}
        aria-label={`${card?.name ?? choice.cardId}${choice.valid ? '' : ' (cannot be chosen)'}`}
        className={`block h-full w-full overflow-hidden rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
          choice.valid
            ? `cursor-pointer ${selected ? 'ring-4 ring-amber-400' : 'ring-1 ring-white/20 hover:ring-white/60'}`
            : 'cursor-not-allowed opacity-40 ring-1 ring-white/10 grayscale'
        }`}
      >
        {src ? (
          <img
            src={src}
            alt=""
            draggable={false}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-slate-800 p-2 text-center text-sm text-slate-300">
            {card?.name ?? choice.cardId}
          </span>
        )}
      </button>
      {selected && (
        <span className="pointer-events-none absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-sm font-black text-slate-950 shadow">
          {order ?? '✓'}
        </span>
      )}
      {position && (
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-bold text-slate-100">
          {position}
        </span>
      )}
      <button
        type="button"
        onClick={onInfo}
        aria-label={`Details of ${card?.name ?? choice.cardId}`}
        className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/30 bg-surface/90 text-xs font-bold text-white shadow hover:bg-white/10"
      >
        i
      </button>
    </div>
  );
}

/**
 * The panel a card effect opens when it searches your deck (see engine/search.ts): the cards it
 * can look at in a carousel, those you may take first and the rest greyed out after a divider. The
 * search stays open until you answer it; "Take nothing" is offered only when the effect allows it.
 */
/** "a, b and c". */
function listWords(words: string[]): string {
  return words.length <= 1
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** A short name for what a filter matches, for "1 Stage 1 Pokémon and 1 Stage 2 Pokémon". */
function filterLabel(filter: CardFilter): string {
  if (filter.supertype === 'Pokemon') {
    const kind = filter.subtype ?? (filter.evolution ? 'Evolution' : '');
    return `${kind ? `${kind} ` : ''}${filter.type ? `${filter.type} ` : ''}Pokémon`;
  }
  if (filter.supertype === 'Energy') {
    return `${filter.subtype === 'Basic' ? 'Basic ' : ''}${filter.type ? `${filter.type} ` : ''}Energy`;
  }
  if (filter.subtype === 'Tool') return 'Pokémon Tool';
  return filter.subtype ?? filter.name ?? 'card';
}

export function DeckSearchPopup() {
  const state = useGameStore((s) => s.state);
  const dispatch = useGameStore((s) => s.dispatch);
  // The popup waits for the board's animations to finish, then fades in.
  const animating = useAnimationsBusy();
  const search = state.pendingSearch;
  const mine = search?.player === 'player';

  // A new search starts with nothing chosen.
  const searchKey = search ? `${search.source}|${state.log.length}` : '';
  // A search only shows once the commit that started it has had its chance to queue animations: the first render of
  // a new search can't know yet that the board is about to animate, so it is held back (and, being never shown, it
  // never has to fade out again). `readyKey` is the search that has been allowed to show.
  const [readyKey, setReadyKey] = useState('');
  useEffect(() => {
    if (!searchKey) {
      setReadyKey('');
      return;
    }
    if (animating) return;
    const timer = setTimeout(() => {
      if (!isAnimationBusy()) setReadyKey(searchKey);
    }, 0);
    return () => clearTimeout(timer);
  }, [searchKey, animating]);
  const [chosen, setChosen] = useState<{ key: string; picks: number[] }>({ key: '', picks: [] });
  const picks = chosen.key === searchKey ? chosen.picks : [];
  const [info, setInfo] = useState<string | null>(null);

  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setEdges({
      start: track.scrollLeft <= 2,
      end: track.scrollLeft + track.clientWidth >= track.scrollWidth - 2,
    });
  }, []);
  // Dragging the track with the mouse scrolls it (touch already scrolls natively). A drag that moves
  // more than a few pixels is not a click, so the card under the pointer is not toggled.
  const drag = useRef({ startX: 0, startScroll: 0, pressed: false, moved: false });
  const [dragging, setDragging] = useState(false);
  const onTrackDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag.current = {
      startX: event.clientX,
      startScroll: event.currentTarget.scrollLeft,
      pressed: true,
      moved: false,
    };
  };
  const onTrackMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state.pressed) return;
    const delta = event.clientX - state.startX;
    if (!state.moved && Math.abs(delta) < 5) return;
    if (!state.moved) {
      state.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    event.currentTarget.scrollLeft = state.startScroll - delta;
  };
  const onTrackUp = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state.pressed) return;
    state.pressed = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    // `moved` stays set until the click that follows the release has been swallowed.
    if (state.moved) setTimeout(() => (drag.current.moved = false), 0);
  };
  const scrollBy = useCallback((direction: -1 | 1) => {
    const track = trackRef.current;
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: 'smooth' });
  }, []);

  const view = useMemo(() => {
    if (!search) return null;
    return {
      choices: sortChoices(searchChoices(state, search), search),
      limits: searchLimits(state, search),
    };
  }, [state, search]);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, view?.choices.length]);

  const portrait = usePortrait();
  const canSkip = Boolean(view && view.limits.min === 0);
  const submit = useCallback(
    (indices: number[]) => dispatch({ type: 'ResolveSearch', player: 'player', picks: indices }),
    [dispatch],
  );
  useEffect(() => {
    if (!mine || info || animating || readyKey !== searchKey) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') scrollBy(-1);
      else if (event.key === 'ArrowRight') scrollBy(1);
      else if (event.key === 'Escape' && canSkip) submit([]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mine, info, animating, readyKey, searchKey, canSkip, scrollBy, submit]);

  if (!search || !view || !mine || animating || readyKey !== searchKey)
    return <Presence className="relative z-[110]">{null}</Presence>;
  const { choices, limits: baseLimits } = view;
  const validCount = choices.filter((choice) => choice.valid).length;
  // "Up to 2 Basic Pokémon or 1 Evolution Pokémon": what is selected decides which alternatives are
  // still open, and so how many may be taken.
  const selectedIds = picks.map((index) => state.players[search.deckOwner ?? 'player'].deck[index]);
  const openModes = search.modes ? compatibleModes(search, selectedIds) : null;
  const limits =
    openModes && picks.length > 0
      ? { ...baseLimits, max: Math.max(0, ...openModes.map((mode) => mode.max)) }
      : baseLimits;
  const over = picks.length > limits.max;
  // All or nothing (Deduction Kit): put every card back in order, or none and they go to the bottom.
  const partial = search.allOrNothing === true && picks.length > 0 && picks.length < limits.max;
  const missing = picks.length < limits.min || partial;
  // Only a look (Trembling Wings): there is nothing to pick.
  const lookOnly = search.max === 0;
  const rest = describeRest(search);
  const cards = `${validCount} card${validCount === 1 ? '' : 's'} you can take${
    search.distinct === 'type'
      ? ', each of a different type'
      : search.distinct === 'trainerKind'
        ? ': 1 Item, 1 Pokémon Tool, 1 Supporter and 1 Stadium'
        : search.distinct === 'oneEach'
          ? `: ${listWords((search.filter.anyOf ?? []).map((entry) => `1 ${filterLabel(entry)}`))}`
          : ''
  }`;
  // "Of different types": once a card is selected, the other cards of its type cannot be chosen.
  const takenTypes = new Set(
    picks.map((index) =>
      distinctKey(CARD_DB[state.players[search.deckOwner ?? 'player'].deck[index]], search),
    ),
  );
  const blocked = (choice: SearchChoice) =>
    choice.valid &&
    !picks.includes(choice.index) &&
    ((search.distinct !== undefined &&
      takenTypes.has(distinctKey(CARD_DB[choice.cardId], search))) ||
      // The other alternative: once a Basic Pokémon is selected, Evolution Pokémon are out, and vice versa.
      (openModes !== null &&
        picks.length > 0 &&
        !openModes.some((mode) => matchesFilter(CARD_DB[choice.cardId], mode.filter))));
  const instruction = search.modes
    ? `Choose up to ${search.modes
        .map((mode) => `${mode.max} ${mode.label}`)
        .join(' or ')} (${validCount} you can take).`
    : lookOnly
      ? 'You look at it, then it goes back.'
      : search.allOrNothing
        ? `Choose all ${limits.max} to put them back on top in that order, or none to shuffle them and put them on the bottom of your deck.`
        : limits.max === 0
          ? 'Nothing here can be chosen.'
          : limits.min === 0
            ? `Choose up to ${limits.max} of the ${cards}.`
            : limits.min === limits.max
              ? `Choose ${limits.max} of the ${cards}.`
              : `Choose ${limits.min} to ${limits.max} of the ${cards}.`;
  const firstInvalid = choices.findIndex((choice) => !choice.valid);
  const toggle = (index: number) =>
    !lookOnly &&
    setChosen((current) => {
      const base = current.key === searchKey ? current.picks : [];
      if (base.includes(index)) return { key: searchKey, picks: base.filter((i) => i !== index) };
      // "Take 1": clicking another valid card moves the selection to it instead of needing a deselect first.
      return { key: searchKey, picks: limits.max === 1 ? [index] : [...base, index] };
    });
  const positionLabel = (choice: SearchChoice): string | null => {
    if (search.scope.kind === 'all') return null;
    return search.scope.kind === 'top'
      ? `#${choice.index + 1} from top`
      : `#${state.players[search.deckOwner ?? 'player'].deck.length - choice.index} from bottom`;
  };

  return (
    <Presence className="relative z-[110]">
      <>
        <PeekModal label={`${search.source}: ${describeScope(search)}`}>
          <div className="flex max-h-full min-h-0 w-full max-w-[min(72rem,96vw)] flex-col gap-3 ui-panel bg-surface/95 p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-lg font-bold text-slate-100">{search.source}</h2>
              <span className="text-sm text-slate-400">{describeScope(search)}</span>
              {lookOnly ? null : (
                <span
                  className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                    over ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-slate-200'
                  }`}
                >
                  Selected {picks.length} / {limits.max}
                </span>
              )}
            </div>
            <p className="-mt-1 text-xs text-slate-400">
              {instruction} {rest}
            </p>

            {portrait ? (
              <div
                className="grid min-h-0 flex-1 grid-cols-3 content-start gap-2 overflow-y-auto overscroll-contain px-1 py-2"
                style={{ scrollbarWidth: 'thin', scrollbarColor: '#475569 transparent' }}
              >
                {choices.length === 0 && (
                  <p className="col-span-full py-10 text-center text-sm text-slate-400">
                    There are no cards to look at.
                  </p>
                )}
                {choices.map((choice, position) => (
                  <Fragment key={choice.index}>
                    {position === firstInvalid && position > 0 && (
                      <div
                        className="col-span-full flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                        aria-hidden
                      >
                        <span className="h-px flex-1 bg-white/20" />
                        Can’t choose
                        <span className="h-px flex-1 bg-white/20" />
                      </div>
                    )}
                    <CarouselCard
                      grid
                      choice={blocked(choice) ? { ...choice, valid: false } : choice}
                      position={positionLabel(choice)}
                      selected={picks.includes(choice.index)}
                      order={search.destination === 'top' ? picks.indexOf(choice.index) + 1 : null}
                      onToggle={() => toggle(choice.index)}
                      onInfo={() => setInfo(choice.cardId)}
                    />
                  </Fragment>
                ))}
              </div>
            ) : (
              <div className="relative flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => scrollBy(-1)}
                  disabled={edges.start}
                  aria-label="Previous cards"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-surface text-xl text-slate-200 transition-colors hover:border-white/30 hover:bg-white/10 disabled:opacity-30"
                >
                  ‹
                </button>
                <div
                  ref={trackRef}
                  onScroll={measure}
                  onWheel={(event) => event.currentTarget.scrollBy({ left: event.deltaY })}
                  onPointerDown={onTrackDown}
                  onPointerMove={onTrackMove}
                  onPointerUp={onTrackUp}
                  onPointerCancel={onTrackUp}
                  onClickCapture={(event) => {
                    if (drag.current.moved) {
                      event.stopPropagation();
                      event.preventDefault();
                    }
                  }}
                  className={`flex min-w-0 flex-1 items-center gap-3 overflow-x-auto px-2 py-4 ${
                    dragging ? 'cursor-grabbing select-none' : 'snap-x cursor-grab'
                  }`}
                  style={{ scrollbarWidth: 'thin', scrollbarColor: '#475569 transparent' }}
                >
                  {choices.length === 0 && (
                    <p className="w-full py-10 text-center text-sm text-slate-400">
                      There are no cards to look at.
                    </p>
                  )}
                  {choices.map((choice, position) => (
                    <div key={choice.index} className="flex items-center gap-3">
                      {position === firstInvalid && position > 0 && (
                        <div
                          className="mx-1 flex shrink-0 flex-col items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                          aria-hidden
                        >
                          <span className="h-16 w-px bg-white/20" />
                          <span className="[writing-mode:vertical-rl]">Can’t choose</span>
                          <span className="h-16 w-px bg-white/20" />
                        </div>
                      )}
                      <CarouselCard
                        choice={blocked(choice) ? { ...choice, valid: false } : choice}
                        position={positionLabel(choice)}
                        selected={picks.includes(choice.index)}
                        order={
                          search.destination === 'top' ? picks.indexOf(choice.index) + 1 : null
                        }
                        onToggle={() => toggle(choice.index)}
                        onInfo={() => setInfo(choice.cardId)}
                      />
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => scrollBy(1)}
                  disabled={edges.end}
                  aria-label="Next cards"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-surface text-xl text-slate-200 transition-colors hover:border-white/30 hover:bg-white/10 disabled:opacity-30"
                >
                  ›
                </button>
              </div>
            )}

            <div className="flex items-center gap-3">
              <span className={`text-xs ${over || missing ? 'text-red-400' : 'text-slate-500'}`}>
                {over
                  ? `Too many: take at most ${limits.max}.`
                  : missing
                    ? `Choose ${partial ? `all ${limits.max}` : `at least ${limits.min}`}.`
                    : canSkip && !lookOnly && !search.allOrNothing
                      ? 'You may also take nothing.'
                      : ''}
              </span>
              <button
                type="button"
                onClick={() => submit(picks)}
                disabled={over || missing}
                className="ml-auto rounded-lg bg-amber-400 px-5 py-2 text-xs font-bold uppercase tracking-wide text-slate-950 shadow transition-colors enabled:hover:bg-amber-300 disabled:bg-white/10 disabled:text-slate-500"
              >
                {lookOnly
                  ? 'Done'
                  : search.allOrNothing
                    ? picks.length > 0
                      ? 'Put back on top'
                      : 'Shuffle to the bottom'
                    : picks.length > 0
                      ? `Take ${picks.length}`
                      : canSkip
                        ? 'Take nothing'
                        : 'Confirm'}
              </button>
            </div>
          </div>
        </PeekModal>
        {info ? (
          <CardPopup
            cardId={info}
            note="In your deck"
            imageHeight={340}
            onClose={() => setInfo(null)}
          />
        ) : null}
      </>
    </Presence>
  );
}
