import { exportLogText, formatLogLine, splitLogByTurn, turnTitle } from '../ui/historyLog';
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { ReplayActions, ReplayBar, REPLAY_BAR_HEIGHT } from './ReplayBar';
import { currentReplay, useGameStore } from '../store/gameStore';
import { CARD_DB, damageLabel } from '../cards/data';
import { ImpactBurst } from '../ui/ImpactBurst';
import { burstMs } from '../ui/burstLevel';
import { handOrder } from '../ui/handOrder';
import { cardImageUrl, preloadCardImage } from '../cards/images';
import { useCardImageSrc } from '../cards/useCardImageSrc';
import { CardPopup, PokemonPopup, type PopupTarget } from './PokemonPopup';
import { DeckSearchPopup } from './DeckSearchPopup';
import {
  AbilityUsedBadge,
  DamageBadge,
  EnergyAmountBadge,
  EnergyCountBadge,
  StatusPills,
  RainbowEnergyBadge,
} from '../ui/PokemonBadges';
import type { StatusCondition } from '../engine/types';
import { ORDER, playAnimation, useAnimationsBusy } from '../ui/animationQueue';
import { PeekButton } from '../ui/PeekModal';
import { Presence } from '../ui/Presence';
import { BRACKET_TYPES } from '../ui/TypeBadge';
import {
  DragContext,
  dropHighlight,
  dropOnActiveSpot,
  dropOnBench,
  dropOnPlayZone,
  dropOnStadium,
  dropOnPokemon,
  isDraggable,
  isPlayZoneCard,
  isStadiumCard,
  beginTouchDrag,
  touchDragActive,
  useDropTarget,
} from './dragdrop';
import { trainerUnavailableReason, type Action } from '../engine/actions';
import {
  abilityUsedThisTurn,
  handAbilityName,
  handAbilityUnavailableReason,
  stadiumEffectName,
  stadiumEffectUnavailableReason,
} from '../engine/abilities';
import { heldAttachable, paysChoiceCost } from '../engine/choice';
import { energyFrom } from '../engine/passives';
import { CloseButton } from '../ui/CloseButton';
import { usePortrait, useShort } from '../ui/usePortrait';
import type {
  ChoiceOption,
  PendingAttach,
  PendingChoice,
  PlayerId,
  PokemonInPlay,
} from '../engine/types';

/** Every card is 17vh tall (width = 17vh * 5/7). A replay's bar takes its height off the screen first. */
function boardStyle(replaying: boolean): CSSProperties {
  return {
    '--cwb': replaying
      ? `calc((100vh - ${REPLAY_BAR_HEIGHT}) * 0.17 * 5 / 7)`
      : 'calc(17vh * 5 / 7)',
    '--cw': 'var(--cwb)',
    '--side': 'calc(var(--cw) + 0.75rem)',
  } as CSSProperties;
}

/**
 * Phone held upright: each Bench is two rows of --cols cards with the side columns beside it. The board card
 * size fits the height (two benches of
 * two rows, the two Actives at 1.2x, the hand).
 */
function portraitStyle(): CSSProperties {
  return {
    '--cwb': 'min(calc((100dvh - 7.5rem) / 10.5), calc((100vw - 6.5rem) / var(--cols)))',
    '--cw': 'var(--cwb)',
    // Fixed, so the Bench between the side columns can be measured without feeding back into it.
    '--side': '3rem',
  } as CSSProperties;
}

/** Hovering any card shows it at full size in the dead space left of the stadium. */
interface PreviewContextValue {
  hovered: string | null;
  setHovered: (cardId: string | null | ((current: string | null) => string | null)) => void;
}
const PreviewContext = createContext<PreviewContextValue>({ hovered: null, setHovered: () => {} });

/** A hand card (Energy, Pokemon Tool or Evolution) picked up and waiting for a Pokemon to use it on. */
interface SelectionContextValue {
  selected: string | null;
  setSelected: (cardId: string | null) => void;
}
const SelectionContext = createContext<SelectionContextValue>({
  selected: null,
  setSelected: () => {},
});

/**
 * A card effect waiting for the player to pick cards that are already visible: Pokemon in play,
 * attached Energy, cards in hand or in a discard pile. Those cards are clicked directly (no panel).
 * Picks resolve by themselves once as many are chosen as the effect takes; clicking a chosen card
 * again takes it back.
 */
const NO_PICKS: number[] = [];

interface ChoiceContextValue {
  choice: PendingChoice | null;
  /** Indices (into choice.options) picked so far. */
  picks: number[];
  /** The option matching, as an index into choice.options, or -1. */
  find: (match: (option: ChoiceOption) => boolean) => number;
  toggle: (index: number) => void;
  /** Answer with what is picked so far (for "up to N" effects). */
  done: () => void;
  /** Back out of a choice the player started themselves (a retreat), when it can be abandoned. */
  cancel?: () => void;
}
const ChoiceContext = createContext<ChoiceContextValue>({
  choice: null,
  picks: [],
  find: () => -1,
  toggle: () => {},
  done: () => {},
});

/**
 * Energy cards a search held back (Crispin, Metal Maker): shown in the prompt bar. The player picks one (or, for "any
 * number" effects, several) and then the Pokemon to attach them to, or drags them onto the Pokemon.
 */
interface AttachContextValue {
  held: PendingAttach | null;
  /** Indices (into held.cards) of the Energy cards picked up, in the order picked. */
  selected: number[];
  /** Pick up this card, or put it back. */
  select: (index: number) => void;
  /** Pick up every card that can still be attached ("any number" effects), or put them all back. */
  selectAll: () => void;
  /** Attach the picked-up Energy cards to this Pokemon. */
  place: (target: 'active' | number) => void;
  /** End an "any number" effect (Metal Maker) early. */
  finish: () => void;
}
const AttachContext = createContext<AttachContextValue>({
  held: null,
  selected: [],
  select: () => {},
  selectAll: () => {},
  place: () => {},
  finish: () => {},
});

/** The ResolveAttach action that attaches these held cards (at least one) to one Pokemon. */
function attachHeld(cards: number[], target: 'active' | number): Action {
  const [card, ...others] = cards;
  return {
    type: 'ResolveAttach',
    player: 'player',
    card,
    target,
    ...(others.length > 0 ? { others } : {}),
  };
}

/**
 * "View board" for the prompts of card effects (the choice, attach and yes / no bars, and the discard pile opened for
 * a choice): while true they are hidden so the board under them can be seen. Their picks are kept, and the board can
 * still be clicked to answer.
 */
const PeekContext = createContext(false);

/** Opens the details popup for a Pokemon in play (see PokemonPopup). */
const PopupContext = createContext<(target: PopupTarget) => void>(() => {});

/** Opens the discard pile viewer for a player. */
type PileZone = 'discard' | 'deck';
const DiscardContext = createContext<(owner: PlayerId, zone?: PileZone) => void>(() => {});

/** Opens the Stadium in play (its card, and its effect when it has one that can be used). */
const StadiumContext = createContext<() => void>(() => {});

/**
 * Click behaviour for Pokemon in play. With a hand card selected it attaches that Energy or Tool, or
 * evolves into that Evolution card; during setup it takes the Pokemon back to the hand; after a
 * Knock Out a Benched Pokemon becomes the new Active; otherwise it opens the details popup.
 */
function usePokemonClick(): (
  target: 'active' | number,
  owner?: PlayerId,
) => (() => void) | undefined {
  const { selected, setSelected } = useContext(SelectionContext);
  const phase = useGameStore((s) => s.state.phase);
  const dispatch = useGameStore((s) => s.dispatch);
  const openPopup = useContext(PopupContext);
  const { choice, find, toggle } = useContext(ChoiceContext);
  const attach = useContext(AttachContext);
  return (target, owner = 'player') => {
    if (attach.held && attach.selected.length > 0 && owner === 'player') {
      // Energy cards held by a card effect are picked up: clicking your Pokemon attaches them.
      return () => attach.place(target);
    }
    if (choice) {
      // A card effect is asking for a Pokemon: clicking one that can be picked picks it.
      const index = find(
        (option) => option.kind === 'pokemon' && option.owner === owner && option.slot === target,
      );
      if (index >= 0) return () => toggle(index);
    }
    if (owner === 'bot') {
      // The opponent's Pokemon can be inspected (its setup placements stay hidden until the game starts).
      return phase === 'setup' ? undefined : () => openPopup({ owner, target });
    }
    if (phase === 'setup') {
      return () => dispatch({ type: 'ReturnToHand', player: 'player', target });
    }
    if (phase === 'promotion') {
      // After a Knock Out: click a Benched Pokemon to make it the new Active.
      return typeof target === 'number'
        ? () => dispatch({ type: 'Promote', player: 'player', benchIndex: target })
        : undefined;
    }
    if (selected !== null) {
      return () => {
        const supertype = CARD_DB[selected]?.supertype;
        dispatch(
          supertype === 'Energy'
            ? { type: 'AttachEnergy', player: 'player', cardId: selected, target }
            : supertype === 'Pokemon'
              ? { type: 'Evolve', player: 'player', cardId: selected, target }
              : { type: 'AttachTool', player: 'player', cardId: selected, target },
        );
        setSelected(null);
      };
    }
    // Otherwise open the details popup, where attacks, Abilities and Retreat live.
    return () => openPopup({ owner: 'player', target });
  };
}
const CARD_SIZE: CSSProperties = {
  width: 'var(--cw)',
  aspectRatio: '5 / 7',
  flexShrink: 1,
  minWidth: 0,
};
const PILE_SIZE: CSSProperties = { width: 'calc(var(--cw) * 0.48)', aspectRatio: '5 / 7' };
/**
 * Upright phones: a card turned a quarter turn, so its top points left (-90) or right (90). The box
 * around it is already landscape (7:5); this fills it with the card turned. Elsewhere it changes nothing.
 */
function Turned({ turn, children }: { turn: -90 | 90; children: ReactNode }) {
  const portrait = usePortrait();
  if (!portrait) return <>{children}</>;
  return (
    <div
      className="absolute left-1/2 top-1/2"
      style={{
        height: '140%',
        aspectRatio: '5 / 7',
        transform: `translate(-50%, -50%) rotate(${turn}deg)`,
      }}
    >
      {children}
    </div>
  );
}

function CardBack() {
  return (
    <img
      src={`${import.meta.env.BASE_URL}card-back.png`}
      alt=""
      draggable={false}
      className="h-full w-full rounded-md"
    />
  );
}

function CardFace({ cardId }: { cardId: string }) {
  const card = CARD_DB[cardId];
  const src = cardImageUrl(card?.imageUrl, 'MD');
  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-md bg-slate-800 p-1 text-center text-[11px] text-slate-300">
        {card?.name ?? cardId}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={card.name}
      title={card.name}
      draggable={false}
      className="h-full w-full rounded-md"
    />
  );
}

/** What the ghost layer needs to know about a card on the board (see PokemonGhosts). */
interface GhostTrack {
  id: string;
  kind: 'pokemon' | 'card' | 'hand';
  cardId: string;
  name: string;
  /** For a stack of identical hand cards: how many are in it. */
  count?: number;
  /** Whose discard pile the card goes to when it leaves play (it flies there). */
  owner?: PlayerId;
}
const trackAttributes = (track?: GhostTrack) =>
  track
    ? {
        'data-track': track.id,
        'data-kind': track.kind,
        'data-card': track.cardId,
        'data-name': track.name,
        ...(track.count !== undefined ? { 'data-count': String(track.count) } : {}),
        ...(track.owner ? { 'data-owner': track.owner } : {}),
      }
    : {};

function Slot({
  children,
  onClick,
  size = CARD_SIZE,
  cardId,
  selected = false,
  choosable = false,
  draggable = false,
  onDragStart,
  onDragEnd,
  onPointerDown,
  className = '',
  track,
  attrs,
}: {
  children?: ReactNode;
  onClick?: () => void;
  size?: CSSProperties;
  /** Extra classes (the hand's draw animation). */
  className?: string;
  /** Lets the board remember where this card is, so it can animate when it leaves (see PokemonGhosts). */
  track?: GhostTrack;
  /** Other data attributes (the discard pile marks itself so cards can fly to it). */
  attrs?: Record<string, string>;
  /** When set, hovering this slot previews the card at full size. */
  cardId?: string;
  /** Highlights a hand card that is waiting for an attach target. */
  selected?: boolean;
  /** This card can be picked for the card effect that is asking (a dashed amber outline). */
  choosable?: boolean;
  /** Hand cards can be dragged onto the board (see dragdrop.tsx). */
  draggable?: boolean;
  onDragStart?: (event: DragEvent) => void;
  onDragEnd?: () => void;
  /** A finger on a draggable card starts a touch drag (see beginTouchDrag). */
  onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void;
}) {
  const { setHovered } = useContext(PreviewContext);
  useEffect(() => {
    if (!cardId) return;
    // A slot that unmounts while hovered (card played) must not leave a stale preview.
    return () => setHovered((current) => (current === cardId ? null : current));
  }, [cardId, setHovered]);
  const interactive = onClick ? 'cursor-pointer transition hover:brightness-110' : '';
  return (
    <div
      style={draggable ? { touchAction: 'none', userSelect: 'none', ...size } : size}
      {...trackAttributes(track)}
      {...attrs}
      onClick={onClick}
      draggable={draggable || undefined}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onPointerDown={onPointerDown}
      onMouseEnter={cardId ? () => setHovered(cardId) : undefined}
      onMouseLeave={
        cardId ? () => setHovered((current) => (current === cardId ? null : current)) : undefined
      }
      className={`relative rounded-md ${interactive} ${className} ${
        selected
          ? 'ring-4 ring-amber-400'
          : choosable
            ? 'outline-dashed outline-2 outline-offset-2 outline-amber-300/80'
            : ''
      }`}
    >
      {children}
    </div>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span className="absolute bottom-0 right-0 rounded-tl-md rounded-br-md bg-amber-400 px-1 text-xs font-bold leading-tight text-slate-950">
      {n}
    </span>
  );
}

/**
 * Prizes: face-down cards at the real 5:7 ratio, laid out as 2 rows of 3 that fill the side box.
 * Each card is half the box height, so it is wider than a third of the box; the grid's start /
 * centre / end alignment makes the columns overlap (stack on top of each other) instead of
 * growing the block. Cards fill row by row, so the block keeps its size as prizes are taken.
 */
/** Upright phones: each Prize card's height as a share of the column's. The six overlap, the first at the top edge and the last at the bottom. */
const PRIZE_CARD = 0.3;

function Prizes({
  count,
  owner,
  faceUp,
}: {
  count: number;
  owner: PlayerId;
  /** Testing aid ("Show bot's hand and Prizes"): the Prize cards' ids, shown face up. */
  faceUp?: readonly string[];
}) {
  // Upright phones: a narrow, tall side column, so the prizes are 2 wide and 3 high.
  const portrait = usePortrait();
  // (Turned on their side, top rightwards, towards the board, they are 1 wide and 6 high.)
  const cols = portrait ? 1 : 3;
  const align = ['start', 'center', 'end'] as const;
  // Upright phones: cards bigger than the column, lined up with its inner edge, so each runs off the screen's
  // edge (its bottom hidden) and the next covers part of it. They are spread from the top of the column to the
  // bottom, so the stack is as tall as the box was.
  const place = (slot: number): CSSProperties =>
    portrait
      ? {
          position: 'absolute',
          right: 0,
          top: `calc(${slot} * (100% - ${PRIZE_CARD * 100}%) / 5)`,
          height: `${PRIZE_CARD * 100}%`,
          aspectRatio: '7 / 5',
        }
      : { height: '100%', aspectRatio: '5 / 7', justifySelf: align[slot % cols] };
  const animations = useGameStore((s) => s.animations);
  // Prize cards that were just taken stay in their spot until their turn, then lift off and fly towards their
  // owner's hand.
  const previous = useRef(count);
  const nextId = useRef(0);
  const [leaving, setLeaving] = useState<{ id: number; slot: number; delay: number | null }[]>([]);
  // Prize cards dealt out at the start of a game fly in one after another.
  const [dealing, setDealing] = useState<{ from: number; to: number; delay: number | null } | null>(
    null,
  );
  useLayoutEffect(() => {
    const before = previous.current;
    if (animations && count > before) {
      const range = { from: before, to: Math.min(count, 6) };
      setDealing({ ...range, delay: null });
      playAnimation({
        order: ORDER.deal,
        group: `deal|${owner}`,
        duration: 600 + (range.to - range.from) * 110,
        start: (delay) => {
          setDealing({ ...range, delay });
          setTimeout(() => setDealing(null), delay + 1400);
        },
      });
    }
    previous.current = count;
    if (!animations || count >= before) return;
    const taken: { id: number; slot: number; delay: number | null }[] = [];
    for (let slot = count; slot < Math.min(before, 6); slot += 1) {
      nextId.current += 1;
      taken.push({ id: nextId.current, slot, delay: null });
    }
    if (taken.length === 0) return;
    setLeaving((current) => [...current, ...taken]);
    const ids = new Set(taken.map((entry) => entry.id));
    playAnimation({
      order: ORDER.prize,
      group: `prize|${owner}`,
      duration: 800,
      start: (delay) => {
        setLeaving((current) =>
          current.map((entry) => (ids.has(entry.id) ? { ...entry, delay } : entry)),
        );
        setTimeout(
          () => setLeaving((current) => current.filter((entry) => !ids.has(entry.id))),
          delay + 1200,
        );
      },
    });
  }, [count, animations, owner]);
  return (
    <div
      className={`relative h-full w-full ${portrait ? '' : 'grid grid-cols-3 grid-rows-2 gap-0.5'}`}
    >
      {Array.from({ length: Math.min(count, 6) }).map((_, i) => (
        <div
          key={i}
          style={{
            ...place(i),
            ...(dealing && i >= dealing.from && i < dealing.to && dealing.delay !== null
              ? { animationDelay: `${dealing.delay + (i - dealing.from) * 110}ms` }
              : {}),
          }}
          className={`relative min-w-0 ${
            dealing && i >= dealing.from && i < dealing.to
              ? dealing.delay === null
                ? 'anim-wait'
                : 'anim-deal'
              : ''
          }`}
        >
          <Turned turn={90}>{faceUp?.[i] ? <CardFace cardId={faceUp[i]} /> : <CardBack />}</Turned>
        </div>
      ))}
      {leaving.map(({ id, slot, delay }) => (
        <div
          key={`leaving-${id}`}
          style={{
            ...place(slot),
            ...(portrait
              ? {}
              : { gridColumn: (slot % cols) + 1, gridRow: Math.floor(slot / cols) + 1 }),
            zIndex: 60,
            ...(delay !== null ? { animationDelay: `${delay}ms` } : {}),
          }}
          className={`pointer-events-none relative min-w-0 ${
            delay === null ? '' : owner === 'player' ? 'anim-prize-down' : 'anim-prize-up'
          }`}
        >
          <Turned turn={90}>
            <CardBack />
          </Turned>
        </div>
      ))}
      <Count n={count} />
    </div>
  );
}

/** Whether `short` can be made from `long` by dropping cards (without reordering the rest). */
function isSubsequence(short: readonly string[], long: readonly string[]): boolean {
  let at = 0;
  for (const card of long) {
    if (at < short.length && card === short[at]) at += 1;
  }
  return at === short.length;
}

/**
 * A deck pile. It shuffles (two halves riffle together) when its order is mixed up, in its turn in the animation
 * queue. (The count is hidden while it does.)
 */
