import type { CardDef } from '../engine/types';
import { CARD_DB, CARD_LIST } from './data';
import { DECK_SIZE } from './deckRules';

/** Serialize a deck into a standard grouped deck-list string. */
export function deckListText(deck: string[]): string {
  const groups: { label: string; supertype: CardDef['supertype'] }[] = [
    { label: 'Pokémon', supertype: 'Pokemon' },
    { label: 'Trainer', supertype: 'Trainer' },
    { label: 'Energy', supertype: 'Energy' },
  ];
  const lines: string[] = [];
  let total = 0;
  for (const group of groups) {
    const counts = new Map<string, number>();
    for (const id of deck) {
      const card = CARD_DB[id];
      if (card?.supertype === group.supertype) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    if (counts.size === 0) continue;
    let sectionTotal = 0;
    const rows = [...counts.entries()]
      .sort((a, b) => CARD_DB[a[0]].name.localeCompare(CARD_DB[b[0]].name))
      .map(([id, count]) => {
        sectionTotal += count;
        const dash = id.indexOf('-');
        const set = id.slice(0, dash);
        const number = id.slice(dash + 1);
        return `${count} ${CARD_DB[id].name} ${set} ${number}`;
      });
    total += sectionTotal;
    if (lines.length > 0) lines.push('');
    lines.push(`${group.label}: ${sectionTotal}`);
    lines.push(...rows);
  }
  lines.push('');
  lines.push(`Total Cards: ${total}`);
  return lines.join('\n');
}

/** A line whose printing isn't in the card data, so another card of the same name stands in. */
export interface Substitution {
  line: string;
  id: string;
  /**
   * The card data has different cards under this name (e.g. two Abras with other attacks) and the
   * line doesn't say which is meant, so the stand-in may not be the card that was listed.
   */
  guessed: boolean;
}

export interface DeckListResult {
  cards: string[];
  substitutions: Substitution[];
  /** Card lines (they start with a quantity) that no card could be found for; they are left out. */
  unmatched: string[];
}

/** The energy symbols used by some deck exports, e.g. "Basic {D} Energy". */
const ENERGY_SYMBOLS: Record<string, string> = {
  c: 'colorless',
  d: 'darkness',
  f: 'fighting',
  g: 'grass',
  l: 'lightning',
  m: 'metal',
  n: 'dragon',
  p: 'psychic',
  r: 'fire',
  w: 'water',
};

/** The form names are compared in: no case, accents, curly quotes or doubled spaces. */
function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[‐-―]/g, '-')
    .replace(/[{[]([cdfglmnprw])[}\]]/g, (_, symbol: string) => ENERGY_SYMBOLS[symbol])
    .replace(/\s+/g, ' ')
    .replace(/^basic (.+ energy)$/, '$1')
    .trim();
}

/** The cards a list may name, by id and by name. */
interface CardPool {
  byId: Map<string, CardDef>;
  byName: Map<string, CardDef[]>;
}

const pools = new WeakMap<CardDef[], CardPool>();

function poolOf(cards: CardDef[]): CardPool {
  const known = pools.get(cards);
  if (known) return known;
  const pool: CardPool = { byId: new Map(), byName: new Map() };
  for (const card of cards) {
    const key = nameKey(card.name);
    pool.byId.set(card.id, card);
    pool.byName.set(key, [...(pool.byName.get(key) ?? []), card]);
  }
  pools.set(cards, pool);
  return pool;
}

/** Everything that matters in play: printings that agree on it are the same card. */
export function playSignature(card: CardDef): string {
  const { supertype, subtypes, hp, type, weakness, resistance, retreat } = card;
  const { attacks, abilities, provides, text } = card;
  return JSON.stringify([
    supertype,
    subtypes,
    hp,
    type,
    weakness,
    resistance,
    retreat,
    attacks,
    abilities,
    provides,
    // A Pokemon's text only repeats its Abilities, and basic Energy printings word theirs freely.
    supertype === 'Pokemon' || subtypes?.includes('Basic') ? undefined : text,
  ]);
}

