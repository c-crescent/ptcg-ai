import type { EnergyType } from '../engine/types';

const TYPE_STYLE: Record<EnergyType, { letter: string; className: string }> = {
  Colorless: { letter: 'C', className: 'bg-slate-500 text-white' },
  Fire: { letter: 'R', className: 'bg-orange-600 text-white' },
  Water: { letter: 'W', className: 'bg-sky-600 text-white' },
  Grass: { letter: 'G', className: 'bg-emerald-600 text-white' },
  Lightning: { letter: 'L', className: 'bg-yellow-400 text-slate-900' },
  Psychic: { letter: 'P', className: 'bg-fuchsia-600 text-white' },
  Fighting: { letter: 'F', className: 'bg-amber-800 text-white' },
  Darkness: { letter: 'D', className: 'bg-zinc-800 text-white ring-1 ring-white/25' },
  Metal: { letter: 'M', className: 'bg-slate-400 text-slate-900' },
  Dragon: { letter: 'N', className: 'bg-yellow-600 text-slate-950' },
};

/** Bracket codes used inside card text, e.g. "[R]", "[N]". */
export const BRACKET_TYPES: Record<string, EnergyType> = {
  C: 'Colorless',
  R: 'Fire',
  W: 'Water',
  G: 'Grass',
  L: 'Lightning',
  P: 'Psychic',
  F: 'Fighting',
  D: 'Darkness',
  M: 'Metal',
  N: 'Dragon',
};

/** Single-letter, colour-coded energy type marker. */
export function TypeBadge({ type, compact = false }: { type: EnergyType; compact?: boolean }) {
  const style = TYPE_STYLE[type];
  const size = compact ? 'h-3.5 w-3.5 text-[9px]' : 'h-4 w-4 text-[10px]';
  return (
    <span
      title={type}
      className={`inline-flex shrink-0 items-center justify-center rounded align-middle font-bold leading-none ${size} ${style.className}`}
    >
      {style.letter}
    </span>
  );
}
