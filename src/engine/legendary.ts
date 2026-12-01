import { CARD_DB, CARD_LIST } from '../cards/data';
import type { CardDef } from './types';

/**
 * Legendary Stadiums (Legendary Pyroduct, Legendary Summit, Legendary Trench) come as two cards, a left
 * and a right half. Both must be played together, from the hand, at once; the two halves then count as
 * ONE Stadium. The data does not mark the halves, so they are told apart by collector number: of the
 * two printings of a name in a set, the lower number is the left half.
 */

const isStadium = (card: CardDef | undefined): card is CardDef =>
  card?.supertype === 'Trainer' && (card.subtypes ?? []).includes('Stadium');

/** Whether this card is one half of a Legendary Stadium (a Stadium named "Legendary ..." with two printings). */
export function isLegendaryStadium(card: CardDef | undefined): boolean {
  return isStadium(card) && card.name.startsWith('Legendary ') && printingsOf(card).length === 2;
}

const setOf = (id: string): string => id.slice(0, id.indexOf('-'));
const numberOf = (id: string): number => Number.parseInt(id.slice(id.indexOf('-') + 1), 10) || 0;

/** The printings of this card's name in its set, in collector-number order. */
function printingsOf(card: CardDef): CardDef[] {
  return CARD_LIST.filter(
    (other) => other.name === card.name && setOf(other.id) === setOf(card.id),
  ).sort((a, b) => numberOf(a.id) - numberOf(b.id));
}

/** Which half of its Legendary Stadium this card is (null for any other card). */
export function legendaryHalf(cardId: string): 'left' | 'right' | null {
  const card = CARD_DB[cardId];
  if (!isLegendaryStadium(card)) return null;
  return printingsOf(card)[0].id === cardId ? 'left' : 'right';
}

/** The card id of the other half of this Legendary Stadium. */
export function otherHalfId(cardId: string): string | null {
  const card = CARD_DB[cardId];
  if (!isLegendaryStadium(card)) return null;
  return printingsOf(card).find((other) => other.id !== cardId)?.id ?? null;
}

/** The two halves of a Legendary Stadium as [left, right], from either half; null for other cards. */
export function halvesOf(cardId: string): [string, string] | null {
  const other = otherHalfId(cardId);
  if (!other) return null;
  return legendaryHalf(cardId) === 'left' ? [cardId, other] : [other, cardId];
}
