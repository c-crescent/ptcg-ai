import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';
import { useCardImageSrc } from '../cards/useCardImageSrc';
import { TypeBadge, BRACKET_TYPES } from '../ui/TypeBadge';
import { CardName } from '../ui/Glyph';
import { abilityUnavailableReason } from '../engine/abilities';
import { attackUnavailableReason, retreatUnavailableReason } from '../engine/actions';
import { CARD_DB, damageLabel } from '../cards/data';
import { remainingHp } from '../engine/damage';
import { attackLiveDamage } from '../engine/effects';
import {
  borrowedAttacks,
  effectiveHp,
  energyFrom,
  energyOn,
  hpModifiers,
  paysEnergyCost,
  retreatCostOf,
  toolAttacks,
} from '../engine/passives';
import { describeEffects } from '../engine/lasting';
import { PeekModal } from '../ui/PeekModal';
import { usePortrait } from '../ui/usePortrait';
import { attackCostOf } from '../engine/passives';
import { toolsActive } from '../engine/tools';
import type { Attack, CardDef, GameState, PlayerId, PokemonInPlay } from '../engine/types';

/** The number shown next to an attack: what it comes to right now when that is known (a range when
 * it is decided while attacking), else its printed damage. */
function attackLabel(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  attack: Attack,
  sourceName?: string,
): string | undefined {
  const live = attackLiveDamage(state, owner, pokemon, attack, sourceName);
  if (live === null) return damageLabel(attack);
  const [low, high] = live;
  return low === high ? `${low}` : `[${low} - ${high}]`;
}

export interface PopupTarget {
  owner: PlayerId;
  target: 'active' | number;
  /** Set to show a card attached to that Pokemon (its Energy or Tool) instead of the Pokemon itself. */
  attachment?: { kind: 'energy' | 'tool'; index: number };
}

/** Text with "[R]"-style energy symbols turned into badges and blank lines kept as paragraphs. */
function EffectText({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, lineIndex) => (
        <span key={lineIndex} className="block">
          {line.split(/(\[[A-Z]\])/g).map((part, index) => {
            const type = BRACKET_TYPES[part.slice(1, -1)];
            return /^\[[A-Z]\]$/.test(part) && type ? (
              <TypeBadge key={index} type={type} compact />
            ) : (
              <Fragment key={index}>{part}</Fragment>
            );
          })}
        </span>
      ))}
    </>
  );
}

/**
 * One usable (or not) entry in the popup: enabled entries are buttons, disabled ones are muted and
 * say why they can't be used right now.
 */
function ActionRow({
  label,
  title,
  right,
  children,
  reason,
  onUse,
}: {
  label: string;
  title: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  /** Why the action can't be used, or null when it can. undefined = not applicable (read-only). */
  reason: string | null | undefined;
  onUse?: () => void;
}) {
  const enabled = reason === null;
  return (
    <button
      type="button"
      disabled={!enabled}
      onClick={onUse}
      className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
        enabled
          ? 'border-amber-400/60 bg-amber-400/10 hover:bg-amber-400/20'
          : 'cursor-not-allowed border-white/10 bg-white/[0.02] opacity-60'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          {label}
        </span>
        <span className={`text-sm font-semibold ${enabled ? 'text-amber-300' : 'text-slate-300'}`}>
          {title}
        </span>
        {right ? <span className="ml-auto text-sm font-bold text-slate-100">{right}</span> : null}
      </div>
      {children ? <div className="mt-1 text-xs leading-snug text-slate-400">{children}</div> : null}
      {reason ? <div className="mt-1 text-[11px] text-slate-500">{reason}</div> : null}
    </button>
  );
}

const BUTTON =
  'rounded-lg bg-amber-400 px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-950 shadow transition-colors enabled:hover:bg-amber-300 disabled:bg-white/10 disabled:text-slate-500';

/**
 * Retreat the Active Pokemon (rulebook p.12): when more Energy is attached than the retreat cost, pick which
 * Energy cards to discard to pay for it. Pressing Retreat closes this panel; the Pokemon to switch in is then
 * chosen by clicking it on the board (see BoardView). Invalid picks are allowed but flagged (too many Energy
 * chosen turns red) and Retreat stays disabled.
 */
