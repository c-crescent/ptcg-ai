import type { EnergyType, ProvidedEnergy } from '../engine/types';
import { ENERGY_GLYPH } from './Glyph';

const TYPE_STYLE: Record<EnergyType, { className: string }> = {
  Colorless: { className: 'bg-slate-500 text-white' },
  Fire: { className: 'bg-orange-600 text-white' },
  Water: { className: 'bg-sky-600 text-white' },
  Grass: { className: 'bg-emerald-600 text-white' },
  Lightning: { className: 'bg-yellow-400 text-slate-900' },
  Psychic: { className: 'bg-fuchsia-600 text-white' },
  Fighting: { className: 'bg-amber-800 text-white' },
  Darkness: { className: 'bg-zinc-800 text-white ring-1 ring-white/25' },
  Metal: { className: 'bg-slate-400 text-slate-900' },
  Dragon: { className: 'bg-yellow-600 text-slate-950' },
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

/** Every type at once (Prism Energy on a Basic Pokemon): the type colours around a disc. */
export const RAINBOW =
  'conic-gradient(#ea580c, #facc15, #059669, #0284c7, #c026d3, #92400e, #ea580c)';

/** Colour-coded energy type marker: the TCG's own symbol on a coloured disc. */
export function TypeBadge({ type, compact = false }: { type: ProvidedEnergy; compact?: boolean }) {
  const size = compact ? 'h-4 w-4 text-[11px]' : 'h-[1.15rem] w-[1.15rem] text-[13px]';
  if (type === 'Any') {
    return (
      <span
        title="Every type"
        role="img"
        aria-label="Every type"
        className={`inline-block shrink-0 rounded-full align-middle ring-1 ring-white/40 ${size}`}
        style={{ background: RAINBOW }}
      />
    );
  }
  if (type === 'PsychicOrDarkness') {
    return (
      <span
        title="[P] or [D]"
        role="img"
        aria-label="Psychic or Darkness"
        className={`inline-block shrink-0 rounded-full align-middle ring-1 ring-white/40 ${size}`}
        style={{ background: 'linear-gradient(90deg, #c026d3 50%, #1e293b 50%)' }}
      />
    );
  }
  const style = TYPE_STYLE[type];
  return (
    <span
      title={type}
      role="img"
      aria-label={type}
      className={`inline-flex shrink-0 items-center justify-center rounded-full align-middle font-tcg font-normal leading-none ${size} ${style.className}`}
    >
      <span aria-hidden>{ENERGY_GLYPH[type]}</span>
    </span>
  );
}