function Deck({ cards, owner }: { cards: string[]; owner: PlayerId }) {
  const animations = useGameStore((s) => s.animations);
  // When a hand was shuffled into this deck (Lillie's Determination, Judge) the shuffle comes straight after the hand
  // went in, before the new cards are drawn; any other shuffle comes after the cards taken from the deck have moved.
  const handShuffles = useGameStore((s) => s.state.handShuffles?.[owner] ?? 0);
  const seenHandShuffles = useRef(handShuffles);
  const previous = useRef(cards);
  const [shuffleFx, setShuffleFx] = useState<{ id: number; delay: number } | null>(null);
  // The card count is hidden from the moment a shuffle is noticed until it has finished.
  // (Counted: two shuffles can be waiting at once, and the count stays hidden until the last has finished.)
  const [shuffling, setShuffling] = useState(false);
  const shufflesPending = useRef(0);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = cards;
    const fromHand = handShuffles !== seenHandShuffles.current;
    seenHandShuffles.current = handShuffles;
    // Cards leaving the top or going under the bottom keep the order of the rest; anything else is a shuffle.
    // (Cards put on the bottom, like the other card of Recon Directive, only change the last few places.)
    const tail = Math.min(8, Math.floor(cards.length / 3));
    let ordered = isSubsequence(before, cards);
    for (let cut = 0; cut <= tail && !ordered; cut += 1) {
      ordered = isSubsequence(cards.slice(0, cards.length - cut), before);
    }
    const shuffled =
      fromHand || (before !== cards && before.length > 1 && cards.length > 1 && !ordered);
    if (!animations || !shuffled) return;
    shufflesPending.current += 1;
    setShuffling(true);
    playAnimation({
      order: fromHand ? ORDER.leave + 1 : ORDER.shuffle,
      group: `shuffle|${owner}`,
      duration: 900,
      start: (delay) => {
        const id = Date.now();
        setShuffleFx({ id, delay });
        setTimeout(() => {
          setShuffleFx((current) => (current?.id === id ? null : current));
          shufflesPending.current -= 1;
          if (shufflesPending.current <= 0) setShuffling(false);
        }, delay + 1000);
      },
    });
  }, [cards, animations, owner, handShuffles]);
  const replaying = useGameStore((s) => s.replaySession !== null);
  const openPile = useContext(DiscardContext);
  return (
    <Slot
      size={PILE_SIZE}
      attrs={{ 'data-deck': owner }}
      // A replay shows every card, so the deck can be opened like the discard pile.
      onClick={replaying ? () => openPile(owner, 'deck') : undefined}
    >
      <CardBack />
      {shuffleFx ? (
        <>
          <div
            key={`l-${shuffleFx.id}`}
            aria-hidden
            className="anim-shuffle-l pointer-events-none absolute inset-0 z-10"
            style={{ animationDelay: `${shuffleFx.delay}ms` }}
          >
            <CardBack />
          </div>
          <div
            key={`r-${shuffleFx.id}`}
            aria-hidden
            className="anim-shuffle-r pointer-events-none absolute inset-0 z-10"
            style={{ animationDelay: `${shuffleFx.delay}ms` }}
          >
            <CardBack />
          </div>
        </>
      ) : null}
      {shuffling ? null : <Count n={cards.length} />}
    </Slot>
  );
}

function Discard({ cards, owner }: { cards: string[]; owner: PlayerId }) {
  const top = cards[cards.length - 1];
  const openDiscard = useContext(DiscardContext);
  return (
    <Slot
      size={PILE_SIZE}
      attrs={{ 'data-discard': owner }}
      cardId={top}
      onClick={() => openDiscard(owner)}
    >
      {top ? <CardFace cardId={top} /> : <EmptyPile />}
      <Count n={cards.length} />
    </Slot>
  );
}

/** Placeholder shown in a pile slot with no cards, so the (clickable) pile is still visible. */
function EmptyPile() {
  return <div className="h-full w-full rounded-md border border-dashed border-white/15" />;
}

/**
 * Side panel listing a discard pile, newest first. Identical cards are grouped into one tile with a
 * count badge; clicking a tile opens that card's details above everything. It does not dim the board,
 * so you can keep playing with it open.
 */
function DiscardPanel({
  owner,
  zone,
  onClose,
  onCard,
  cardOpen,
}: {
  owner: PlayerId;
  zone: PileZone;
  onClose: () => void;
  onCard: (cardId: string) => void;
  /** A card detail popup is open on top; Escape should close that first, not this panel. */
  cardOpen: boolean;
}) {
  const cards = useGameStore((s) => s.state.players[owner][zone]);
  const noun = zone === 'deck' ? 'deck' : 'discard pile';
  // A card effect asking for cards from this pile: it opens by itself, each card is its own tile and
  // the ones that can be picked are clicked directly.
  const { choice, picks, find, toggle } = useContext(ChoiceContext);
  const choosing = Boolean(
    zone === 'discard' &&
    choice?.options.some((option) => option.kind === 'discard' && option.owner === owner),
  );
  const groups = useMemo(() => {
    const byId = new Map<string, number>();
    // Newest first: walk the pile from the top, so a card's tile sits where it was last discarded.
    for (let i = cards.length - 1; i >= 0; i -= 1)
      byId.set(cards[i], (byId.get(cards[i]) ?? 0) + 1);
    return [...byId.entries()];
  }, [cards]);
  useEffect(() => {
    if (cardOpen || choosing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardOpen, choosing, onClose]);
  return (
    <aside
      role="dialog"
      aria-label={`${owner === 'player' ? 'Your' : "Opponent's"} ${noun}`}
      className="fixed left-2 top-12 z-40 flex max-h-[calc(100vh-4rem)] flex-col ui-panel bg-surface/95"
      style={{ width: 'calc(3 * var(--cw) + 2 * 0.5rem + 1.5rem + 0.5rem)' }}
    >
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
        <h2 className="ui-eyebrow text-slate-300">
          {owner === 'player' ? 'Your' : "Opponent's"} {zone}
        </h2>
        <span className="text-xs text-slate-400">{cards.length}</span>
        {choosing ? null : (
          <CloseButton onClick={onClose} label={`Close ${noun}`} className="ml-auto h-7 w-7" />
        )}
      </div>
      {choosing && choice ? (
        <div className="flex min-h-0 flex-wrap content-start gap-2 overflow-y-auto p-3">
          {cards.map((cardId, index) => {
            const pick = find(
              (option) =>
                option.kind === 'discard' && option.owner === owner && option.index === index,
            );
            return (
              <Slot
                key={`${index}-${cardId}`}
                cardId={cardId}
                selected={picks.includes(pick)}
                choosable={pick >= 0}
                onClick={pick >= 0 ? () => toggle(pick) : undefined}
              >
                <div className={pick >= 0 ? 'h-full w-full' : 'h-full w-full opacity-40 grayscale'}>
                  <CardFace cardId={cardId} />
                </div>
              </Slot>
            );
          })}
        </div>
      ) : groups.length === 0 ? (
        <p className="px-3 py-4 text-center text-sm text-slate-400">The {noun} is empty.</p>
      ) : (
        <div className="flex min-h-0 flex-wrap content-start gap-2 overflow-y-auto p-3">
          {groups.map(([cardId, count]) => (
            <Slot key={cardId} cardId={cardId} onClick={() => onCard(cardId)}>
              <CardFace cardId={cardId} />
              {count > 1 && <Count n={count} />}
            </Slot>
          ))}
        </div>
      )}
    </aside>
  );
}

function SideStack({
  children,
  column,
  bare,
}: {
  children: ReactNode;
  column?: boolean;
  /** Upright phones: no box around it (the Prizes run off the screen's edge). */
  bare?: boolean;
}) {
  // `column`: upright phones, where the column is too narrow for two things side by side.
  const portrait = usePortrait() && column;
  return (
    <div
      style={{ width: 'var(--side)' }}
      className={`flex shrink-0 items-center justify-center gap-1 rounded-lg border ${portrait && bare ? 'border-transparent' : 'border-white/15 bg-black/30'} ${portrait ? 'flex-col p-0.5' : 'p-1'}`}
    >
      {children}
    </div>
  );
}

/** A small fan of cards: the hand. */
function HandIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden
    >
      <rect x="3" y="7" width="8" height="12" rx="1.5" transform="rotate(-14 7 13)" />
      <rect x="12" y="6" width="8" height="12" rx="1.5" transform="rotate(12 16 12)" fill="#0b0e14" />
    </svg>
  );
}

function HandCount({ n }: { n: number }) {
  return (
    <div
      className="flex flex-col items-center text-xs font-semibold text-slate-300"
      title="Cards in hand"
    >
      <HandIcon />
      <span key={n} className="anim-bump">
        {n}
      </span>
    </div>
  );
}

/** The colour each Special Condition rings in when it is applied. */
const STATUS_COLOR: Record<StatusCondition, string> = {
  Asleep: '#6366f1',
  Burned: '#ea580c',
  Confused: '#c026d3',
  Paralyzed: '#facc15',
  Poisoned: '#16a34a',
};

/**
 * Things that are on the board for the first time animate in; a Pokemon that merely moves (retreat, promotion) or
 * an attached card that comes along with it does not. Ids are remembered while their element is mounted, and a
 * remount in the same commit (a Pokemon changing places) renders before the old element's cleanup runs, so it
 * still counts as seen.
 */
const seenOnBoard = new Set<string>();
function useFirstSeen(rawId: string): boolean {
  // (Instance ids start over in every game, so the game's seed is part of the id.)
  const seed = useGameStore((s) => s.state.seed);
  const id = `${seed}|${rawId}`;
  const [first] = useState(() => !seenOnBoard.has(id));
  useEffect(() => {
    seenOnBoard.add(id);
    return () => {
      seenOnBoard.delete(id);
    };
  }, [id]);
  return first;
}

/**
 * A mount animation that waits its turn in the animation queue (see ui/animationQueue.ts): hidden (`null` = no
 * animation, -1 = waiting) until it is scheduled, then it plays with the delay it was given.
 */
function useQueuedStart(
  active: boolean,
  order: number,
  group: string,
  duration: number,
): number | null {
  const animations = useGameStore((s) => s.animations);
  const [delay, setDelay] = useState<number | null>(active && animations ? -1 : null);
  const queued = useRef(false); // (a development double-run of the effect must not queue it twice)
  useLayoutEffect(() => {
    if (delay !== -1 || queued.current) return;
    queued.current = true;
    playAnimation({ order, group, duration, start: setDelay });
  }, [delay, order, group, duration]);
  return delay;
}

/** The class and inline delay that go with a queued animation's current phase. */
function queuedProps(
  delay: number | null,
  className: string,
): { className?: string; style?: CSSProperties } {
  if (delay === null) return {};
  if (delay < 0) return { className: 'anim-wait' };
  return { className, style: { animationDelay: `${delay}ms` } };
}

/** One attached card's frame: a newly attached card slides out from under its Pokemon into its strip. */
/**
 * Attached Energy grouped by name: one entry per kind, at the first copy's place, with how many copies there
 * are. The strips show one card per entry, with a counter for the extra copies.
 */
function energyGroups(cardIds: readonly string[]): { index: number; count: number }[] {
  const groups: { index: number; count: number; name: string }[] = [];
  cardIds.forEach((cardId, index) => {
    const name = CARD_DB[cardId]?.name ?? cardId;
    const group = groups.find((entry) => entry.name === name);
    if (group) group.count += 1;
    else groups.push({ index, count: 1, name });
  });
  return groups;
}

function StripFrame({
  id,
  slideFrom,
  animate,
  style,
  children,
}: {
  id: string;
  /** Where it starts: shifted towards (and so hidden under) the Pokemon. */
  slideFrom: string;
  /** False when the Pokemon itself just arrived (its cards come with it). */
  animate: boolean;
  style: CSSProperties;
  children: ReactNode;
}) {
  const first = useFirstSeen(id);
  const delay = useQueuedStart(first && animate, ORDER.attach, 'attach', 550);
  const queued = queuedProps(delay, 'anim-slide-under');
  return (
    <div
      className={queued.className}
      style={{ ...style, ...queued.style, ['--from' as string]: slideFrom }}
    >
      {children}
    </div>
  );
}

/** How long a hit holds up the next step: its burst, then a moment to read the number before anyone falls. */
const hitStepMs = (struck: number) => (struck > 0 ? burstMs(struck) + 450 : 650);

/** When the number appears: after the burst of an attack hit, otherwise almost at once. */
const amountDelay = (struck: number) => (struck > 0 ? burstMs(struck) : 120);

/** The number that rises off a Pokemon: damage taken (positive) or healed (negative). */
function FloatingAmount({ amount, delay }: { amount: number; delay: number }) {
  return (
    <span
      aria-hidden
      style={{ animationDelay: `${delay}ms` }}
      className={`anim-float pointer-events-none absolute left-1/2 top-1/3 z-50 text-2xl font-black [-webkit-text-stroke:5px_#1c0a0a] [paint-order:stroke_fill] [text-shadow:0_2px_6px_rgba(0,0,0,0.9)] ${
        amount > 0 ? 'text-red-400' : 'text-emerald-300'
      }`}
    >
      {amount > 0 ? `-${amount}` : `+${-amount}`}
    </span>
  );
}

/** How far an attached card pokes out from under its Pokemon (a strip that is easy to hover and click). */
const POKE = 'calc(var(--cw) * 0.2)';
const CARD_HEIGHT = 'calc(var(--cw) * 1.4)';

/**
 * A Pokemon with its attached cards tucked underneath it: Energy poke out to the left, Pokemon Tools
 * to the right, one strip per card, the first attached closest to the Pokemon. Hovering a strip
 * previews that card and clicking it opens its details (clicking the Pokemon opens the Pokemon's).
 * The unit is as wide as the Pokemon plus its strips, so a Benched Pokemon makes its bench grow;
 * `balanced` (the Active spot) reserves the same room on both sides to keep the card centred.
 */
