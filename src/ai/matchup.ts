import { canAttachEnergy, canPayCost, other, type Action } from '../engine/actions';
import { abilityWorking, attackCostOf, energyOn, isTera } from '../engine/passives';
import { CARD_DB } from '../cards/data';
import { remainingHp } from '../engine/damage';
import { hasRuleBox, hasTag, stadiumName } from '../engine/helpers';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { threatCards } from './knowledge';
import { growsInto, shortfall } from './plan';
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

/** How much a sniping attack does ("100 damage to 1 of your opponent's Pokémon"). */
const SNIPED = /(\d+) damage to (?:1|2|3|each) of your opponent's (?:Benched )?Pok.mon/i;

/** Fezandipiti ex snipes too, but counts only once it is in play with Energy (it is in almost every list). */
const ONLY_CHARGED = new Set(['Fezandipiti ex']);

export const snipes = (card: CardDef) =>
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

const charged = (munkidori: PokemonInPlay) =>
  munkidori.energyCards.some((id) => CARD_DB[id].name === 'Darkness Energy');

/**
 * The counters these place in one turn: one Phantom Dive however many Dragapult ex are in play, and each Adrena-Brain. (Two
 * dives were counted, so a Munkidori "fell anyway", and a Snorunt was benched for the last Prize: Starmie Froslass vs
 * Dragapult seed 250000, turn 11, -40.0 ± 6.3 points in 60 playouts.) Not of a Munkidori with no Darkness on it and no damage on
 * their side to move: a Hariyama gave up its gust to save a Makuhita from it (Mega Lucario vs Dragapult, check game 18, turn 4,
 * -6 ± 3 in 428 playouts).
 */
function placedNext(theirs: (PokemonInPlay | null)[], shielded: boolean): number {
  const hurt = theirs.some((p) => !!p && p.damageCounters > 0);
  const names = theirs.flatMap((p) => (p && (hurt || p.card.name !== 'Munkidori' || charged(p)) ? [p.card.name] : []));
  const dive = shielded ? 0 : Math.max(0, ...names.map((name) => (name in DIVE ? BENCH_COUNTERS[name] : 0)));
  return names.reduce((sum, name) => sum + (name in DIVE ? 0 : (BENCH_COUNTERS[name] ?? 0)), dive);
}

/** The damage the opponent's damage counters could put on the bot's Bench next turn (Phantom Dive's 60, say). */
export function benchCounterDamage(state: GameState, me: PlayerId): number {
  const side = state.players[other(me)];
  const own = state.players[me];
  // Rabsca's Spherical Shield stops what attacks do to the Bench (Phantom Dive), not an Ability (Adrena-Brain).
  const shielded = [own.active, ...own.bench].some(
    (p) => !!p && abilityWorking(state, p, 'Spherical Shield'),
  );
  return placedNext([side.active, ...side.bench], shielded) * 10;
}

/** The opponent has a Pokemon that places damage counters on the Bench (`BENCH_COUNTERS`), in play or still to come. */
export function benchCountersComing(state: GameState, me: PlayerId): boolean {
  return threatCards(state, me).some((card) => card.name in BENCH_COUNTERS);
}

/** The damage counters the opponent can place on the bot's Bench next turn would Knock Out a Benched Pokemon. */
export function benchCountersThreaten(state: GameState, me: PlayerId): boolean {
  const reach = benchCounterDamage(state, me);
  if (reach === 0) return false;
  return state.players[me].bench.some((pokemon) => remainingHp(pokemon, state) <= reach);
}

/** The most damage their Pokemon in play can put on one Benched Pokemon next turn: counters, or a sniping attack. */
function benchReach(state: GameState, me: PlayerId): number {
  const side = state.players[other(me)];
  const inPlay = [side.active, ...side.bench].flatMap((p) => (p ? [p] : []));
  const counters = placedNext(inPlay, false);
  const snipe = inPlay
    .filter((p) => !ONLY_CHARGED.has(p.card.name) || p.energyCards.length > 0)
    .flatMap((p) => p.card.attacks ?? [])
    .map((attack) => Number(attack.text?.match(SNIPED)?.[1] ?? 0));
  return Math.max(counters * 10, ...snipe);
}

/** The most attack damage one of their Pokemon in play can do to a Benched one next turn, with one more Energy. */
function snipeNext(state: GameState, me: PlayerId): number {
  const side = state.players[other(me)];
  return Math.max(
    0,
    ...[side.active, ...side.bench].flatMap((p) =>
      p && !(ONLY_CHARGED.has(p.card.name) && p.energyCards.length === 0)
        ? (p.card.attacks ?? [])
            .filter(
              (attack) =>
                SNIPE.test(attack.text ?? '') &&
                shortfall(energyOn(state, p), attackCostOf(state, p, attack)) <= 1,
            )
            .map((attack) => Number(attack.text?.match(SNIPED)?.[1] ?? 0))
        : [],
    ),
  );
}

