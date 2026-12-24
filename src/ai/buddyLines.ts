import { CARD_DB } from '../cards/data';
import type { GameState, PlayerId } from '../engine/types';
import type { DeckStrategy } from './strategy/types';

/**
 * Ethan's Typhlosion: what brings a Buddy Blast next turn or this one, for who is promoted and for the Knock Out search
 * (koPlan.ts). The parts wait in the deck for Ethan's Adventure, which takes any three of them.
 */

const TYPHLOSION = "Ethan's Typhlosion";
const QUILAVA = "Ethan's Quilava";
const CYNDAQUIL = "Ethan's Cyndaquil";
const ADVENTURE = "Ethan's Adventure";
const FIRE = 'Fire Energy';

const named = (ids: string[], name: string) => ids.filter((id) => CARD_DB[id].name === name).length;

/**
 * This Benched Pokemon can use Buddy Blast on its next turn with what is on it, in hand, or found by the searches in hand
 * or a Quilava's Adventure.
 */
export function blastsNextTurn(state: GameState, me: PlayerId, index: number): boolean {
  const { hand, deck, discard, bench } = state.players[me];
  const pokemon = bench[index];
  const { name } = pokemon.card;
  const has = (card: string) => named(hand, card) > 0;
  const others = bench.filter((_, i) => i !== index).map((p) => p.card.name);
  let need: string[];
  if (name === TYPHLOSION) need = [];
  else if (name === QUILAVA) need = [TYPHLOSION];
  else if (name === CYNDAQUIL && has('Rare Candy') && (others.includes(QUILAVA) || others.includes(TYPHLOSION)))
    need = [TYPHLOSION];
  else return false;
  if (pokemon.energyCards.length === 0) need.push(FIRE);
  // (A Quilava in play next turn finds the Adventure: a Benched one, or one in hand for a Benched Cyndaquil.)
  const quilava =
    name === QUILAVA || others.includes(QUILAVA) || (others.includes(CYNDAQUIL) && has(QUILAVA));
  const adventure = has(ADVENTURE) || (quilava && named(deck, ADVENTURE) > 0);
  let stretcher = named(hand, 'Night Stretcher');
  return need.every((card) => {
    if (has(card)) return true;
    if (adventure && named(deck, card) > 0) return true;
    if (card === TYPHLOSION && named(deck, card) > 0) {
      if (has('Poké Pad') || (has('Ultra Ball') && hand.length >= 4)) return true;
    }
    if (stretcher > 0 && named(discard, card) > 0) {
      stretcher -= 1;
      return true;
    }
    return false;
  });
}

const mine = (plan: DeckStrategy | null) => plan?.deck === "Ethan's Typhlosion";

/**
 * Where a Benched Pokemon that can blast next turn comes in who is promoted between turns, or null. (The general score
 * reads this turn's Energy attachment, the opponent's, so it sent up a wall that then had to pay its retreat: Dhelmise
 * game 25, turn 7; Dragapult games 19, 21 and 39, turn 7. A bare Typhlosion that still has to draw its Fire Energy isn't
 * sent up: 40 games an opponent, 1.0 ± 1.0 points worse.)
 */
export function blastPromotion(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  index: number,
): number | null {
  if (!mine(plan) || state.turn === me || !blastsNextTurn(state, me, index)) return null;
  return 3e9 + (state.players[me].bench[index].energyCards.length > 0 ? 1e6 : 0);
}

/** An Ethan's Adventure can still be played this turn: it brings a line its cards, and 60 damage. */
export function adventureOpen(state: GameState, me: PlayerId): boolean {
  if (state.turnFlags.supporterPlayed) return false;
  const { hand, deck, active, bench } = state.players[me];
  if (named(hand, ADVENTURE) > 0) return true;
  return named(deck, ADVENTURE) > 0 && [active, ...bench].some((p) => p?.card.name === QUILAVA);
}

/**
 * Kieran's switch brings a ready Typhlosion past an Active that can't pay its retreat, for a Knock Out, unless an
 * Adventure would bring the Fire Energy that pays it.
 */
export const kieranSwitches = (state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean =>
  mine(plan) &&
  !(
    adventureOpen(state, me) &&
    !state.turnFlags.energyAttached &&
    named(state.players[me].hand, FIRE) === 0 &&
    named(state.players[me].deck, FIRE) > 0
  );

/** Night Stretcher and Lana's Aid take back the Typhlosion or Fire Energy that makes a Knock Out this turn. */
export const recoversForLine = (plan: DeckStrategy | null): boolean => mine(plan);
