import { CARD_LIST, JOURNEY_ONLY_CARDS } from '../cards/data';
import { playSignature } from '../cards/decklist';
import type { CardDef } from '../engine/types';

/** The cards of Journey Mode. Chapters are added here as they are built. */

/** A set whose packs the Journey sells, with the number of cards that can be found in them. */
export interface JourneySet {
  code: string;
  name: string;
  size: number;
}

export const SETS: readonly JourneySet[] = [{ code: 'SVI', name: 'Scarlet & Violet', size: 198 }];

const numberOf = (card: CardDef): number => Number(card.id.slice(card.id.indexOf('-') + 1));
const isIn = (set: JourneySet, card: CardDef): boolean =>
  card.id.startsWith(`${set.code}-`) && numberOf(card) <= set.size;

/** The cards found in a set's packs, by number. (Some are in the main game too.) */
export const SET_CARDS: Readonly<Record<string, CardDef[]>> = Object.fromEntries(
  SETS.map((set) => [
    set.code,
    [...CARD_LIST, ...JOURNEY_ONLY_CARDS]
      .filter((card) => isIn(set, card))
      .sort((a, b) => numberOf(a) - numberOf(b)),
  ]),
);

/** The promos that come only in a Battle Deck. */
export const PROMO_CARDS: readonly CardDef[] = JOURNEY_ONLY_CARDS.filter((card) =>
  card.id.startsWith('SVP-'),
);

export const isBasicEnergyCard = (card: CardDef | undefined): boolean =>
  card?.supertype === 'Energy' && !!card.subtypes?.includes('Basic');

/** Basic Energy is free: every deck may have as many as it likes. */
const BASIC_ENERGY = CARD_LIST.filter(isBasicEnergyCard);

/** Everything a Journey deck may hold. */
export const JOURNEY_POOL: CardDef[] = [
  ...SETS.flatMap((set) => SET_CARDS[set.code]),
  ...PROMO_CARDS,
  ...BASIC_ENERGY,
];

const POOL_BY_ID = new Map(JOURNEY_POOL.map((card) => [card.id, card]));
export const journeyCard = (id: string): CardDef | undefined => POOL_BY_ID.get(id);

/** The printings that are the same card (two Professor's Research with other art): they share one limit of copies. */
const PRINTINGS = new Map<string, string[]>();
const keyOf = (card: CardDef): string => `${card.name}|${playSignature(card)}`;
for (const card of JOURNEY_POOL) {
  PRINTINGS.set(keyOf(card), [...(PRINTINGS.get(keyOf(card)) ?? []), card.id]);
}
export const printingsOf = (card: CardDef): readonly string[] =>
  PRINTINGS.get(keyOf(card)) ?? [card.id];
