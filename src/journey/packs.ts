import { MAX_COPIES } from '../cards/deckRules';
import type { CardDef } from '../engine/types';
import { SET_CARDS, isBasicEnergyCard, journeyCard, printingsOf } from './pool';

/** What a pack costs, what is in it, and what a spare copy pays. */

type Rarity = NonNullable<CardDef['rarity']>;

export const PACK_PRICE = 100;
/** A pack has 6 Common, 3 Uncommon and 1 Rare, which is a Double Rare one time in six. */
export const PACK = { commons: 6, uncommons: 3, doubleRareOdds: 1 / 6 };
export const PACK_SIZE = PACK.commons + PACK.uncommons + 1;

/** Coins for a copy above 4 of a card. */
export const SPARE_COINS: Record<Rarity, number> = {
  Common: 5,
  Uncommon: 10,
  Rare: 25,
  'Double Rare': 50,
};

/** `count` different cards of a list. */
function draw(cards: CardDef[], count: number, random: () => number): string[] {
  const left = [...cards];
  const drawn: string[] = [];
  while (drawn.length < count && left.length > 0) {
    drawn.push(left.splice(Math.floor(random() * left.length), 1)[0].id);
  }
  return drawn;
}

/** The 10 cards of a pack, the Rare last. */
export function openPack(set: string, random: () => number = Math.random): string[] {
  const of = (rarity: Rarity) => SET_CARDS[set].filter((card) => card.rarity === rarity);
  return [
    ...draw(of('Common'), PACK.commons, random),
    ...draw(of('Uncommon'), PACK.uncommons, random),
    ...draw(of(random() < PACK.doubleRareOdds ? 'Double Rare' : 'Rare'), 1, random),
  ];
}

export type Owned = Readonly<Record<string, number>>;

/** A card the player got: new to the collection, kept, or turned into coins. */
export interface Gained {
  id: string;
  isNew: boolean;
  /** The coins paid for it, when it was a spare copy. */
  coins: number;
}

/**
 * Put cards into the collection. A copy above 4 of a card pays coins instead. Printings of the same card share the 4, but
 * the first copy of each printing is always kept, so that every card of a set can be collected.
 */
export function gainCards(
  owned: Owned,
  ids: readonly string[],
): { owned: Owned; coins: number; gained: Gained[] } {
  const next: Record<string, number> = { ...owned };
  const gained: Gained[] = [];
  for (const id of ids) {
    const card = journeyCard(id);
    if (!card || isBasicEnergyCard(card)) continue;
    const isNew = !next[id];
    const copies = printingsOf(card).reduce((sum, printing) => sum + (next[printing] ?? 0), 0);
    if (!isNew && copies >= MAX_COPIES) {
      gained.push({ id, isNew, coins: SPARE_COINS[card.rarity ?? 'Rare'] });
      continue;
    }
    next[id] = (next[id] ?? 0) + 1;
    gained.push({ id, isNew, coins: 0 });
  }
  return { owned: next, coins: gained.reduce((sum, one) => sum + one.coins, 0), gained };
}
