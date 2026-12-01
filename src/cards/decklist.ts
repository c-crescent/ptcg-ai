import type { CardDef } from '../engine/types';
import { CARD_DB, CARD_LIST } from './data';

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

/** Parse a standard deck-list string into an array of card ids. */
export function parseDeckList(text: string): string[] {
  const cards: string[] = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^(pok[eé]mon|trainer|energy|total cards)\b/i.test(line)) continue;

    const full = line.match(/^(\d+)\s+(.+?)\s+([A-Za-z0-9]+)\s+([A-Za-z0-9]+)$/);
    if (full) {
      const quantity = Number.parseInt(full[1], 10);
      const name = full[2].trim();
      const byId = CARD_DB[`${full[3]}-${full[4]}`];
      const card =
        byId ?? CARD_LIST.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
      if (card) {
        for (let i = 0; i < quantity; i += 1) cards.push(card.id);
      }
      continue;
    }

    const simple = line.match(/^(\d+)\s+(.+)$/);
    if (simple) {
      const quantity = Number.parseInt(simple[1], 10);
      const name = simple[2].trim();
      const card = CARD_LIST.find(
        (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
      );
      if (card) {
        for (let i = 0; i < quantity; i += 1) cards.push(card.id);
      }
    }
  }
  return cards;
}
