import type { EnergyType } from '../engine/types';

/**
 * Characters of the EssentiarumTCG font (v0.96, no ligatures: one glyph per character).
 * Energy types are the lowercase letters (the "new" style); rule-box marks use the large forms.
 */
export const ENERGY_GLYPH: Record<EnergyType, string> = {
  Colorless: 'c',
  Fire: 'r',
  Water: 'w',
  Grass: 'g',
  Lightning: 'l',
  Psychic: 'p',
  Fighting: 'f',
  Darkness: 'd',
  Metal: 'm',
  Dragon: 'n',
};

/** Rule-box suffixes on a Pokémon's name and the glyph that replaces the written word. */
export const RULE_BOX_GLYPH: Record<string, string> = {
  ex: 'u',
  EX: 't',
  GX: 'q',
  V: 'v',
  VMAX: 'x',
  VSTAR: 'z',
  'V-UNION': 's',
};

const RULE_BOX_SUFFIX = /^(.+?)\s+(ex|EX|GX|VMAX|VSTAR|V-UNION|V)$/;

/** A card name where a trailing rule-box word (ex, VSTAR, ...) is drawn as its TCG symbol. */
export function CardName({ name }: { name: string }) {
  const match = RULE_BOX_SUFFIX.exec(name);
  if (!match) return <>{name}</>;
  return (
    <>
      <span className="sr-only">{name}</span>
      <span aria-hidden>
        {match[1]}{' '}
        <span className="font-tcg align-[-0.05em] text-[1.15em] font-normal leading-none">
          {RULE_BOX_GLYPH[match[2]]}
        </span>
      </span>
    </>
  );
}
