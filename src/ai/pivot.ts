import { CARD_DB } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canPlayTrainer,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { cloneState } from '../engine/clone';
import { remainingHp } from '../engine/damage';
import { abilitiesActive, retreatCostOf } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { holds } from './conditions';
import { attackOutcome, compareOutcomes, type Outcome } from './outcome';
import { attackerRank } from './plan';
import { prizeValue } from './prizeMap';
import { purposesOf, usableAttacks } from './situation';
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
  /** 1: a moved-up attacker the plan leads with; -1: one that only fills in (Lopunny against Fighting); 0: another. */
  lead: -1 | 0 | 1;
}

/**
 * Prizes, then (between Knock Outs) the moved-up attacker, keeping the other on the Bench; then damage. One that only
 * fills in for the plan's main attacker comes last between Knock Outs, and without one has to hit twice as hard: Mega
 * Froslass ex paid its only Water Energy to bring up Mega Lopunny ex, weak to Fighting, for the same Prize (Mega Lucario
 * seed 190000, turns 5 and 9: the reply took the last Prizes).
 */
const compareHits = (a: Hit, b: Hit): number => {
  const prizes = a.outcome.prizes - b.outcome.prizes;
  if (prizes) return prizes;
  if (a.outcome.prizes > 0 && a.lead !== b.lead) return a.lead - b.lead;
  const worth = (hit: Hit, against: Hit) =>
    hit.lead < 0 && against.lead >= 0 ? hit.outcome.damage / 2 : hit.outcome.damage;
  return worth(a, b) - worth(b, a);
};

/** The Active with each Energy that a Hilda in hand can still fetch and attach this turn. */
function hildaViews(state: GameState, me: PlayerId, plan: DeckStrategy): GameState[] {
  const { hand, deck } = state.players[me];
  const hilda = hand.find((id) => CARD_DB[id].name === 'Hilda');
  if (!hilda || !plan.findersForKnockOut?.includes('Hilda')) return [];
  if (state.turnFlags.energyAttached || !canPlayTrainer(state, me, hilda)) return [];
  return [...new Set(deck)]
    .filter((id) => CARD_DB[id].supertype === 'Energy' && !hand.includes(id))
    .flatMap((cardId) => {
      const held = {
        ...state,
        players: { ...state.players, [me]: { ...state.players[me], hand: [...hand, cardId] } },
      };
      const next = applyAction(held, { type: 'AttachEnergy', player: me, cardId, target: 'active' });
      return next === held ? [] : [next];
    });
}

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
  const hits = (from: GameState[]) =>
    from.flatMap((view) => usableAttacks(view, me).map((entry) => attackOutcome(view, me, entry)));
  // Hilda in hand brings the Energy of a Knock Out, for a plan that plays her for one: after Run Away Draw a Psyduck came up
  // with her in hand, and Mega Froslass ex took no 3 Prizes (Starmie Froslass seed 190007, turn 10).
  const outcome = [...hits(views), ...hits(hildaViews(state, me, plan)).filter((hit) => hit.prizes > 0)].reduce(
    (found, next) => (compareOutcomes(next, found) > 0 ? next : found),
    NONE,
  );
  const name = state.players[me].active?.card.name ?? '';
  const lead = !plan.movedUpAttackers?.includes(name) ? 0 : attackerRank(plan, name) === 0 ? 1 : -1;
  return { outcome, lead };
}

/** Moved up it takes no Prize, and their Knock Out of it is the last Prizes they need. */
const losesTheGame = (state: GameState, me: PlayerId, pokemon: PokemonInPlay, hit: Hit): boolean =>
  hit.outcome.prizes === 0 &&
  prizeValue(state, pokemon) >= state.players[other(me)].prizes.length &&
  threatTo(state, me, pokemon) >= remainingHp(pokemon, state);

/**
 * A moved-up attacker that takes no Prize, also with a gust in hand, where the plan sends it up for a Knock Out only
 * (`movedUpForKnockOut`). Not after a retreat this turn (it was in front already, and comes back for the bonus: `reEntry`), nor
 * with another one Active, which it only takes over from.
 */
