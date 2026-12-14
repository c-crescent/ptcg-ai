import { CARD_DB } from '../cards/data';
import { other } from '../engine/actions';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from '../engine/types';

/**
 * What the bot knows about the opponent's cards. Deck lists are open (as between two competitive players), so
 * the bot knows every card the opponent can have: those it has seen (in play and in the discard pile) are
 * subtracted, and what is left is in their hand, deck or Prizes. Without a list (closed lists) it knows only
 * what it has seen.
 */

/** The cards in this Pokemon's pile: itself, what it evolved from, its Energy and Tools. */
const cardsOf = (pokemon: PokemonInPlay): string[] => [
  pokemon.card.id,
  ...pokemon.evolvedFrom,
  ...pokemon.energyCards,
  ...pokemon.tools,
];

/** The opponent's cards that are face up: in play, in their discard pile, and their Stadium. */
function seenCards(state: GameState, me: PlayerId): string[] {
  const them = other(me);
  const side = state.players[them];
  return [
    ...[side.active, ...side.bench].flatMap((p) => (p ? cardsOf(p) : [])),
    ...side.discard,
    ...(state.stadium && state.stadiumOwner === them ? [state.stadium] : []),
  ];
}

/** Whether the opponent's list is known. */
export const listKnown = (state: GameState, me: PlayerId): boolean =>
  !!state.deckLists?.[other(me)];

/**
 * The opponent's cards that are not face up: their hand, deck and Prizes together, from the list less what was
 * seen. Null when the list is closed.
 */
export function unseenCards(state: GameState, me: PlayerId): readonly CardDef[] | null {
  const list = state.deckLists?.[other(me)];
  if (!list) return null;
  const seenIds = seenCards(state, me);
  // (The same few seen sets come up in every position a search tries: one list for each, per game. Unsorted: the same
  // cards in another order only make another entry, with the same list.)
  const key = seenIds.join(',');
  let lists = unseenBySeen.get(list);
  if (!lists) unseenBySeen.set(list, (lists = new Map()));
  const found = lists.get(key);
  if (found) return found;
  const seen = new Map<string, number>();
  for (const id of seenIds) seen.set(id, (seen.get(id) ?? 0) + 1);
  const left: CardDef[] = [];
  for (const id of list) {
    const times = seen.get(id);
    if (times) seen.set(id, times - 1);
    else if (CARD_DB[id]) left.push(CARD_DB[id]);
  }
  lists.set(key, left);
  return left;
}

const unseenBySeen = new WeakMap<readonly string[], Map<string, readonly CardDef[]>>();

/**
 * Cards of the opponent that could still matter: those in play and those not yet seen. With a closed list,
 * what has been seen (play and discard pile): all the bot has to go on.
 */
export function threatCards(state: GameState, me: PlayerId): readonly CardDef[] {
  const side = state.players[other(me)];
  const inPlay = [side.active, ...side.bench].flatMap((p) => (p ? [p.card] : []));
  const unseen = unseenCards(state, me);
  if (unseen) return [...inPlay, ...unseen];
  return [...inPlay, ...side.discard.map((id) => CARD_DB[id]).filter(Boolean)];
}

/** Text that stops the other side from playing Items next turn (an attack) or while it is Active (an Ability). */
const ITEM_LOCK = /can't play any Item cards/;

/** Whether a card the opponent can still have locks the bot out of its Items. */
export function itemLockLooms(state: GameState, me: PlayerId): boolean {
  return threatCards(state, me).some(
    (card) =>
      card.attacks?.some((attack) => ITEM_LOCK.test(attack.text ?? '')) ||
      card.abilities?.some((ability) => ITEM_LOCK.test(ability.effect)),
  );
}
