import { CARD_DB } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { cloneState } from '../engine/clone';
import { remainingHp } from '../engine/damage';
import { abilitiesActive, retreatCostOf } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { attackOutcome, compareOutcomes, type Outcome } from './outcome';
import { prizeValue } from './prizeMap';
import { usableAttacks } from './situation';
import { threatTo } from './threat';
import type { DeckStrategy } from './strategy/types';

/**
 * Attackers that hit harder the turn they move from the Bench to the Active Spot (Mega Lopunny ex's Gale Thrust),
 * for a plan that names them (`movedUpAttackers`). With no Switch cards, the move is a retreat, or an Ability that
 * takes the Active away for free (Run Away Draw, Teleporter) so the promotion happens during our own turn:
 *  - `pivotStep`: this turn, pivot when a Benched Pokemon then hits better than the Active does;
 *  - `pivotPromotion`: in our own turn, promote whoever hits best; between turns, put a pivot in front of a
 *    waiting attacker instead of the attacker itself (promoted then, it would miss the bonus).
 */

/** Abilities that take the Active away for free, so a Benched Pokemon is promoted during our own turn. */
const ESCAPES = ['Run Away Draw', 'Teleporter'];
/** Run Away Draw draws 3: not from a smaller deck than this unless the pivot takes a Prize. */
const DRAW_FLOOR = 9;

const NONE: Outcome = { prizes: 0, damage: 0 };

interface Hit {
  outcome: Outcome;
  movedUp: boolean;
}

/** Prizes, then (between Knock Outs) the moved-up attacker, keeping the other on the Bench; then damage. */
const compareHits = (a: Hit, b: Hit): number =>
  a.outcome.prizes - b.outcome.prizes ||
  (a.outcome.prizes > 0 ? Number(a.movedUp) - Number(b.movedUp) : 0) ||
  compareOutcomes(a.outcome, b.outcome);