const curtained = (state: GameState, me: PlayerId): boolean =>
  [state.players[me].active, ...state.players[me].bench].some(
    (p) => !!p && abilityWorking(state, p, 'Flower Curtain'),
  );

/** Whether their next attack Knocks Out this Benched Pokemon by its damage to the Bench. */
export function snipedNext(state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean {
  if (curtained(state, me) && !hasRuleBox(pokemon.card)) return false;
  return remainingHp(pokemon, state) <= snipeNext(state, me);
}

/**
 * Whether a Benched Pokemon that Flower Curtain covers falls next turn to an attack on the Bench, with Adrena-Brain's
 * counters if they have it ready, and wouldn't fall without the attack.
 */
export function snipeFalls(state: GameState, me: PlayerId): boolean {
  const snipe = snipeNext(state, me);
  if (snipe === 0 || curtained(state, me)) return false;
  const side = state.players[other(me)];
  const moved = [side.active, ...side.bench].some(
    (p) => p?.card.name === 'Munkidori' && energyOn(state, p).some((type) => type.includes('Darkness')),
  )
    ? 30
    : 0;
  return state.players[me].bench.some((pokemon) => {
    const left = remainingHp(pokemon, state);
    return !hasRuleBox(pokemon.card) && left > moved && left <= snipe + moved;
  });
}

/** The Active ex would be Knocked Out on the Bench, and wouldn't after AZ's Tranquility's 80. */
export function benchHealSaves(state: GameState, me: PlayerId): boolean {
  const active = state.players[me].active;
  if (!active || !hasTag(active.card, 'ex') || active.damageCounters === 0) return false;
  const reach = benchReach(state, me);
  const left = remainingHp(active, state);
  return left <= reach && left + Math.min(80, active.damageCounters * 10) > reach;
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

/** The most damage among the attacks `pokemon` can pay for with `energyCards` (the Mine's [C] counted), or -1. */
function strongest(state: GameState, pokemon: PokemonInPlay, energyCards: string[]): number {
  const energy = energyOn(state, { ...pokemon, energyCards });
  return Math.max(
    -1,
    ...(pokemon.card.attacks ?? []).map((attack) =>
      canPayCost(energy, attackCostOf(state, pokemon, attack)) ? attack.damage : -1,
    ),
  );
}

/**
 * Elgyem's Slight Shift with Nighttime Mine in play: the index of an Energy on the opponent's Tera Active whose
 * move takes away its strongest attack it can pay for (Phantom Dive down to Jet Headbutt, or Jet Headbutt to
 * nothing), or null. Not through Mist Energy, and only with another Pokemon of theirs to move it to.
 */
export function disarmIndex(state: GameState, me: PlayerId): number | null {
  if (stadiumName(state) !== 'Nighttime Mine') return null;
  const side = state.players[other(me)];
  const target = side.active;
  if (!target || !isTera(target.card) || side.bench.length === 0) return null;
  if (target.energyCards.some((id) => CARD_DB[id].name === 'Mist Energy')) return null;
  const now = strongest(state, target, target.energyCards);
  if (now < 0) return null;
  const index = target.energyCards.findIndex(
    (_, at) =>
      strongest(
        state,
        target,
        target.energyCards.filter((__, i) => i !== at),
      ) < now,
  );
  return index < 0 ? null : index;
}

/** The `disarms` condition: the bot's Active is an Elgyem that can Slight Shift the opponent's attacker dry. */
export function disarms(state: GameState, me: PlayerId): boolean {
  const active = state.players[me].active;
  return (
    active?.card.name === 'Elgyem' &&
    disarmIndex(state, me) !== null &&
    (active.card.attacks ?? []).some(
      (attack) =>
        attack.name === 'Slight Shift' &&
        canPayCost(energyOn(state, active), attackCostOf(state, active, attack)),
    )
  );
}

/** A Benched Elgyem that could Slight Shift the opponent's Tera Active dry once Active, or null. */
export function disarmer(state: GameState, me: PlayerId): number | null {
  if (disarmIndex(state, me) === null) return null;
  const index = state.players[me].bench.findIndex(
    (pokemon) =>
      pokemon.card.name === 'Elgyem' &&
      (pokemon.card.attacks ?? []).some(
        (attack) =>
          attack.name === 'Slight Shift' &&
          canPayCost(energyOn(state, pokemon), attackCostOf(state, pokemon, attack)),
      ),
  );
  return index < 0 ? null : index;
}