function onlyChips(state: GameState, me: PlayerId, plan: DeckStrategy, pokemon: PokemonInPlay, hit: Hit): boolean {
  if (hit.outcome.prizes > 0 || state.turnFlags.retreated) return false;
  if (!plan.movedUpForKnockOut || !plan.movedUpAttackers?.includes(pokemon.card.name)) return false;
  const front = state.players[me].active;
  if (front && plan.movedUpAttackers.includes(front.card.name)) return false;
  if (!holds(state, me, plan, plan.movedUpForKnockOut)) return false;
  const gusts = state.players[me].hand.some(
    (id) => purposesOf(id).includes('gust') && canPlayTrainer({ ...state, phase: 'main', pendingPromotions: [] }, me, id),
  );
  return !(gusts && state.players[other(me)].bench.some((p) => remainingHp(p, state) <= hit.outcome.damage));
}

/** The board with this Benched Pokemon moved up this turn (the old Active out of the way, its cost aside). */
function movedUp(state: GameState, me: PlayerId, benchIndex: number): GameState {
  const view = cloneState(state);
  const side = view.players[me];
  const [up] = side.bench.splice(benchIndex, 1);
  up.movedActiveTurn = view.turnNumber;
  // (The promotion after Run Away Draw is no main phase, in which alone attacks count as usable: a Fan Rotom with no
  // Energy came up over the ready Lopunny. Mega Lopunny game 6 of the checks on every deck.)
  view.phase = 'main';
  // (Nor can the turn's Energy be attached during it: the one charged already came up, and paid its Energy to retreat for
  // the Mega Lopunny ex the hand's Energy was for. Dragapult seed 190006, turn 9.)
  view.pendingPromotions = [];
  view.promotionResume = null;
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
      !onlyChips(state, me, plan, pokemon, hit) &&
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

/**
 * What the pivot after Run Away Draw still needs from the hand, when a draw Supporter will shuffle that hand away first:
 * the Energy to put on the Benched attacker now, 'nothing' when it hits as hard without it, null when it can't be put there.
 */
export function pivotNeeds(state: GameState, me: PlayerId, plan: DeckStrategy): Action | 'nothing' | null {
  const target = bestMovedUp(state, me, plan);
  if (!target) return null;
  const spent = { ...state, turnFlags: { ...state.turnFlags, energyAttached: true } };
  const same = (view: GameState) =>
    compareHits(bestHit(movedUp(view, me, target.index), me, plan), target.hit) >= 0;
  if (same(spent)) return 'nothing';
  for (const cardId of new Set(state.players[me].hand)) {
    if (CARD_DB[cardId].supertype !== 'Energy' || !canAttachEnergy(state, me, cardId, target.index)) continue;
    const action: Action = { type: 'AttachEnergy', player: me, cardId, target: target.index };
    if (same(applyAction(state, action))) return action;
  }
  return null;
}

/** This turn's pivot: free first (an escaping Ability, a 0-cost retreat), then a paid retreat. */
export function pivotStep(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const names = plan.movedUpAttackers;
  const side = state.players[me];
  const active = side.active;
  if (!names?.length || !active) return null;
  const escape = escapeIndex(active);
  if (!side.bench.some((p) => names.includes(p.card.name))) {
    const back = reEntry(state, me, plan);
    // (An Active that leaves for free makes way for any attacker: a Dudunsparce passed in front of a charged Mega Froslass
    // ex that Knocked Out the Riolu. Mega Lucario seed 190003, turn 4.)
    if (back || escape < 0) return back;
  }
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
    // (Nor one that would go up only to chip: a Pokemon worth 1 Prize, the cheapest to retreat again.)
    const chips = (p: PokemonInPlay, index: number) =>
      onlyChips(state, me, plan, p, bestHit(movedUp(state, me, index), me, plan));
    if (bench.some(chips)) {
      const small = bench
        .map((p, index) => ({ index, prizes: prizeValue(state, p), cost: retreatCostOf(state, me, p).cost }))
        .filter(({ prizes }) => prizes === 1)
        .sort((a, b) => a.cost - b.cost);
      if (small.length > 0) return small[0].index;
    }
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
