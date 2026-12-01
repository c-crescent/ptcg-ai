import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from 'react';
import { useGameStore } from '../store/gameStore';
import { CARD_DB } from '../cards/data';
import { cardImageUrl, preloadCardImage } from '../cards/images';
import { useCardImageSrc } from '../cards/useCardImageSrc';
import { CardPopup, PokemonPopup, type PopupTarget } from './PokemonPopup';
import { DeckSearchPopup } from './DeckSearchPopup';
import { DamageBadge, StatusPills } from '../ui/PokemonBadges';
import { BRACKET_TYPES } from '../ui/TypeBadge';
import {
  DragContext,
  dropHighlight,
  dropOnActiveSpot,
  dropOnBench,
  dropOnPlayZone,
  dropOnPokemon,
  isDraggable,
  isPlayZoneCard,
  useDropTarget,
} from './dragdrop';
import { trainerUnavailableReason } from '../engine/actions';
import {
  handAbilityName,
  handAbilityUnavailableReason,
  stadiumEffectName,
  stadiumEffectUnavailableReason,
} from '../engine/abilities';
import { heldAttachable } from '../engine/choice';
import type {
  ChoiceOption,
  PendingAttach,
  PendingChoice,
  PlayerId,
  PokemonInPlay,
} from '../engine/types';

/** Every card is 17vh tall (width = 17vh * 5/7). */
const BOARD_STYLE = {
  '--cw': 'calc(17vh * 5 / 7)',
  '--side': 'calc(var(--cw) + 0.75rem)',
} as CSSProperties;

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
 * Energy cards a search held back (Crispin): shown in the prompt bar, and the player picks one and
 * then the Pokemon to attach it to (or drags it onto the Pokemon). The other goes to the hand.
 */
interface AttachContextValue {
  held: PendingAttach | null;
  /** Index (into held.cards) of the Energy card picked up, if any. */
  selected: number | null;
  select: (index: number) => void;
  /** Attach the picked-up Energy card to this Pokemon. */
  place: (target: 'active' | number) => void;
  /** End an "any number" effect (Metal Maker) early. */
  finish: () => void;
}
const AttachContext = createContext<AttachContextValue>({
  held: null,
  selected: null,
  select: () => {},
  place: () => {},
  finish: () => {},
});

/** Opens the details popup for a Pokemon in play (see PokemonPopup). */
const PopupContext = createContext<(target: PopupTarget) => void>(() => {});

