import { CARD_DB } from '../cards/data';
import { canFetch } from './canFetch';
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
const LANA = "Lana's Aid";
const SUPPORTERS = [ADVENTURE, LANA];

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
  const searches =
    named(hand, 'Poké Pad') + (has('Ultra Ball') && hand.length >= 4 ? 1 : 0);
  // The Items first, then the turn's one Supporter: an Adventure from the deck, or Lana's Aid from the discard pile.
  const found = (left: string[], pads: number, stretchers: number, supporter: typeof SUPPORTERS): boolean => {
    if (left.length === 0) return true;
    const [card, ...rest] = left;
    if (has(card)) return found(rest, pads, stretchers, supporter);
    const inDeck = named(deck, card) > 0;
    const inDiscard = named(discard, card) > 0;
    return (
      (card === TYPHLOSION && inDeck && pads > 0 && found(rest, pads - 1, stretchers, supporter)) ||
      (inDiscard && stretchers > 0 && found(rest, pads, stretchers - 1, supporter)) ||
      (inDeck && adventure && supporter.includes(ADVENTURE) && found(rest, pads, stretchers, [ADVENTURE])) ||
      (inDiscard && has(LANA) && supporter.includes(LANA) && found(rest, pads, stretchers, [LANA]))
    );
  };
  return found(need, searches, named(hand, 'Night Stretcher'), SUPPORTERS);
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

/** Some Benched Pokemon can use Buddy Blast on its next turn (`blastsNextTurn`). */
export const blastWaits = (state: GameState, me: PlayerId): boolean =>
  state.players[me].bench.some((_, index) => blastsNextTurn(state, me, index));

/** Whether the hand is to be read for the next Buddy Blast (only Ethan's Typhlosion). */
export const plansBlasts = mine;

/**
 * Secret Box is worth any three cards: no Typhlosion is in play or can be next turn, a Quilava waits for one, and a search or
 * a recovery the Box finds brings it. (Mega Lucario seed 200000, game 7, turns 10 and 12: the Box stayed in a hand of
 * Boss's Orders, Rare Candy and Gravity Mountain while a Quilava with its Fire passed twice.)
 */
export function boxFindsTyphlosion(state: GameState, me: PlayerId): boolean {
  const { hand, deck, discard, active, bench } = state.players[me];
  const inPlay = [active, ...bench].map((p) => p?.card.name);
  if (inPlay.includes(TYPHLOSION) || !inPlay.includes(QUILAVA)) return false;
  if (named(hand, TYPHLOSION) > 0 || blastWaits(state, me)) return false;
  return (
    (named(deck, TYPHLOSION) > 0 && named(deck, 'Poké Pad') > 0) ||
    (named(discard, TYPHLOSION) > 0 && named(deck, 'Night Stretcher') > 0)
  );
}

/**
 * Night Stretcher takes the Fire Energy, not a Cyndaquil: the turn's Energy is still to attach with none in hand, and a search
 * in hand brings the Cyndaquil it goes on. (Mega Lucario seed 1000, game 14, turn 11: it took a Cyndaquil, Ultra Ball then
 * another, and no Energy was attached: 12.5 ± 3.5 points in playouts of that turn.)
 */
export function stretchesFire(state: GameState, me: PlayerId): boolean {
  const { hand, deck, discard, bench } = state.players[me];
  if (state.turnFlags.energyAttached || named(hand, FIRE) > 0 || named(discard, FIRE) === 0 || bench.length >= 5) return false;
  if (named(hand, CYNDAQUIL) > 0) return true;
  const cyndaquil = deck.find((id) => CARD_DB[id].name === CYNDAQUIL);
  return (
    !!cyndaquil &&
    hand.some(
      (id) =>
        ['Ultra Ball', 'Poké Pad', 'Buddy-Buddy Poffin'].includes(CARD_DB[id].name) &&
        canFetch(id, cyndaquil) &&
        (CARD_DB[id].name !== 'Ultra Ball' || hand.length >= 3),
    )
  );
}
