import type { CSSProperties } from 'react';
import { RAINBOW } from './TypeBadge';
import type { StatusCondition } from '../engine/types';

/** Standard short names, colour-coded like the energy badges so conditions read at a glance. */
const STATUS_STYLE: Record<StatusCondition, { abbr: string; className: string }> = {
  Asleep: { abbr: 'SLP', className: 'bg-indigo-600 text-white' },
  Burned: { abbr: 'BRN', className: 'bg-orange-700 text-white' },
  Confused: { abbr: 'CNF', className: 'bg-fuchsia-600 text-white' },
  Paralyzed: { abbr: 'PAR', className: 'bg-yellow-400 text-slate-900' },
  Poisoned: { abbr: 'PSN', className: 'bg-green-700 text-white' },
};

/**
 * Damage taken, in HP (10 per damage counter), as a small red circle. Positioned by the caller
 * (centred on its strip, above the Pokemon's art); renders nothing for an undamaged Pokemon.
 */
export function DamageBadge({ damage }: { damage: number }) {
  if (damage <= 0) return null;
  return (
    <span
      role="img"
      aria-label={`${damage} damage`}
      title={`${damage} damage`}
      className="pointer-events-none absolute -right-1 -top-1 z-10 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold leading-none text-white shadow-md ring-1 ring-black/50"
    >
      {damage}
    </span>
  );
}

/**
 * Special Conditions along the bottom of the card art, left to right in the order they were applied, in a
 * second row when a small card has no room for them in one (at most three can apply at once: one of
 * Asleep/Confused/Paralyzed, plus Burned and Poisoned).
 */
export function StatusPills({ status }: { status: StatusCondition[] }) {
  if (status.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-x-1 bottom-1 z-10 flex flex-wrap-reverse gap-0.5">
      {status.map((condition) => (
        <span
          key={condition}
          title={condition}
          className={`rounded-sm px-[3px] py-px font-bold leading-tight shadow ring-1 ring-black/40 ${STATUS_STYLE[condition].className}`}
          style={{ fontSize: 'clamp(10px, calc(var(--cw) * 0.1), 12px)' }}
        >
          {STATUS_STYLE[condition].abbr}
        </span>
      ))}
    </div>
  );
}

/** Marks a Pokemon that used one of its Abilities this turn (top right of the card, under the damage badge). */
export function AbilityUsedBadge() {
  return (
    <span
      role="img"
      aria-label="Ability used this turn"
      title="Ability used this turn"
      className="pointer-events-none absolute -right-1 top-5 z-10 flex h-[22px] items-center gap-0.5 rounded-full bg-amber-400 px-1.5 text-[11px] font-bold leading-none text-slate-950 shadow-md ring-1 ring-black/50"
    >
      <span aria-hidden>✦</span>
      USED
    </span>
  );
}

/** On an attached Energy card that provides more than one Energy right now (bottom left of the card). */
export function EnergyAmountBadge({ amount }: { amount: number }) {
  return (
    <span
      role="img"
      aria-label={`Provides ${amount} Energy`}
      title={`Provides ${amount} Energy`}
      className="pointer-events-none absolute bottom-1 left-px z-10 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-emerald-500 px-0.5 text-[11px] font-bold leading-none text-slate-950 shadow-md ring-1 ring-black/60"
    >
      {amount}
    </span>
  );
}

/** On an attached Energy card that counts as every type right now (bottom left of the card). */
export function RainbowEnergyBadge() {
  return (
    <span
      role="img"
      aria-label="Provides every type of Energy"
      title="Provides every type of Energy"
      className="pointer-events-none absolute bottom-1 left-px z-10 h-4 w-4 rounded-full shadow-md ring-1 ring-white/70"
      style={{ background: RAINBOW }}
    />
  );
}

/** On an attached Energy strip that stands for several copies of the same Energy (centred on its strip, above the Pokemon's art). */
export function EnergyCountBadge({ count, style }: { count: number; style?: CSSProperties }) {
  return (
    <span
      style={style}
      role="img"
      aria-label={`${count} copies`}
      title={`${count} copies`}
      className="pointer-events-none absolute top-1 z-30 flex h-[18px] min-w-[18px] -translate-x-1/2 items-center justify-center rounded-full bg-sky-400 px-0.5 text-[11px] font-bold leading-none text-slate-950 shadow-md ring-1 ring-black/60"
    >
      {count}
    </span>
  );
}