/** Opens the discard pile viewer for a player. */
const DiscardContext = createContext<(owner: PlayerId) => void>(() => {});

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
    if (attach.held && attach.selected !== null && owner === 'player') {
      // An Energy card held by a card effect is picked up: clicking your Pokemon attaches it.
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

function CardBack() {
  return (
    <div className="flex h-full w-full items-center justify-center rounded-md border border-white/15 bg-gradient-to-br from-slate-700 to-slate-900">
      <div className="h-1/4 w-1/3 rounded-full border border-amber-400/60" />
    </div>
  );
}

function CardFace({ cardId }: { cardId: string }) {
  const card = CARD_DB[cardId];
  const src = cardImageUrl(card?.imageUrl, 'MD');
  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-md bg-slate-800 p-1 text-center text-[10px] text-slate-300">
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
}: {
  children?: ReactNode;
  onClick?: () => void;
  size?: CSSProperties;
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
      style={size}
      onClick={onClick}
      draggable={draggable || undefined}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onMouseEnter={cardId ? () => setHovered(cardId) : undefined}
      onMouseLeave={
        cardId ? () => setHovered((current) => (current === cardId ? null : current)) : undefined
      }
      className={`relative rounded-md ${interactive} ${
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
function Prizes({ count }: { count: number }) {
  const align = ['start', 'center', 'end'] as const;
  return (
    <div className="relative grid h-full w-full grid-cols-3 grid-rows-2 gap-0.5">
      {Array.from({ length: Math.min(count, 6) }).map((_, i) => (
        <div
          key={i}
          style={{ height: '100%', aspectRatio: '5 / 7', justifySelf: align[i % 3] }}
          className="min-w-0"
        >
          <CardBack />
        </div>
      ))}
      <Count n={count} />
    </div>
  );
}

function Deck({ count }: { count: number }) {
  return (
    <Slot size={PILE_SIZE}>
      <CardBack />
      <Count n={count} />
    </Slot>
  );
}

function Discard({ cards, owner }: { cards: string[]; owner: PlayerId }) {
  const top = cards[cards.length - 1];
  const openDiscard = useContext(DiscardContext);
  return (
    <Slot size={PILE_SIZE} cardId={top} onClick={() => openDiscard(owner)}>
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
  onClose,
  onCard,
  cardOpen,
}: {
  owner: PlayerId;
  onClose: () => void;
  onCard: (cardId: string) => void;
  /** A card detail popup is open on top; Escape should close that first, not this panel. */
  cardOpen: boolean;
}) {
  const cards = useGameStore((s) => s.state.players[owner].discard);
  // A card effect asking for cards from this pile: it opens by itself, each card is its own tile and
  // the ones that can be picked are clicked directly.
  const { choice, picks, find, toggle } = useContext(ChoiceContext);
  const choosing = Boolean(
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
      aria-label={owner === 'player' ? 'Your discard pile' : "Opponent's discard pile"}
      className="fixed left-2 top-12 z-40 flex max-h-[calc(100vh-4rem)] flex-col rounded-xl border border-white/10 bg-[#0b0e14]/95 shadow-2xl"
      style={{ width: 'calc(3 * var(--cw) + 2 * 0.5rem + 1.5rem + 0.5rem)' }}
    >
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300">
          {owner === 'player' ? 'Your discard' : "Opponent's discard"}
        </h2>
        <span className="text-xs text-slate-500">{cards.length}</span>
        {choosing ? null : (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discard pile"
            className="ml-auto flex h-6 w-6 items-center justify-center rounded-md border border-white/15 text-slate-300 hover:bg-white/10"
          >
            ×
          </button>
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
        <p className="px-3 py-4 text-center text-xs text-slate-500">The discard pile is empty.</p>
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

function SideStack({ children }: { children: ReactNode }) {
  return (
    <div
      style={{ width: 'var(--side)' }}
      className="flex shrink-0 items-center justify-center gap-1 rounded-lg border border-white/15 bg-black/30 p-1"
    >
      {children}
    </div>
  );
}

function HandCount({ n }: { n: number }) {
  return (
    <div
      className="flex flex-col items-center text-xs font-semibold text-slate-300"
      title="Cards in hand"
    >
      <span aria-hidden>✋</span>
      {n}
    </div>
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
    attachTarget.held !== null && attachTarget.selected !== null && owner === 'player';
  const pokemonPick = choice
    ? find((o) => o.kind === 'pokemon' && o.owner === owner && o.slot === target)
    : -1;
  // Your own Pokemon accept dragged Energy, Tools and Evolution cards.
  const drop = useDropTarget((state, cardId) =>
    owner === 'player' ? dropOnPokemon(target)(state, cardId) : null,
  );

  const energy = pokemon.energyCards;
  const tools = pokemon.tools;
  const reserve = Math.max(energy.length, tools.length);
  const left = balanced ? reserve : energy.length;
  const right = balanced ? reserve : tools.length;

  // While placing a card from the hand, or choosing a replacement Active, a click anywhere on the unit
  // acts on the Pokemon; otherwise a strip opens the details of the attached card.
  const energyPick = (index: number) =>
    choice
      ? find(
          (o) => o.kind === 'energy' && o.owner === owner && o.slot === target && o.index === index,
        )
      : -1;
  const stripClick = (kind: 'energy' | 'tool', index: number) => () => {
    if (kind === 'energy' && energyPick(index) >= 0) {
      toggle(energyPick(index)); // a card effect is asking for this Energy
      return;
    }
    const direct = onPokemon(target, owner);
    if (owner === 'player' && direct && (selected !== null || phase === 'promotion')) {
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
  ) => (
    <div
      key={`${kind}-${index}-${cardId}`}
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
        cardId={cardId}
        onClick={stripClick(kind, index)}
        selected={kind === 'energy' && picks.includes(energyPick(index))}
        choosable={kind === 'energy' && energyPick(index) >= 0}
        size={{ width: '100%', height: '100%' }}
      >
        <CardFace cardId={cardId} />
      </Slot>
    </div>
  );

  return (
    <div
      {...drop.handlers}
      style={{
        position: 'relative',
        flexShrink: 0,
        width: `calc(var(--cw) + ${left + right} * ${POKE})`,
        height: CARD_HEIGHT,
        ...dropHighlight(drop.valid, drop.over),
      }}
    >
      {energy.map((cardId, i) =>
        strip(cardId, `calc(${left - 1 - i} * ${POKE})`, 10 - i, 'energy', i),
      )}
      {tools.map((cardId, j) =>
        strip(cardId, `calc(${left + j + 1} * ${POKE})`, 10 - j, 'tool', j),
      )}
      <div style={{ position: 'absolute', top: 0, left: `calc(${left} * ${POKE})`, zIndex: 20 }}>
        <Slot
          cardId={hidden ? undefined : pokemon.card.id}
          onClick={onPokemon(target, owner)}
          selected={pokemonPick >= 0 && picks.includes(pokemonPick)}
          choosable={pokemonPick >= 0 || attachable}
          size={{ width: 'var(--cw)', aspectRatio: '5 / 7' }}
        >
          {hidden ? (
            <CardBack />
          ) : (
            <>
              <CardFace cardId={pokemon.card.id} />
              <DamageBadge damage={pokemon.damageCounters * 10} />
              {/* Only the Active Pokemon can have Special Conditions. */}
              {target === 'active' ? <StatusPills status={pokemon.status} /> : null}
            </>
          )}
        </Slot>
      </div>
    </div>
  );
}

/**
 * The prompt for held Energy cards (Crispin): the Energy cards are shown here; click one (or drag it)
 * and then click the Pokemon to attach it to. The rest of the bar lets clicks through to the board.
 */
function AttachBar() {
  const { held, selected, select, finish } = useContext(AttachContext);
  const state = useGameStore((s) => s.state);
  const { setDragging } = useContext(DragContext);
  const { setHovered } = useContext(PreviewContext);
  if (!held) return null;
  const any = held.count === 'any';
  const anyLeft = held.cards.some((_, index) => heldAttachable(held, index));
  const canStop = any || held.optional === true;
  const targetName =
    held.fixedTarget === undefined
      ? null
      : (held.fixedTarget === 'active'
          ? state.players[held.player].active
          : state.players[held.player].bench[held.fixedTarget]
        )?.card.name;
  return (
    <div
      role="status"
      className="pointer-events-none flex w-full items-center gap-4 rounded-xl border border-amber-400/60 bg-[#0b0e14]/90 px-4 py-2 shadow-2xl"
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
          {held.source}
        </div>
        <div className="text-xs leading-snug text-slate-200">
          {targetName
            ? anyLeft
              ? `Click an Energy you can attach to attach it to ${targetName} right away; the other cards are shuffled and put on the bottom of your deck. Done takes nothing.`
              : 'No Energy to attach here. Press Done: the cards are shuffled and put on the bottom of your deck.'
            : any
              ? anyLeft
                ? 'Select an Energy you can attach, then the Pokémon to attach it to (or drag it onto a Pokémon), one at a time. Done ends the effect; the other cards are shuffled and put on the bottom of your deck.'
                : 'There is nothing left to attach. Press Done: the other cards are shuffled and put on the bottom of your deck.'
              : 'Select the Energy to attach, then the Pokémon to attach it to (or drag the Energy onto a Pokémon). The other Energy goes to your hand.'}
        </div>
      </div>
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        {held.cards.map((cardId, index) => {
          const usable = heldAttachable(held, index);
          const used = held.used.includes(index);
          return (
            <Slot
              key={`${index}-${cardId}`}
              cardId={cardId}
              selected={selected === index}
              choosable={usable && selected !== index}
              onClick={usable ? () => select(index) : undefined}
              draggable={usable}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', `held:${index}`);
                event.dataTransfer.effectAllowed = 'move';
                setHovered(null);
                setDragging(`held:${index}`);
              }}
              onDragEnd={() => setDragging(null)}
              size={{ width: 'calc(var(--cw) * 0.75)', aspectRatio: '5 / 7' }}
            >
              <div className={usable ? 'h-full w-full' : 'h-full w-full opacity-40 grayscale'}>
                <CardFace cardId={cardId} />
              </div>
              {used && (
                <span className="pointer-events-none absolute inset-x-0 bottom-1 mx-auto w-fit rounded bg-black/80 px-1 text-[10px] font-bold text-amber-300">
                  attached
                </span>
              )}
            </Slot>
          );
        })}
        {canStop && (
          <button type="button" onClick={finish} className={BUTTON}>
            Done
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * "You may use this Ability": a Pokemon with an Ability that triggers when it is played was just put
 * on your Bench. Yes uses it, No leaves it (and it can still be used with the next such Pokemon).
 */
function ConfirmBar() {
  const confirm = useGameStore((s) => s.state.pendingConfirm);
  const dispatch = useGameStore((s) => s.dispatch);
  if (!confirm || confirm.player !== 'player') return null;
  return (
    <div
      role="alertdialog"
      aria-label={`Use ${confirm.source}?`}
      className="pointer-events-auto flex w-full items-center gap-4 rounded-xl border border-amber-400/60 bg-[#0b0e14]/95 px-4 py-2 shadow-2xl"
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
          {confirm.attack ? `${confirm.source}: take the add-on?` : `Use ${confirm.source}?`}
        </div>
        <div className="text-xs leading-snug text-slate-200">
          {confirm.prompt.replace(/\[([A-Z])\]/g, (_, code: string) => BRACKET_TYPES[code] ?? code)}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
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
          className="whitespace-nowrap rounded-lg bg-white/10 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-200 shadow transition-colors hover:bg-white/20"
        >
          No
        </button>
      </div>
    </div>
  );
}

/**
 * The prompt for a card effect that asks you to click cards on the board, in your hand or in a
 * discard pile: what to pick, how many are chosen, and Done for "up to N" effects. Picks that fill
 * the effect resolve it on their own, so there is nothing to confirm in that case.
 */
function ChoiceBar() {
  const { choice, picks, done, cancel } = useContext(ChoiceContext);
  if (!choice) return null;
  const showDone = picks.length >= choice.min && (choice.max > 1 || choice.min === 0);
  const count =
    choice.min === choice.max
      ? `${picks.length} / ${choice.max}`
      : `${picks.length} / up to ${choice.max}`;
  return (
    <div
      role="status"
      className="pointer-events-none flex w-full items-center gap-3 rounded-xl border border-amber-400/60 bg-[#0b0e14]/90 px-4 py-2 shadow-2xl"
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
          {choice.source}
        </div>
        <div className="text-xs leading-snug text-slate-200">{choice.prompt}</div>
      </div>
      {choice.max > 1 && <span className="shrink-0 text-xs text-slate-400">{count}</span>}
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
  );
}

/**
 * The game menu: a cog under the opponent's hand count, inside its side box so the board never
 * widens. "Play again" starts a new game with the same two decks; while a game is still going it
 * asks for a second click first.
 */
function GameMenu() {
  const gameOver = useGameStore((s) => s.state.phase === 'game-over');
  const playAgain = useGameStore((s) => s.playAgain);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setConfirming(false);
  }, []);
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
  const onPlayAgain = () => {
    if (!gameOver && !confirming) {
      setConfirming(true);
      return;
    }
    close();
    playAgain();
  };
  return (
    <div ref={rootRef} className="relative z-40">
      <button
        type="button"
        aria-label="Game menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-800 text-slate-200 shadow ring-1 ring-white/30 transition-colors hover:bg-slate-700"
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
          className="absolute right-0 top-full mt-1 w-44 overflow-hidden rounded-md border border-white/15 bg-slate-900 shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={onPlayAgain}
            className={`block w-full px-3 py-2 text-left text-sm transition-colors hover:bg-white/10 ${
              confirming ? 'font-semibold text-red-400' : 'text-slate-200'
            }`}
          >
            {confirming ? 'Abandon game? Click to confirm' : 'Play again'}
          </button>
        </div>
      )}
    </div>
  );
}

/** One player's bench row: prizes | bench | deck + discard (+ hand count for the opponent). */
function BenchRow({ id, mirrored }: { id: PlayerId; mirrored?: boolean }) {
  const player = useGameStore((s) => s.state.players[id]);
  const inSetup = useGameStore((s) => s.state.phase === 'setup');
  const isMe = id === 'player';
  // Your Bench accepts dragged Basic Pokemon.
  const benchDrop = useDropTarget((state, cardId) => (isMe ? dropOnBench(state, cardId) : null));
  // The opponent's setup placements stay face down until the game begins.
  const hidden = inSetup && !isMe;
  return (
    <div className="relative flex items-stretch gap-3">
      <SideStack>
        <Prizes count={player.prizes.length} />
      </SideStack>
      <div
        {...benchDrop.handlers}
        style={{
          ...dropHighlight(benchDrop.valid, benchDrop.over),
          minHeight: 'calc(var(--cw) * 1.4 + 0.75rem)',
          // Room for --slots cards (+ gaps, padding, border) plus the strips of every attached card
          // (--attach, the larger of the two benches' totals, so both rows stay aligned).
          width: `calc(var(--slots) * var(--cw) + (var(--slots) - 1) * 0.5rem + 0.5rem + 2px + var(--attach) * ${POKE})`,
          flexShrink: 1,
        }}
        className="flex min-w-0 items-start gap-2 overflow-hidden rounded-lg border border-white/15 bg-black/30 p-1"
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
      <SideStack>
        {mirrored ? (
          <>
            <div className="flex flex-col gap-1">
              <Discard cards={player.discard} owner={id} />
              <Deck count={player.deck.length} />
            </div>
            <div className="flex flex-col items-center gap-2">
              <HandCount n={player.hand.length} />
              <GameMenu />
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-1">
            <Deck count={player.deck.length} />
            <Discard cards={player.discard} owner={id} />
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
  // During setup your Active spot accepts a dragged Basic Pokemon (replacing the current Active).
  const drop = useDropTarget((state, cardId) =>
    id === 'player' ? dropOnActiveSpot(state, cardId) : null,
  );
  return (
    <div className="flex justify-center">
      <div {...drop.handlers} data-active-spot={id} style={dropHighlight(drop.valid, drop.over)}>
        {active ? (
          <PokemonUnit pokemon={active} owner={id} target="active" hidden={hidden} balanced />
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
 * carrying an Item, Supporter or Stadium (cards that attach to nothing) it appears, and dropping the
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
 * An Item or Supporter that still needs choices (a target, a search, ...) stays here, in the play
 * zone to the right of your Active Pokemon, until its effect has finished; then it is discarded.
 */
function StagedCard() {
  const zone = useGameStore((s) => s.state.playZone);
  const active = useGameStore((s) => s.state.players.player.active);
  const gap = usePlayGap(zone !== null, active);
  if (!zone || !gap) return null;
  return (
    <div
      role="region"
      aria-label="Card being played"
      className="pointer-events-none absolute z-10 flex flex-col items-center justify-center gap-1"
      style={{ left: gap.left, right: gap.right, top: '36%', bottom: 0 }}
    >
      <span className="text-[11px] font-bold uppercase tracking-wide text-amber-300">
        {zone.player === 'player' ? 'Playing' : 'Opponent plays'}
      </span>
      <div className="pointer-events-auto">
        <Slot cardId={zone.cardId} size={{ ...CARD_SIZE, width: 'var(--cw)' }}>
          <div className="h-full w-full rounded-md ring-2 ring-amber-400">
            <CardFace cardId={zone.cardId} />
          </div>
        </Slot>
      </div>
    </div>
  );
}

function PlayZone() {
  const { dragging } = useContext(DragContext);
  const state = useGameStore((s) => s.state);
  const drop = useDropTarget(dropOnPlayZone);
  const gap = usePlayGap(dragging !== null, state.players.player.active);

  if (dragging === null || !isPlayZoneCard(dragging) || !gap) return null;
  const reason = trainerUnavailableReason(state, 'player', dragging);
  const tone = reason
    ? 'border-white/20 bg-white/[0.03] text-slate-500'
    : drop.over
      ? 'border-amber-400 bg-amber-400/15 text-amber-200'
      : 'border-amber-400/50 bg-amber-400/5 text-amber-300/80';
  return (
    <div
      {...drop.handlers}
      role="region"
      aria-label="Play zone"
      className={`absolute z-10 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-3 text-center transition-colors ${tone}`}
      style={{ left: gap.left, right: gap.right, top: '36%', bottom: 0 }}
    >
      <span className="text-sm font-bold uppercase tracking-wide">
        {reason ? "Can't play it now" : 'Drop to play'}
      </span>
      <span className="text-xs">{reason ?? CARD_DB[dragging].name}</span>
    </div>
  );
}

/**
 * The two actives with the shared Stadium to their left (vertically centred between them,
 * aligned with the bench's left edge) and End Turn to their right (aligned with the pile
 * column). The gap between the actives takes whatever height is left after the 17vh cards.
 */
const BUTTON =
  'whitespace-nowrap rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-950 shadow transition-colors enabled:hover:bg-amber-300 disabled:bg-white/10 disabled:text-slate-500';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Right-hand control: End Turn during the game; during setup the first-player choice, then Ready
 * (and the mulligan bonus draw), with a short caption saying what to do.
 */
function TurnControls() {
  const phase = useGameStore((s) => s.state.phase);
  const turn = useGameStore((s) => s.state.turn);
  const setup = useGameStore((s) => s.state.setup);
  const firstPlayer = useGameStore((s) => s.state.firstPlayer);
  const hasActive = useGameStore((s) => s.state.players.player.active !== null);
  const tiebreaker = useGameStore((s) => s.state.tiebreaker);
  const mustPromote = useGameStore((s) => s.state.pendingPromotions.includes('player'));
  const busy = useGameStore((s) => s.busy);
  const endTurn = useGameStore((s) => s.endTurn);
  const dispatch = useGameStore((s) => s.dispatch);

  let captions: string[] = [];
  let buttons: ReactNode;

  if (phase === 'setup' && setup) {
    if (firstPlayer === null) {
      captions = tiebreaker ? ['Tiebreaker game: the first Prize taken wins.'] : [];
      if (setup.coinWinner !== 'player') captions.push('Opponent won the coin flip.');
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

  return (
    <div
      data-turn-controls
      className="absolute right-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-2"
      style={{ width: 'var(--side)' }}
    >
      {captions.length > 0 && (
        <div className="text-center text-[11px] leading-snug text-slate-400">
          {captions.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      {buttons}
    </div>
  );
}

/** Centered prompt shown when the player wins the coin flip and must choose who goes first. */
function FirstPlayerChoice() {
  const show = useGameStore(
    (s) =>
      s.state.phase === 'setup' &&
      s.state.firstPlayer === null &&
      s.state.setup?.coinWinner === 'player',
  );
  const dispatch = useGameStore((s) => s.dispatch);
  if (!show) return null;
  return (
    <div className="absolute left-1/2 top-1/2 z-30 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3 rounded bg-slate-900/90 px-6 py-4">
      <p className="text-sm text-slate-200">You won the coin flip. Choose:</p>
      <div className="flex gap-3">
        <button
          className={BUTTON}
          onClick={() => dispatch({ type: 'ChooseFirst', player: 'player', first: 'player' })}
        >
          GO 1ST
        </button>
        <button
          className={BUTTON}
          onClick={() => dispatch({ type: 'ChooseFirst', player: 'player', first: 'bot' })}
        >
          GO 2ND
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
}: {
  left: string;
  right: string;
  onClick?: () => void;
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
            size={{ width: half, aspectRatio: '5 / 7' }}
          >
            <CardFace cardId={cardId} />
          </Slot>
        ))}
      </div>
    </div>
  );
}

/** The Stadium in play: its card and text, with a button for its effect when it has one (Community Center). */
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
              label: `Use ${name}`,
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

function MiddleSection({ onHeight }: { onHeight: (height: number) => void }) {
  const stadium = useGameStore((s) => s.state.stadium);
  const stadiumPartner = useGameStore((s) => s.state.stadiumPartner);
  const openStadium = useContext(StadiumContext);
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
  const inset = 'calc(var(--side) + 0.75rem)';
  return (
    <div
      ref={sectionRef}
      className="relative flex min-h-0 flex-1 flex-col justify-between"
      style={{ paddingLeft: inset, paddingRight: inset }}
    >
      <ActiveRow id="bot" />
      <ActiveRow id="player" />

      <div className="absolute top-1/2 -translate-y-1/2" style={{ left: inset }}>
        <Zone>
          {stadium && stadiumPartner ? (
            <LegendaryStadium left={stadium} right={stadiumPartner} onClick={openStadium} />
          ) : (
            <Slot cardId={stadium ?? undefined} onClick={stadium ? openStadium : undefined}>
              {stadium ? <CardFace cardId={stadium} /> : null}
            </Slot>
          )}
        </Zone>
      </div>

      {/* Prompts for card effects sit above the End Turn button, below the opponent's bench, on the top layer
          (wider than the board when needed). Only the buttons inside them take clicks. */}
      <div
        className="pointer-events-none absolute z-[100] flex flex-col items-end gap-2"
        style={{ right: 0, bottom: 'calc(50% + 2.75rem)', width: 'min(42rem, 92vw)' }}
      >
        <ChoiceBar />
        <AttachBar />
        <ConfirmBar />
      </div>

      <CardPreview inset={inset} />
      <PlayZone />
      <StagedCard />

      <TurnControls />
      <FirstPlayerChoice />
    </div>
  );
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

  // Identical cards stack into one slot with a count badge; first-seen order is kept.
  const stacks: { cardId: string; count: number }[] = [];
  for (const cardId of hand) {
    const stack = stacks.find((entry) => entry.cardId === cardId);
    if (stack) stack.count += 1;
    else stacks.push({ cardId, count: 1 });
  }

  // The hand spans the full window width, independent of the board. Cards always keep their
  // full size; when they do not fit side by side they overlap instead of shrinking.
  const entries = choosingHand
    ? hand.map((cardId, handIndex) => ({ cardId, count: 1, handIndex }))
    : stacks.map((stack) => ({ ...stack, handIndex: -1 }));
  const rowRef = useRef<HTMLDivElement>(null);
  const [overlap, setOverlap] = useState(0);
  const stackCount = entries.length;
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => {
      const first = row.firstElementChild as HTMLElement | null;
      if (!first || stackCount < 2) {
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
  }, [stackCount]);

  return (
    <div
      ref={rowRef}
      style={{ height: 'calc(var(--cw) * 1.4)' }}
      className="flex w-full shrink-0 items-start justify-center gap-1.5"
    >
      {entries.map(({ cardId, count, handIndex }, i) => {
        const pick = choosingHand
          ? find((option) => option.kind === 'hand' && option.index === handIndex)
          : -1;
        return (
          <Slot
            key={choosingHand ? `${handIndex}-${cardId}` : cardId}
            cardId={cardId}
            selected={choosingHand ? picks.includes(pick) : selected === cardId}
            choosable={pick >= 0}
            onClick={
              choosingHand ? (pick >= 0 ? () => toggle(pick) : undefined) : () => play(cardId)
            }
            draggable={!choosingHand && isDraggable(cardId)}
            onDragStart={(event) => {
              event.dataTransfer.setData('text/plain', cardId);
              event.dataTransfer.effectAllowed = 'move';
              setSelected(null);
              setHovered(null); // no hover preview while carrying a card
              setDragging(cardId);
            }}
            onDragEnd={() => setDragging(null)}
            size={{ ...CARD_SIZE, flexShrink: 0, marginLeft: i > 0 ? -overlap : 0 }}
          >
            <CardFace cardId={cardId} />
            {count > 1 && (
              <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-amber-400 px-1.5 text-xs font-bold leading-tight text-slate-950 shadow">
                {count}
              </span>
            )}
          </Slot>
        );
      })}
    </div>
  );
}

const DEFAULT_BENCH_SLOTS = 5;
const MAX_BENCH_SLOTS = 8;

const FIRST_PERSON_VERBS: Record<string, string> = {
  goes: 'go',
  wins: 'win',
  has: 'have',
  takes: 'take',
  was: 'were',
  searches: 'search',
  chooses: 'choose',
};

/** Engine log lines name players 'player' / 'bot'; show them as You / Opponent. */
function formatLogLine(line: string): { who: 'player' | 'bot' | null; text: string } {
  const who = /^(player|bot)\b/.exec(line)?.[1] as 'player' | 'bot' | undefined;
  let text = line.replace(/\bplayer's\b/g, 'Your').replace(/\bbot's\b/g, "Opponent's");
  if (who === 'player') {
    // Second person: "player has ... and takes ..." reads "You have ... and take ...".
    text = text
      .replace(/^player /, 'You ')
      .replace(
        /\b(goes|wins|has|takes|was|searches|chooses)\b/g,
        (verb) => FIRST_PERSON_VERBS[verb],
      )
      .replace(/\btheir\b/g, 'your');
  }
  text = text.replace(/\bplayer\b/g, 'You').replace(/\bbot\b/g, 'Opponent');
  return { who: who ?? null, text: text.charAt(0).toUpperCase() + text.slice(1) };
}

/** Scrolling history of everything that has happened this game, most recent at the top. */
function GameLog({ className }: { className: string }) {
  const log = useGameStore((s) => s.state.log);
  return (
    <aside className={`flex-col rounded-lg border border-white/10 ${className}`}>
      <h2 className="border-b border-white/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
        History
      </h2>
      <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {log
          .map((line, index) => ({ line, index }))
          .reverse()
          .map(({ line, index }) => {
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
    </aside>
  );
}

/**
 * The history log. On wide screens it is docked beside the board; on narrow ones it is hidden and
 * a toggle opens it as an overlay on top of the board, so the board never changes size.
 */
function LogDock() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <GameLog className="hidden h-full w-60 shrink-0 bg-black/30 xl:flex" />
      <button
        type="button"
        aria-label={open ? 'Hide history' : 'Show history'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="absolute right-0 top-0 z-50 rounded bg-amber-400 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-950 shadow hover:bg-amber-300 xl:hidden"
      >
        {open ? 'Close' : 'Log'}
      </button>
      {open && (
        <GameLog className="absolute bottom-0 right-0 top-9 z-40 flex w-60 bg-slate-950/95 shadow-2xl xl:hidden" />
      )}
    </>
  );
}

export function BoardView() {
  // Room for 5 bench cards by default; grows (up to 8) only when a card effect raises either
  // player's bench limit, so both bench rows stay aligned and the board stays centred.
  const slots = useGameStore((s) =>
    Math.min(
      MAX_BENCH_SLOTS,
      Math.max(
        DEFAULT_BENCH_SLOTS,
        s.state.players.player.benchLimit,
        s.state.players.bot.benchLimit,
      ),
    ),
  );
  // Cards attached to Benched Pokemon widen the benches (the larger of the two sets the width).
  const attach = useGameStore((s) =>
    Math.max(
      ...(['player', 'bot'] as const).map((id) =>
        s.state.players[id].bench.reduce(
          (total, pokemon) => total + pokemon.energyCards.length + pokemon.tools.length,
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
  const choice =
    pendingChoice?.player === 'player' ? pendingChoice : pendingChoice ? null : retreatChoice;
  const choiceKey = choice
    ? `${choice.handler}|${choice.source}|${choice.options.length}|${logLength}`
    : '';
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
      if (next.length >= choice.max) {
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
  const held = pendingAttach?.player === 'player' ? pendingAttach : null;
  const [heldSelected, setHeldSelected] = useState<number | null>(null);
  useEffect(() => {
    if (!held) setHeldSelected(null);
  }, [held]);
  const selectHeld = useCallback(
    (index: number) => {
      if (!held || !heldAttachable(held, index)) return;
      if (held.fixedTarget !== undefined) {
        // The Energy always goes to the same Pokemon (Ruler's Roar): one click attaches it.
        setHeldSelected(null);
        dispatchAction({
          type: 'ResolveAttach',
          player: 'player',
          card: index,
          target: held.fixedTarget,
        });
        return;
      }
      setHeldSelected((current) => (current === index ? null : index));
    },
    [held, dispatchAction],
  );
  const finishHeld = useCallback(() => {
    setHeldSelected(null);
    dispatchAction({ type: 'FinishAttach', player: 'player' });
  }, [dispatchAction]);
  const placeHeld = useCallback(
    (target: 'active' | number) => {
      if (!held || heldSelected === null) return;
      setHeldSelected(null);
      dispatchAction({ type: 'ResolveAttach', player: 'player', card: heldSelected, target });
    },
    [held, heldSelected, dispatchAction],
  );
  const attachValue = useMemo<AttachContextValue>(
    () => ({
      held,
      selected: heldSelected,
      select: selectHeld,
      place: placeHeld,
      finish: finishHeld,
    }),
    [held, heldSelected, selectHeld, placeHeld, finishHeld],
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
  const [discardView, setDiscardView] = useState<PlayerId | null>(null);
  const [discardCard, setDiscardCard] = useState<string | null>(null);
  const openDiscard = useCallback((owner: PlayerId) => {
    setHovered(null);
    setDiscardView((current) => (current === owner ? null : owner));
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
            <PopupContext.Provider value={openPopup}>
              <DiscardContext.Provider value={openDiscard}>
                <StadiumContext.Provider value={openStadium}>
                  <DragContext.Provider value={drag}>
                    <div className="relative flex gap-3" style={{ height: 'calc(100vh - 1rem)' }}>
                      <div
                        style={
                          {
                            ...BOARD_STYLE,
                            '--slots': slots,
                            '--attach': attach,
                          } as CSSProperties
                        }
                        className="flex min-w-0 flex-1 flex-col gap-1"
                      >
                        {/* The board's width is set by the bench; the hand below is independent of it. */}
                        <div className="mx-auto flex min-h-0 w-fit max-w-full flex-1 flex-col gap-1">
                          <BenchRow id="bot" mirrored />
                          <MiddleSection onHeight={setPreviewHeight} />
                          <BenchRow id="player" />
                        </div>
                        <Hand />
                        {(choiceDiscardOwner ?? discardView) ? (
                          <DiscardPanel
                            owner={(choiceDiscardOwner ?? discardView)!}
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
                    {popup ? (
                      <PokemonPopup
                        popup={popup}
                        imageHeight={previewHeight}
                        onClose={closePopup}
                        onRetreat={startRetreat}
                      />
                    ) : null}
                    <DeckSearchPopup />
                    {stadiumOpen ? (
                      <StadiumPopup imageHeight={previewHeight} onClose={closeStadium} />
                    ) : null}
                    {discardCard ? (
                      <CardPopup
                        cardId={discardCard}
                        note={
                          discardView === 'bot'
                            ? "In the opponent's discard pile"
                            : 'In your discard pile'
                        }
                        imageHeight={previewHeight}
                        onClose={closeDiscardCard}
                      />
                    ) : null}
                  </DragContext.Provider>
                </StadiumContext.Provider>
              </DiscardContext.Provider>
            </PopupContext.Provider>
          </AttachContext.Provider>
        </ChoiceContext.Provider>
      </SelectionContext.Provider>
    </PreviewContext.Provider>
  );
}