function RetreatPanel({
  state,
  active,
  onRetreat,
}: {
  state: GameState;
  active: PokemonInPlay;
  onRetreat: (discardEnergy: number[] | undefined) => void;
}) {
  const cost = retreatCostOf(state, 'player', active).cost;
  const attached = active.energyCards;
  const sizeOf = (index: number) => energyFrom(state, active, attached[index]).length;
  // A choice only exists when discarding all of it would be more than the cost needs.
  const everything = attached.map((_, index) => index);
  const mustChoose =
    cost > 0 &&
    energyOn(state, active).length >= cost &&
    !paysEnergyCost(state, active, everything, cost);
  const [energyChoice, setEnergyChoice] = useState<number[]>([]);

  const blocked = retreatUnavailableReason(state, 'player', 0);
  const energyReady = !mustChoose || paysEnergyCost(state, active, energyChoice, cost);
  const chosenEnergy = energyChoice.reduce((total, index) => total + sizeOf(index), 0);
  // Paid for, but with a card that isn't needed.
  const tooMuch = chosenEnergy >= cost && !energyReady;
  const ready = blocked === null && energyReady;
  const toggleEnergy = (index: number) =>
    setEnergyChoice((current) =>
      current.includes(index) ? current.filter((i) => i !== index) : [...current, index],
    );

  let hint: string | null = blocked;
  if (!hint && !energyReady) hint = `Choose ${cost} Energy to discard`;
  else if (!hint) hint = 'Then choose the Pokémon to switch in on the board';

  return (
    <div className="shrink-0 rounded-lg border border-white/10 bg-white/[0.02] p-3">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Retreat
        </span>
        {cost > 0 ? (
          <span className="flex items-center gap-0.5">
            {Array.from({ length: cost }).map((_, index) => (
              <TypeBadge key={index} type="Colorless" compact />
            ))}
          </span>
        ) : (
          <span className="text-xs text-slate-400">Free</span>
        )}
        <span className="text-xs text-slate-500">
          {cost > 0 && !mustChoose ? 'Discards the Energy needed' : null}
        </span>
      </div>

      {mustChoose ? (
        <div className="mt-2">
          <div className="mb-1 flex items-center gap-2 text-xs">
            <span className="text-slate-400">Discard {cost} Energy</span>
            <span className={tooMuch ? 'font-semibold text-red-400' : 'text-slate-500'}>
              {chosenEnergy}/{cost} chosen
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {attached.map((cardId, index) => {
              const chosen = energyChoice.includes(index);
              return (
                <button
                  key={`${cardId}-${index}`}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => toggleEnergy(index)}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                    chosen
                      ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                      : 'border-white/15 text-slate-300 hover:border-white/30'
                  }`}
                >
                  <TypeBadge type={energyFrom(state, active, cardId)[0]} compact />
                  {CARD_DB[cardId]?.name ?? cardId}
                  {sizeOf(index) > 1 ? <span className="font-bold">×{sizeOf(index)}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-end gap-3">
        {hint ? <span className="text-[11px] text-slate-500">{hint}</span> : null}
        <button
          type="button"
          className={BUTTON}
          disabled={!ready}
          onClick={() => onRetreat(mustChoose ? energyChoice : undefined)}
        >
          Retreat
        </button>
      </div>
    </div>
  );
}

/** The modal frame: dimmed backdrop, card art on the left (same size as the hover preview), content on the right. */
function PopupShell({
  label,
  src,
  alt,
  imageHeight,
  onClose,
  children,
}: {
  label: string;
  src: string | undefined;
  alt: string;
  imageHeight: number;
  onClose: () => void;
  children: ReactNode;
}) {
  // Upright phones: the art on top and the details (attacks, Abilities, retreat) below it, full width, so
  // the rows are big enough to tap. The whole popup scrolls when it is taller than the screen.
  const portrait = usePortrait();
  return (
    <PeekModal label={label} onBackdropClick={onClose}>
      <div
        className={`flex max-w-full ui-panel bg-surface/95 p-4 ${
          portrait ? 'max-h-full w-full flex-col items-center gap-3 overflow-y-auto' : 'gap-5'
        }`}
        onClick={(event) => event.stopPropagation()}
      >
        {src ? (
          <img
            src={src}
            alt={alt}
            draggable={false}
            style={{
              height: portrait ? `min(${imageHeight}px, 36dvh)` : imageHeight,
              aspectRatio: '5 / 7',
            }}
            className="max-w-none shrink-0 rounded-xl shadow-lg shadow-black/60"
          />
        ) : null}
        {children}
      </div>
    </PeekModal>
  );
}

/** Details of an attached Energy or Pokemon Tool: just its card, no attacks or retreat. */
function AttachmentDetails({
  card,
  kind,
  attachedTo,
  mine,
  imageHeight,
  onClose,
}: {
  card: CardDef;
  kind: 'energy' | 'tool';
  attachedTo: string;
  mine: boolean;
  imageHeight: number;
  onClose: () => void;
}) {
  const portrait = usePortrait();
  const subtype = (card.subtypes ?? []).includes('Special') ? 'Special Energy' : 'Basic Energy';
  const label = kind === 'tool' ? 'Pokémon Tool' : subtype;
  return (
    <div
      className={`flex flex-col gap-2 ${portrait ? 'w-full' : 'w-[min(28rem,60vw)]'}`}
      style={portrait ? undefined : { height: imageHeight }}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-slate-100">
            <CardName name={card.name} />
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
            <span>{label}</span>
            <span>
              Attached to {attachedTo}
              {mine ? '' : ' (opponent)'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 text-slate-300 hover:bg-white/10"
        >
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-sm leading-snug text-slate-300">
        {kind === 'energy' && card.provides ? (
          <p className="mb-2 flex items-center gap-1.5">
            Provides <TypeBadge type={card.provides} compact /> {card.provides} Energy.
          </p>
        ) : null}
        {card.text ? <EffectText text={card.text} /> : null}
      </div>
    </div>
  );
}

/** A short "Basic Pokémon · Fire" style line for any card. */
function cardKind(card: CardDef): string {
  const subtypes = (card.subtypes ?? []).join(' ');
  return [subtypes, card.supertype === 'Pokemon' ? 'Pokémon' : card.supertype]
    .filter(Boolean)
    .join(' ');
}

/**
 * Read-only details of any single card that is not a Pokemon in play (e.g. one in a discard pile):
 * its art on the left, its type line, Abilities, attacks and text on the right.
 */
export function CardPopup({
  cardId,
  note,
  action,
  imageHeight,
  onClose,
}: {
  cardId: string;
  /** Extra context shown under the name, e.g. "In your discard pile". */
  note?: string;
  /** An effect the card can be used for from here (an activated Stadium): enabled, or muted with the reason. */
  action?: { reason: string | null; onUse: () => void };
  imageHeight: number;
  onClose: () => void;
}) {
  const portrait = usePortrait();
  const card = CARD_DB[cardId];
  const src = useCardImageSrc(cardId);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!card) return null;
  const isPokemon = card.supertype === 'Pokemon';
  return (
    <PopupShell
      label={`${card.name} details`}
      src={src}
      alt={card.name}
      imageHeight={imageHeight}
      onClose={onClose}
    >
      <div
        className={`flex flex-col gap-2 ${portrait ? 'w-full' : 'w-[min(28rem,60vw)]'}`}
        style={portrait ? undefined : { height: imageHeight }}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-slate-100">
              <CardName name={card.name} />
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span>{cardKind(card)}</span>
              {isPokemon && card.hp ? <span>HP {card.hp}</span> : null}
              {isPokemon && card.retreat !== undefined ? <span>Retreat {card.retreat}</span> : null}
              {note ? <span className="text-slate-500">{note}</span> : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 text-slate-300 hover:bg-white/10"
          >
            ×
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {(card.abilities ?? []).map((ability) => (
            <ActionRow
              key={`ability-${ability.name}`}
              label="Ability"
              title={ability.name}
              reason={undefined}
            >
              <EffectText text={ability.effect} />
            </ActionRow>
          ))}
          {(card.attacks ?? []).map((attack) => (
            <ActionRow
              key={`attack-${attack.name}`}
              label="Attack"
              title={
                <span className="flex items-center gap-1.5">
                  <span className="flex items-center gap-0.5">
                    {attack.cost.map((type, costIndex) => (
                      <TypeBadge key={costIndex} type={type} compact />
                    ))}
                  </span>
                  {attack.name}
                </span>
              }
              right={damageLabel(attack)}
              reason={undefined}
            >
              {attack.text ? <EffectText text={attack.text} /> : null}
            </ActionRow>
          ))}
          {!isPokemon && card.provides ? (
            <p className="flex items-center gap-1.5 text-sm text-slate-300">
              Provides <TypeBadge type={card.provides} compact /> {card.provides} Energy.
            </p>
          ) : null}
          {action ? (
            <ActionRow
              label="Stadium"
              title={card.name}
              reason={action.reason}
              onUse={action.onUse}
            >
              {card.text ? <EffectText text={card.text} /> : null}
            </ActionRow>
          ) : !isPokemon && card.text ? (
            <div className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-sm leading-snug text-slate-300">
              <EffectText text={card.text} />
            </div>
          ) : null}
          {isPokemon && (card.weakness || card.resistance) ? (
            <p className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              {card.weakness ? (
                <span className="flex items-center gap-1">
                  Weakness <TypeBadge type={card.weakness} compact /> ×2
                </span>
              ) : null}
              {card.resistance ? (
                <span className="flex items-center gap-1">
                  Resistance <TypeBadge type={card.resistance} compact /> −30
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>
    </PopupShell>
  );
}

/**
 * Click a Pokemon in play to open this: its card art (as large as the hover preview) on the left and,
 * on the right, its Abilities and attacks and, for your Active Pokemon, the Retreat panel at the bottom
 * right. Whatever can be used right now is a button; everything else is muted with the reason. The
 * opponent's Pokemon are read-only.
 */
export function PokemonPopup({
  popup,
  imageHeight,
  onClose,
  onRetreat,
}: {
  popup: PopupTarget;
  imageHeight: number;
  onClose: () => void;
  /** Start retreating: the panel closes and the player clicks the Benched Pokemon to switch in. */
  onRetreat: (discardEnergy: number[] | undefined) => void;
}) {
  const portrait = usePortrait();
  const state = useGameStore((s) => s.state);
  const dispatch = useGameStore((s) => s.dispatch);
  const owner = state.players[popup.owner];
  const pokemon = popup.target === 'active' ? owner.active : owner.bench[popup.target];
  const attachedId = popup.attachment
    ? (popup.attachment.kind === 'energy' ? pokemon?.energyCards : pokemon?.tools)?.[
        popup.attachment.index
      ]
    : undefined;
  const attachedCard = attachedId ? CARD_DB[attachedId] : undefined;
  const src = useCardImageSrc(attachedId ?? pokemon?.card.id);

  // Close if what we are showing has gone (Pokemon Knocked Out or retreated, card discarded).
  const gone = !pokemon || (popup.attachment !== undefined && !attachedCard);
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!pokemon || gone) return null;
  const mine = popup.owner === 'player';
  if (attachedCard && popup.attachment) {
    return (
      <PopupShell
        label={`${attachedCard.name} details`}
        src={src}
        alt={attachedCard.name}
        imageHeight={imageHeight}
        onClose={onClose}
      >
        <AttachmentDetails
          card={attachedCard}
          kind={popup.attachment.kind}
          attachedTo={pokemon.card.name}
          mine={mine}
          imageHeight={imageHeight}
          onClose={onClose}
        />
      </PopupShell>
    );
  }
  const card = pokemon.card;
  const energy = energyOn(state, pokemon);
  const use = (action: Parameters<typeof dispatch>[0]) => () => {
    dispatch(action);
    onClose();
  };

  return (
    <PopupShell
      label={`${card.name} details`}
      src={src}
      alt={card.name}
      imageHeight={imageHeight}
      onClose={onClose}
    >
      <div
        className={`flex flex-col gap-2 ${portrait ? 'w-full' : 'w-[min(28rem,60vw)]'}`}
        style={portrait ? undefined : { height: imageHeight }}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-slate-100">
              <CardName name={card.name} />
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span>
                HP {remainingHp(pokemon, state)}/{effectiveHp(state, pokemon)}
                {hpModifiers(state, pokemon).map((modifier) => (
                  <span key={modifier.source} className="text-sky-300">
                    {' '}
                    ({modifier.source} {modifier.amount > 0 ? '+' : '−'}
                    {Math.abs(modifier.amount)})
                  </span>
                ))}
              </span>
              <span>
                Retreat {retreatCostOf(state, popup.owner, pokemon).cost}
                {retreatCostOf(state, popup.owner, pokemon).source ? (
                  <span className="text-sky-300">
                    {' '}
                    ({retreatCostOf(state, popup.owner, pokemon).source})
                  </span>
                ) : null}
              </span>
              {energy.length > 0 ? (
                <span className="flex items-center gap-0.5">
                  {energy.map((type, index) => (
                    <TypeBadge key={index} type={type} compact />
                  ))}
                </span>
              ) : (
                <span>No Energy</span>
              )}
              {pokemon.tools.length > 0 ? (
                <span>
                  Tool: {pokemon.tools.map((id) => CARD_DB[id]?.name ?? id).join(', ')}
                  {toolsActive(state) ? '' : ' (no effect: Jamming Tower)'}
                </span>
              ) : null}
              {pokemon.status.length > 0 ? (
                <span className="text-purple-300">{pokemon.status.join(', ')}</span>
              ) : null}
              {describeEffects(state, popup.owner, pokemon).map((line) => (
                <span key={line} className="basis-full text-sky-300">
                  {line}
                </span>
              ))}
              {!mine ? <span className="text-slate-500">Opponent’s Pokémon</span> : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 text-slate-300 hover:bg-white/10"
          >
            ×
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {(card.abilities ?? []).map((ability, index) => (
            <ActionRow
              key={`ability-${ability.name}`}
              label="Ability"
              title={ability.name}
              reason={
                mine ? abilityUnavailableReason(state, 'player', popup.target, index) : undefined
              }
              onUse={use({
                type: 'UseAbility',
                player: 'player',
                target: popup.target,
                abilityIndex: index,
              })}
            >
              <EffectText text={ability.effect} />
            </ActionRow>
          ))}

          {[
            ...(card.attacks ?? []),
            ...toolAttacks(state, pokemon).map((entry) => entry.attack),
          ].map((attack, index) => (
            <ActionRow
              key={`attack-${attack.name}`}
              label="Attack"
              title={
                <span className="flex items-center gap-1.5">
                  <span className="flex items-center gap-0.5">
                    {attackCostOf(state, pokemon, attack).map((type, costIndex) => (
                      <TypeBadge key={costIndex} type={type} compact />
                    ))}
                  </span>
                  {attack.name}
                </span>
              }
              right={attackLabel(state, popup.owner, pokemon, attack)}
              reason={
                !mine
                  ? undefined
                  : popup.target !== 'active'
                    ? 'Only the Active Pokémon can attack'
                    : attackUnavailableReason(state, 'player', index)
              }
              onUse={use({ type: 'Attack', player: 'player', attackIndex: index })}
            >
              {attack.text ? <EffectText text={attack.text} /> : null}
            </ActionRow>
          ))}

          {borrowedAttacks(state, pokemon).map(({ attack, source, benchSource, index }) => (
            <ActionRow
              key={`borrowed-${source.card.id}-${attack.name}`}
              label="Memory Helix"
              title={
                <span className="flex items-center gap-1.5">
                  <span className="flex items-center gap-0.5">
                    {attackCostOf(state, pokemon, attack).map((type, costIndex) => (
                      <TypeBadge key={costIndex} type={type} compact />
                    ))}
                  </span>
                  {attack.name}
                  <span className="text-xs font-normal text-slate-500">
                    <CardName name={source.card.name} />
                  </span>
                </span>
              }
              right={attackLabel(state, popup.owner, pokemon, attack, source.card.name)}
              reason={
                !mine
                  ? undefined
                  : popup.target !== 'active'
                    ? 'Only the Active Pokémon can attack'
                    : attackUnavailableReason(state, 'player', index, benchSource)
              }
              onUse={use({ type: 'Attack', player: 'player', attackIndex: index, benchSource })}
            >
              {attack.text ? <EffectText text={attack.text} /> : null}
            </ActionRow>
          ))}
        </div>

        {mine && popup.target === 'active' ? (
          <RetreatPanel
            key={`${pokemon.instanceId}-${pokemon.energyCards.length}-${owner.bench.length}`}
            state={state}
            active={pokemon}
            onRetreat={(discardEnergy) => {
              onClose();
              onRetreat(discardEnergy);
            }}
          />
        ) : null}
      </div>
    </PopupShell>
  );
}