function PokemonUnit({
  pokemon,
  owner,
  target,
  hidden = false,
  balanced = false,
}: {
  pokemon: PokemonInPlay;
  owner: PlayerId;
  target: 'active' | number;
  hidden?: boolean;
  balanced?: boolean;
}) {
  const { selected } = useContext(SelectionContext);
  const phase = useGameStore((s) => s.state.phase);
  const openPopup = useContext(PopupContext);
  const onPokemon = usePokemonClick();
  const { choice, picks, find, toggle } = useContext(ChoiceContext);
  const attachTarget = useContext(AttachContext);
  const attachable =
    attachTarget.held !== null && attachTarget.selected.length > 0 && owner === 'player';
  const pokemonPick = choice
    ? find((o) => o.kind === 'pokemon' && o.owner === owner && o.slot === target)
    : -1;
  // Your own Pokemon accept dragged Energy, Tools and Evolution cards.
  const drop = useDropTarget((state, cardId) =>
    owner === 'player' ? dropOnPokemon(target)(state, cardId) : null,
  );

  const arrived = useFirstSeen(`pokemon|${pokemon.instanceId}`);
  const popDelay = useQueuedStart(arrived, ORDER.arrive, 'arrive', 500);
  const pop = queuedProps(popDelay, 'anim-pokemon-in');
  // Animations (played in turn by the animation queue): the Active attacker lunges, damage / healing flashes, an
  // Ability glows.
  const animations = useGameStore((s) => s.animations);
  const lastAttack = useGameStore((s) => s.state.lastAttack);
  const seenAttack = useRef(lastAttack?.seq ?? 0);
  const [lunge, setLunge] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!lastAttack || lastAttack.seq === seenAttack.current) return;
    seenAttack.current = lastAttack.seq;
    if (!animations || target !== 'active' || lastAttack.player !== owner) return;
    playAnimation({
      order: ORDER.lunge,
      group: `lunge|${owner}`,
      duration: 450,
      start: (delay) => {
        setLunge(delay);
        setTimeout(() => setLunge(null), delay + 600);
      },
    });
  }, [lastAttack, target, owner, animations]);
  const lastDamage = useRef(pokemon.damageCounters);
  // `struck` is the part an attack dealt: that bursts, other damage (Poison, recoil, counters) doesn't.
  const [change, setChange] = useState<{
    id: number;
    amount: number;
    struck: number;
    delay: number;
  } | null>(null);
  const hitCount = useGameStore((s) => s.state.attackHits?.length ?? 0);
  const seenHits = useRef(hitCount);
  const changeId = useRef(0);
  useLayoutEffect(() => {
    const amount = (pokemon.damageCounters - lastDamage.current) * 10;
    lastDamage.current = pokemon.damageCounters;
    const struck = (useGameStore.getState().state.attackHits ?? [])
      .slice(seenHits.current)
      .filter((hit) => hit.instanceId === pokemon.instanceId)
      .reduce((total, hit) => total + hit.damage, 0);
    seenHits.current = hitCount;
    if (amount === 0 || !animations) return;
    playAnimation({
      order: ORDER.hit,
      group: 'hit',
      duration: hitStepMs(struck),
      start: (delay) => {
        changeId.current += 1;
        const id = changeId.current;
        setChange({ id, amount, struck, delay });
        // (Only this hit's: a second attack's may be showing by then.)
        setTimeout(
          () => setChange((current) => (current?.id === id ? null : current)),
          delay + amountDelay(struck) + 1300,
        );
      },
    });
  }, [pokemon.damageCounters, pokemon.instanceId, hitCount, animations]);

  // Using an Ability: the Pokemon glows and its name rises above it.
  const lastAbility = useGameStore((s) => s.state.lastAbility);
  const seenAbility = useRef(lastAbility?.seq ?? 0);
  const [abilityFx, setAbilityFx] = useState<{ id: number; name: string; delay: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    if (!lastAbility || lastAbility.seq === seenAbility.current) return;
    seenAbility.current = lastAbility.seq;
    if (!animations || lastAbility.instanceId !== pokemon.instanceId) return;
    playAnimation({
      order: ORDER.ability,
      group: 'ability',
      duration: 1400,
      start: (delay) => {
        setAbilityFx({ id: lastAbility.seq, name: lastAbility.name, delay });
        setTimeout(() => setAbilityFx(null), delay + 1700);
      },
    });
  }, [lastAbility, pokemon.instanceId, animations]);

  // Evolving: the old card stays until the flash of light, then the new one shows.
  const lastCardId = useRef(pokemon.card.id);
  const [oldCardId, setOldCardId] = useState<string | null>(null);
  const [evolveFx, setEvolveFx] = useState<{ id: number; delay: number } | null>(null);
  useLayoutEffect(() => {
    const before = lastCardId.current;
    lastCardId.current = pokemon.card.id;
    if (before === pokemon.card.id || !animations || hidden) return;
    setOldCardId(before);
    playAnimation({
      order: ORDER.evolve,
      group: 'evolve',
      duration: 900,
      start: (delay) => {
        setEvolveFx({ id: Date.now(), delay });
        setTimeout(() => setOldCardId(null), delay + 350);
        setTimeout(() => setEvolveFx(null), delay + 1000);
      },
    });
  }, [pokemon.card.id, animations, hidden]);

  // A new Special Condition: the Pokemon rings in the condition's colour and its name rises.
  const lastStatus = useRef<string[]>(pokemon.status);
  const [statusFx, setStatusFx] = useState<{
    id: number;
    names: StatusCondition[];
    delay: number;
  } | null>(null);
  useLayoutEffect(() => {
    const before = lastStatus.current;
    lastStatus.current = pokemon.status;
    const added = pokemon.status.filter((condition) => !before.includes(condition));
    if (added.length === 0 || !animations || hidden) return;
    playAnimation({
      order: ORDER.status,
      group: 'status',
      duration: 900,
      start: (delay) => {
        setStatusFx({ id: Date.now(), names: added, delay });
        setTimeout(() => setStatusFx(null), delay + 1800);
      },
    });
  }, [pokemon.status, animations, hidden]);

  // The opponent's setup Pokemon are face down until the game starts, then each flips face up.
  const wasHidden = useRef(hidden);
  const [revealing, setRevealing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  useLayoutEffect(() => {
    const was = wasHidden.current;
    wasHidden.current = hidden;
    if (!was || hidden || !animations) return;
    setRevealing(true); // keep the back showing until its turn
    playAnimation({
      order: ORDER.reveal,
      group: 'reveal',
      duration: 700,
      start: (delay) => {
        setTimeout(() => {
          setRevealing(false);
          setRevealed(true);
          setTimeout(() => setRevealed(false), 600);
        }, delay);
      },
    });
  }, [hidden, animations]);
  const abilityUsed = useGameStore((s) => abilityUsedThisTurn(s.state, pokemon));

  const energy = pokemon.energyCards;
  const tools = pokemon.tools;
  // Copies of the same Energy share one strip with a counter, to save room.
  // (Not while a card effect is asking which of this Pokemon's Energy cards to pick: each must be clickable.)
  const choosingEnergy =
    choice !== null &&
    energy.some(
      (_, index) =>
        find(
          (o) => o.kind === 'energy' && o.owner === owner && o.slot === target && o.index === index,
        ) >= 0,
    );
  const stacks = energyGroups(energy);
  const groups = choosingEnergy ? energy.map((_, index) => ({ index, count: 1 })) : stacks;
  // A copy that only shows because its stack is spread out for the choice was attached long ago: it doesn't slide in
  // (prompts wait for animations, so the stack would close and spread out again for ever), and it doesn't fly to the
  // discard pile when the stack closes.
  const unstacked = (kind: 'energy' | 'tool', index: number) =>
    kind === 'energy' && !stacks.some((stack) => stack.index === index);
  // What each Energy card provides right now, one character each: how many (Wild Growth makes a Grass Energy
  // "2"), or "A" for every type (Prism Energy on a Basic).
  const provided = useGameStore((s) =>
    energy
      .map((cardId) => {
        const gives = energyFrom(s.state, pokemon, cardId);
        return gives.includes('Any') ? 'A' : String(gives.length);
      })
      .join(''),
  );
  const reserve = Math.max(groups.length, tools.length);
  const left = balanced ? reserve : groups.length;
  const right = balanced ? reserve : tools.length;

  // While placing a card from the hand, or choosing a replacement Active, a click anywhere on the unit
  // acts on the Pokemon; otherwise a strip opens the details of the attached card.
  const attachedPick = (kind: 'energy' | 'tool', index: number) =>
    choice
      ? find((o) => o.kind === kind && o.owner === owner && o.slot === target && o.index === index)
      : -1;
  const stripClick = (kind: 'energy' | 'tool', index: number) => () => {
    if (attachedPick(kind, index) >= 0) {
      toggle(attachedPick(kind, index)); // a card effect is asking for this card
      return;
    }
    if (pokemonPick >= 0) {
      toggle(pokemonPick); // asking for the Pokemon: its attached cards are part of the target
      return;
    }
    const direct = onPokemon(target, owner);
    if (
      owner === 'player' &&
      direct &&
      (selected !== null || phase === 'promotion' || attachable)
    ) {
      direct();
    } else {
      openPopup({ owner, target, attachment: { kind, index } });
    }
  };
  const strip = (
    cardId: string,
    offset: string,
    z: number,
    kind: 'energy' | 'tool',
    index: number,
  ) => {
    const trackId = `${pokemon.instanceId}|${kind}|${cardId}|${
      (kind === 'energy' ? energy : tools).slice(0, index).filter((other) => other === cardId)
        .length
    }`;
    return (
      <StripFrame
        key={`${kind}-${index}-${cardId}`}
        id={`strip|${trackId}`}
        // Energy pokes out to the left, Tools to the right: they start hidden under the Pokemon.
        slideFrom={kind === 'energy' ? 'calc(var(--cw) * 0.7)' : 'calc(var(--cw) * -0.7)'}
        animate={!arrived && !unstacked(kind, index)}
        style={{
          position: 'absolute',
          top: 0,
          left: offset,
          width: 'var(--cw)',
          height: CARD_HEIGHT,
          zIndex: z,
        }}
      >
        <Slot
          track={
            hidden || unstacked(kind, index)
              ? undefined
              : {
                  id: trackId,
                  kind: 'card',
                  cardId,
                  name: CARD_DB[cardId]?.name ?? cardId,
                  owner,
                }
          }
          cardId={cardId}
          onClick={stripClick(kind, index)}
          selected={picks.includes(attachedPick(kind, index))}
          choosable={attachedPick(kind, index) >= 0}
          size={{ width: '100%', height: '100%' }}
        >
          <CardFace cardId={cardId} />
          {kind === 'energy' && !hidden && Number(provided[index]) > 1 ? (
            // In the part of the strip that stays visible beside the Pokemon.
            <EnergyAmountBadge amount={Number(provided[index])} />
          ) : null}
          {kind === 'energy' && !hidden && provided[index] === 'A' ? <RainbowEnergyBadge /> : null}
        </Slot>
      </StripFrame>
    );
  };

  return (
    <div
      {...drop.handlers}
      className={pop.className}
      style={{
        ...pop.style,
        position: 'relative',
        flexShrink: 0,
        width: `calc(var(--cw) + ${left + right} * ${POKE})`,
        height: CARD_HEIGHT,
        ...dropHighlight(drop.valid, drop.over),
      }}
    >
      {groups.map(({ index }, i) =>
        strip(energy[index], `calc(${left - 1 - i} * ${POKE})`, 10 - i, 'energy', index),
      )}
      {/* The counters sit above the Pokemon's art (z 30), centred on their strip, so none is cut off. */}
      {!hidden &&
        groups.map(({ count }, i) =>
          count > 1 ? (
            <EnergyCountBadge
              key={`count-${i}`}
              count={count}
              style={{ left: `calc(${left - 1 - i} * ${POKE} + ${POKE} / 2)` }}
            />
          ) : null,
        )}
      {tools.map((cardId, j) =>
        strip(cardId, `calc(${left + j + 1} * ${POKE})`, 10 - j, 'tool', j),
      )}
      <div
        className={
          lunge !== null
            ? owner === 'player'
              ? 'anim-lunge-up'
              : 'anim-lunge-down'
            : evolveFx
              ? 'anim-evolve'
              : undefined
        }
        style={{
          position: 'absolute',
          top: 0,
          left: `calc(${left} * ${POKE})`,
          zIndex: 20,
          ...(lunge !== null
            ? { animationDelay: `${lunge}ms` }
            : evolveFx
              ? { animationDelay: `${evolveFx.delay}ms` }
              : {}),
        }}
      >
        <div
          className={change ? (change.amount > 0 ? 'anim-hit' : 'anim-heal') : undefined}
          style={{
            position: 'relative',
            ...(change ? { animationDelay: `${change.delay}ms` } : {}),
          }}
          {...(hidden
            ? {}
            : trackAttributes({
                id: pokemon.instanceId,
                kind: 'pokemon',
                cardId: pokemon.card.id,
                name: pokemon.card.name,
              }))}
        >
          <Slot
            className={revealed ? 'anim-reveal' : ''}
            cardId={hidden ? undefined : pokemon.card.id}
            onClick={onPokemon(target, owner)}
            selected={pokemonPick >= 0 && picks.includes(pokemonPick)}
            choosable={pokemonPick >= 0 || attachable}
            size={{ width: 'var(--cw)', aspectRatio: '5 / 7' }}
          >
            {hidden || revealing ? (
              <CardBack />
            ) : (
              <>
                <CardFace cardId={oldCardId ?? pokemon.card.id} />
                <DamageBadge damage={pokemon.damageCounters * 10} />
                {abilityUsed ? <AbilityUsedBadge /> : null}
                {/* Only the Active Pokemon can have Special Conditions. */}
                {target === 'active' ? <StatusPills status={pokemon.status} /> : null}
              </>
            )}
          </Slot>
          {statusFx && !hidden ? (
            <>
              <span
                key={`status-${statusFx.id}`}
                aria-hidden
                className="anim-status pointer-events-none absolute inset-0 z-40 rounded-md"
                style={{
                  ['--c' as string]: STATUS_COLOR[statusFx.names[0]],
                  animationDelay: `${statusFx.delay}ms`,
                }}
              />
              <span
                key={`status-label-${statusFx.id}`}
                aria-hidden
                className="anim-ability-label pointer-events-none absolute left-1/2 top-0 z-50 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg"
                style={{
                  background: STATUS_COLOR[statusFx.names[0]],
                  animationDelay: `${statusFx.delay}ms`,
                }}
              >
                {statusFx.names.join(' + ')}
              </span>
            </>
          ) : null}
          {abilityFx && !hidden ? (
            <>
              <span
                key={`glow-${abilityFx.id}`}
                aria-hidden
                className="anim-ability pointer-events-none absolute inset-0 z-40 rounded-md"
                style={{ animationDelay: `${abilityFx.delay}ms` }}
              />
              <span
                key={`label-${abilityFx.id}`}
                aria-hidden
                // (The opponent's Bench is at the top of the screen: its labels rise from a little lower.)
                className={`anim-ability-label pointer-events-none absolute left-1/2 ${owner === 'bot' && target !== 'active' ? 'top-3' : 'top-0'} z-50 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-slate-950 shadow-lg`}
                style={{ animationDelay: `${abilityFx.delay}ms` }}
              >
                {abilityFx.name}
              </span>
            </>
          ) : null}
          {change && !hidden ? (
            <Fragment key={change.id}>
              {change.struck > 0 ? (
                <ImpactBurst damage={change.struck} delay={change.delay} />
              ) : null}
              <FloatingAmount
                amount={change.amount}
                delay={change.delay + amountDelay(change.struck)}
              />
            </Fragment>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * Cards that leave the board stay on screen for a moment as a ghost of the card at the place it was, which then
 * animates away: a Knocked Out Pokemon falls, a discarded Energy / Tool / Stadium / played card fades up, a card
 * played from the hand rises towards the board. Positions come from the previous commit's snapshot of everything
 * tracked on the board (`data-track`, see Slot), since the card is already gone from the DOM when the state changes.
 */
interface GhostSnapshotEntry {
  kind: GhostTrack['kind'];
  cardId: string;
  name: string;
  count: number;
  rect: CSSProperties;
  element: HTMLElement;
  owner?: PlayerId;
}

/** How long a coin toss lasts, the result resting in view for the last 0.8s (see `coin-toss` in index.css). */
const COIN_MS = 1900;

/** A spinning coin with its result underneath (card effects, confusion, and the coin flip that opens a game). */
function CoinToss({
  result,
  delay,
  label,
}: {
  result: 'heads' | 'tails';
  delay: number;
  label?: string;
}) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-[42%] z-[95] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
    >
      <div
        className="anim-coin flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 to-amber-500 text-lg font-black text-amber-900 shadow-2xl ring-4 ring-amber-700/60"
        style={{ animationDelay: `${delay}ms` }}
      >
        <span className="anim-coin-result" style={{ animationDelay: `${delay}ms` }}>
          {result === 'heads' ? 'H' : 'T'}
        </span>
      </div>
      <div
        className="anim-coin-result mt-2 whitespace-nowrap text-center text-sm font-black uppercase tracking-[0.25em] text-amber-300 [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]"
        style={{ animationDelay: `${delay}ms` }}
      >
        {label ?? result}
      </div>
    </div>
  );
}

/** A band of text sliding across the board (turn changes, mulligans). */
function BoardBanner({ text, delay, tone }: { text: string; delay: number; tone: 'you' | 'them' }) {
  return (
    <div
      aria-hidden
      className="anim-banner pointer-events-none absolute inset-x-0 top-[40%] z-[95] flex justify-center"
      style={{ animationDelay: `${delay}ms` }}
    >
      <span
        className={`px-12 py-3 text-3xl font-black uppercase tracking-[0.3em] text-white shadow-2xl [text-shadow:0_2px_8px_rgba(0,0,0,0.8)] ${
          tone === 'you'
            ? 'bg-gradient-to-r from-transparent via-amber-500/85 to-transparent'
            : 'bg-gradient-to-r from-transparent via-slate-600/90 to-transparent'
        }`}
      >
        {text}
      </span>
    </div>
  );
}

/** A coin tossed by a card effect (or a confused Pokemon) spins in the middle of the board, in its turn in the queue. */
function CoinFlips() {
  const flips = useGameStore((s) => s.state.coinFlips);
  const animations = useGameStore((s) => s.animations);
  const seen = useRef(flips?.length ?? 0);
  const nextId = useRef(0);
  const [coins, setCoins] = useState<{ id: number; result: 'heads' | 'tails'; delay: number }[]>(
    [],
  );
  useLayoutEffect(() => {
    const total = flips?.length ?? 0;
    if (total < seen.current) seen.current = 0; // a new game
    const fresh = (flips ?? []).slice(seen.current);
    const base = seen.current;
    seen.current = total;
    if (!animations) return;
    fresh.forEach((result, index) => {
      nextId.current += 1;
      const id = nextId.current;
      playAnimation({
        order: ORDER.flip,
        group: `flip|${base + index}`, // one after the other
        duration: COIN_MS,
        start: (delay) => {
          setCoins((existing) => [...existing, { id, result, delay }]);
          setTimeout(
            () => setCoins((existing) => existing.filter((coin) => coin.id !== id)),
            delay + COIN_MS + 100,
          );
        },
      });
    });
  }, [flips, animations]);
  return (
    <>
      {coins.map((coin) => (
        <CoinToss key={coin.id} result={coin.result} delay={coin.delay} />
      ))}
    </>
  );
}

/** "Your turn" / "Opponent's turn" slides across the board when the turn changes. */
function TurnBanner() {
  const turn = useGameStore((s) => s.state.turn);
  const turnNumber = useGameStore((s) => s.state.turnNumber);
  const phase = useGameStore((s) => s.state.phase);
  const animations = useGameStore((s) => s.animations);
  const seen = useRef(turnNumber);
  const [banner, setBanner] = useState<{ id: number; text: string; delay: number } | null>(null);
  useLayoutEffect(() => {
    if (turnNumber === seen.current) return;
    if (turnNumber < seen.current) {
      seen.current = turnNumber; // a new game
      return;
    }
    if (phase !== 'main') return; // (after a promotion the turn goes on and is announced then)
    seen.current = turnNumber;
    if (!animations || turnNumber < 1) return;
    const text = turn === 'player' ? 'Your turn' : "Opponent's turn";
    playAnimation({
      order: ORDER.turn,
      group: 'turn',
      duration: 1000,
      start: (delay) => {
        const id = Date.now();
        setBanner({ id, text, delay });
        setTimeout(
          () => setBanner((current) => (current?.id === id ? null : current)),
          delay + 1300,
        );
      },
    });
  }, [turnNumber, turn, phase, animations]);
  if (!banner) return null;
  return (
    <BoardBanner
      key={banner.id}
      text={banner.text}
      delay={banner.delay}
      tone={banner.text === 'Your turn' ? 'you' : 'them'}
    />
  );
}

/**
 * The start of a game: the opening coin toss says who won it, then (once who goes first is chosen and the hands
 * are drawn) a banner for every mulligan. (The hands are dealt,
 * the Pokemon placed and the Prize cards dealt by their own animations.)
 */
function SetupIntro() {
  const seed = useGameStore((s) => s.state.seed);
  const setup = useGameStore((s) => s.state.setup);
  const phase = useGameStore((s) => s.state.phase);
  const animations = useGameStore((s) => s.animations);
  const seen = useRef<number | undefined | null>(null);
  const [coin, setCoin] = useState<{ id: number; won: boolean; delay: number } | null>(null);
  const [notice, setNotice] = useState<{ id: number; text: string; delay: number } | null>(null);
  useLayoutEffect(() => {
    if (seen.current === seed) return;
    if (!setup || phase !== 'setup') {
      seen.current = seed;
      return;
    }
    seen.current = seed;
    // No coin is flipped when the loser of the match's last game chooses.
    if (!animations || setup.loserChooses) return;
    const won = setup.coinWinner === 'player';
    playAnimation({
      order: ORDER.intro,
      group: 'intro-coin',
      duration: COIN_MS + 200,
      start: (delay) => {
        const id = Date.now();
        setCoin({ id, won, delay });
        setTimeout(
          () => setCoin((current) => (current?.id === id ? null : current)),
          delay + COIN_MS + 100,
        );
      },
    });
  }, [seed, setup, phase, animations]);
  // The mulligans come once the hands are drawn: after the coin flip's winner has chosen who goes first.
  const firstPlayer = useGameStore((s) => s.state.firstPlayer);
  const dealt = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = `${seed}|${firstPlayer}`;
    if (firstPlayer === null || dealt.current === key) return;
    dealt.current = key;
    if (!animations || !setup || phase !== 'setup') return;
    const mulligans = setup.mulligans;
    const lines: [string, string][] = [];
    if (mulligans.player > 0)
      lines.push(['you', `Your mulligan${mulligans.player > 1 ? ` x${mulligans.player}` : ''}`]);
    if (mulligans.bot > 0)
      lines.push(['them', `Opponent mulligan${mulligans.bot > 1 ? ` x${mulligans.bot}` : ''}`]);
    lines.forEach(([tone, text], index) => {
      playAnimation({
        order: ORDER.introMulligan,
        group: `intro-mulligan-${index}`,
        duration: 1000,
        start: (delay) => {
          const id = Date.now() + index;
          setNotice({ id, text: `${tone}|${text}`, delay });
          setTimeout(
            () => setNotice((current) => (current?.id === id ? null : current)),
            delay + 1300,
          );
        },
      });
    });
  }, [seed, firstPlayer, setup, phase, animations]);
  return (
    <>
      {coin ? (
        <CoinToss
          key={`coin-${coin.id}`}
          result={coin.won ? 'heads' : 'tails'}
          delay={coin.delay}
        />
      ) : null}
      {notice ? (
        <BoardBanner
          key={`notice-${notice.id}`}
          text={notice.text.split('|')[1]}
          delay={notice.delay}
          tone={notice.text.startsWith('you') ? 'you' : 'them'}
        />
      ) : null}
    </>
  );
}

import { useTournamentStore } from '../tournament/tournamentStore';
import { useMatchClock } from '../tournament/clock';
import { DeckListModal } from '../ui/DeckListModal';
import { MiniBracket, tournamentHeadline } from './TournamentView';

const CONFETTI_COLORS = ['#fbbf24', '#f87171', '#60a5fa', '#34d399', '#c084fc', '#f472b6'];

