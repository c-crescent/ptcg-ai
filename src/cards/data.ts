import cardData from './cards.json';
import type { Attack, CardDef } from '../engine/types';

// Generated from Limitless data by scripts/build-card-data.mjs. Do not edit by hand.
export const CARD_LIST: CardDef[] = cardData as unknown as CardDef[];

export const CARD_DB: Record<string, CardDef> = Object.fromEntries(
  CARD_LIST.map((card) => [card.id, card]),
);

/** Every Ability name in the card pool: whether an effect's source is an Ability (a search by Genesect ex's). */
export const ABILITY_NAMES: ReadonlySet<string> = new Set(
  CARD_LIST.flatMap((card) => card.abilities?.map((ability) => ability.name) ?? []),
);

/** Build a legal 60-card starter deck from the real card pool. */
export function buildDeck(): string[] {
  const chosen: CardDef[] = [];
  const seenNames = new Set<string>();

  for (const card of CARD_LIST) {
    if (chosen.length >= 5) break;
    if (card.supertype !== 'Pokemon' || !(card.subtypes ?? []).includes('Basic')) continue;
    if (!card.attacks?.length || seenNames.has(card.name)) continue;
    seenNames.add(card.name);
    chosen.push(card);
  }

  const basicEnergies = CARD_LIST.filter(
    (card) => card.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic'),
  );

  const deck: string[] = [];
  for (const pokemon of chosen) {
    for (let copy = 0; copy < 4; copy += 1) deck.push(pokemon.id);
  }

  if (basicEnergies.length === 0) return deck;
  let index = 0;
  while (deck.length < 60) {
    deck.push(basicEnergies[index % basicEnergies.length].id);
    index += 1;
  }
  return deck.slice(0, 60);
}

/** An attack's damage as printed ("200+", "50×"), or undefined when it has none. */
export const damageLabel = (attack: Attack): string | undefined =>
  attack.damage > 0 ? `${attack.damage}${attack.damageSuffix ?? ''}` : undefined;