interface Match {
  card: CardDef;
  /** The listed printing itself is not in the data. */
  substituted: boolean;
  guessed: boolean;
}

/** Set codes exports use that the card data spells another way (the Scarlet & Violet promos). */
const SET_ALIASES: Record<string, string> = { 'PR-SV': 'SVP', PRSV: 'SVP' };

/** The card a name (and printing, when the line gives one) stands for. */
function findCard(pool: CardPool, name: string, listedSet?: string, number?: string): Match | null {
  const set = listedSet && (SET_ALIASES[listedSet] ?? listedSet);
  const key = nameKey(name);
  const printing = set && number ? pool.byId.get(`${set}-${number}`) : undefined;
  if (printing && nameKey(printing.name) === key) {
    return { card: printing, substituted: false, guessed: false };
  }
  const named = pool.byName.get(key);
  if (!named) {
    // An unknown spelling of a printing that does exist.
    return printing ? { card: printing, substituted: true, guessed: true } : null;
  }
  const sameSet = named.filter((card) => card.id.startsWith(`${set}-`));
  const candidates = sameSet.length > 0 ? sameSet : named;
  return {
    card: candidates[0],
    substituted: set !== undefined,
    guessed: new Set(named.map(playSignature)).size > 1,
  };
}

/** "4 Name SET 123": the set may be a promo code (PR-SV), the number may have letters (TG05). */
const PRINTING_LINE =
  /^(.+?)\s+([A-Za-z0-9]{2,6}(?:-[A-Za-z]{2,4})?)\s+([A-Za-z]{0,3}\d{1,4}[a-z]?)$/;

/**
 * Parse a standard deck-list string, reporting the cards that had to be substituted or left out. Only `cards` are looked
 * through: the main game's by default, so a Journey-only card is never imported there.
 */
export function readDeckList(text: string, cards: CardDef[] = CARD_LIST): DeckListResult {
  const pool = poolOf(cards);
  const result: DeckListResult = { cards: [], substitutions: [], unmatched: [] };
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    // Section headers, totals and comments have no quantity in front.
    const line = rawLine.trim();
    const entry = line.match(/^(?:[*•-]\s*)?(\d+)\s*[x×]?\s+(.+)$/i);
    if (!entry) continue;
    // (No more than a whole deck of one card: a typing mistake like 999999999 would fill the memory.)
    const quantity = Math.min(Number.parseInt(entry[1], 10), DECK_SIZE);
    // Foil markers some exports add ("PH", "*"), and brackets around the set and number.
    const rest = entry[2]
      .replace(/(\s+(PH|\*+|\(PH\)))+$/, '')
      .replace(/\(([A-Za-z0-9-]+\s+[A-Za-z0-9]+)\)$/, '$1')
      .trim();

    const full = rest.match(PRINTING_LINE);
    const number = full?.[3].replace(/^0+(?=\d)/, '');
    // The whole rest of the line is tried last: a name can itself look like it ends in a printing.
    const match =
      (full && findCard(pool, full[1], full[2].toUpperCase(), number?.toUpperCase())) ??
      findCard(pool, rest);
    if (!match) {
      result.unmatched.push(line);
      continue;
    }
    for (let i = 0; i < quantity; i += 1) result.cards.push(match.card.id);
    // A line with no printing is only worth mentioning when the name alone was not enough.
    if (match.substituted || match.guessed) {
      result.substitutions.push({ line, id: match.card.id, guessed: match.guessed });
    }
  }
  return result;
}

/** What an import says about the lines it found no card for. */
export const unmatchedText = (lines: string[]): string =>
  `No card found for: ${lines.join(', ')}. Correct the list, or import it without ${lines.length === 1 ? 'that line' : 'those lines'}.`;

/** Parse a standard deck-list string into an array of card ids. */
export function parseDeckList(text: string): string[] {
  return readDeckList(text).cards;
}