/** The end of a game: VICTORY with confetti, or DEFEAT, over the board until a new game starts. */
function GameEnd() {
  const phase = useGameStore((s) => s.state.phase);
  const winner = useGameStore((s) => s.state.winner);
  const tie = useGameStore((s) => s.state.tie);
  const animations = useGameStore((s) => s.animations);
  const playAgain = useGameStore((s) => s.playAgain);
  const replaying = useGameStore((s) => s.replaySession !== null);
  const setView = useGameStore((s) => s.setView);
  const tournament = useTournamentStore((s) => s.tournament);
  const finished = useTournamentStore((s) => s.finished);
  const simulating = useTournamentStore((s) => s.simulating);
  const inTournament = tournament !== null && finished !== null;
  const inJourney = useGameStore((s) => s.battleDecks?.journey !== undefined);
  /** null: not shown; otherwise the delay it appears with. */
  const [shown, setShown] = useState<number | null>(null);
  const over = phase === 'game-over' && winner !== null && !tie;
  useLayoutEffect(() => {
    if (!over) {
      setShown(null);
      return;
    }
    if (!animations) {
      setShown(0);
      return;
    }
    playAnimation({
      order: ORDER.end,
      group: 'end',
      duration: 1500,
      start: (delay) => setShown(delay),
    });
  }, [over, animations]);
  if (!over || shown === null) return null;
  const won = winner === 'player';
  return (
    <div
      className="anim-end absolute inset-0 z-[96] flex flex-col items-center justify-center gap-4 rounded-lg bg-black/55"
      style={{ animationDelay: `${shown}ms` }}
    >
      {won
        ? Array.from({ length: 28 }, (_, index) => (
            <span
              key={index}
              aria-hidden
              className="anim-confetti pointer-events-none absolute top-0 h-3 w-2 rounded-sm"
              style={{
                left: `${(index * 37) % 100}%`,
                background: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
                animationDelay: `${shown + (index % 7) * 280}ms`,
                animationDuration: `${2.6 + (index % 5) * 0.4}s`,
              }}
            />
          ))
        : null}
      <div
        className={`text-6xl font-black uppercase tracking-[0.3em] [text-shadow:0_4px_16px_rgba(0,0,0,0.8)] ${
          won ? 'text-amber-300' : 'text-slate-300'
        }`}
      >
        {won ? 'Victory' : 'Defeat'}
      </div>
      {inTournament && (
        <>
          <div className="text-xl font-bold text-slate-100 [text-shadow:0_2px_8px_rgba(0,0,0,0.8)]">
            {tournamentHeadline(tournament, finished.round, finished.index, finished.won)}
          </div>
          <MiniBracket t={tournament} round={finished.round} simulating={simulating} />
          <button
            type="button"
            onClick={() => {
              useTournamentStore.getState().clearFinished();
              setView('tournament');
            }}
            className="ui-btn-primary px-5 text-sm"
          >
            Continue
          </button>
        </>
      )}
      {!replaying && !inTournament && (
        <button
          type="button"
          onClick={inJourney ? () => setView('play') : playAgain}
          className="ui-btn-primary px-5 text-sm"
        >
          {inJourney ? 'Continue' : 'Play again'}
        </button>
      )}
    </div>
  );
}

interface Ghost {
  key: number;
  cardId: string;
  style: CSSProperties;
  className: string;
  /** null: still waiting for its turn in the animation queue (shown as the card, standing still). */
  delay: number | null;
  /** The Pokemon this ghost was, when an attack hit it on its way out: it shakes before it falls. */
  hit?: string;
}

/**
 * An attack's damage on a Pokemon that is no longer where it was (Knocked Out, or switched away at once), so its own
 * unit can't show it.
 */
interface Impact {
  key: number;
  instanceId: string;
  amount: number;
  style: CSSProperties;
  delay: number | null;
}

function PokemonGhosts() {
  const state = useGameStore((s) => s.state);
  const animations = useGameStore((s) => s.animations);
  const snapshot = useRef(new Map<string, GhostSnapshotEntry>());
  const handMode = useRef('');
  const seenLog = useRef(state.log.length);
  const nextKey = useRef(0);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [impacts, setImpacts] = useState<Impact[]>([]);
  const seenHits = useRef(state.attackHits?.length ?? 0);
  // A hand shuffled into the deck or discarded leaves entirely, the cards that are drawn again included.
  const handShuffles = state.handShuffles?.player ?? 0;
  const seenHandShuffles = useRef(handShuffles);
  const handDiscards = state.handDiscards?.player ?? 0;
  const seenHandDiscards = useRef(handDiscards);
  useLayoutEffect(() => {
    const current = new Map<string, GhostSnapshotEntry>();
    document.querySelectorAll<HTMLElement>('[data-track]').forEach((element) => {
      const box = element.getBoundingClientRect();
      current.set(element.dataset.track!, {
        kind: element.dataset.kind as GhostTrack['kind'],
        cardId: element.dataset.card!,
        name: element.dataset.name!,
        count: Number(element.dataset.count ?? 1),
        rect: { left: box.left, top: box.top, width: box.width, height: box.height },
        element,
        owner: element.dataset.owner as PlayerId | undefined,
      });
    });
    const mode = document.querySelector<HTMLElement>('[data-hand-mode]')?.dataset.handMode ?? '';
    const sameHandMode = mode === handMode.current;
    handMode.current = mode;
    const handReshuffled = handShuffles !== seenHandShuffles.current;
    seenHandShuffles.current = handShuffles;
    const handDiscarded = handDiscards !== seenHandDiscards.current;
    seenHandDiscards.current = handDiscards;
    const newLog = state.log.length >= seenLog.current ? state.log.slice(seenLog.current) : null;
    seenLog.current = state.log.length;
    const hits = state.attackHits ?? [];
    const newHits = hits.slice(seenHits.current);
    seenHits.current = hits.length;
    // (A new game replaces everything: its log starts over, and nothing should leave or move.)
    if (animations && newLog && state.phase !== 'setup') {
      const added: Ghost[] = [];
      const moves: { element: HTMLElement; dx: number; dy: number }[] = [];
      const struck: Impact[] = [];
      for (const [id, before] of snapshot.current) {
        const now = current.get(id);
        // A Pokemon (or a card attached to it) that changed places slides there from where it was.
        if (now && before.kind !== 'hand') {
          const dx = Number(before.rect.left) - Number(now.rect.left);
          const dy = Number(before.rect.top) - Number(now.rect.top);
          if (Math.abs(dx) + Math.abs(dy) > 4) moves.push({ element: now.element, dx, dy });
        }
        const damage = newHits
          .filter((hit) => hit.instanceId === id)
          .reduce((total, hit) => total + hit.damage, 0);
        // (A new element means the Pokemon changed places: its new unit doesn't know it was hit.)
        const impact = damage > 0 && now?.element !== before.element;
        if (impact) {
          nextKey.current += 1;
          struck.push({
            key: nextKey.current,
            instanceId: id,
            amount: damage,
            style: before.rect,
            delay: null,
          });
        }
        const gone =
          !now || (before.kind === 'hand' &&
            (handReshuffled || handDiscarded || now.count < before.count));
        if (!gone || (before.kind === 'hand' && !sameHandMode)) continue;
        nextKey.current += 1;
        const knockedOut =
          before.kind === 'pokemon' &&
          newLog.some((line) => line.startsWith(`${before.name} was knocked out`));
        // A card that left play (not a Pokemon, not from the hand) flies to its owner's discard pile.
        const pile =
          before.kind === 'card' && before.owner
            ? document.querySelector<HTMLElement>(`[data-discard="${before.owner}"]`)
            : before.kind === 'hand' && handReshuffled
              ? document.querySelector<HTMLElement>('[data-deck="player"]') // into the deck
              : before.kind === 'hand' && handDiscarded
                ? document.querySelector<HTMLElement>('[data-discard="player"]')
                : null;
        let fly: CSSProperties = {};
        if (pile) {
          const to = pile.getBoundingClientRect();
          fly = {
            ['--dx' as string]: `${to.left + to.width / 2 - (Number(before.rect.left) + Number(before.rect.width) / 2)}px`,
            ['--dy' as string]: `${to.top + to.height / 2 - (Number(before.rect.top) + Number(before.rect.height) / 2)}px`,
          };
        }
        added.push({
          key: nextKey.current,
          cardId: before.cardId,
          style: { ...before.rect, ...fly },
          delay: null,
          hit: impact ? id : undefined,
          className:
            before.kind === 'pokemon'
              ? knockedOut
                ? 'anim-ko'
                : 'anim-vanish'
              : before.kind === 'hand'
                ? pile
                  ? 'anim-fly-discard' // a whole hand flies to the deck or the discard pile
                  : 'anim-hand-out'
                : pile
                  ? 'anim-fly-discard'
                  : 'anim-discard',
        });
      }
      if (added.length > 0) {
        // Ghosts show their card standing still at once; each kind then plays in its turn in the queue.
        setGhosts((existing) => [...existing, ...added]);
        const steps: [string, number, number][] = [
          ['anim-hand-out', ORDER.handOut, 500],
          ['anim-ko', ORDER.knockOut, 900],
          ['anim-vanish', ORDER.leave, 600],
          ['anim-discard', ORDER.leave, 600],
          ['anim-fly-discard', ORDER.leave, 700],
        ];
        for (const [className, order, duration] of steps) {
          const keys = new Set(added.filter((g) => g.className === className).map((g) => g.key));
          if (keys.size === 0) continue;
          playAnimation({
            order,
            group: className,
            duration,
            start: (delay) => {
              setGhosts((existing) =>
                existing.map((ghost) => (keys.has(ghost.key) ? { ...ghost, delay } : ghost)),
              );
              setTimeout(
                () => setGhosts((existing) => existing.filter((ghost) => !keys.has(ghost.key))),
                delay + 1100,
              );
            },
          });
        }
      }
      if (struck.length > 0) {
        const keys = new Set(struck.map((impact) => impact.key));
        const strongest = Math.max(...struck.map((impact) => impact.amount));
        setImpacts((existing) => [...existing, ...struck]);
        playAnimation({
          order: ORDER.hit,
          group: 'hit', // with the hits on the Pokemon that stay
          duration: hitStepMs(strongest),
          start: (delay) => {
            setImpacts((existing) =>
              existing.map((impact) => (keys.has(impact.key) ? { ...impact, delay } : impact)),
            );
            setTimeout(
              () => setImpacts((existing) => existing.filter((impact) => !keys.has(impact.key))),
              delay + amountDelay(strongest) + 1300,
            );
          },
        });
      }
      if (moves.length > 0) {
        // A sideways shift is a Bench making or closing up room: twice as fast as a Pokemon changing places
        // (retreating, being promoted).
        const duration = (dy: number) => (Math.abs(dy) > 4 ? 480 : 240);
        playAnimation({
          order: ORDER.move,
          group: 'move',
          duration: Math.max(...moves.map(({ dy }) => duration(dy))),
          start: (delay) => {
            for (const { element, dx, dy } of moves) {
              element.animate(
                [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
                {
                  duration: duration(dy),
                  delay,
                  fill: 'backwards',
                  easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
                },
              );
            }
          },
        });
      }
    }
    snapshot.current = current;
  }, [state, animations, handShuffles, handDiscards]);
  return (
    <>
      {ghosts.map((ghost) => {
        // When the hit lands (null: not yet, or none).
        const shake = impacts.find((impact) => impact.instanceId === ghost.hit)?.delay ?? null;
        return (
          <div
            key={ghost.key}
            aria-hidden
            className={`pointer-events-none fixed z-[90] ${ghost.delay === null ? '' : ghost.className}`}
            style={{
              ...ghost.style,
              ...(ghost.delay !== null ? { animationDelay: `${ghost.delay}ms` } : {}),
            }}
          >
            <div
              className={`h-full w-full ${shake === null ? '' : 'anim-hit'}`}
              style={shake === null ? undefined : { animationDelay: `${shake}ms` }}
            >
              <CardFace cardId={ghost.cardId} />
            </div>
          </div>
        );
      })}
      {impacts.map((impact) =>
        impact.delay === null ? null : (
          <div key={impact.key} className="pointer-events-none fixed z-[91]" style={impact.style}>
            <ImpactBurst damage={impact.amount} delay={impact.delay} />
            <FloatingAmount
              amount={impact.amount}
              delay={impact.delay + amountDelay(impact.amount)}
            />
          </div>
        ),
      )}
    </>
  );
}

/**
 * The prompt for held Energy cards (Crispin): the Energy cards are shown here; click one (or drag it)
 * and then click the Pokemon to attach it to. The rest of the bar lets clicks through to the board.
 */
function AttachBar() {
  const { held, selected, select, selectAll, finish } = useContext(AttachContext);
  const state = useGameStore((s) => s.state);
  const { setDragging } = useContext(DragContext);
  const { setHovered } = useContext(PreviewContext);
  const portrait = usePortrait();
  const short = useShort();
  if (!held) return <Presence>{null}</Presence>;
  const any = held.count === 'any';
  const usable = held.cards.flatMap((_, index) => (heldAttachable(held, index) ? [index] : []));
  const anyLeft = usable.length > 0;
  // "Any number" with 2 or more left: they can all go to one Pokemon at once.
  const several = any && usable.length > 1 && (held.limit ?? Infinity) - held.used.length > 1;
  const allPicked = several && usable.every((index) => selected.includes(index));
  /** What dragging the card at `index` carries: the picked-up cards when it is one of them. */
  const dragged = (index: number) =>
    `held:${(selected.includes(index) ? selected : [index]).join(',')}`;
  const canStop = any || held.optional === true;
  const targetName =
    held.fixedTarget === undefined
      ? null
      : (held.fixedTarget === 'active'
          ? state.players[held.player].active
          : state.players[held.player].bench[held.fixedTarget]
        )?.card.name;
  return (
    <Presence>
      <div
        role="status"
        // (The cards go under the text: beside it, 4 Energy left it only a narrow, very tall column.)
        className="pointer-events-none flex w-full flex-col items-stretch gap-2 rounded-xl border border-amber-400/60 bg-surface/90 px-4 py-2 shadow-2xl"
      >
        <div className="min-w-0">
          <div className="ui-eyebrow text-amber-300">{held.source}</div>
          <div className={`${short ? 'text-xs' : 'text-sm'} leading-snug text-slate-100`}>
            {targetName
              ? anyLeft
                ? `Click an Energy you can attach to attach it to ${targetName} right away${several ? ', or Attach all' : ''}; the other cards are shuffled and put on the bottom of your deck. Done takes nothing.`
                : 'No Energy to attach here. Press Done: the cards are shuffled and put on the bottom of your deck.'
              : held.allToOne
                ? 'Select one of the Energy cards, then the Pokémon to attach them to: all of them go on that Pokémon (or drag one onto it).'
                : any
                  ? anyLeft
                    ? 'Select one or more Energy (or Select all), then the Pokémon to attach them to, or drag them onto a Pokémon. Repeat for other Pokémon. Done ends the effect; the other cards are shuffled and put on the bottom of your deck.'
                    : 'There is nothing left to attach. Press Done: the other cards are shuffled and put on the bottom of your deck.'
                  : held.cards.length === 1
                    ? `Click ${held.benchOnly ? 'the Benched Pokémon' : 'the Pokémon'} to attach it to (or drag the Energy onto it).`
                    : 'Select the Energy to attach, then the Pokémon to attach it to (or drag the Energy onto a Pokémon). The other Energy goes to your hand.'}
          </div>
        </div>
        <div
          className={`pointer-events-auto flex flex-wrap items-center gap-2 ${
            portrait ? 'justify-center' : 'justify-end self-end'
          }`}
        >
          {held.cards.map((cardId, index) => {
            const usable = heldAttachable(held, index);
            const used = held.used.includes(index);
            const picked = selected.includes(index);
            return (
              <Slot
                key={`${index}-${cardId}`}
                cardId={cardId}
                selected={picked}
                choosable={usable && !picked}
                onClick={usable ? () => select(index) : undefined}
                draggable={usable}
                onPointerDown={
                  usable
                    ? (event) =>
                        beginTouchDrag(event, dragged(index), {
                          onStart: () => {
                            setHovered(null);
                            setDragging(dragged(index));
                          },
                          onEnd: () => setDragging(null),
                        })
                    : undefined
                }
                onDragStart={(event) => {
                  if (touchDragActive()) return event.preventDefault();
                  event.dataTransfer.setData('text/plain', dragged(index));
                  event.dataTransfer.effectAllowed = 'move';
                  setHovered(null);
                  setDragging(dragged(index));
                }}
                onDragEnd={() => setDragging(null)}
                size={{ width: 'calc(var(--cw) * 0.75)', aspectRatio: '5 / 7' }}
              >
                <div className={usable ? 'h-full w-full' : 'h-full w-full opacity-40 grayscale'}>
                  <CardFace cardId={cardId} />
                </div>
                {used && (
                  <span className="pointer-events-none absolute inset-x-0 bottom-1 mx-auto w-fit rounded bg-black/80 px-1 text-[11px] font-bold text-amber-300">
                    attached
                  </span>
                )}
              </Slot>
            );
          })}
          {several && (
            <button
              type="button"
              onClick={selectAll}
              className={`${BUTTON} ${portrait ? 'w-full' : ''}`}
            >
              {held.fixedTarget !== undefined
                ? 'Attach all'
                : allPicked
                  ? 'Select none'
                  : 'Select all'}
            </button>
          )}
          {canStop && (
            <button
              type="button"
              onClick={finish}
              className={`${BUTTON} ${portrait ? 'w-full' : ''}`}
            >
              Done
            </button>
          )}
        </div>
      </div>
    </Presence>
  );
}

/**
 * "You may use this Ability": a Pokemon with an Ability that triggers when it is played was just put
 * on your Bench. Yes uses it, No leaves it (and it can still be used with the next such Pokemon).
 */
function ConfirmBar() {
  const confirm = useGameStore((s) => s.state.pendingConfirm);
  const dispatch = useGameStore((s) => s.dispatch);
  const animating = useAnimationsBusy();
  const portrait = usePortrait();
  const replaying = useGameStore((s) => s.replaySession !== null);
  if (!confirm || confirm.player !== 'player' || animating || replaying)
    return <Presence>{null}</Presence>;
  const title = confirm.attack?.again
    ? `Use ${confirm.source} again?`
    : confirm.attack
      ? `${confirm.source}: take the add-on?`
      : `Use ${confirm.source}?`;
  const dialog = (
    <div
      role="alertdialog"
      aria-label={title}
      className={`pointer-events-auto flex w-full rounded-xl border border-amber-400/60 bg-surface/95 px-4 py-2 shadow-2xl ${
        portrait ? 'flex-col items-stretch gap-2' : 'items-center gap-4'
      }`}
    >
      <div className="min-w-0">
        <div className="ui-eyebrow text-amber-300">{title}</div>
        <div className="text-sm leading-snug text-slate-100">
          {confirm.prompt.replace(/\[([A-Z])\]/g, (_, code: string) => BRACKET_TYPES[code] ?? code)}
        </div>
      </div>
      {/* Upright phones: Yes above No, each the width of the popup. */}
      <div className={`flex gap-2 ${portrait ? 'flex-col [&>button]:w-full' : 'shrink-0'}`}>
        <button
          type="button"
          onClick={() => dispatch({ type: 'ResolveConfirm', player: 'player', yes: true })}
          className={BUTTON}
        >
          Yes
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: 'ResolveConfirm', player: 'player', yes: false })}
          className="ui-btn-secondary"
        >
          No
        </button>
      </div>
    </div>
  );
  // Upright phones: a narrow popup low on the screen, just above the hand, instead of in the middle of the board.
  return portrait ? (
    createPortal(
      <Presence className="relative z-[100]">
        <div
          className="pointer-events-none fixed inset-x-0 flex justify-center px-4"
          style={{ bottom: 'calc((100dvh - 7.5rem) * 0.143 + 0.75rem)' }}
        >
          <div className="pointer-events-auto w-full max-w-xs">{dialog}</div>
        </div>
      </Presence>,
      document.body,
    )
  ) : (
    <Presence>{dialog}</Presence>
  );
}

/**
 * Upright phones: the strips beside a Pokemon are too thin to tap, so the attached Energy and Tools a card effect
 * asks about are also listed in the bar, full size, under the name of the Pokemon holding them.
 */
