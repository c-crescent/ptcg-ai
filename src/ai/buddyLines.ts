import { CARD_DB } from '../cards/data';
import type { GameState, PlayerId } from '../engine/types';
import { exp } from './exp';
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
 * How surely this Benched Pokemon can use Buddy Blast on its next turn: 'sure' with what is on it, in hand, or found by the
 * searches in hand or a Quilava's Adventure; 'maybe' when only the Fire Energy is left to draw; null otherwise.
 */
export function blastNextTurn(state: GameState, me: PlayerId, index: number): 'sure' | 'maybe' | null {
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
  else return null;
  if (pokemon.energyCards.length === 0) need.push(FIRE);
  // (A Quilava in play next turn finds the Adventure: a Benched one, or one in hand for a Benched Cyndaquil.)
  const quilava =
    name === QUILAVA || others.includes(QUILAVA) || (others.includes(CYNDAQUIL) && has(QUILAVA));
  const adventure = has(ADVENTURE) || (quilava && named(deck, ADVENTURE) > 0);
  let stretcher = named(hand, 'Night Stretcher');
  const left = need.filter((card) => {
    if (has(card)) return false;
    if (adventure && named(deck, card) > 0) return false;
    if (card === TYPHLOSION && named(deck, card) > 0) {
      if (has('Poké Pad') || (has('Ultra Ball') && hand.length >= 4)) return false;
    }
    if (stretcher > 0 && named(discard, card) > 0) {
      stretcher -= 1;
      return false;
    }
    return true;
  });
  if (left.length === 0) return 'sure';
  return left.length === 1 && left[0] === FIRE && named(deck, FIRE) > 0 ? 'maybe' : null;
}

const mine = (plan: DeckStrategy | null) => plan?.deck === "Ethan's Typhlosion";

/** Where a Benched Pokemon that can blast next turn comes in who is promoted between turns, or null. */
export function blastPromotion(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  index: number,
): number | null {
  if (!mine(plan) || state.turn === me) return null;
  const blast = blastNextTurn(state, me, index);
  if (!blast) return null;
  const { bench } = state.players[me];
  const ready = bench[index].energyCards.length > 0 ? 1e6 : 0;
  // Promotes the line that can use Buddy Blast next turn with what is in hand or searchable, not a wall
  if (blast === 'sure' && exp('tyPromoteSure')) return 3e9 + ready;
  // Promotes a bare Typhlosion that only waits for a Fire Energy over a wall that has to pay its retreat
  if (blast === 'maybe' && !bench.some((p) => p.card.name === "Ethan's Pichu") && exp('tyPromoteMaybe'))
    return 1.5e9;
  return null;
}

/** An Ethan's Adventure can still be played this turn: it brings a line its cards, and 60 damage. */
export function adventureOpen(state: GameState, me: PlayerId): boolean {
  if (state.turnFlags.supporterPlayed) return false;
  const { hand, deck, active, bench } = state.players[me];
  if (named(hand, ADVENTURE) > 0) return true;
  return named(deck, ADVENTURE) > 0 && [active, ...bench].some((p) => p?.card.name === QUILAVA);
}

/** Kieran's switch in a Knock Out line, unless an Adventure would bring the Fire Energy that pays the retreat. */
export const kieranSwitches = (state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean =>
  mine(plan) &&
  !(
    adventureOpen(state, me) &&
    !state.turnFlags.energyAttached &&
    named(state.players[me].hand, FIRE) === 0 &&
    named(state.players[me].deck, FIRE) > 0
  ) &&
  // Kieran's switch brings a ready Typhlosion past an Active that can't pay its retreat, for a Knock Out
  exp('tyKieranSwitch');

/** Night Stretcher and Lana's Aid take back what a Knock Out line lacks. */
export const recoversForLine = (plan: DeckStrategy | null): boolean =>
  mine(plan) &&
  // Night Stretcher and Lana's Aid take back the Typhlosion or Fire Energy that makes a Knock Out this turn
  exp('tyRecoverLine');

/** A Boss's Orders onto their one attacker line for the Prizes the Active gives waits while an Adventure can be played. */
export const keepsAdventure = (state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean =>
  mine(plan) &&
  adventureOpen(state, me) &&
  // No Boss's Orders for the same Prizes as the Active gives while an Ethan's Adventure can still be played
  exp('tyNoEvenGust');
