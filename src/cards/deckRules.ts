import { CARD_DB } from './data';
import type { CardDef } from '../engine/types';

/** ACE SPEC cards (Trainers or Energy): a deck may hold only one in total (rulebook p.22). */
export function isAceSpec(card: CardDef | undefined): boolean {
  return Boolean(card) && (card!.tags ?? []).includes('ACE SPEC');
}

/** Radiant Pokémon: a deck may hold only one in total (rulebook p.22). */
export function isRadiant(card: CardDef | undefined): boolean {
  return (
    Boolean(card) &&
    card!.supertype === 'Pokemon' &&
    ((card!.tags ?? []).includes('Radiant') || /^Radiant /.test(card!.name))
  );
}

export interface DeckRuleReport {
  /** Human-readable problems, e.g. "2 ACE SPEC cards (limit 1)". */
  issues: string[];
  /** Card ids that take part in a violation (so the UI can flag them). */
  flaggedIds: Set<string>;
}

/** Checks the "one ACE SPEC / one Radiant Pokémon per deck" limits. Over-limit decks are flagged, not blocked. */
export function checkDeckRules(deck: string[]): DeckRuleReport {
  const issues: string[] = [];
  const flaggedIds = new Set<string>();
  const rules: [label: string, test: (card: CardDef | undefined) => boolean][] = [
    ['ACE SPEC cards', isAceSpec],
    ['Radiant Pokémon', isRadiant],
  ];
  for (const [label, test] of rules) {
    const ids = deck.filter((id) => test(CARD_DB[id]));
    if (ids.length > 1) {
      issues.push(`${ids.length} ${label} (limit 1)`);
      ids.forEach((id) => flaggedIds.add(id));
    }
  }
  return { issues, flaggedIds };
}