function BarAttached() {
  const { choice, picks, toggle } = useContext(ChoiceContext);
  const players = useGameStore((s) => s.state.players);
  const portrait = usePortrait();
  const attached = (choice?.options ?? []).flatMap((option, index) =>
    option.kind === 'energy' || option.kind === 'tool' ? [{ option, index }] : [],
  );
  if (!portrait || attached.length === 0) return null;
  return (
    <div className="pointer-events-auto flex max-h-[30dvh] flex-wrap justify-center gap-2 overflow-y-auto p-1">
      {attached.map(({ option, index }) => {
        const side = players[option.owner];
        const holder = option.slot === 'active' ? side.active : side.bench[option.slot];
        const where = option.slot === 'active' ? 'Active' : `Bench ${option.slot + 1}`;
        const label = `${option.owner === 'bot' ? 'Opp. ' : ''}${where}`;
        return (
          <button
            key={index}
            type="button"
            aria-pressed={picks.includes(index)}
            aria-label={`${CARD_DB[option.cardId].name} on ${label}, ${holder?.card.name}`}
            onClick={() => toggle(index)}
            className="flex flex-col items-center"
            style={{ width: 'var(--cw)' }}
          >
            <Slot
              selected={picks.includes(index)}
              choosable
              size={{ width: '100%', aspectRatio: '5 / 7' }}
            >
              <CardFace cardId={option.cardId} />
            </Slot>
            <span className="mt-1 w-full truncate text-[11px] text-slate-300">{label}</span>
            <span className="w-full truncate text-[11px] text-slate-400">{holder?.card.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Choices made in the bar itself: the attacks a copying attack can use, or a card's "choose 1". */
function BarOptions() {
  const { choice, toggle } = useContext(ChoiceContext);
  if (!choice?.options.some((option) => option.kind === 'attack' || option.kind === 'mode')) {
    return null;
  }
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {choice.options.map((option, index) => {
        if (option.kind === 'mode') {
          return (
            <button
              key={option.label}
              type="button"
              onClick={() => toggle(index)}
              className="ui-btn-option pointer-events-auto py-1.5"
            >
              {option.label}
            </button>
          );
        }
        if (option.kind !== 'attack') return null;
        const card = CARD_DB[option.cardId];
        const attack = card.attacks![option.attackIndex];
        return (
          <button
            key={`${option.cardId}-${option.attackIndex}`}
            type="button"
            title={attack.text}
            onClick={() => toggle(index)}
            className="ui-btn-option pointer-events-auto py-1.5"
          >
            <span className="font-semibold text-amber-300">{attack.name}</span>
            {damageLabel(attack) ? (
              <span className="font-bold text-slate-100">{damageLabel(attack)}</span>
            ) : null}
            <span className="text-slate-400">{card.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Phones: whether a choice's prompt goes in the empty column right of the two Actives. A bar across the board would
 * cover the cards to tap with its Done button. Only a choice made inside the bar itself keeps the full-width bar.
 */
const promptFitsBeside = (choice: PendingChoice) =>
  choice.options.every(({ kind }) => ['pokemon', 'hand', 'stadium', 'discard'].includes(kind));

/**
 * The width of the empty column right of the wider of the two Actives (their attached cards widen them), or
 * undefined until it is measured. Never less than a prompt needs to stay readable.
 */
function useRoomBesideActives(
  sectionRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
): number | undefined {
  const [room, setRoom] = useState<number>();
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !enabled) return;
    const spots = [...section.querySelectorAll('[data-active-spot]')];
    const measure = () => {
      const edge = Math.max(...spots.map((spot) => spot.getBoundingClientRect().right));
      setRoom(Math.max(104, section.getBoundingClientRect().right - edge - 8));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [section, ...spots]) observer.observe(element);
    return () => observer.disconnect();
  }, [sectionRef, enabled]);
  return room;
}

/**
 * The prompt for a card effect that asks you to click cards on the board, in your hand or in a
 * discard pile: what to pick, how many are chosen, and Done for "up to N" effects. Picks that fill
 * the effect resolve it on their own, so there is nothing to confirm in that case.
 */
function ChoiceBar({ beside = false }: { beside?: boolean }) {
  const { choice, picks, done, cancel } = useContext(ChoiceContext);
  const portrait = usePortrait();
  const stacked = portrait || beside;
  if (!choice) return <Presence>{null}</Presence>;
  // With an Energy cost the only button is Skip: picking enough resolves it.
  const showDone = choice.energyCost
    ? picks.length === 0
    : picks.length >= choice.min && (choice.max > 1 || choice.min === 0);
  const count =
    choice.min === choice.max
      ? `${picks.length} / ${choice.max}`
      : `${picks.length} / up to ${choice.max}`;
  return (
    <Presence>
      <div
        role="status"
        className={`pointer-events-none flex w-full rounded-xl border border-amber-400/60 py-2 shadow-2xl ${beside ? 'bg-surface px-2' : 'bg-surface/90 px-4'} ${
          stacked ? 'flex-col items-stretch gap-2' : 'items-center gap-3'
        }`}
      >
        <div className="min-w-0">
          <div className="ui-eyebrow text-amber-300">{choice.source}</div>
          <div className={`${beside ? 'text-xs' : 'text-sm'} leading-snug text-slate-100`}>{choice.prompt}</div>
        </div>
        {choice.max > 1 && !choice.energyCost && (
          <span className="shrink-0 text-xs text-slate-400">{count}</span>
        )}
        <BarOptions />
        <BarAttached />
        {/* Phones: the buttons share a full-width row at the bottom of the bar. */}
        <div
          className={stacked ? 'flex gap-2 empty:hidden [&>button]:flex-1' : 'contents'}
          // Held sideways, End Turn is right behind the buttons: they stop short of it, so a second tap can't hit it.
          style={beside && !portrait ? { marginRight: 'var(--side)' } : undefined}
        >
          {cancel && (
            <button type="button" onClick={cancel} className={`pointer-events-auto ${BUTTON}`}>
              Cancel
            </button>
          )}
          {showDone && (
            <button type="button" onClick={done} className={`pointer-events-auto ${BUTTON}`}>
              {picks.length === 0 ? (choice.doneLabel ?? 'Skip') : 'Done'}
            </button>
          )}
        </div>
      </div>
    </Presence>
  );
}

/** The player's time left in a tournament match with a clock. */
function MatchClock() {
  const seconds = useMatchClock((s) => (s.left === null ? null : Math.ceil(s.left / 1000)));
  if (seconds === null) return null;
  const colour =
    seconds <= 60
      ? 'border-red-400/60 bg-red-500/20 text-red-200'
      : seconds <= 300
        ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
        : 'border-white/15 bg-black/40 text-slate-200';
  return (
    <div
      role="timer"
      aria-label="Your time left in this match"
      title="Your time left in this match. It runs only while you have a decision to make."
      className={`rounded border px-0.5 text-center text-[11px] font-bold leading-4 tabular-nums ${colour}`}
    >
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </div>
  );
}

/**
 * The game menu: a cog under the opponent's hand count, inside its side box so the board never
 * widens. "Play again" starts a new game with the same two decks; a tournament game has the opponent's deck list there
 * instead. Conceding asks first.
 */
function GameMenu() {
  const playAgain = useGameStore((s) => s.playAgain);
  const replaying = useGameStore((s) => s.replaySession !== null);
  const exitReplay = useGameStore((s) => s.exitReplay);
  const animations = useGameStore((s) => s.animations);
  const setAnimations = useGameStore((s) => s.setAnimations);
  const showBotHand = useGameStore((s) => s.showBotHand);
  const setShowBotHand = useGameStore((s) => s.setShowBotHand);
  const decks = useGameStore((s) => s.battleDecks);
  const playing = useGameStore((s) => s.battleDecks !== null && s.replaySession === null && s.state.phase !== 'game-over');
  const dispatch = useGameStore((s) => s.dispatch);
  const [listOpen, setListOpen] = useState(false);
  // (A tournament game or a Journey battle: what it counts for is settled on another screen.)
  const inMatch = !replaying && (decks?.match !== undefined || decks?.journey !== undefined);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const onConcede = () => {
    close();
    if (window.confirm('Concede this game? It counts as a loss.')) dispatch({ type: 'Concede', player: 'player' });
  };
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  // No confirmation: the menu is already two clicks away.
  const onPlayAgain = () => {
    close();
    if (replaying) exitReplay();
    else playAgain();
  };
  return (
    <div ref={rootRef} className="relative z-40">
      <button
        type="button"
        aria-label="Game menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="ui-icon-btn h-6 w-6 rounded-md"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-3.5 w-3.5"
          aria-hidden
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          className="ui-panel absolute right-0 top-full mt-1 w-44 overflow-hidden bg-surface/95"
        >
          <button
            type="button"
            role="menuitem"
            onClick={
              inMatch
                ? () => {
                    close();
                    setListOpen(true);
                  }
                : onPlayAgain
            }
            className="ui-menu-item"
          >
            {replaying ? 'Exit replay' : inMatch ? "Opponent's deck list" : 'Play again'}
          </button>
          {playing && (
            <button
              type="button"
              role="menuitem"
              onClick={onConcede}
              className="ui-menu-item border-t border-white/10"
            >
              Concede
            </button>
          )}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={!animations}
            onClick={() => setAnimations(!animations)}
            className="ui-menu-item border-t border-white/10"
          >
            No animations
            <span aria-hidden className="text-amber-300">
              {animations ? '' : '✓'}
            </span>
          </button>
          {!replaying && !decks?.journey && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={showBotHand}
              onClick={() => setShowBotHand(!showBotHand)}
              className="ui-menu-item border-t border-white/10"
            >
              Show bot's hand and Prizes
              <span aria-hidden className="text-amber-300">
                {showBotHand ? '✓' : ''}
              </span>
            </button>
          )}
        </div>
      )}
      {listOpen && decks && (
        <DeckListModal name={decks.botName ?? 'Opponent'} cards={decks.bot} onClose={() => setListOpen(false)} />
      )}
    </div>
  );
}

/** One player's bench row: prizes | bench | deck + discard (+ hand count for the opponent). */
/**
 * The width left for a Bench between the two side stacks of its row. A full Bench of 8 with attached cards can
 * need more than that at card size, so its cards are then drawn smaller.
 */
function useBenchSpace() {
  const row = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<number | null>(null);
  useEffect(() => {
    const element = row.current;
    // The board's column: the box around the rows is only as wide as they are, so measuring it would stop
    // a row from ever growing.
    const column = element?.parentElement?.parentElement;
    if (!element || !column || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const sides = [element.firstElementChild, element.lastElementChild].reduce(
        (total, side) => total + ((side as HTMLElement | null)?.offsetWidth ?? 0),
        0,
      );
      const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
      setSpace(column.clientWidth - sides - 2 * gap);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    measure();
    return () => observer.disconnect();
  }, []);
  return { row, space };
}

function BenchRow({ id, mirrored }: { id: PlayerId; mirrored?: boolean }) {
  // A replay shows everything: both players' Prizes and the bot's hand face up.
  const replaying = useGameStore((s) => s.replaySession !== null);
  const showBotHand = useGameStore((s) => s.showBotHand) || replaying;
  const portrait = usePortrait();
  const player = useGameStore((s) => s.state.players[id]);
  const inSetup = useGameStore((s) => s.state.phase === 'setup');
  const isMe = id === 'player';
  // Your Bench accepts dragged Basic Pokemon.
  const benchDrop = useDropTarget((state, cardId) => (isMe ? dropOnBench(state, cardId) : null));
  // The opponent's setup placements stay face down until the game begins.
  const hidden = inSetup && !isMe;
  const { row, space } = useBenchSpace();
  return (
    <div ref={row} className={`relative flex items-stretch ${portrait ? 'gap-1' : 'gap-3'}`}>
      <SideStack bare>
        <Prizes
          count={player.prizes.length}
          owner={id}
          faceUp={showBotHand && (!isMe || replaying) ? player.prizes : undefined}
        />
      </SideStack>
      <div
        {...benchDrop.handlers}
        style={{
          ...dropHighlight(benchDrop.valid, benchDrop.over),
          // Card size here: the board's, or smaller when the Bench would not fit.
          ...(space && portrait
            ? {
                '--cw': `min(var(--cwb), calc((${space}px - (var(--cols) - 1) * 0.25rem - 0.25rem - 2px) / (var(--cols) + var(--attach) * 0.2)))`,
              }
            : {}),
          ...(space && !portrait
            ? {
                '--cw': `min(calc(17vh * 5 / 7), calc((${space}px - (var(--slots) - 1) * 0.5rem - 0.5rem - 2px) / (var(--slots) + var(--attach) * 0.2)))`,
              }
            : {}),
          // The row keeps its height when the cards shrink (17vh is a full-size card).
          minHeight: portrait ? 'calc(var(--cw) * 2.8 + 1rem)' : 'calc(17vh + 0.75rem)',
          // Room for --slots cards (+ gaps, padding, border) plus the strips of every attached card
          // (--attach, the larger of the two benches' totals, so both rows stay aligned).
          // Upright phones: the Bench takes all the room between the side columns and wraps into two rows.
          width: portrait
            ? 'auto'
            : `calc(var(--slots) * var(--cw) + (var(--slots) - 1) * 0.5rem + 0.5rem + 2px + var(--attach) * ${POKE})`,
          flexShrink: 1,
          ...(portrait
            ? {
                flex: '1 1 0',
                flexWrap: 'wrap',
                alignContent: 'flex-start',
                justifyContent: 'center',
              }
            : {}),
        }}
        // (Not clipped: an Ability's name rises above the Bench and can be wider than its card.)
        className={`flex min-w-0 items-start rounded-lg border border-white/15 bg-black/30 ${
          portrait ? 'gap-1 p-0.5' : 'gap-2 p-1'
        }`}
      >
        {player.bench.map((pokemon, i) => (
          <PokemonUnit
            key={pokemon.instanceId}
            pokemon={pokemon}
            owner={id}
            target={i}
            hidden={hidden}
          />
        ))}
      </div>
      <SideStack column>
        {mirrored ? (
          <>
            <div className="flex flex-col gap-1">
              <Discard cards={player.discard} owner={id} />
              <Deck cards={player.deck} owner={id} />
            </div>
            <div className="flex flex-col items-center gap-2">
              {/* With "Show bot's hand and Prizes" on, its panel heading already gives the count. */}
              {!showBotHand && <HandCount n={player.hand.length} />}
              <GameMenu />
            </div>
          </>
        ) : (
          // Upright phones stack the column, so the count goes above the piles: the bot's row mirrored.
          <div className={`flex items-center gap-1 ${portrait ? 'flex-col-reverse' : ''}`}>
            <div className="flex flex-col gap-1">
              <Deck cards={player.deck} owner={id} />
              <Discard cards={player.discard} owner={id} />
            </div>
            <div className="flex flex-col items-center gap-1">
              <HandCount n={player.hand.length} />
              <MatchClock />
            </div>
          </div>
        )}
      </SideStack>
    </div>
  );
}

/** Outlined zone around a single card slot (empty or not). */
function Zone({ children }: { children?: ReactNode }) {
  return <div className="rounded-lg border border-white/15 bg-black/30 p-0.5">{children}</div>;
}

function ActiveRow({ id }: { id: PlayerId }) {
  const active = useGameStore((s) => s.state.players[id].active);
  const inSetup = useGameStore((s) => s.state.phase === 'setup');
  const hidden = inSetup && id === 'bot';
  const portrait = usePortrait();
  // During setup your Active spot accepts a dragged Basic Pokemon (replacing the current Active).
  const drop = useDropTarget((state, cardId) =>
    id === 'player' ? dropOnActiveSpot(state, cardId) : null,
  );
  return (
    <div
      className="flex justify-center"
      style={portrait ? ({ '--cw': 'calc(var(--cwb) * 1.2)' } as CSSProperties) : undefined}
    >
      <div {...drop.handlers} data-active-spot={id} style={dropHighlight(drop.valid, drop.over)}>
        {active ? (
          <PokemonUnit
            key={active.instanceId}
            pokemon={active}
            owner={id}
            target="active"
            hidden={hidden}
            balanced
          />
        ) : (
          <Slot />
        )}
      </div>
    </div>
  );
}

/**
 * Full-size preview of the hovered card. Anchored to the stadium's left edge, it fills the
 * dead space to the left, as tall as the gap between the two benches (narrower windows shrink it).
 */
function CardPreview({ inset }: { inset: string }) {
  const { hovered } = useContext(PreviewContext);
  const card = hovered ? CARD_DB[hovered] : undefined;
  const imgRef = useRef<HTMLImageElement>(null);
  // Room to the left of the stadium, measured from the real layout (1rem gap + 0.5rem window margin).
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!hovered) return;
    const measure = () => {
      const section = imgRef.current?.parentElement;
      if (!section) return;
      // The stadium's left edge is the section's left padding (the bench inset).
      const stadiumLeft =
        section.getBoundingClientRect().left + parseFloat(getComputedStyle(section).paddingLeft);
      setRoom(Math.max(0, stadiumLeft - 24));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [hovered]);

  // The original art is fetched only once a card is hovered; until then the preloaded LG art shows.
  const src = useCardImageSrc(hovered);
  if (!card || !src) return null;
  return (
    <img
      ref={imgRef}
      src={src}
      alt={card.name}
      draggable={false}
      style={{
        // Right edge 1rem left of the stadium; as tall as the gap between the two benches.
        right: `calc(100% - ${inset} + 1rem)`,
        top: 0,
        height: '100%',
        aspectRatio: '5 / 7',
        // On narrow windows the art shrinks to the room available instead of covering the board.
        maxWidth: room === null ? undefined : `${room}px`,
        objectFit: 'contain',
        objectPosition: 'right center',
      }}
      // max-w-none: Tailwind's preflight caps images at 100% of the (stadium-sized) container.
      className="pointer-events-none absolute z-20 rounded-xl shadow-2xl shadow-black/60"
    />
  );
}

/**
 * The play zone: a generous area between your Active Pokemon and the End Turn button. While you are
 * carrying an Item or Supporter (cards that attach to nothing) it appears, and dropping the
 * card there plays it. If the card can't be played right now it says why and accepts nothing.
 */
/**
 * The space between the right edge of your Active Pokemon (including the attached cards poking
 * out of it) and the left edge of the End Turn controls, measured from the real layout. The play
 * zone and the card being played both fill it. Null until measured or while `enabled` is false.
 */
function usePlayGap(
  enabled: boolean,
  activeSignal: unknown,
): { left: number; right: number } | null {
  const [gap, setGap] = useState<{ left: number; right: number } | null>(null);
  useLayoutEffect(() => {
    if (!enabled) return;
    const measure = () => {
      const spot = document.querySelector('[data-active-spot="player"]');
      const controls = document.querySelector('[data-turn-controls]');
      const section = (controls as HTMLElement | null)?.offsetParent;
      if (!spot || !controls || !section) return;
      const spotBox = spot.getBoundingClientRect();
      const controlsBox = controls.getBoundingClientRect();
      const sectionBox = section.getBoundingClientRect();
      setGap({
        left: spotBox.right - sectionBox.left + 8,
        right: sectionBox.right - controlsBox.left + 8,
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [enabled, activeSignal]);
  return gap;
}

/**
 * An Item or Supporter being played flies into the play zone from its player's hand. One that needs choices then
 * stays (StagedCard takes over); one that resolves at once holds there a moment and flies to its owner's discard pile.
 */
function PlayedCardFx({ setHold }: { setHold: (hold: boolean) => void }) {
  const animations = useGameStore((s) => s.animations);
  const lastPlayed = useGameStore((s) => s.state.lastPlayed);
  const active = useGameStore((s) => s.state.players.player.active);
  const seen = useRef(lastPlayed?.seq ?? 0);
  const gap = usePlayGap(true, active);
  const [fx, setFx] = useState<{
    id: number;
    cardId: string;
    player: PlayerId;
    delay: number;
    instant: boolean;
  } | null>(null);
  const [fly, setFly] = useState<{ dx: number; dy: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!lastPlayed || lastPlayed.seq === seen.current) return;
    seen.current = lastPlayed.seq;
    if (!animations) return;
    const { player, cardId, seq } = lastPlayed;
    const instant = useGameStore.getState().state.playZone === null;
    if (!instant) setHold(true);
    playAnimation({
      order: ORDER.play,
      group: `play|${seq}`,
      duration: instant ? 1400 : 700,
      start: (delay) => {
        setFly(null);
        setFx({ id: seq, cardId, player, delay, instant });
        setTimeout(
          () => {
            setFx((current) => (current?.id === seq ? null : current));
            if (!instant) setHold(false);
          },
          delay + (instant ? 1400 : 700),
        );
      },
    });
  }, [lastPlayed, animations, setHold]);
  // Where the card must end up (its owner's discard pile), measured from the real layout.
  useLayoutEffect(() => {
    if (!fx?.instant || !cardRef.current) return;
    const pile = document.querySelector<HTMLElement>(`[data-discard="${fx.player}"]`);
    if (!pile) return;
    const from = cardRef.current.getBoundingClientRect();
    const to = pile.getBoundingClientRect();
    setFly({
      dx: to.left + to.width / 2 - (from.left + from.width / 2),
      dy: to.top + to.height / 2 - (from.top + from.height / 2),
    });
  }, [fx]);
  if (!fx || !gap) return null;
  const mine = fx.player === 'player';
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-[60] flex flex-col items-center justify-center"
      style={{ left: gap.left, right: gap.right, top: '36%', bottom: 0 }}
    >
      <span className="mb-1 text-xs font-bold uppercase tracking-wide text-transparent">.</span>
      <div
        ref={cardRef}
        className={fx.instant ? 'anim-play-instant' : 'anim-play'}
        style={{
          width: 'var(--cw)',
          aspectRatio: '5 / 7',
          animationDelay: `${fx.delay}ms`,
          ['--fx' as string]: mine ? '-6vw' : '14vw',
          ['--fy' as string]: mine ? '38vh' : '-34vh',
          ['--rot' as string]: mine ? '-6deg' : '8deg',
          ['--dx' as string]: `${fly?.dx ?? 0}px`,
          ['--dy' as string]: `${fly?.dy ?? 0}px`,
        }}
      >
        <div className="h-full w-full rounded-md ring-2 ring-amber-400">
          <CardFace cardId={fx.cardId} />
        </div>
      </div>
    </div>
  );
}

/**
 * An Item or Supporter that still needs choices (a target, a search, ...) stays here, in the play
 * zone to the right of your Active Pokemon, until its effect has finished; then it is discarded.
 */
function StagedCard({ hold }: { hold: boolean }) {
  const zone = useGameStore((s) => s.state.playZone);
  const active = useGameStore((s) => s.state.players.player.active);
  const gap = usePlayGap(zone !== null, active);
  if (!zone || !gap) return null;
  return (
    <div
      role="region"
      aria-label="Card being played"
      className="pointer-events-none absolute z-10 flex flex-col items-center justify-center gap-1"
      style={{
        left: gap.left,
        right: gap.right,
        top: '36%',
        bottom: 0,
        // (While the card is still flying in from the hand it is shown by PlayedCardFx instead.)
        visibility: hold ? 'hidden' : 'visible',
      }}
    >
      <span className="text-xs font-bold uppercase tracking-wide text-amber-300">
        {zone.player === 'player' ? 'Playing' : 'Opponent plays'}
      </span>
      <div className="pointer-events-auto">
        <Slot
          track={{
            id: `staged|${zone.cardId}`,
            kind: 'card',
            cardId: zone.cardId,
            name: CARD_DB[zone.cardId]?.name ?? zone.cardId,
            owner: zone.player,
          }}
          cardId={zone.cardId}
          size={{ ...CARD_SIZE, width: 'var(--cw)' }}
        >
          <div className="h-full w-full rounded-md ring-2 ring-amber-400">
            <CardFace cardId={zone.cardId} />
          </div>
        </Slot>
      </div>
    </div>
  );
}

/** The look of a zone that a Trainer card is being carried to: why not, or brighter under the pointer. */
const playTone = (reason: string | null, over: boolean) =>
  reason
    ? 'border-white/20 bg-white/[0.03] text-slate-300'
    : over
      ? 'border-amber-400 bg-amber-400/15 text-amber-200'
      : 'border-amber-400/50 bg-amber-400/5 text-amber-300';

function PlayZone() {
  const { dragging } = useContext(DragContext);
  const state = useGameStore((s) => s.state);
  const drop = useDropTarget(dropOnPlayZone);
  const gap = usePlayGap(dragging !== null, state.players.player.active);
  // Upright phones: no room for a separate zone, so the whole space between the two Benches is the play zone.
  const portrait = usePortrait();

  if (dragging === null || !isPlayZoneCard(dragging) || (!gap && !portrait)) return null;
  const reason = trainerUnavailableReason(state, 'player', dragging);
  const tone = playTone(reason, drop.over);
  return (
    <div
      {...drop.handlers}
      role="region"
      aria-label="Play zone"
      className={`absolute z-[60] flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-3 text-center transition-colors ${tone}`}
      style={
        portrait || !gap
          ? { inset: 0 }
          : { left: gap.left, right: gap.right, top: '36%', bottom: 0 }
      }
    >
      <span className="text-sm font-bold uppercase tracking-wide">
        {reason ? "Can't play it now" : 'Drop to play'}
      </span>
      <span className="text-xs">{reason ?? CARD_DB[dragging].name}</span>
    </div>
  );
}

/**
 * The Stadium zone takes a Stadium carried from your hand: while you carry one it is covered by the same
 * dashed target as the play zone, which says why when the card can't be played right now.
 */
function StadiumDropZone({ children }: { children: ReactNode }) {
  const { dragging } = useContext(DragContext);
  const state = useGameStore((s) => s.state);
  const drop = useDropTarget(dropOnStadium);
  const carried = dragging !== null && isStadiumCard(dragging) ? dragging : null;
  const reason = carried ? trainerUnavailableReason(state, 'player', carried) : null;
  return (
    <div {...drop.handlers} role="region" aria-label="Stadium zone" className="relative">
      {children}
      {carried ? (
        // (Solid behind the tint: a Stadium already in play must not show through the text.)
        <div className="absolute inset-0 z-50 overflow-hidden rounded-lg bg-slate-950/90">
          <div
            className={`flex h-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-1 text-center transition-colors ${playTone(reason, drop.over)}`}
          >
            <span className="text-xs font-bold uppercase tracking-wide">
              {reason ? "Can't play it now" : 'Drop to play'}
            </span>
            <span className="text-xs leading-tight">{reason ?? CARD_DB[carried].name}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The two actives with the shared Stadium to their left (vertically centred between them,
 * aligned with the bench's left edge) and End Turn to their right (aligned with the pile
 * column). The gap between the actives takes whatever height is left after the 17vh cards.
 */
const BUTTON = 'ui-btn-primary';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Right-hand control: End Turn during the game; during setup the first-player choice, then Ready
 * (and the mulligan bonus draw), with a short caption saying what to do.
 */
function TurnControls() {
  const phase = useGameStore((s) => s.state.phase);
  const turn = useGameStore((s) => s.state.turn);
  const turnNumber = useGameStore((s) => s.state.turnNumber);
  const setup = useGameStore((s) => s.state.setup);
  const firstPlayer = useGameStore((s) => s.state.firstPlayer);
  const hasActive = useGameStore((s) => s.state.players.player.active !== null);
  const tiebreaker = useGameStore((s) => s.state.tiebreaker);
  const mustPromote = useGameStore((s) => s.state.pendingPromotions.includes('player'));
  const busy = useGameStore((s) => s.busy);
  const endTurn = useGameStore((s) => s.endTurn);
  const dispatch = useGameStore((s) => s.dispatch);
  const replaying = useGameStore((s) => s.replaySession !== null);
  // Phones held sideways: the side column is narrower still.
  const short = useShort();
  // Upright phones: the side column is narrow, so the controls get their own width and the labels wrap.
  const portrait = usePortrait();

  let captions: string[] = [];
  let buttons: ReactNode;

  if (phase === 'setup' && setup) {
    if (firstPlayer === null) {
      captions = tiebreaker ? ['Tiebreaker game: the first Prize taken wins.'] : [];
      if (setup.coinWinner !== 'player')
        captions.push(setup.loserChooses ? 'Opponent lost the last game and chooses who goes first.' : 'Opponent won the coin flip.');
      // (In a replay the winner's choice is the next action: nothing on the board asks for it.)
      else if (replaying)
        captions.push(setup.loserChooses ? 'You lost the last game and choose who goes first.' : 'You won the coin flip and choose who goes first.');
    } else if (setup.stage.player === 'bonus') {
      const extra = setup.bonusDraws.player;
      captions =
        extra > 0
          ? [`Opponent took ${plural(extra, 'more mulligan')}.`, `You may draw up to ${extra}.`]
          : ['Bench any Basic Pokémon you drew.'];
      buttons = (
        <>
          {extra > 0 && (
            <button
              className={BUTTON}
              onClick={() =>
                dispatch({ type: 'DrawMulliganBonus', player: 'player', count: extra })
              }
            >
              Draw {extra}
            </button>
          )}
          <button
            className={BUTTON}
            onClick={() => dispatch({ type: 'ConfirmSetup', player: 'player' })}
          >
            Ready
          </button>
        </>
      );
    } else {
      captions = tiebreaker ? ['Tiebreaker game: the first Prize taken wins.'] : [];
      captions.push(firstPlayer === 'player' ? 'You go first.' : 'Opponent goes first.');
      if (setup.mulligans.player > 0)
        captions.push(`You took ${plural(setup.mulligans.player, 'mulligan')}.`);
      if (setup.mulligans.bot > 0)
        captions.push(`Opponent took ${plural(setup.mulligans.bot, 'mulligan')}.`);
      captions.push('Choose your Active Pokémon, then bench up to 5.');
      buttons = (
        <button
          className={BUTTON}
          disabled={!hasActive}
          onClick={() => dispatch({ type: 'ConfirmSetup', player: 'player' })}
        >
          Ready
        </button>
      );
    }
  } else {
    if (phase === 'promotion') {
      captions = [mustPromote ? 'Choose your new Active Pokémon.' : 'Opponent is choosing…'];
    }
    buttons = (
      <button
        className={BUTTON}
        onClick={() => void endTurn()}
        disabled={turn !== 'player' || phase !== 'main' || busy}
      >
        End Turn
      </button>
    );
  }

  // A replay is only watched: no buttons (its captions stay).
  if (replaying) buttons = null;

  // Whose turn it is, always in the same place above the button.
  const status =
    phase === 'setup'
      ? { label: 'Setup', tone: 'text-slate-300 border-white/15' }
      : phase === 'game-over'
        ? null
        : turn === 'player'
          ? {
              label: `Your turn · ${turnNumber}`,
              tone: 'text-sky-200 border-sky-400/50 bg-sky-400/10',
            }
          : {
              label: `Opponent · ${turnNumber}`,
              tone: 'text-amber-200 border-amber-400/50 bg-amber-400/10',
            };

  return (
    <div
      data-turn-controls
      className={`absolute right-0 top-1/2 flex -translate-y-1/2 flex-col items-end gap-2 ${
        portrait ? '[&_button]:whitespace-normal [&_button]:px-2' : short ? '[&_button]:whitespace-normal [&_button]:px-1 [&_button]:py-1' : ''
      }`}
      style={{ width: portrait ? '4.5rem' : 'var(--side)' }}
    >
      {status && (
        <div
          className={`${portrait ? 'self-end' : 'self-center'} ui-tag py-0.5 ${status.tone}`}
        >
          {portrait
            ? turn === 'player' && phase !== 'setup'
              ? 'You'
              : status.label.split(' · ')[0]
            : status.label}
        </div>
      )}
      {/* The captions grow to the left, into the empty space beside the Actives, rather than wrap to the column. */}
      {captions.length > 0 && (
        <div className="ui-panel w-max max-w-[15rem] space-y-0.5 px-3 py-2 text-right text-xs leading-snug text-slate-200">
          {captions.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      <div className="flex flex-col items-stretch gap-2 self-stretch">{buttons}</div>
      <BotHandPeek />
    </div>
  );
}

/** Centered prompt shown when the player wins the coin flip (or lost a match's last game) and must choose who goes first. */
function FirstPlayerChoice() {
  const show = useGameStore(
    (s) =>
      s.replaySession === null &&
      s.state.phase === 'setup' &&
      s.state.firstPlayer === null &&
      s.state.setup?.coinWinner === 'player',
  );
  const loserChooses = useGameStore((s) => s.state.setup?.loserChooses === true);
  const dispatch = useGameStore((s) => s.dispatch);
  const animating = useAnimationsBusy();
  if (!show || animating) return null;
  return (
    <div className="ui-panel absolute left-1/2 top-1/2 z-30 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3 border-amber-400/60 px-6 py-4">
      <div className="text-center">
        <div className="ui-eyebrow text-amber-300">{loserChooses ? 'You lost the last game' : 'Coin flip won'}</div>
        <p className="mt-0.5 text-sm text-slate-100">Do you want to go first or second?</p>
      </div>
      <div className="flex gap-3">
        <button
          className={BUTTON}
          onClick={() => dispatch({ type: 'ChooseFirst', player: 'player', first: 'player' })}
        >
          Go first
        </button>
        <button
          className={BUTTON}
          onClick={() => dispatch({ type: 'ChooseFirst', player: 'player', first: 'bot' })}
        >
          Go second
        </button>
      </div>
    </div>
  );
}

/**
 * A Legendary Stadium: the two halves are placed side by side (left half on the left) as one wide card,
 * and that whole card is then turned 90 degrees counter-clockwise, so the left half ends up below and the
 * right half above. The box around it has the turned size, so the zone (centred vertically between the
 * Actives) keeps the pair centred. Shown at 0.8 scale so it fits; hovering a half previews it.
 */
function LegendaryStadium({
  left,
  right,
  onClick,
  choosable,
  selected,
}: {
  left: string;
  right: string;
  onClick?: () => void;
  choosable?: boolean;
  selected?: boolean;
}) {
  const scale = 0.8;
  const half = `calc(var(--cw) * ${scale})`;
  // The turned pair is as wide as a card is tall and as tall as two cards are wide.
  const box: CSSProperties = {
    position: 'relative',
    width: `calc(var(--cw) * ${scale} * 7 / 5)`,
    height: `calc(var(--cw) * ${scale} * 2)`,
  };
  const pair: CSSProperties = {
    position: 'absolute',
    left: '50%',
    top: '50%',
    display: 'flex',
    width: `calc(var(--cw) * ${scale} * 2)`,
    height: `calc(var(--cw) * ${scale} * 7 / 5)`,
    transform: 'translate(-50%, -50%) rotate(-90deg)',
  };
  return (
    <div style={box} role="group" aria-label="Legendary Stadium (both halves)">
      <div style={pair}>
        {[left, right].map((cardId) => (
          <Slot
            key={cardId}
            cardId={cardId}
            onClick={onClick}
            choosable={choosable}
            selected={selected}
            size={{ width: half, aspectRatio: '5 / 7' }}
          >
            <CardFace cardId={cardId} />
          </Slot>
        ))}
      </div>
    </div>
  );
}

/** The Stadium in play: its card and text, whose text is clickable when it has an effect to use (Community Center). */
function StadiumPopup({ imageHeight, onClose }: { imageHeight: number; onClose: () => void }) {
  const state = useGameStore((s) => s.state);
  const dispatch = useGameStore((s) => s.dispatch);
  const name = stadiumEffectName(state);
  // Close if the Stadium has gone (replaced or discarded).
  useEffect(() => {
    if (!state.stadium) onClose();
  }, [state.stadium, onClose]);
  if (!state.stadium) return null;
  const owner = state.stadiumOwner === 'player' ? 'you' : 'your opponent';
  return (
    <CardPopup
      cardId={state.stadium}
      note={`Stadium in play (played by ${owner})`}
      imageHeight={imageHeight}
      onClose={onClose}
      action={
        name
          ? {
              reason: stadiumEffectUnavailableReason(state, 'player'),
              onUse: () => {
                dispatch({ type: 'UseStadium', player: 'player' });
                onClose();
              },
            }
          : undefined
      }
    />
  );
}

/**
 * The Stadium in play: it pops in when it arrives (in its turn in the animation queue) and glows with the effect's
 * name when its effect is used.
 */
function StadiumFrame({ stadiumId, children }: { stadiumId: string; children: ReactNode }) {
  const animations = useGameStore((s) => s.animations);
  const first = useFirstSeen(`stadium|${stadiumId}`);
  const popDelay = useQueuedStart(first, ORDER.arrive, 'arrive', 500);
  const pop = queuedProps(popDelay, 'anim-pokemon-in');
  const lastAbility = useGameStore((s) => s.state.lastAbility);
  const seen = useRef(lastAbility?.seq ?? 0);
  const [fx, setFx] = useState<{ id: number; name: string; delay: number } | null>(null);
  useLayoutEffect(() => {
    if (!lastAbility || lastAbility.seq === seen.current) return;
    seen.current = lastAbility.seq;
    if (!animations || !lastAbility.stadium) return;
    playAnimation({
      order: ORDER.ability,
      group: 'ability',
      duration: 1400,
      start: (delay) => {
        setFx({ id: lastAbility.seq, name: lastAbility.name, delay });
        setTimeout(() => setFx(null), delay + 1700);
      },
    });
  }, [lastAbility, animations]);
  return (
    <div className={pop.className} style={{ ...pop.style, position: 'relative' }}>
      {children}
      {fx ? (
        <>
          <span
            key={`glow-${fx.id}`}
            aria-hidden
            className="anim-ability pointer-events-none absolute inset-0 z-40 rounded-md"
            style={{ animationDelay: `${fx.delay}ms` }}
          />
          <span
            key={`label-${fx.id}`}
            aria-hidden
            className="anim-ability-label pointer-events-none absolute left-1/2 top-0 z-50 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-slate-950 shadow-lg"
            style={{ animationDelay: `${fx.delay}ms` }}
          >
            {fx.name}
          </span>
        </>
      ) : null}
    </div>
  );
}

function MiddleSection({ onHeight }: { onHeight: (height: number) => void }) {
  const stadium = useGameStore((s) => s.state.stadium);
  const stadiumPartner = useGameStore((s) => s.state.stadiumPartner);
  const stadiumOwner = useGameStore((s) => s.state.stadiumOwner);
  const [holdStaged, setHoldStaged] = useState(false);
  const openStadium = useContext(StadiumContext);
  const peeking = useContext(PeekContext);
  // A card effect asking for the Stadium: clicking it picks it instead of opening its details.
  const { choice, picks, find, toggle } = useContext(ChoiceContext);
  const stadiumPick = choice ? find((option) => option.kind === 'stadium') : -1;
  const choosable = stadiumPick >= 0;
  const selected = picks.includes(stadiumPick);
  const clickStadium = choosable ? () => toggle(stadiumPick) : openStadium;
  // Report this section's height: it is the size of the hover preview, which the popup art matches.
  const sectionRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const report = () => onHeight(section.getBoundingClientRect().height);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(section);
    return () => observer.disconnect();
  }, [onHeight]);
  // Same horizontal inset as the bench rows: side column + the row gap (0.75rem).
  const portrait = usePortrait();
  const inset = portrait ? '0px' : 'calc(var(--side) + 0.75rem)';
  // Kept while the answered prompt fades out, so it doesn't jump to the other place.
  const lastBeside = useRef(false);
  if (choice) lastBeside.current = promptFitsBeside(choice);
  const short = useShort();
  const phone = short || portrait;
  // Held sideways, the Energy prompt is taller than the space over the Actives: it comes down over the opponent's.
  const attaching = useGameStore((s) => s.state.pendingAttach?.player === 'player');
  const promptBottom = short && attaching ? 'calc(50% + 0.25rem)' : 'calc(50% + 2.75rem)';
  const beside = phone && lastBeside.current;
  const room = useRoomBesideActives(sectionRef, phone);
  return (
    <div
      ref={sectionRef}
      className="relative flex min-h-0 flex-1 flex-col justify-between"
      style={{ paddingLeft: inset, paddingRight: inset }}
    >
      <ActiveRow id="bot" />
      <ActiveRow id="player" />

      <div className="absolute top-1/2 -translate-y-1/2" style={{ left: inset }}>
        <StadiumDropZone>
          <Zone>
            {stadium ? (
              <StadiumFrame key={stadium} stadiumId={stadium}>
                {stadiumPartner ? (
                  <LegendaryStadium
                    left={stadium}
                    right={stadiumPartner}
                    onClick={clickStadium}
                    choosable={choosable}
                    selected={selected}
                  />
                ) : (
                  <Slot
                    track={{
                      id: `stadium|${stadium}`,
                      kind: 'card',
                      cardId: stadium,
                      name: CARD_DB[stadium]?.name ?? stadium,
                      owner: stadiumOwner ?? undefined,
                    }}
                    cardId={stadium}
                    onClick={clickStadium}
                    choosable={choosable}
                    selected={selected}
                  >
                    <CardFace cardId={stadium} />
                  </Slot>
                )}
              </StadiumFrame>
            ) : (
              <Slot />
            )}
          </Zone>
        </StadiumDropZone>
      </div>

      {/* Prompts for card effects sit above the End Turn button, below the opponent's bench, on the top layer
          (wider than the board when needed). Only the buttons inside them take clicks. */}
      <div
        className="pointer-events-none absolute z-[100] flex flex-col items-end gap-2"
        style={
          portrait
            ? { left: 0, right: 0, bottom: promptBottom }
            : // (The board is centred: half the screen and half the board is what there is up to the left edge.)
              { right: 0, bottom: promptBottom, width: 'min(42rem, calc(50vw + 50% - 0.5rem))' }
        }
      >
        {peeking ? null : (
          <>
            {!beside && <ChoiceBar />}
            <AttachBar />
            <ConfirmBar />
          </>
        )}
      </div>
      {/* It may cover End Turn, which can't be used during a choice, but its buttons are kept clear of it (upright they
          are below it), so a second tap on Done doesn't end the turn. */}
      {beside && !peeking ? (
        <div
          className="pointer-events-none absolute bottom-1 right-0 z-[100]"
          style={{ width: room }}
        >
          <ChoiceBar beside />
        </div>
      ) : null}

      <CardPreview inset={inset} />
      <PlayZone />
      <StagedCard hold={holdStaged} />
      <PlayedCardFx setHold={setHoldStaged} />
      {/* In the middle of the board (not of the screen, which has the history log beside it). */}
      <CoinFlips />
      <TurnBanner />
      <SetupIntro />
      <GameEnd />

      <TurnControls />
      <FirstPlayerChoice />
    </div>
  );
}

/**
 * Upright phones: bends the hand's cards into an arc around the middle of the row. Each card is turned and
 * lowered by how far it is from the centre, so the card in the middle stands tallest. Runs on every scroll;
 * returns the cleanup.
 */
function fanHand(row: HTMLElement): () => void {
  let frame = 0;
  const update = () => {
    frame = 0;
    const mid = row.clientWidth / 2;
    for (const el of row.querySelectorAll<HTMLElement>('[data-fan]')) {
      const width = el.offsetWidth;
      const o = (el.offsetLeft + width / 2 - Math.round(row.scrollLeft) - mid) / (width * 0.6);
      const clamped = Math.round(Math.max(-4, Math.min(4, o)) * 20) / 20;
      // (Only written when changed: rewriting the same value still counts as a change to the scroll snap.)
      const transform = `translateY(${(0.012 * el.offsetHeight * clamped * clamped).toFixed(1)}px) rotate(${(clamped * 2.2).toFixed(1)}deg)`;
      if (el.style.transform !== transform) el.style.transform = transform;
      const z = String(100 - Math.round(Math.abs(o) * 10));
      if (el.style.zIndex !== z) el.style.zIndex = z;
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  update();
  row.addEventListener('scroll', schedule, { passive: true });
  const observer = new ResizeObserver(schedule);
  observer.observe(row);
  return () => {
    if (frame) cancelAnimationFrame(frame);
    row.removeEventListener('scroll', schedule);
    observer.disconnect();
  };
}

/**
 * A finger on a hand card. On a wide screen any movement carries the card. In the phone's carousel a sideways
 * swipe scrolls the hand, so a card is only picked up by dragging up.
 */
function startTouchDrag(
  event: ReactPointerEvent<HTMLElement>,
  cardId: string,
  carousel: boolean,
  hooks: { onStart: () => void; onEnd: () => void },
): void {
  if (!carousel) return beginTouchDrag(event, cardId, hooks);
  if (event.pointerType !== 'touch' || !event.isPrimary) return;
  const source = event.currentTarget;
  const fan = source.closest<HTMLElement>('[data-fan]');
  const { pointerId, clientX: x0, clientY: y0 } = event;
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (Math.hypot(dx, dy) < 8) return;
    stop();
    if (dy >= 0 || Math.abs(dy) < Math.abs(dx) * 1.2) return;
    // (Measured upright: the carried card is not the size of the tilted one.)
    const tilt = fan?.style.transform ?? '';
    if (fan) fan.style.transform = 'none';
    beginTouchDrag(
      {
        pointerType: 'touch',
        isPrimary: true,
        pointerId,
        clientX: x0,
        clientY: y0,
        currentTarget: source,
      } as ReactPointerEvent<HTMLElement>,
      cardId,
      hooks,
    );
    if (fan) fan.style.transform = tilt;
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

function Hand() {
  const hand = useGameStore((s) => s.state.players.player.hand);
  const active = useGameStore((s) => s.state.players.player.active);
  const phase = useGameStore((s) => s.state.phase);
  const turn = useGameStore((s) => s.state.turn);
  const dispatch = useGameStore((s) => s.dispatch);
  const state = useGameStore((s) => s.state);
  const { selected, setSelected } = useContext(SelectionContext);
  const { setDragging } = useContext(DragContext);
  const { setHovered } = useContext(PreviewContext);
  const { choice, picks, find, toggle } = useContext(ChoiceContext);
  // While a card effect asks for cards from your hand, every card is its own slot (no stacks), so
  // each copy can be picked on its own.
  const choosingHand = Boolean(choice?.options.some((option) => option.kind === 'hand'));

  // Drop the selection if the card left the hand, the turn changed hands, or Escape is pressed.
  useEffect(() => {
    if (selected !== null && (!hand.includes(selected) || phase !== 'main' || turn !== 'player')) {
      setSelected(null);
    }
  }, [selected, hand, phase, turn, setSelected]);
  useEffect(() => {
    if (selected === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, setSelected]);

  function play(cardId: string) {
    const card = CARD_DB[cardId];
    // An Ability that works from the hand (Excited Dive) whose condition is met: use it right away.
    if (
      phase === 'main' &&
      handAbilityName(cardId) &&
      handAbilityUnavailableReason(state, 'player', cardId) === null
    ) {
      dispatch({ type: 'UseAbilityFromHand', player: 'player', cardId });
      return;
    }
    if (phase === 'setup') {
      // Setup: Basic Pokémon only. The first becomes the Active, the rest go to the Bench.
      if (card.supertype !== 'Pokemon' || !(card.subtypes ?? []).includes('Basic')) return;
      dispatch(
        active
          ? { type: 'PlayBasicToBench', player: 'player', cardId }
          : { type: 'SetActive', player: 'player', cardId },
      );
      return;
    }
    // Energy, Pokemon Tools and Evolution cards need a target: pick the card up, then click the
    // Pokemon to attach it to or evolve.
    const isEvolution = card.supertype === 'Pokemon' && !(card.subtypes ?? []).includes('Basic');
    if (card.supertype === 'Energy' || (card.subtypes ?? []).includes('Tool') || isEvolution) {
      setSelected(selected === cardId ? null : cardId);
      return;
    }
    setSelected(null);
    if (card.supertype === 'Trainer') {
      dispatch({ type: 'UseTrainer', player: 'player', cardId });
    } else if (card.supertype === 'Pokemon' && (card.subtypes ?? []).includes('Basic')) {
      dispatch({ type: 'PlayBasicToBench', player: 'player', cardId });
    }
  }

  // Cards that just arrived in the hand (drawn, searched, returned) wait for their turn in the animation queue,
  // then fly in from the deck's side. The hand at mount counts too, so the opening hand is dealt the same way.
  const animations = useGameStore((s) => s.animations);
  const prevHand = useRef<string[]>([]);
  const freshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fresh, setFresh] = useState<Record<string, { order: number; fromPrize: boolean }>>({});
  /** null: no draw animation; -1: waiting for its turn; otherwise the delay it plays with. */
  const [freshDelay, setFreshDelay] = useState<number | null>(null);
  // Cards that came from the Prize cards fly in from the left (where the prizes are), not from the deck's side.
  const prizeCount = useGameStore((s) => s.state.players.player.prizes.length);
  const prevPrizes = useRef(prizeCount);
  // A hand shuffled into the deck (Lillie's Determination) or discarded (Carmine) is gone entirely, even the cards
  // that are drawn again.
  const handsGone = useGameStore(
    (s) => (s.state.handShuffles?.player ?? 0) + (s.state.handDiscards?.player ?? 0),
  );
  const seenHandsGone = useRef(handsGone);
  useLayoutEffect(() => {
    const counts = new Map<string, number>();
    const replaced = handsGone !== seenHandsGone.current;
    seenHandsGone.current = handsGone;
    if (!replaced) for (const id of prevHand.current) counts.set(id, (counts.get(id) ?? 0) + 1);
    prevHand.current = hand;
    // (A new game resets the prizes too: that is not a prize being taken.)
    const taken = phase === 'setup' ? 0 : Math.max(0, prevPrizes.current - prizeCount);
    prevPrizes.current = prizeCount;
    const added: string[] = [];
    for (const id of hand) {
      const left = counts.get(id) ?? 0;
      if (left > 0) counts.set(id, left - 1);
      else added.push(id);
    }
    if (added.length === 0 || !animations) return;
    const order: Record<string, { order: number; fromPrize: boolean }> = {};
    added.forEach((id, index) => {
      // (Prize cards are put into the hand last, so they are the last cards added.)
      const fromPrize = index >= added.length - taken;
      if (!(id in order)) order[id] = { order: index, fromPrize };
      else if (fromPrize) order[id].fromPrize = true;
    });
    setFresh(order);
    setFreshDelay(-1);
    if (freshTimer.current) clearTimeout(freshTimer.current);
    playAnimation({
      order: ORDER.draw,
      group: 'draw',
      duration: 550 + Math.max(0, added.length - 1) * 90,
      start: (delay) => {
        setFreshDelay(delay);
        freshTimer.current = setTimeout(
          () => {
            setFresh({});
            setFreshDelay(null);
          },
          delay + 1500 + added.length * 90,
        );
      },
    });
  }, [hand, animations, prizeCount, phase, handsGone]);
  useEffect(
    () => () => {
      if (freshTimer.current) clearTimeout(freshTimer.current);
    },
    [],
  );

  // Identical cards stack into one slot with a count badge. The stacks keep their places as copies are played (see
  // handOrder); a new game or a replaced hand starts over.
  const seed = useGameStore((s) => s.state.seed);
  const [shown, setShown] = useState(() => ({
    hand,
    seed,
    handsGone,
    order: handOrder([], hand),
  }));
  let order = shown.order;
  if (shown.hand !== hand || shown.seed !== seed || shown.handsGone !== handsGone) {
    const replaced = shown.seed !== seed || shown.handsGone !== handsGone;
    order = handOrder(replaced ? [] : shown.order, hand);
    setShown({ hand, seed, handsGone, order });
  }

  // The hand spans the full window width, independent of the board. Cards always keep their
  // full size; when they do not fit side by side they overlap instead of shrinking.
  const entries = choosingHand
    ? // (Spread out where their stack was, so the cards don't move for the choice either.)
      hand
        .map((cardId, handIndex) => ({ cardId, count: 1, handIndex }))
        .sort((a, b) => order.indexOf(a.cardId) - order.indexOf(b.cardId))
    : order.map((cardId) => ({
        cardId,
        count: hand.filter((id) => id === cardId).length,
        handIndex: -1,
      }));
  const rowRef = useRef<HTMLDivElement>(null);
  const [overlap, setOverlap] = useState(0);
  const stackCount = entries.length;
  // Upright phones: the hand is a curved carousel, swiped left and right (see fanHand).
  const portrait = usePortrait();
  const centred = useRef(false);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !portrait) return;
    // The carousel opens on the middle card (once per hand; later changes keep wherever it was swiped to).
    if (stackCount === 0) centred.current = false;
    else if (!centred.current) {
      centred.current = true;
      row.scrollLeft = (row.scrollWidth - row.clientWidth) / 2;
    }
    return fanHand(row);
  }, [portrait, hand, choosingHand, stackCount]);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => {
      const first = row.firstElementChild as HTMLElement | null;
      if (portrait || !first || stackCount < 2) {
        setOverlap(0);
        return;
      }
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const needed = stackCount * first.offsetWidth + (stackCount - 1) * gap;
      setOverlap(Math.max(0, (needed - row.clientWidth) / (stackCount - 1)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [stackCount, portrait]);

  return (
    <div
      ref={rowRef}
      data-hand-mode={choosingHand ? 'cards' : 'stacks'}
      style={
        portrait
          ? ({
              // Bigger cards than the board's, with the bottom of them cut off by the row (and the screen's edge),
              // so the hand stays below the Bench.
              '--cw': 'calc(var(--cwb) * 1.6)',
              height: 'calc(var(--cwb) * 1.5 + 1.2rem)',
              // Headroom for the cards of a stack, which show above the front one.
              paddingTop: '1.2rem',
              marginTop: '-1.2rem',
              // Room beside the first and last card to bring them to the middle.
              paddingInline: 'calc(50% - var(--cw) / 2)',
              touchAction: 'pan-x',
            } as CSSProperties)
          : { height: 'calc(var(--cw) * 1.4)' }
      }
      onWheel={(event) => event.currentTarget.scrollBy({ left: event.deltaY })}
      className={
        portrait
          ? 'relative z-20 flex w-full shrink-0 snap-x snap-mandatory items-start overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
          : 'flex w-full shrink-0 items-start justify-center gap-1.5'
      }
    >
      {entries.map(({ cardId, count, handIndex }, i) => {
        const pick = choosingHand
          ? find((option) => option.kind === 'hand' && option.index === handIndex)
          : -1;
        const slot = (
          <Slot
            key={choosingHand ? `${handIndex}-${cardId}` : cardId}
            cardId={cardId}
            selected={choosingHand ? picks.includes(pick) : selected === cardId}
            choosable={pick >= 0}
            onClick={
              choosingHand ? (pick >= 0 ? () => toggle(pick) : undefined) : () => play(cardId)
            }
            draggable={!choosingHand && isDraggable(cardId)}
            onPointerDown={
              !choosingHand && isDraggable(cardId)
                ? (event) =>
                    startTouchDrag(event, cardId, portrait, {
                      onStart: () => {
                        setSelected(null);
                        setHovered(null);
                        setDragging(cardId);
                      },
                      onEnd: () => setDragging(null),
                    })
                : undefined
            }
            onDragStart={(event) => {
              if (touchDragActive()) return event.preventDefault();
              event.dataTransfer.setData('text/plain', cardId);
              event.dataTransfer.effectAllowed = 'move';
              setSelected(null);
              setHovered(null); // no hover preview while carrying a card
              setDragging(cardId);
            }}
            onDragEnd={() => setDragging(null)}
            track={{
              id: choosingHand ? `hand|${handIndex}|${cardId}` : `hand|${cardId}`,
              kind: 'hand',
              cardId,
              name: CARD_DB[cardId]?.name ?? cardId,
              count,
            }}
            className={`${
              cardId in fresh && freshDelay !== null
                ? freshDelay < 0
                  ? 'anim-wait'
                  : fresh[cardId].fromPrize
                    ? 'anim-draw-left'
                    : 'anim-draw'
                : ''
            }`}
            size={{
              ...CARD_SIZE,
              flexShrink: 0,
              marginLeft: i > 0 ? -overlap : 0,
              // The carousel scrolls sideways under a finger; a card is carried by dragging up (startTouchDrag).
              ...(portrait ? { touchAction: 'pan-x' } : {}),
              ...(cardId in fresh && freshDelay !== null && freshDelay >= 0
                ? ({ '--delay': `${freshDelay + fresh[cardId].order * 90}ms` } as CSSProperties)
                : {}),
            }}
          >
            {/* Upright phones: the bottom of the hand is cut off, so a stack shows the cards behind it above
                it and its count at the top (straight up in the card's own frame, so they follow the hand's curve). */}
            {portrait &&
              count > 1 &&
              Array.from({ length: Math.min(count, 3) - 1 }).map((_, k) => (
                <div
                  key={k}
                  aria-hidden
                  className="pointer-events-none absolute inset-0 -z-10 brightness-75"
                  style={{ transform: `translateY(${-(k + 1) * 6}%)` }}
                >
                  <CardFace cardId={cardId} />
                </div>
              ))}
            <CardFace cardId={cardId} />
            {count > 1 && (
              <span
                className={`absolute rounded-full bg-amber-400 px-1.5 text-xs font-bold leading-tight text-slate-950 shadow ${
                  portrait
                    ? 'left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2'
                    : 'bottom-1 left-1/2 -translate-x-1/2'
                }`}
              >
                {count}
              </span>
            )}
          </Slot>
        );
        return portrait ? (
          <div
            key={choosingHand ? `${handIndex}-${cardId}` : cardId}
            data-fan
            className="relative shrink-0 snap-center"
            style={{
              marginLeft: i > 0 ? 'calc(var(--cw) * -0.4)' : 0,
              transformOrigin: '50% 100%',
            }}
          >
            {slot}
          </div>
        ) : (
          slot
        );
      })}
    </div>
  );
}

const DEFAULT_BENCH_SLOTS = 5;
const MAX_BENCH_SLOTS = 8;

/** Downloads the game's history as a text file (turns, decks, seed and the replay), to share test games. */
function exportHistory(): void {
  const state = useGameStore.getState().state;
  const text = exportLogText(state.log, {
    deckNames: state.deckNames,
    seed: state.seed,
    winner: state.winner,
    date: new Date(),
    // (The recorded game, when it is this one: a game started before the page loaded has none.)
    replay: currentReplay().seed === state.seed ? currentReplay() : undefined,
  });
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `ptcg-log-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const LOG_NAMES = { player: 'You', bot: 'Opponent' } as const;

/** Scrolling history of everything that has happened this game, by turn, most recent at the top. */
function GameLog({ className }: { className: string }) {
  const log = useGameStore((s) => s.state.log);
  const turns = useMemo(() => splitLogByTurn(log).reverse(), [log]);
  const replaying = useGameStore((s) => s.replaySession !== null);
  // A replay also lists every action taken, to jump to.
  const tab = useGameStore((s) => s.logTab);
  const setTab = useGameStore((s) => s.setLogTab);
  const showActions = replaying && tab === 'actions';
  return (
    <aside className={`flex-col rounded-lg border border-white/10 ${className}`}>
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        {replaying ? (
          <div role="tablist" className="flex gap-3">
            {(['history', 'actions'] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`ui-eyebrow capitalize ${tab === id ? 'text-amber-300' : 'hover:text-slate-200'}`}
              >
                {id}
              </button>
            ))}
          </div>
        ) : (
          <h2 className="ui-eyebrow">History</h2>
        )}
        {!replaying && (
          <button
            type="button"
            onClick={exportHistory}
            title="Download the history as a text file"
            className="text-xs font-bold uppercase tracking-wide text-slate-300 hover:text-amber-300"
          >
            Export
          </button>
        )}
      </div>
      {showActions ? (
        <ReplayActions />
      ) : (
        <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
          {turns.map((turn) => (
            <li key={turn.number}>
              <h3
                className={`mb-1 border-b border-white/10 pb-0.5 text-xs font-bold uppercase tracking-wide ${
                  turn.player === 'player'
                    ? 'text-sky-400'
                    : turn.player === 'bot'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                }`}
              >
                {turnTitle(turn, LOG_NAMES)}
              </h3>
              <ol className="space-y-1">
                {[...turn.lines].reverse().map(({ line, index }) => {
                  const { who, text } = formatLogLine(line);
                  const color =
                    who === 'player'
                      ? 'text-sky-300'
                      : who === 'bot'
                        ? 'text-amber-300'
                        : 'text-slate-400';
                  return (
                    <li key={index} className={`text-xs leading-snug ${color}`}>
                      {text}
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}

/** Testing aid (menu: "Show bot's hand and Prizes", which also turns the bot's Prize cards face up): the bot's hand face up, in the empty space right of the End Turn button. */
function BotHandPeek() {
  const replaying = useGameStore((s) => s.replaySession !== null);
  const show = useGameStore((s) => s.showBotHand) || replaying;
  const hand = useGameStore((s) => s.state.players.bot.hand);
  if (!show) return null;
  return (
    <div
      aria-label="Bot's hand"
      className="ui-panel absolute left-full top-1/2 z-30 ml-4 w-max -translate-y-1/2 bg-surface/90 p-1.5"
    >
      <div className="ui-eyebrow mb-1 px-0.5">Bot's hand ({hand.length})</div>
      <div className="grid grid-cols-3 gap-1">
        {hand.map((cardId, i) => (
          <div key={`${i}-${cardId}`} className="h-[63px] w-[45px]">
            <CardFace cardId={cardId} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The history log: hidden until a toggle opens it as a floating list on top of the board (at every screen
 * size), so the board never changes size.
 */
function LogDock() {
  const open = useGameStore((s) => s.logOpen);
  const setLogOpen = useGameStore((s) => s.setLogOpen);
  const setOpen = (next: boolean | ((current: boolean) => boolean)) =>
    setLogOpen(typeof next === 'function' ? next(open) : next);
  // Upright phones, and replays: in the top row, opposite the menu button.
  const portrait = usePortrait();
  const replaying = useGameStore((s) => s.replaySession !== null);
  const topRow = portrait || replaying;
  return (
    <>
      <button
        type="button"
        aria-label={open ? 'Hide history' : 'Show history'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`${topRow ? 'fixed right-2 top-1' : 'absolute right-0 top-0'} ui-icon-btn z-50 w-auto px-2.5 text-xs font-bold uppercase tracking-wide ${open ? 'border-amber-400/60 text-amber-300' : ''}`}
      >
        {open ? 'Close' : 'Log'}
      </button>
      {open && (
        <GameLog
          className={`${portrait ? 'fixed inset-x-2 bottom-2 top-11' : 'absolute bottom-0 right-0 top-10 w-64'} ui-panel z-40 flex bg-surface/95`}
        />
      )}
    </>
  );
}

export function BoardView() {
  const portrait = usePortrait();
  // Room for 5 bench cards by default; grows (up to 8) only when a card effect raises either
  // player's bench limit, so both bench rows stay aligned and the board stays centred.
  const slots = useGameStore((s) =>
    Math.min(
      MAX_BENCH_SLOTS,
      Math.max(
        DEFAULT_BENCH_SLOTS,
        s.state.players.player.benchLimit,
        s.state.players.bot.benchLimit,
        // A Bench waiting to be cut down still shows every Pokemon on it.
        s.state.players.player.bench.length,
        s.state.players.bot.bench.length,
      ),
    ),
  );
  // Cards attached to Benched Pokemon widen the benches (the larger of the two sets the width).
  const attach = useGameStore((s) =>
    Math.max(
      ...(['player', 'bot'] as const).map((id) =>
        s.state.players[id].bench.reduce(
          (total, pokemon) =>
            total + energyGroups(pokemon.energyCards).length + pokemon.tools.length,
          0,
        ),
      ),
    ),
  );
  // A card effect waiting for the player to click cards that are already visible (see ChoiceContext).
  const pendingChoice = useGameStore((s) => s.state.pendingChoice);
  const logLength = useGameStore((s) => s.state.log.length);
  const dispatchAction = useGameStore((s) => s.dispatch);
  // A retreat in progress: the energy is paid for, now the player clicks the Benched Pokemon to switch in.
  const [retreating, setRetreating] = useState<{ discard?: number[] } | null>(null);
  const benchCount = useGameStore((s) => s.state.players.player.bench.length);
  const myMainPhase = useGameStore((s) => s.state.phase === 'main' && s.state.turn === 'player');
  useEffect(() => {
    if (retreating && (!myMainPhase || benchCount === 0)) setRetreating(null);
  }, [retreating, myMainPhase, benchCount]);
  const retreatChoice = useMemo<PendingChoice | null>(
    () =>
      retreating
        ? {
            player: 'player',
            source: 'Retreat',
            prompt: 'Choose the Benched Pokémon to switch in.',
            options: Array.from({ length: benchCount }, (_, slot) => ({
              kind: 'pokemon' as const,
              owner: 'player' as const,
              slot,
            })),
            min: 1,
            max: 1,
            handler: 'retreat',
          }
        : null,
    [retreating, benchCount],
  );
  // Prompts wait for the animation queue to finish before they appear (and can be answered).
  const animating = useAnimationsBusy();
  const replaying = useGameStore((s) => s.replaySession !== null);
  const choice =
    animating || replaying
      ? null
      : pendingChoice?.player === 'player'
        ? pendingChoice
        : pendingChoice
          ? null
          : retreatChoice;
  const choiceKey = choice
    ? `${choice.handler}|${choice.source}|${choice.options.length}|${logLength}`
    : '';
  // "View board" for the prompts (see PeekContext). A new prompt, or a step taken while looking, shows them again.
  const pendingConfirm = useGameStore((s) => s.state.pendingConfirm);
  const promptHeld = useGameStore((s) => s.state.pendingAttach?.player === 'player');
  const promptUp =
    !animating &&
    !replaying &&
    (choice !== null || promptHeld || pendingConfirm?.player === 'player');
  const [peeking, setPeeking] = useState(false);
  // The deck search popup has its own View board button.
  const searchOpen = useGameStore((s) => s.state.pendingSearch?.player === 'player');
  useEffect(() => {
    setPeeking(false);
  }, [choiceKey, promptUp, pendingConfirm, logLength]);
  const [choiceSelection, setChoiceSelection] = useState<{ key: string; picks: number[] }>({
    key: '',
    picks: [],
  });
  const choicePicks = choiceSelection.key === choiceKey ? choiceSelection.picks : NO_PICKS;
  const findOption = useCallback(
    (match: (option: ChoiceOption) => boolean) => (choice ? choice.options.findIndex(match) : -1),
    [choice],
  );
  const toggleChoice = useCallback(
    (index: number) => {
      if (!choice) return;
      const base = choiceSelection.key === choiceKey ? choiceSelection.picks : [];
      if (base.includes(index)) {
        setChoiceSelection({ key: choiceKey, picks: base.filter((i) => i !== index) });
        return;
      }
      const next = [...base, index];
      // An Energy cost resolves as soon as the picked cards pay it.
      const done = choice.energyCost
        ? paysChoiceCost(useGameStore.getState().state, choice, next)
        : next.length >= choice.max;
      if (done) {
        // As many as the effect takes: it resolves now.
        setChoiceSelection({ key: '', picks: [] });
        if (choice.handler === 'retreat' && !pendingChoice) {
          const option = choice.options[next[0]];
          setRetreating(null);
          if (option.kind === 'pokemon' && typeof option.slot === 'number') {
            dispatchAction({
              type: 'Retreat',
              player: 'player',
              benchIndex: option.slot,
              discardEnergy: retreating?.discard,
            });
          }
          return;
        }
        dispatchAction({ type: 'ResolveChoice', player: 'player', picks: next });
      } else {
        setChoiceSelection({ key: choiceKey, picks: next });
      }
    },
    [choice, choiceKey, choiceSelection, dispatchAction, pendingChoice, retreating],
  );
  const finishChoice = useCallback(() => {
    if (!choice || choicePicks.length < choice.min) return;
    setChoiceSelection({ key: '', picks: [] });
    dispatchAction({ type: 'ResolveChoice', player: 'player', picks: choicePicks });
  }, [choice, choicePicks, dispatchAction]);
  const choiceValue = useMemo<ChoiceContextValue>(
    () => ({
      choice,
      picks: choicePicks,
      find: findOption,
      toggle: toggleChoice,
      done: finishChoice,
      cancel: retreating && !pendingChoice ? () => setRetreating(null) : undefined,
    }),
    [choice, choicePicks, findOption, toggleChoice, finishChoice, retreating, pendingChoice],
  );
  // Energy cards held by a card effect (Crispin) waiting to be attached.
  const pendingAttach = useGameStore((s) => s.state.pendingAttach);
  const held =
    pendingAttach?.player === 'player' && !animating && !replaying ? pendingAttach : null;
  const [heldSelected, setHeldSelected] = useState<number[]>([]);
  useEffect(() => {
    if (!held) setHeldSelected([]);
    // A single card that has to be attached (Sinister Surge) is picked up already: only the Pokemon is left to click.
    else if (
      held.count === 'one' &&
      held.cards.length === 1 &&
      !held.optional &&
      held.fixedTarget === undefined &&
      heldAttachable(held, 0)
    )
      setHeldSelected([0]);
  }, [held]);
  const selectHeld = useCallback(
    (index: number) => {
      if (!held || !heldAttachable(held, index)) return;
      if (held.fixedTarget !== undefined) {
        // The Energy always goes to the same Pokemon (Ruler's Roar): one click attaches it.
        setHeldSelected([]);
        dispatchAction(attachHeld([index], held.fixedTarget));
        return;
      }
      setHeldSelected((current) =>
        current.includes(index)
          ? current.filter((picked) => picked !== index)
          : held.count === 'any'
            ? // "Any number": several can go to one Pokemon, up to what may still be attached.
              [...current, index].slice(
                0,
                held.limit === undefined ? undefined : held.limit - held.used.length,
              )
            : [index],
      );
    },
    [held, dispatchAction],
  );
  const selectAllHeld = useCallback(() => {
    if (!held || held.count !== 'any') return;
    const usable = held.cards
      .map((_, index) => index)
      .filter((index) => heldAttachable(held, index))
      .slice(0, held.limit === undefined ? undefined : held.limit - held.used.length);
    if (held.fixedTarget !== undefined) {
      setHeldSelected([]);
      if (usable.length > 0) dispatchAction(attachHeld(usable, held.fixedTarget));
      return;
    }
    setHeldSelected((current) => (current.length === usable.length ? [] : usable));
  }, [held, dispatchAction]);
  const finishHeld = useCallback(() => {
    setHeldSelected([]);
    dispatchAction({ type: 'FinishAttach', player: 'player' });
  }, [dispatchAction]);
  const placeHeld = useCallback(
    (target: 'active' | number) => {
      if (!held || heldSelected.length === 0) return;
      setHeldSelected([]);
      dispatchAction(attachHeld(heldSelected, target));
    },
    [held, heldSelected, dispatchAction],
  );
  const attachValue = useMemo<AttachContextValue>(
    () => ({
      held,
      selected: heldSelected,
      select: selectHeld,
      selectAll: selectAllHeld,
      place: placeHeld,
      finish: finishHeld,
    }),
    [held, heldSelected, selectHeld, selectAllHeld, placeHeld, finishHeld],
  );
  // A choice among cards in a discard pile opens that pile by itself.
  const choiceDiscardOwner =
    choice?.options.flatMap((option) => (option.kind === 'discard' ? [option.owner] : []))[0] ??
    null;

  const [hovered, setHovered] = useState<string | null>(null);
  const preview = useMemo(() => ({ hovered, setHovered }), [hovered]);
  const [selected, setSelected] = useState<string | null>(null);
  const selection = useMemo(() => ({ selected, setSelected }), [selected]);
  const [dragging, setDragging] = useState<string | null>(null);
  const drag = useMemo(() => ({ dragging, setDragging }), [dragging]);
  const [popup, setPopup] = useState<PopupTarget | null>(null);
  const [previewHeight, setPreviewHeight] = useState(340);
  const openPopup = useCallback((target: PopupTarget) => {
    setHovered(null); // the popup shows the card itself, so drop the hover preview
    setPopup(target);
  }, []);
  const closePopup = useCallback(() => setPopup(null), []);
  const startRetreat = useCallback((discard: number[] | undefined) => {
    const bench = useGameStore.getState().state.players.player.bench;
    if (bench.length === 1) {
      // Only one Pokemon to switch in: no choice to make.
      useGameStore
        .getState()
        .dispatch({ type: 'Retreat', player: 'player', benchIndex: 0, discardEnergy: discard });
      return;
    }
    setRetreating({ discard });
  }, []);
  // The discard pile viewer (a side panel) and the card detail popup opened from it.
  const [stadiumOpen, setStadiumOpen] = useState(false);
  const openStadium = useCallback(() => {
    setHovered(null);
    setStadiumOpen(true);
  }, []);
  const closeStadium = useCallback(() => setStadiumOpen(false), []);
  const [discardView, setDiscardView] = useState<{ owner: PlayerId; zone: PileZone } | null>(null);
  const [discardCard, setDiscardCard] = useState<string | null>(null);
  const openDiscard = useCallback((owner: PlayerId, zone: PileZone = 'discard') => {
    setHovered(null);
    setDiscardView((current) =>
      current?.owner === owner && current.zone === zone ? null : { owner, zone },
    );
  }, []);
  const closeDiscard = useCallback(() => setDiscardView(null), []);
  const closeDiscardCard = useCallback(() => setDiscardCard(null), []);

  // Warm the cache with large (460x640) art for every card on the board and in hand, so a hover
  // shows something sharp immediately; the original is fetched on hover only.
  const visibleIds = useGameStore((s) => {
    const ids = new Set<string>(s.state.players.player.hand);
    if (s.state.stadium) ids.add(s.state.stadium);
    if (s.state.stadiumPartner) ids.add(s.state.stadiumPartner);
    for (const id of ['player', 'bot'] as const) {
      const p = s.state.players[id];
      if (p.active) ids.add(p.active.card.id);
      for (const mon of [...(p.active ? [p.active] : []), ...p.bench]) {
        ids.add(mon.card.id);
        for (const attached of [...mon.energyCards, ...mon.tools]) ids.add(attached);
      }
      const top = p.discard[p.discard.length - 1];
      if (top) ids.add(top);
    }
    return [...ids].sort().join('|');
  });
  useEffect(() => {
    for (const id of visibleIds.split('|')) {
      if (id) preloadCardImage(cardImageUrl(CARD_DB[id]?.imageUrl, 'LG'));
    }
  }, [visibleIds]);

  return (
    <PreviewContext.Provider value={preview}>
      <SelectionContext.Provider value={selection}>
        <ChoiceContext.Provider value={choiceValue}>
          <AttachContext.Provider value={attachValue}>
            <PeekContext.Provider value={peeking}>
              <PopupContext.Provider value={openPopup}>
                <DiscardContext.Provider value={openDiscard}>
                  <StadiumContext.Provider value={openStadium}>
                    <DragContext.Provider value={drag}>
                      {replaying && <ReplayBar />}
                      {/* (The bar floats in the top row; on a wide screen the board starts below it.) */}
                      {replaying && !portrait && (
                        <div aria-hidden style={{ height: REPLAY_BAR_HEIGHT }} />
                      )}
                      <div
                        className="relative flex gap-3"
                        // (Phones have a top bar for the menu and log buttons: main's pt-10. A replay's controls sit in that row.)
                        style={{
                          height: `calc(100dvh - ${portrait ? '2.5rem' : '1rem'}${replaying && !portrait ? ` - ${REPLAY_BAR_HEIGHT}` : ''})`,
                        }}
                      >
                        <div
                          style={
                            {
                              ...(portrait ? portraitStyle() : boardStyle(replaying)),
                              '--slots': slots,
                              '--cols': Math.ceil(slots / 2),
                              '--attach': attach,
                            } as CSSProperties
                          }
                          className="flex min-w-0 flex-1 flex-col gap-1"
                        >
                          {/* The board's width is set by the bench; the hand below is independent of it. */}
                          <div
                            className={`mx-auto flex min-h-0 max-w-full flex-1 flex-col gap-1 ${portrait ? 'w-full' : 'w-fit'}`}
                          >
                            <BenchRow id="bot" mirrored />
                            <MiddleSection onHeight={setPreviewHeight} />
                            <BenchRow id="player" />
                          </div>
                          <Hand />
                          {(
                            peeking && choiceDiscardOwner
                              ? null
                              : (choiceDiscardOwner ?? discardView)
                          ) ? (
                            <DiscardPanel
                              owner={choiceDiscardOwner ?? discardView!.owner}
                              zone={choiceDiscardOwner ? 'discard' : discardView!.zone}
                              onClose={closeDiscard}
                              onCard={(cardId) => {
                                setHovered(null);
                                setDiscardCard(cardId);
                              }}
                              cardOpen={discardCard !== null}
                            />
                          ) : null}
                        </div>
                        <LogDock />
                      </div>
                      {promptUp && !popup && !stadiumOpen && !discardCard && !searchOpen ? (
                        <PeekButton
                          peeking={peeking}
                          onToggle={() => setPeeking((value) => !value)}
                        />
                      ) : null}
                      {popup ? (
                        <PokemonPopup
                          popup={popup}
                          imageHeight={previewHeight}
                          onClose={closePopup}
                          onRetreat={startRetreat}
                        />
                      ) : null}
                      <PokemonGhosts />
                      {!replaying && <DeckSearchPopup />}
                      {stadiumOpen ? (
                        <StadiumPopup imageHeight={previewHeight} onClose={closeStadium} />
                      ) : null}
                      {discardCard ? (
                        <CardPopup
                          cardId={discardCard}
                          note={`In ${discardView?.owner === 'bot' ? "the opponent's" : 'your'} ${discardView?.zone === 'deck' ? 'deck' : 'discard pile'}`}
                          imageHeight={previewHeight}
                          onClose={closeDiscardCard}
                        />
                      ) : null}
                    </DragContext.Provider>
                  </StadiumContext.Provider>
                </DiscardContext.Provider>
              </PopupContext.Provider>
            </PeekContext.Provider>
          </AttachContext.Provider>
        </ChoiceContext.Provider>
      </SelectionContext.Provider>
    </PreviewContext.Provider>
  );
}
