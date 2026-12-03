import { canAttachEnergy, other, type Action } from '../engine/actions';
import { CARD_DB } from '../cards/data';
import { remainingHp } from '../engine/damage';
import { hasTag } from '../engine/helpers';
import type { CardDef, GameState, PlayerId } from '../engine/types';
import { threatCards } from './knowledge';
import { growsInto } from './plan';
import type { DeckStrategy } from './strategy/types';

/**
 * Matchup checks: what the opponent's cards (in play, or in their open list and not yet seen) can do to the bot's
 * Bench. Asked by the `benchSnipers` and `benchCountersThreaten` conditions.
 */

/**
 * Attack damage to a Benched Pokemon that has no Rule Box (what Shaymin's Flower Curtain stops). An attack only
 * for "Benched Pokemon ex" (Zeraora's) is not one.
 */
const SNIPE = /damage to (?:1|2|3|each) of your opponent's (?:Benched )?Pok.mon(?! ex)/i;

/** Fezandipiti ex snipes too, but counts only once it is in play with Energy (it is in almost every list). */
const ONLY_CHARGED = new Set(['Fezandipiti ex']);

const snipes = (card: CardDef) =>
  (card.attacks ?? []).some((attack) => SNIPE.test(attack.text ?? ''));

/** The opponent has a Pokemon whose attack damages Benched Pokemon without a Rule Box. */
export function benchSnipers(state: GameState, me: PlayerId): boolean {
  const side = state.players[other(me)];
  const charged = [side.active, ...side.bench].some(
    (pokemon) => !!pokemon && ONLY_CHARGED.has(pokemon.card.name) && pokemon.energyCards.length > 0,
  );
  return (
    charged || threatCards(state, me).some((card) => !ONLY_CHARGED.has(card.name) && snipes(card))
  );
}

/**
 * Damage counters the opponent's Pokemon in play can put on the bot's Bench next turn (Battle Cage stops them):
 * Phantom Dive's 6 (Drakloak evolves into it), Adrena-Brain's 3 (Munkidori, once it has Darkness Energy or can get it).
 */
const BENCH_COUNTERS: Record<string, number> = { 'Dragapult ex': 6, Drakloak: 6, Munkidori: 3 };

/** The damage counters the opponent can place on the bot's Bench next turn would Knock Out a Benched Pokemon. */
export function benchCountersThreaten(state: GameState, me: PlayerId): boolean {
  const side = state.players[other(me)];
  const counters = [side.active, ...side.bench].reduce(
    (sum, pokemon) => sum + (pokemon ? (BENCH_COUNTERS[pokemon.card.name] ?? 0) : 0),
    0,
  );
  if (counters === 0) return false;
  return state.players[me].bench.some((pokemon) => remainingHp(pokemon, state) <= counters * 10);
}

/** Phantom Dive's damage counters (Drakloak evolves into it). Not Adrena-Brain: an Ability, which Mist doesn't stop. */
const DIVE: Record<string, number> = { 'Dragapult ex': 6, Drakloak: 6 };

/**
 * Mist Energy as the turn's attachment onto a Benched Pokemon that Phantom Dive could Knock Out next turn (its
 * damage counters are an effect of an attack, which Mist prevents): the attackers' lines first, then the most HP left.
 */
export function mistGuard(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): Action | null {
  const side = state.players[me];
  if (!plan || state.turnFlags.energyAttached) return null;
  const mist = side.hand.find((id) => CARD_DB[id].name === 'Mist Energy');
  if (!mist) return null;
  const theirs = state.players[other(me)];
  const counters = Math.max(
    0,
    ...[theirs.active, ...theirs.bench].map((p) => (p ? (DIVE[p.card.name] ?? 0) : 0)),
  );
  if (counters === 0) return null;
  const [best] = side.bench
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(
      ({ pokemon, index }) =>
        remainingHp(pokemon, state) <= counters * 10 &&
        !pokemon.energyCards.some((id) => CARD_DB[id].name === 'Mist Energy') &&
        canAttachEnergy(state, me, mist, index),
    )
    .sort(
      (a, b) =>
        (growsInto(plan, a.pokemon.card.name)?.rank ?? 2) -
          (growsInto(plan, b.pokemon.card.name)?.rank ?? 2) ||
        remainingHp(b.pokemon, state) - remainingHp(a.pokemon, state),
    );
  return best ? { type: 'AttachEnergy', player: me, cardId: mist, target: best.index } : null;
}

/**
 * The opponent has used their ACE SPEC (one per deck): one is in their discard pile, or attached in play (a Tool or
 * a Special Energy). Genesect's ACE Nullifier has nothing left to stop.
 */
export function opponentAceSpecUsed(state: GameState, me: PlayerId): boolean {
  const side = state.players[other(me)];
  const attached = [side.active, ...side.bench].flatMap((p) =>
    p ? [...p.tools, ...p.energyCards] : [],
  );
  return [...side.discard, ...attached].some(
    (id) => !!CARD_DB[id] && hasTag(CARD_DB[id], 'ACE SPEC'),
  );
}
