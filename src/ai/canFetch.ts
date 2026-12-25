import { CARD_DB } from '../cards/data';
import { hasRuleBox, isTera } from '../engine/passives';

/** Whether the search this Trainer makes could take the target card, by its text. */
export function canFetch(finderId: string, targetId: string): boolean {
  // ("Look at the top 7 cards of your deck. You may reveal a Supporter card you find there": a search for it.)
  const sentence =
    CARD_DB[finderId].text?.match(/Search your deck for ([^.]*)\./i)?.[1] ??
    CARD_DB[finderId].text?.match(
      /Look at the top \d+ cards of your deck\. You may reveal ([^.]*?) you find there/i,
    )?.[1];
  if (!sentence) return false;
  const target = CARD_DB[targetId];
  // "a card", "up to 2 cards": anything (but not "...cards that have no Abilities and evolve").
  if (/\b(a|any number of|up to \d+|\d+) cards?\b(?! that)/i.test(sentence)) return true;
  if (target.supertype === 'Energy') {
    return (
      /Energy/.test(sentence) && (!/Basic/.test(sentence) || !!target.subtypes?.includes('Basic'))
    );
  }
  if (target.supertype === 'Pokemon') {
    if (/doesn't have a Rule Box/.test(sentence) && hasRuleBox(target)) return false;
    // ("Basic Pokémon with 70 HP or less": Buddy-Buddy Poffin doesn't find N's Zekrom.)
    const most = sentence.match(/with (\d+) HP or less/)?.[1];
    if (most && (target.hp ?? 0) > Number(most)) return false;
    // ("a Tera Pokémon": Tera Orb.)
    if (/\bTera Pok/.test(sentence)) return isTera(target);
    const stage = target.subtypes?.includes('Basic') ? /Basic Pok/ : /Evolution|Stage [12]/;
    return stage.test(sentence) || /\b(a|up to \d) Pokémon\b/.test(sentence);
  }
  const kinds = (target.subtypes ?? []).filter((s) =>
    ['Item', 'Supporter', 'Stadium', 'Tool'].includes(s),
  );
  return /Trainer/.test(sentence) || kinds.some((kind) => new RegExp(`\\b${kind}`).test(sentence));
}

/** How many different cards in this deck the Trainer's search could take (Buddy-Buddy Poffin: fewer than Poké Pad). */
export const searchBreadth = (finderId: string, deck: string[]): number =>
  new Set(deck.filter((card) => canFetch(finderId, card)).map((card) => CARD_DB[card].name)).size;

/** A search that leaves what it finds on top of the deck (Ciphermaniac's Codebreaking): nothing of it helps this turn. */
export const stacksDeck = (cardId: string): boolean =>
  /put those cards on top of it/i.test(CARD_DB[cardId].text ?? '');