/** The Active's best attack this turn, with the turn's Energy from the hand if it isn't attached yet. */
function bestHit(state: GameState, me: PlayerId, plan: DeckStrategy): Hit {
  const views = [state];
  if (!state.turnFlags.energyAttached) {
    const energy = new Set(
      state.players[me].hand.filter((id) => CARD_DB[id].supertype === 'Energy'),
    );
    for (const cardId of energy) {
      if (canAttachEnergy(state, me, cardId, 'active')) {
        views.push(
          applyAction(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' }),
        );
      }
    }
  }
  const outcome = views
    .flatMap((view) => usableAttacks(view, me).map((entry) => attackOutcome(view, me, entry)))
    .reduce((found, next) => (compareOutcomes(next, found) > 0 ? next : found), NONE);
  const name = state.players[me].active?.card.name ?? '';
  return { outcome, movedUp: !!plan.movedUpAttackers?.includes(name) };
}

/** Moved up it takes no Prize, and their Knock Out of it is the last Prizes they need. */
const losesTheGame = (state: GameState, me: PlayerId, pokemon: PokemonInPlay, hit: Hit): boolean =>
  hit.outcome.prizes === 0 &&
  prizeValue(state, pokemon) >= state.players[other(me)].prizes.length &&
  threatTo(state, me, pokemon) >= remainingHp(pokemon, state);

/** The board with this Benched Pokemon moved up this turn (the old Active out of the way, its cost aside). */
function movedUp(state: GameState, me: PlayerId, benchIndex: number): GameState {
  const view = cloneState(state);
  const side = view.players[me];
  const [up] = side.bench.splice(benchIndex, 1);
  up.movedActiveTurn = view.turnNumber;
  // (The promotion after Run Away Draw is no main phase, in which alone attacks count as usable: a Fan Rotom with no
  // Energy came up over the ready Lopunny. Mega Lopunny game 6 of the checks on every deck.)
  view.phase = 'main';
  side.active = up;
  return view;
}

/** The Bench slot whose Pokemon hits best once moved up now, or null when none attacks. */
function bestMovedUp(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
): { index: number; hit: Hit } | null {
  let best: { index: number; hit: Hit } | null = null;
  state.players[me].bench.forEach((pokemon, index) => {
    const hit = bestHit(movedUp(state, me, index), me, plan);
    if (
      hit.outcome.damage > 0 &&
      !losesTheGame(state, me, pokemon, hit) &&
      (!best || compareHits(hit, best.hit) > 0)
    )
      best = { index, hit };
  });
  return best;
}

const escapeIndex = (pokemon: PokemonInPlay): number =>
  pokemon.card.abilities?.findIndex((ability) => ESCAPES.includes(ability.name)) ?? -1;

/**
 * The turn's Energy for a moved-up attacker that came up without the Energy to attack: `pivotStep` counted on it, and the
 * plan's attach rule put it on the Bench (Mega Lopunny game 13 of the checks on every deck: a bare Mega Lopunny ex in
 * front and no attack).
 */
export function pivotEnergy(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { active, hand } = state.players[me];
  if (!active || !plan.movedUpAttackers?.includes(active.card.name)) return null;
  if (active.movedActiveTurn !== state.turnNumber || state.turnFlags.energyAttached) return null;
  if (usableAttacks(state, me).length > 0) return null;
  let best: { action: Action; outcome: Outcome } | null = null;
  for (const cardId of new Set(hand)) {
    if (CARD_DB[cardId].supertype !== 'Energy' || !canAttachEnergy(state, me, cardId, 'active')) continue;
    const action: Action = { type: 'AttachEnergy', player: me, cardId, target: 'active' };
    const view = applyAction(state, action);
    for (const entry of usableAttacks(view, me)) {
      const outcome = attackOutcome(view, me, entry);
      if (outcome.damage > 0 && (!best || compareOutcomes(outcome, best.outcome) > 0))
        best = { action, outcome };
    }
  }
  return (best as { action: Action } | null)?.action ?? null;
}

/** This turn's pivot: free first (an escaping Ability, a 0-cost retreat), then a paid retreat. */
export function pivotStep(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const names = plan.movedUpAttackers;
  const side = state.players[me];
  const active = side.active;
  if (!names?.length || !active) return null;
  if (!side.bench.some((p) => names.includes(p.card.name))) return reEntry(state, me, plan);
  const target = bestMovedUp(state, me, plan);
  const now = bestHit(state, me, plan);
  if (!target || compareHits(target.hit, now) <= 0) return null;
  // A cheaper attacker that takes as many Prizes where it stands keeps the dearer one on the Bench.
  if (
    now.outcome.prizes > 0 &&
    now.outcome.prizes >= target.hit.outcome.prizes &&
    prizeValue(state, active) < prizeValue(state, side.bench[target.index])
  )
    return null;

  const escape = escapeIndex(active);
  if (
    escape >= 0 &&
    abilityUnavailableReason(state, me, 'active', escape) === null &&
    (active.card.abilities![escape].name !== 'Run Away Draw' ||
      side.deck.length >= DRAW_FLOOR ||
      target.hit.outcome.prizes > 0)
  ) {
    // (The promotion after it re-reads the board with the new cards: see `pivotPromotion`.)
    return { type: 'UseAbility', player: me, target: 'active', abilityIndex: escape };
  }
  if (retreatUnavailableReason(state, me, target.index) === null) {
    return { type: 'Retreat', player: me, benchIndex: target.index };
  }
  return null;
}

/**
 * The Active moved-up attacker comes back up itself: it retreats into a Benched Pokemon that escapes for free
 * (Run Away Draw, Teleporter), which `pivotStep` then uses, and the promotion brings the attacker back up. Only
 * when the attacker, with what the retreat leaves it and the turn's Energy, then hits better than it does now.
 */
function reEntry(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const side = state.players[me];
  const active = side.active!;
  if (
    !plan.movedUpAttackers!.includes(active.card.name) ||
    active.movedActiveTurn === state.turnNumber
  )
    return null;
  const now = bestHit(state, me, plan);
  let best: { action: Action; hit: Hit } | null = null;
  side.bench.forEach((pokemon, benchIndex) => {
    const escape = escapeIndex(pokemon);
    if (escape < 0 || retreatUnavailableReason(state, me, benchIndex) !== null) return;
    const action: Action = { type: 'Retreat', player: me, benchIndex };
    const view = applyAction(state, action);
    if (view === state || view.players[me].active?.instanceId !== pokemon.instanceId) return;
    if (abilityUnavailableReason(view, me, 'active', escape) !== null) return;
    const back = view.players[me].bench.findIndex((p) => p.instanceId === active.instanceId);
    const hit = bestHit(movedUp(view, me, back), me, plan);
    // Run Away Draw draws 3: not from a small deck unless the hit takes a Prize.
    const draws = pokemon.card.abilities![escape].name === 'Run Away Draw';
    if (draws && side.deck.length < DRAW_FLOOR && hit.outcome.prizes === 0) return;
    if (losesTheGame(state, me, active, hit)) return;
    if (compareHits(hit, now) > 0 && (!best || compareHits(hit, best.hit) > 0))
      best = { action, hit };
  });
  return (best as { action: Action } | null)?.action ?? null;
}

/**
 * The plan's promotion. In our own turn (after Run Away Draw or Teleporter), whoever hits best now. Between
 * turns, with a moved-up attacker waiting on the Bench, a pivot goes in front: an escaping Ability first, then
 * the cheapest retreat it can pay with next turn's Energy at most (a Lopunny with Air Balloon, while another
 * waits). Null when the plan has no moved-up attackers or nothing fits.
 */
export function pivotPromotion(state: GameState, me: PlayerId, plan: DeckStrategy): number | null {
  const names = plan.movedUpAttackers;
  if (!names?.length) return null;
  const bench = state.players[me].bench;
  const resume = state.promotionResume?.kind;
  const ownTurn = state.turn === me && (!resume || resume === 'continue');
  if (ownTurn) {
    const best = bestMovedUp(state, me, plan);
    if (best) return best.index;
    // Nothing worth bringing up: not the attacker whose Knock Out would lose the game either.
    const theirs = state.players[other(me)].prizes.length;
    const safe = bench.findIndex((p) => prizeValue(state, p) < theirs);
    return bench.some((p) => prizeValue(state, p) >= theirs) && safe >= 0 ? safe : null;
  }

  const waiting = bench.filter((p) => names.includes(p.card.name));
  if (waiting.length === 0) return null;
  let best: { index: number; score: number } | null = null;
  bench.forEach((pokemon, index) => {
    // A waiting attacker is a pivot only while another one waits behind it.
    if (names.includes(pokemon.card.name) && waiting.length < 2) return;
    const escapes = escapeIndex(pokemon) >= 0 && abilitiesActive(state, pokemon);
    const short = retreatCostOf(state, me, pokemon).cost - pokemon.energyCards.length;
    if (!escapes && short > 1) return;
    const score =
      (escapes ? 300 : short <= 0 ? 200 : 100) -
      (pokemon.card.prizeValue ?? 1) * 10 -
      (names.includes(pokemon.card.name) ? 5 : 0);
    if (!best || score > best.score) best = { index, score };
  });
  return (best as { index: number } | null)?.index ?? null;
}
