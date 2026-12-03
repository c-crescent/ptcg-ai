import { CARD_DB } from '../cards/data';
import { other } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import type { GameState, PlayerId } from '../engine/types';
import { GENERAL_STRATEGY } from './strategy/general';
import type { DeckStrategy } from './strategy/types';

/**
 * Decks whose attack grows with the hand (Alakazam's Powerful Hand: 2 damage counters per card in hand). The
 * number of cards a Knock Out of the opponent's Active needs is the "KO count". Once the hand attacker is in play
 * the hand is hoarded: a card that leaves the hand without bringing others back is played only while the hand
 * stays at or above that count. Setting up has no floor (Psychic Draw refills the hand).
 */

/** Cards in hand that Knock Out the opponent's Active by the hand attack, or null with no hand attack or target. */
export function knockOutCount(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): number | null {
  const hand = plan?.handAttack;
  const target = state.players[other(me)].active;
  if (!hand || !target) return null;
  // Damage counters are placed: Weakness, Resistance and damage reduction don't change them.
  const left = remainingHp(target, state);
  return Math.max(0, Math.ceil(left / hand.perCard));
}

/** The hand is short of the KO count. */
export function handShort(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  const needed = knockOutCount(state, me, plan);
  return needed !== null && state.players[me].hand.length < needed;
}

/** A hand attacker is in play, so the hand is being kept for it. */
function hoarding(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const name = plan.handAttack?.pokemon;
  const { active, bench } = state.players[me];
  return [active, ...bench].some((pokemon) => pokemon?.card.name === name);
}

/** Cards that bring at least as many back as they cost: draws, searches to the hand, Psychic Draw evolutions. */
function refills(cardId: string): boolean {
  const card = CARD_DB[cardId];
  if (card.supertype === 'Energy') return /draw \d cards/i.test(card.text ?? '');
  if (card.supertype === 'Pokemon') {
    return (card.abilities ?? []).some((ability) =>
      /when you play this Pok.mon from your hand to evolve.*draw/i.test(ability.effect),
    );
  }
  const purposes = GENERAL_STRATEGY.purposes[card.name] ?? [];
  // (Not 'search' alone: Buddy-Buddy Poffin puts its finds on the Bench, not in the hand.)
  return purposes.includes('draw') || /put (it|them) into your hand/i.test(card.text ?? '');
}

/**
 * Whether this card may leave the hand now. `needed` plays (the Energy that lets the Active attack at all)
 * always may.
 */
export function maySpend(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
  needed = false,
): boolean {
  if (!plan?.handAttack || needed || refills(cardId) || !hoarding(state, me, plan)) return true;
  const count = knockOutCount(state, me, plan);
  return (
    count === null ||
    state.players[me].hand.length - 1 >= handFloor(state.players[me].hand.length, count)
  );
}

/**
 * The hand to hold, given the cards held and the KO count: the KO count while the hand reaches it, else the
 * count for a Knock Out in two attacks (half), and no more: a bigger hand only feeds Judge-like hand
 * disruption. Below both, nothing is held: building the board is worth more than the 20 damage a card adds.
 */
export function handFloor(held: number, count: number): number {
  if (held >= count) return count;
  const twoHits = Math.ceil(count / 2);
  return held >= twoHits ? twoHits : 0;
}
