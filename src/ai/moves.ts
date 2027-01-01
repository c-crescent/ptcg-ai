import { plansBlasts, stretchesFire } from './buddyLines';
import { abilityUnavailableReason } from '../engine/abilities';
import { isBasicEnergy } from '../engine/helpers';
import { headsetChoice } from './rocket';
import { cloneState } from '../engine/clone';
import { abilityKind } from './abilityKind';
import { CARD_DB } from '../cards/data';
import {
  canAttachEnergy,
  canPayCost,
  canAttachTool,
  canAttack,
  canEvolve,
  canPlayTrainer,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { isDeadCard } from './fodder';
import { grassForDances } from './dance';
import { candyFirst } from './handAttack';
import { savedByHealing, threatNextTurn, threatTo } from './threat';
import { bestLine, knockOutNow, tradeLineCost } from './koPlan';
import { tutors } from './tutorLine';
import { activeHits } from './strike';
import { isBasicEnergyOfType, isBasicPokemon } from '../engine/helpers';
import { remainingHp } from '../engine/damage';
import { attackBlock } from '../engine/lasting';
import { applyAction, knockOutPrizes, other } from '../engine/actions';
import {
  attackCostOf,
  benchLimitOf,
  countersPreventedReason,
  energyFrom,
  energyOn,
  isTera,
  retreatCostOf,
  shroudDamage,
} from '../engine/passives';
import { benchCounterDamage, benchSnipers, disarmIndex, snipedNext } from './matchup';
import { canFetch } from './canFetch';
import { threatCards } from './knowledge';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { holds, matches } from './conditions';
import {
  keyAttackThisTurn,
  keyEnergy,
  keyEvolutionAllowed,
  keyReady,
  keyRecovery,
  keySwapAllowed,
} from './keyAttack';
import { mayBench } from './needs';
import { attackOutcome } from './outcome';
import { blindSeekUp, keptForStack, switchUnstick } from './seek';
import { ATTACK_EFFECTS, estimateAttackDamage } from '../engine/effects';
import {
  movableCounters,
  attackerEnergy,
  attackerRank,
  boardRecovery,
  boardSlots,
  planFor,
  boardWant,
  energyGoal,
  growsInto,
  neededLine,
  hasEnergyToAttack,
  isDamaged,
  isLiability,
  shortfall,
  noMoreOf,
  preEvolutions,
} from './plan';
import { isExposed, prizeValue } from './prizeMap';
import {
  DISCARD_COST,
  gustTarget,
  purposesOf,
  stranded,
  trainerPriority,
  trainersToPlay,
  usableAttacks,
} from './situation';
import type { DeckStrategy } from './strategy/types';

/** The moves a deck's plan shapes: moving the Active, evolving, using Abilities, and picking cards. */

/** A damaged attacker the plan swaps out, while a healthy copy of it on the Bench can attack. */
export function shouldStepBack(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): boolean {
  return (
    !!plan.swapWhenDamaged?.includes(pokemon.card.name) &&
    isDamaged(state, pokemon) &&
    state.players[me].bench.some(
      (p) =>
        p !== pokemon &&
        p.card.name === pokemon.card.name &&
        !isDamaged(state, p) &&
        hasEnergyToAttack(state, p),
    )
  );
}

/** An attacker with what it needs to attack. */
const ready = (state: GameState, plan: DeckStrategy, pokemon: PokemonInPlay) =>
  attackerRank(plan, pokemon.card.name) !== null && hasEnergyToAttack(state, pokemon);

/**
 * A Benched attacker that is ready, or that the turn's attachment readies once it is Active: an Energy in hand completes
 * its attack, or a tutor it switches on as the Active can find one (Dipplin's Festival Lead lets Thwackey's Boom Boom
 * Groove search: Shaymin stayed Active with an Air Balloon in hand and an Energy-less Dipplin on the Bench, Mega Lucario
 * game 31 turn 6, and Goldeen with one in front of it, game 59 turn 10).
 */
export function readySoon(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): boolean {
  if (ready(state, plan, pokemon)) return true;
  if (state.turnFlags.energyAttached || attackerRank(plan, pokemon.card.name) === null) return false;
  const completes = (id: string) =>
    CARD_DB[id].supertype === 'Energy' &&
    hasEnergyToAttack(state, { ...pokemon, energyCards: [...pokemon.energyCards, id] });
  const side = state.players[me];
  if (side.hand.some(completes)) return true;
  const index = side.bench.indexOf(pokemon);
  if (!side.active || index < 0 || !side.deck.some(completes)) return false;
  return tutors(swappedIn(state, me, index), me).length > 0;
}

/** The position with this Benched Pokemon Active and the Active in its place (nothing else changes). */
function swappedIn(state: GameState, me: PlayerId, index: number): GameState {
  const side = state.players[me];
  const bench = side.bench.map((p, i) => (i === index ? side.active! : p));
  return { ...state, players: { ...state.players, [me]: { ...side, active: side.bench[index], bench } } };
}

/**
 * A free retreat (Air Balloon) into a Benched Pokemon that switches on a tutor the Active leaves off, when the Active
 * doesn't attack: Festival Lead lets Thwackey's Boom Boom Groove search, and a Thwackey Active with an Air Balloon and a
 * Goldeen on the Bench played Lillie's instead of two Grooves (Mega Lucario game 30 turn 7). An attacker first.
 */
function tutorSwap(state: GameState, me: PlayerId, plan: DeckStrategy): number | null {
  if (tutors(state, me).length > 0) return null;
  const options = state.players[me].bench
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(
      ({ pokemon, index }) =>
        !isExposed(state, me, plan, pokemon) &&
        keySwapAllowed(state, me, plan, pokemon) &&
        tutors(swappedIn(state, me, index), me).length > 0,
    )
    .sort((a, b) => (attackerRank(plan, a.pokemon.card.name) ?? 9) - (attackerRank(plan, b.pokemon.card.name) ?? 9));
  return options[0]?.index ?? null;
}

/** The plan's `attacks` rules leave it nothing to use (Night Joker with no copy source on the Bench). */
const ruledOut = (state: GameState, me: PlayerId, plan: DeckStrategy, { card }: PokemonInPlay) =>
  !!card.attacks?.every((attack) =>
    plan.attacks?.some(
      (rule) =>
        rule.pokemon === card.name &&
        rule.attack === attack.name &&
        rule.use !== 'prefer' &&
        holds(state, me, plan, rule.when) !== (rule.use === 'only'),
    ),
  );

/**
 * The Benched key attacker that takes over from a ready secondary one (`keyAttack.overSecondary`): Munkidori used Mind Bend
 * on Mega Kangaskhan ex with a Dragapult ex ready to Phantom Dive behind it (Dragapult vs Mega Rayquaza seed 8005, turn 8).
 * Not into an Active that Knocks it Out next turn and survives the key attack: Confusion stalls that one.
 */
function keyOverSecondary(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  active: PokemonInPlay,
): number | null {
  if (!plan.keyAttack?.overSecondary || !plan.attackers?.secondary?.includes(active.card.name)) return null;
  const target = state.players[other(me)].active;
  if (!target) return null;
  const index = state.players[me].bench.findIndex((pokemon, i) => {
    if (!keyReady(state, me, plan, pokemon) || !hasEnergyToAttack(state, pokemon)) return false;
    const up = swappedIn(state, me, i);
    const attack = pokemon.card.attacks!.find((found) => found.name === plan.keyAttack!.attack);
    if (!attack) return false;
    if (estimateAttackDamage(up, me, { attack, source: pokemon }, 'active') >= remainingHp(target, state)) return true;
    return threatTo(up, me, pokemon, { activeOnly: true }) < remainingHp(pokemon, state);
  });
  return index < 0 ? null : index;
}

/** Every attack this Pokemon can pay for does 1 to 20 damage, with nothing that adds to it. */
const onlyPokes = (state: GameState, pokemon: PokemonInPlay): boolean =>
  (pokemon.card.attacks ?? [])
    .filter((attack) => canPayCost(energyOn(state, pokemon), attackCostOf(state, pokemon, attack)))
    .every((attack) => !attack.damageSuffix && !!attack.damage && attack.damage <= 20);

/**
 * The Benched Pokemon the plan wants Active instead, or null: a ready attacker when the Active isn't one (or
 * should step back); something else when the Active is a liability late in the game, or `trapped`.
 */
export function wantedSwap(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  { trapped = false } = {},
): number | null {
  const { active, bench } = state.players[me];
  if (!active) return null;
  const lead = earlyLead(state, me, plan, active);
  // (Not on a turn the Active hits hard itself: a Boss's Orders was played for Mew ex's borrowed Jetting Blow, then Mew
  // ex retreated into Budew. Starmie Froslass vs Mega Lucario seed 1007 turn 4.)
  if (lead !== null && !activeHits(state, me)) return lead;
  const stepBack = shouldStepBack(state, me, plan, active);
  const key = keyOverSecondary(state, me, plan, active);
  if (key !== null) return key;
  // (An Active that can't attack this turn, like a Zoroark ex after Rampaging Thunder, isn't ready.)
  if (ready(state, plan, active) && !stepBack && attackBlock(state, active) === null) return null;
  const liability = isLiability(plan, active.card);
  const unready = attackerRank(plan, active.card.name) !== null;
  // (Early too, a liability worth 2+ Prizes that their next turn Knocks Out, evolutions counted: Fezandipiti ex left
  // Active against Riolu with Darkness in hand and Dreepy benched, Mega Lucario ex's Mega Brave next turn; dpl-base
  // 29, 33, 37. Not while a Dragapult ex can come up and Phantom Dive this turn: the retreat is for that.)
  const exposed =
    isExposed(state, me, plan, active) ||
    (liability &&
      !keyWithinReach(state, me, plan) &&
      !leadToCome(state, me, plan) &&
      prizeValue(state, active) >= 2 &&
      threatNextTurn(state, me, active) >= remainingHp(active, state));
  const mustLeave = exposed || (trapped && (liability || unready));
  const idle = isIdle(state, me, plan);
  // (One the turn's attachment readies counts when the retreat is free, an Air Balloon's: no Energy is spent on it, and a
  // deck with a free swap of its own, N's Zoroark's Subjugating Chains, attaches first and uses that.)
  const free = retreatCostOf(state, me, active).cost === 0;
  const options = bench
    .map((pokemon, index) => ({
      index,
      pokemon,
      // (On the board after the swap: an N's Zekrom in front is what Night Joker copies once it is there.)
      rank: ruledOut(swappedIn(state, me, index), me, plan, pokemon)
        ? 2
        : ready(state, plan, pokemon)
          ? attackerRank(plan, pokemon.card.name)!
          : free && readySoon(state, me, plan, pokemon)
            ? attackerRank(plan, pokemon.card.name)! + 0.5
            : 2,
    }))
    .filter(({ index, pokemon, rank }) => {
      if (isExposed(state, me, plan, pokemon)) return false;
      if (blindSeekUp(state, me, index)) return false;
      if (!keySwapAllowed(state, me, plan, pokemon)) return false;
      if (
        active.card.name === plan.earlyLead?.card &&
        pokemon.card.name === plan.keyAttack?.pokemon &&
        !keyAttackThisTurn(state, me, plan, pokemon) &&
        plan.earlyLead.holdsLock
      )
        return false;
      // Not just to Jet Headbutt: Budew attacks instead (`idleSwap`). A Knock Out is the KO planner's.
      if (idle && pokemon.card.name === plan.keyAttack?.pokemon) {
        if (!keyReady(state, me, plan, pokemon)) return false;
      }
      // A key attacker that can't use the key attack this turn doesn't come up to be Knocked Out for more Prizes than
      // the Active gives (a Dragapult ex for a Jet Headbutt, with Munkidori in front).
      if (
        plan.keyAttack &&
        pokemon.card.name === plan.keyAttack.pokemon &&
        !keyAttackThisTurn(state, me, plan, pokemon) &&
        prizeValue(state, pokemon) > prizeValue(state, active) &&
        threatTo(state, me, pokemon) >= remainingHp(pokemon, state)
      )
        return false;
      // A damaged one steps back only for a healthy copy of itself.
      if (stepBack) {
        return rank < 2 && pokemon.card.name === active.card.name && !isDamaged(state, pokemon);
      }
      // (Not paying Energy only to do 20: Teal Mask discarded its Grass for Wellspring Mask's Sob. Basic Box vs Mega
      // Excadrill seed 91001, turn 2. A Knock Out is the KO planner's.)
      // (Nor, for free, to put up more Prizes for it: Chien-Pao made way for Wellspring Mask's Sob, which Mist Energy
      // stopped. vs Mega Lopunny seed 92005, turn 6.)
      const dearer = prizeValue(state, pokemon) > prizeValue(state, active);
      if (rank < 2 && plan.hitLine && (!free || dearer) && !mustLeave && onlyPokes(state, pokemon)) return false;
      if (rank < 2) return true;
      if (!mustLeave) return false;
      // An exposed liability doesn't hand the Knock Out to one that falls as well for as many Prizes: Budew stayed
      // in front of an Energy-less Dreepy, which was Knocked Out instead, with no Itchy Pollen that turn.
      if (exposed && !trapped) {
        if (neededLine(state, me, plan, pokemon, active)) return false;
        const survives = threatTo(state, me, pokemon) < remainingHp(pokemon, state);
        return survives || prizeValue(state, pokemon) < prizeValue(state, active);
      }
      return true;
    })
    // (Of equal rank, one that can use the deck's key attack this turn: Phantom Dive over Jet Headbutt. Of the rest,
    // the early lead, then the least put into: Dreepy before a Drakloak with Fire, which falls with it; dpl-f3 163.)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Number(keyReady(state, me, plan, b.pokemon)) - Number(keyReady(state, me, plan, a.pokemon)) ||
        (a.rank >= 2 ? invested(plan, a.pokemon) - invested(plan, b.pokemon) : 0),
    );
  if (options.length > 0) return options[0].index;
  const tutor = free && !state.turnFlags.retreated ? tutorSwap(state, me, plan) : null;
  return tutor ?? drawerSlot(state, me, plan);
}

/** What losing this Pokemon costs, to pick the cheapest to put in front: the early lead nothing, else stage and Energy. */
const invested = (plan: DeckStrategy, pokemon: PokemonInPlay): number =>
  pokemon.card.name === plan.earlyLead?.card
    ? -1
    : (pokemon.card.evolvesFrom ? 1 : 0) + pokemon.energyCards.length;

/** The early lead (Budew) is in hand with room to bench it: a retreat waits for it (dpl-f3 271). */
const leadToCome = (state: GameState, me: PlayerId, plan: DeckStrategy): boolean => {
  const { hand, bench } = state.players[me];
  return (
    !!plan.earlyLead &&
    bench.length < benchLimitOf(state, me) &&
    hand.some((id) => CARD_DB[id].name === plan.earlyLead!.card)
  );
};

/** Whether this Pokemon can be left Active: two hits like the opponent's best wouldn't Knock it Out. */
/**
 * Evolving the Active into this card leaves it behind a Retreat Cost it can't pay, with no attack to use this turn
 * (a Slowpoke that retreats for free under Skyliner becomes a Slowking stuck there).
 */
export function stuckIfEvolved(state: GameState, me: PlayerId, cardId: string): boolean {
  const active = state.players[me].active;
  if (!active) return false;
  const evolved = { ...active, card: CARD_DB[cardId] };
  return (
    retreatCostOf(state, me, evolved).cost > energyOn(state, active).length &&
    retreatCostOf(state, me, active).cost <= energyOn(state, active).length &&
    !hasEnergyToAttack(state, evolved)
  );
}

/**
 * Evolving the Active, which is no attacker, into one that isn't either (nor on the way to one), can't attack now and
 * whose Ability can't be used there raises a Retreat Cost it can't pay: it stays Basic, easier to retreat and cheaper to lose (Festival Lead: a Grookey
 * Active evolved into Thwackey sat there with Retreat Cost 2 and no Groove, Mega Lucario game 84 turn 3). The
 * Thwackey waits for a Benched Grookey.
 */
function strandedIfEvolved(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
): boolean {
  const active = state.players[me].active;
  if (!active) return false;
  const card = CARD_DB[cardId];
  if (attackerRank(plan, active.card.name) !== null || attackerRank(plan, card.name) !== null) return false;
  if (growsInto(plan, card.name)) return false;
  const evolved = { ...active, card };
  const paid = energyOn(state, active).length;
  if (
    retreatCostOf(state, me, evolved).cost <= Math.max(paid, retreatCostOf(state, me, active).cost) ||
    hasEnergyToAttack(state, evolved)
  )
    return false;
  // (Only a Pokemon whose Ability is its point and can't be used from there: Thwackey's Groove needs a Festival Lead
  // Active. One with no Ability evolves for its attack later: Dudunsparce ex.)
  if (!card.abilities?.length) return false;
  const after = applyAction(state, { type: 'Evolve', player: me, cardId, target: 'active' });
  return (
    after !== state &&
    card.abilities.every((_, index) => abilityUnavailableReason(after, me, 'active', index) !== null)
  );
}

/** A Basic Psychic Energy card's id (for matching the plan's attach rules). */
const CARD_LIST_PSYCHIC = () =>
  Object.keys(CARD_DB).find((id) => CARD_DB[id].name === 'Psychic Energy' && CARD_DB[id].supertype === 'Energy')!;

/** The `drawer` is on the Bench or in the hand. */
const drawerAtHand = (state: GameState, me: PlayerId, plan: DeckStrategy) => {
  const { bench, hand } = state.players[me];
  return (
    bench.some((p) => p.card.name === plan.drawer) ||
    hand.some((id) => CARD_DB[id].name === plan.drawer)
  );
};

export const mayLinger = (state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean =>
  2 * threatTo(state, me, pokemon) < remainingHp(pokemon, state);

/**
 * The `drawer` to retreat into for free, to draw: only when no attacker can attack this turn, counting the turn's
 * attachment, Crispin and Energy Switch (the one retreat would be spent).
 */
export function drawerSlot(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  paying = false,
): number | null {
  const { active, bench, hand } = state.players[me];
  if (!plan.drawer || !active || active.card.name === plan.drawer) return null;
  if (state.turnFlags.retreated || state.turnFlags.abilitiesUsed.includes('name:Run Errand')) {
    return null;
  }
  const index = bench.findIndex((pokemon) => pokemon.card.name === plan.drawer);
  if (index < 0) return null;
  // (A `drawerPays` deck pays for it: now, or `paying` with the Energy about to be attached.)
  const free = retreatCostOf(state, me, active).cost <= 0;
  const pays = !!plan.drawerPays && (paying || retreatUnavailableReason(state, me, index) === null);
  if (!free && !pays) return null;
  if (!plan.drawerDespiteThreat && !mayLinger(state, me, bench[index])) return null;
  const held = (name: string) => hand.filter((id) => CARD_DB[id].name === name).length;
  const byHand =
    !state.turnFlags.energyAttached && hand.some((id) => CARD_DB[id].supertype === 'Energy')
      ? 1
      : 0;
  const coming = byHand + held('Energy Switch') + Math.min(1, held('Crispin'));
  // A `drawerPays` deck looks at what the held Energy can really pay (Psychic is no use to Moltres), and knows that
  // nothing attacks on the first turn of the game.
  // (Energy Switch moves Basic Energy only: it brings Moltres no Fire from the Prism-only board.)
  const movable = (pokemon: PokemonInPlay) =>
    plan.drawerPays && held('Energy Switch')
      ? [active, ...bench]
          .filter((other) => other !== pokemon)
          .flatMap((other) => other.energyCards.filter((id) => isBasicEnergy(id)))
      : [];
  const ways = (pokemon: PokemonInPlay) => {
    const byAttaching =
      plan.drawerPays && byHand
        ? hand
            .filter((id) => CARD_DB[id].supertype === 'Energy')
            .map((id) => [...energyOn(state, pokemon), ...energyFrom(state, pokemon, id)])
        : [energyOn(state, pokemon)];
    return byAttaching.flatMap((energy) => [
      energy,
      ...movable(pokemon).map((id) => [...energy, ...energyFrom(state, pokemon, id)]),
    ]);
  };
  const more = plan.drawerPays ? coming - byHand - held('Energy Switch') : coming;
  // A Pokemon in play counts as the main attacker it evolves into when that evolution is in hand, or one search away
  // (Poke Pad, Ultra Ball): a Slowpoke with 2 Energy evolves and Seeks instead of retreating into the drawer.
  const searchable =
    hand.some((id) => ['Poké Pad', 'Ultra Ball'].includes(CARD_DB[id].name) && canPlayTrainer(state, me, id));
  const asAttacker = (pokemon: PokemonInPlay): PokemonInPlay => {
    if (attackerRank(plan, pokemon.card.name) !== null || pokemon.turnPlayed === state.turnNumber) return pokemon;
    const evolution = [...hand, ...(searchable ? state.players[me].deck : [])].find(
      (id) => CARD_DB[id].evolvesFrom === pokemon.card.name && attackerRank(plan, CARD_DB[id].name) === 0,
    );
    return evolution ? { ...pokemon, card: CARD_DB[evolution] } : pokemon;
  };
  const mayAttack =
    !(plan.drawerPays && state.turnNumber === 1) &&
    [active, ...bench.filter((_, slot) => !blindSeekUp(state, me, slot))].map(asAttacker).some(
      (pokemon) =>
        attackerRank(plan, pokemon.card.name) !== null &&
        (pokemon.card.attacks ?? []).some((attack) =>
          ways(pokemon).some(
            (energy) => shortfall(energy, attackCostOf(state, pokemon, attack)) <= more,
          ),
        ),
    );
  return mayAttack ? null : index;
}

/** Some Pokemon in play can use the key attack this turn from the Active Spot, evolving from the hand if need be. */
function keyWithinReach(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const { active, bench, hand } = state.players[me];
  const reaches = (pokemon: PokemonInPlay, target: 'active' | number) =>
    keyReady(state, me, plan, pokemon) ||
    hand.some(
      (id) =>
        CARD_DB[id].name === plan.keyAttack?.pokemon &&
        canEvolve(state, me, id, target) &&
        keyReady(state, me, plan, { ...pokemon, card: CARD_DB[id] }),
    );
  return (!!active && reaches(active, 'active')) || bench.some(reaches);
}

/** The Benched Pokemon the plan wants to lead with early (`earlyLead`), when it is still worth the retreat. */
export function earlyLead(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  active: PokemonInPlay,
): number | null {
  const lead = plan.earlyLead;
  if (!lead || active.card.name === lead.card) return null;
  if (lead.except?.includes(active.card.name)) return null;
  const shielding = lead.untilKeyReady && !keyWithinReach(state, me, plan);
  if (!shielding && !holds(state, me, plan, { turn: { max: lead.turns } })) return null;
  const cost = retreatCostOf(state, me, active).cost;
  if (cost > lead.maxRetreat) return null;
  if (cost > 0 && plan.keyAttack && !spareRetreat(state, me, plan, active, cost)) return null;
  const { bench, hand } = state.players[me];
  const index = bench.findIndex((pokemon) => pokemon.card.name === lead.card);
  if (index >= 0 && lead.needsEnergy && !hasEnergyToAttack(state, bench[index])) {
    // (Its one Energy is still to come: from the hand, with the retreat already paid for by what the Active has.)
    const comes =
      state.turnNumber > 1 &&
      !state.turnFlags.energyAttached &&
      hand.some((id) => CARD_DB[id].supertype === 'Energy') &&
      cost <= active.energyCards.length;
    if (!comes) return null;
  }
  return index >= 0 ? index : null;
}

/**
 * The retreat into the lead can be paid without an Energy the key attack needs: Energy on the Active that isn't of
 * the key attack's types (any, on a Pokemon off the key attacker's line or that falls next turn), plus the turn's
 * attachment from such an Energy in hand. dpl-base 28 (vs Mega Lucario): Psychic attached to the Active Drakloak and discarded to retreat
 * into Budew, with Fire and Psychic in hand for a Phantom Dive two turns later; it never came. Dragapult ex also
 * paid its only Fire to go back behind Budew.
 */
function spareRetreat(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  active: PokemonInPlay,
  cost: number,
): boolean {
  // (On a Pokemon that will never use the key attack, Meowth ex, any Energy is spare: Rosa's can take it back. So
  // is a Pokemon's that falls next turn where it stands, Energy and all: dpl-f1 3, a Drakloak with Psychic stayed.)
  const line =
    growsInto(plan, active.card.name)?.name === plan.keyAttack?.pokemon &&
    threatTo(state, me, active) < remainingHp(active, state);
  const spare = active.energyCards
    .filter((id) => !line || !keyEnergy(plan, id))
    .reduce((sum, id) => sum + energyFrom(state, active, id).length, 0);
  if (spare >= cost) return true;
  const inHand = state.players[me].hand.some(
    (id) => CARD_DB[id].supertype === 'Energy' && !keyEnergy(plan, id),
  );
  return spare + 1 >= cost && inHand && !state.turnFlags.energyAttached;
}

/**
 * `earlyLead.whenIdle`: where an Active with no attack and a free retreat goes, asked only once the rest of the
 * turn is done (one retreat a turn). A Drakloak that can evolve and use the key attack from the Active Spot comes
 * first, then the lead (Budew) while nothing on the Bench has the key attack ready.
 */
export function idleSwap(state: GameState, me: PlayerId, plan: DeckStrategy): number | null {
  const lead = plan.earlyLead;
  const { bench, hand } = state.players[me];
  if (!lead || !isIdle(state, me, plan)) return null;
  const evolving = bench.findIndex((pokemon, index) =>
    hand.some(
      (id) =>
        CARD_DB[id].name === plan.keyAttack?.pokemon &&
        canEvolve(state, me, id, index) &&
        keyReady(state, me, plan, { ...pokemon, card: CARD_DB[id] }),
    ),
  );
  if (evolving >= 0) return evolving;
  if (bench.some((pokemon) => keyReady(state, me, plan, pokemon))) return null;
  return bench.findIndex((pokemon) => pokemon.card.name === lead.card);
}

/** `whenIdle` applies: the lead is benched, and the Active has a free retreat and no attack to use. */
function isIdle(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const lead = plan.earlyLead;
  const { active, bench } = state.players[me];
  return (
    !!lead?.whenIdle &&
    !!active &&
    active.card.name !== lead.card &&
    bench.some((pokemon) => pokemon.card.name === lead.card) &&
    retreatCostOf(state, me, active).cost === 0 &&
    usableAttacks(state, me).length === 0
  );
}

/**
 * How many more Energy the Active needs to retreat into the Pokemon the plan wants up (a set-up attacker), when
 * that is the only thing in the way; 0 otherwise. Not for one that can't attack once up, nor with a Switch in hand
 * to play instead: the Energy went on a Roselia to retreat into a bare Garchomp ex with Switch in hand, and the
 * Garchomp ex couldn't attack (gc-luc-7-fresh2 game 221, turn 10).
 */
export function retreatShortfall(state: GameState, me: PlayerId, plan: DeckStrategy): number {
  const { active, bench, hand } = state.players[me];
  if (!active || state.turnFlags.retreated) return 0;
  const to = wantedSwap(state, me, plan);
  if (to === null || !retreatUnavailableReason(state, me, to)?.startsWith('Needs')) return 0;
  if (!hasEnergyToAttack(state, bench[to])) return 0;
  if (
    state.turnNumber !== 1 &&
    hand.some((id) => purposesOf(id).includes('switch') && canPlayTrainer(state, me, id))
  )
    return 0;
  return Math.max(0, retreatCostOf(state, me, active).cost - energyOn(state, active).length);
}

/** An effect or Special Condition holds the Active in place (not just a lack of Energy). */
export function isTrapped(state: GameState, me: PlayerId): boolean {
  const reason = retreatUnavailableReason(state, me, 0);
  return !!reason && !/^(Needs|Already retreated|Nothing to switch|Not your turn)/.test(reason);
}

/** Where Switch should take the Active: only when retreating can't do what the plan wants. */
export function switchTarget(state: GameState, me: PlayerId, plan: DeckStrategy): number | null {
  if (state.turnNumber === 1) return null;
  const unstick = switchUnstick(state, me);
  if (unstick !== null) return unstick;
  const target = wantedSwap(state, me, plan, { trapped: isTrapped(state, me) });
  if (target === null) return null;
  return retreatUnavailableReason(state, me, target) === null ? null : target;
}

const STACKER = "Ciphermaniac's Codebreaking";

/** Whether the Supporter about to be played is the one that puts cards on top of the deck. */
function comboComing(state: GameState, me: PlayerId): boolean {
  const playable = state.players[me].hand.filter(
    (id) => CARD_DB[id].subtypes?.includes('Supporter') && canPlayTrainer(state, me, id),
  );
  const next = trainersToPlay(state, me, playable)[0];
  return !!next && CARD_DB[next].name === STACKER;
}

/** Wally's Compassion, when it saves a Pokemon: before the turn's Energy, since its own comes back. */
export function forWally(state: GameState, me: PlayerId): Action | null {
  const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === "Wally's Compassion");
  return cardId && canPlayTrainer(state, me, cardId) && savedByHealing(state, me) !== null
    ? { type: 'UseTrainer', player: me, cardId }
    : null;
}

/**
 * Wally's Compassion on an Active that takes a Knock Out this turn, when it takes as many Prizes once healed (one Energy
 * goes back on) and would otherwise fall to the reply: Mega Lopunny ex and Mega Froslass ex attacked with 30 to 150 HP
 * left and Wally's in hand, and gave up 3 Prizes (Mega Lopunny, Starmie Froslass seeds 190001 and 190002, Dragapult
 * 190004, whose Supporter of the turn went unused). As the card, or null. `chosen`: it is played, and the heal is chosen.
 */
export function wallyKeepsKnockOut(state: GameState, me: PlayerId, chosen = false): string | null {
  const side = state.players[me];
  const { active } = side;
  const cardId = chosen ? '' : side.hand.find((id) => CARD_DB[id].name === "Wally's Compassion");
  if (cardId === undefined || !active?.damageCounters || !active.card.tags?.includes('Mega')) return null;
  if (state.turnFlags.energyAttached || (!chosen && !canPlayTrainer(state, me, cardId))) return null;
  const foe = state.players[other(me)];
  const now = bestLine({ ...state, pendingChoice: null }, me);
  if (!now || now.wins) return null;
  // (What is left to hit back once their Active is Knocked Out.)
  const reply = { ...state, players: { ...state.players, [other(me)]: { ...foe, active: null } } };
  if (threatNextTurn(reply, me, active) < remainingHp(active, state)) return null;
  const hand = side.hand.slice();
  if (!chosen) hand.splice(hand.indexOf(cardId), 1);
  const healed = {
    ...state,
    pendingChoice: null,
    turnFlags: { ...state.turnFlags, supporterPlayed: true },
    players: {
      ...state.players,
      [me]: {
        ...side,
        hand: [...hand, ...active.energyCards],
        active: { ...active, damageCounters: 0, energyCards: [] },
      },
    },
  };
  return (bestLine(healed, me)?.prizes ?? 0) >= now.prizes ? cardId : null;
}

/** Whether the Active, healed of all damage, outlives the next attack of what they have left once their Active is Knocked Out. */
export function healedOutlives(state: GameState, me: PlayerId): boolean {
  const { active } = state.players[me];
  if (!active) return false;
  const foe = other(me);
  const healed = { ...active, damageCounters: 0 };
  const reply = {
    ...state,
    players: {
      ...state.players,
      [me]: { ...state.players[me], active: healed },
      [foe]: { ...state.players[foe], active: null },
    },
  };
  return threatNextTurn(reply, me, healed) < remainingHp(healed, reply);
}

/** A Pokemon Tool from hand, onto the first Pokemon the plan's attach rules name that can take it. */
export function toolToAttach(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const freeing = freeingTool(state, me, plan);
  if (freeing) return freeing;
  const { hand, active, bench } = state.players[me];
  const spots = [active, ...bench];
  for (const rule of plan.attach ?? []) {
    if (!holds(state, me, plan, rule.when)) continue;
    for (const cardId of hand) {
      if (rule.card && !matches(plan, rule.card, cardId)) continue;
      for (const [index, pokemon] of spots.entries()) {
        if (!pokemon || !matches(plan, rule.to, pokemon.card.id)) continue;
        if (rule.spot && (index === 0) !== (rule.spot === 'active')) continue;
        const target = index === 0 ? 'active' : index - 1;
        if (canAttachTool(state, me, cardId, target)) {
          return { type: 'AttachTool', player: me, cardId, target };
        }
      }
    }
  }
  return null;
}

/**
 * A Tool that lets an Active with no attack retreat (Air Balloon), onto that Active, when it can't pay the
 * retreat now and an attacker on the Bench is ready: it goes where it frees the attack this turn, ahead of the
 * plan's attach rules (Air Balloon to a Benched Solrock, with Riolu stuck Active).
 */
function freeingTool(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { hand, active, bench } = state.players[me];
  if (!active || state.turnFlags.retreated || hasEnergyToAttack(state, active)) return null;
  const paid = energyOn(state, active).length;
  if (retreatCostOf(state, me, active).cost <= paid) return null;
  if (!bench.some((p) => readySoon(state, me, plan, p)) && tutorSwap(state, me, plan) === null)
    return null;
  const cardId = hand.find(
    (id) =>
      CARD_DB[id].supertype === 'Trainer' &&
      canAttachTool(state, me, id, 'active') &&
      retreatCostOf(state, me, { ...active, tools: [...active.tools, id] }).cost <= paid,
  );
  return cardId ? { type: 'AttachTool', player: me, cardId, target: 'active' } : null;
}

/** This Energy is the last one the main attacker that evolves from this Pokemon (one still in the hand or deck) needs. */
export function readiesEvolution(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
  cardId: string,
): boolean {
  if (attackerRank(plan, pokemon.card.name) !== null) return false;
  const { hand, deck } = state.players[me];
  const evolution = [...hand, ...deck].find(
    (id) =>
      CARD_DB[id].evolvesFrom === pokemon.card.name && attackerRank(plan, CARD_DB[id].name) === 0,
  );
  if (!evolution) return false;
  const evolved = { ...pokemon, card: CARD_DB[evolution] };
  return (
    !hasEnergyToAttack(state, evolved) &&
    hasEnergyToAttack(state, { ...evolved, energyCards: [...evolved.energyCards, cardId] })
  );
}

/**
 * An Energy from hand onto the first Pokemon the plan's attach rules name, for a Pokemon that uses its Energy for
 * something other than attacking (Munkidori's Adrena-Brain wants a Darkness Energy). `upTo` is the most Energy
 * on that Pokemon.
 */
export function energyByRule(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { hand, active, bench } = state.players[me];
  const spots = [active, ...bench];
  for (const rule of plan.attach ?? []) {
    if (!holds(state, me, plan, rule.when)) continue;
    for (const cardId of hand) {
      if (CARD_DB[cardId].supertype !== 'Energy') continue;
      if (rule.card && !matches(plan, rule.card, cardId)) continue;
      let first: Action | null = null;
      let ready: Action | null = null;
      let evolving: Action | null = null;
      let mainReady = false;
      for (const [index, pokemon] of spots.entries()) {
        if (!pokemon || !matches(plan, rule.to, pokemon.card.id)) continue;
        if (rule.spot && (index === 0) !== (rule.spot === 'active')) continue;
        // The cap doesn't hold back the Energy that gives it a first attack (Water for a Froslass holding Mist).
        const firstAttack = () =>
          !hasEnergyToAttack(state, pokemon) &&
          hasEnergyToAttack(state, { ...pokemon, energyCards: [...pokemon.energyCards, cardId] });
        if (rule.upTo !== undefined && pokemon.energyCards.length >= rule.upTo && !firstAttack())
          continue;
        if (attackBlock(state, pokemon) !== null) continue;
        const target = index === 0 ? 'active' : index - 1;
        if (!canAttachEnergy(state, me, cardId, target)) continue;
        // Of the Pokemon the rule names, one this Energy readies comes before one it leaves short (zb-s0 game 9, turn 6:
        // the Active Zoroark ex went to 1 of 2 Energy beside a Benched one with 1, and neither could attack).
        const action: Action = { type: 'AttachEnergy', player: me, cardId, target };
        if (firstAttack()) {
          ready ??= action;
          mainReady ||= attackerRank(plan, pokemon.card.name) === 0;
        } else if (readiesEvolution(state, me, plan, pokemon, cardId)) evolving ??= action;
        first ??= action;
      }
      // One it readies for the attacker it evolves into comes before one that only gets its own attack: a second Slowpoke
      // went to 1 Energy next to one that already had 1, and neither could Seek Inspiration once evolved (Slowking vs
      // Dhelmise, turn 3). Not before a main attacker it readies.
      const best = (mainReady ? ready : evolving) ?? ready ?? first;
      if (best) return best;
    }
  }
  return null;
}

/**
 * An Energy from hand that turns on an Ability moving damage counters (Munkidori's Adrena-Brain), when those counters
 * Knock Out a Pokemon this turn: a Benched one, or the Active when no attack Knocks it Out. A Prize for one Energy (and,
 * against a Budew, the end of the Item lock): mr-dragapult game 2, turns 5 and 7 (2026-12-24).
 */
export function moverEnergy(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { hand, active, bench } = state.players[me];
  const own = [active, ...bench].flatMap((p) => (p ? [p] : []));
  const reach = Math.max(0, ...own.map((p) => movableCounters(plan, p))) * 10;
  if (reach === 0) return null;
  const them = other(me);
  const side = state.players[them];
  const falls = (pokemon: PokemonInPlay | null, slot: 'active' | number) =>
    !!pokemon &&
    remainingHp(pokemon, state) <= reach &&
    countersPreventedReason(state, me, them, slot, pokemon, null) === null;
  if (
    !side.bench.some((pokemon, slot) => falls(pokemon, slot)) &&
    !(falls(side.active, 'active') && !holds(state, me, plan, { canKnockOut: 'active' }))
  )
    return null;
  for (const [index, pokemon] of [active, ...bench].entries()) {
    const ability =
      pokemon?.card.abilities?.findIndex((entry) => COUNTER_MOVER.test(entry.effect)) ?? -1;
    if (ability < 0) continue;
    const target = index === 0 ? 'active' : index - 1;
    if (abilityUnavailableReason(state, me, target, ability) === null) return null;
    for (const cardId of new Set(hand)) {
      if (CARD_DB[cardId].supertype !== 'Energy') continue;
      if (!canAttachEnergy(state, me, cardId, target)) continue;
      const action: Action = { type: 'AttachEnergy', player: me, cardId, target };
      const next = applyAction(state, action);
      if (next !== state && abilityUnavailableReason(next, me, target, ability) === null)
        return action;
    }
  }
  return null;
}

/** A hand this small has no plan for the next turn. */
const SMALL_HAND = 3;

/** Whether the plan's use rules let this Pokemon's Ability be used now. */
export function mayUseAbility(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): boolean {
  const rules = (plan.uses ?? []).filter((rule) => matches(plan, rule.card, pokemon.card.id));
  const allowed = rules.every((rule) => {
    if (rule.use === 'only') return holds(state, me, plan, rule.when);
    return rule.use !== 'never' || !holds(state, me, plan, rule.when);
  });
  if (!allowed) return false;
  // A draw is used after the Supporter that stacks the top of the deck for it, when that is what's about to be played.
  if (
    pokemon.card.abilities?.some((found) => abilityKind(found) === 'draw') &&
    comboComing(state, me)
  ) {
    return false;
  }
  // Lunar Cycle must not throw away the Energy this turn's attachment is waiting for.
  if (pokemon.card.name !== 'Lunatone' || state.turnFlags.energyAttached) return true;
  const energy = state.players[me].hand.filter((id) => isBasicEnergyOfType(id, 'Fighting'));
  const waiting = [state.players[me].active, ...state.players[me].bench].some(
    (p) => p && (energyGoal(state, plan, p)?.short ?? 0) > 0,
  );
  if (energy.length !== 1 || !waiting) return true;
  const { active, hand } = state.players[me];
  const armsActive =
    !!active &&
    canAttack(state, me) &&
    !hasEnergyToAttack(state, active) &&
    hasEnergyToAttack(state, { ...active, energyCards: [...active.energyCards, energy[0]] });
  // A preferred draw is worth that Energy (unless it gets an attack now): it widens everything after it.
  if (preferred(state, me, plan, pokemon)) return !armsActive;
  // With little else to do, three new cards are worth more than that Energy, unless it gets an attack now.
  return hand.length <= SMALL_HAND && !armsActive;
}

/** Whether the plan prefers this Pokemon's Ability just now (a `prefer` use rule that holds). */
export function preferred(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): boolean {
  return (plan.uses ?? []).some(
    (rule) =>
      rule.use === 'prefer' &&
      matches(plan, rule.card, pokemon.card.id) &&
      holds(state, me, plan, rule.when),
  );
}

/**
 * The state as if the Pokemon in that spot had evolved into this card (Energy and damage stay), for asking
 * what it would get.
 */
function evolvedCopy(
  state: GameState,
  me: PlayerId,
  cardId: string,
  target: 'active' | number,
): GameState {
  const copy = cloneState({ ...state, log: [] });
  const side = copy.players[me];
  const pokemon = target === 'active' ? side.active : side.bench[target];
  if (pokemon) pokemon.card = CARD_DB[cardId];
  return copy;
}

/**
 * Their Active Knocks this Active Out next turn and not the evolution (same Abilities, no more Prizes). Their Active
 * only: a Benched Mega Lucario ex hits both for 270, but it has to come up first, and Solrock's 70 doesn't reach 110.
 */
function survivesIfEvolved(
  state: GameState,
  me: PlayerId,
  active: PokemonInPlay,
  cardId: string,
): boolean {
  const card = CARD_DB[cardId];
  const kept = (active.card.abilities ?? []).every((ability) =>
    card.abilities?.some((other) => other.name === ability.name),
  );
  if (!kept || (card.prizeValue ?? 1) > (active.card.prizeValue ?? 1)) return false;
  if (threatTo(state, me, active, { activeOnly: true }) < remainingHp(active, state)) return false;
  const evolved = evolvedCopy(state, me, cardId, 'active');
  const after = evolved.players[me].active!;
  return threatTo(evolved, me, after, { activeOnly: true }) < remainingHp(after, evolved);
}

const prizesNow = (state: GameState, me: PlayerId) =>
  Math.max(0, ...usableAttacks(state, me).map((entry) => attackOutcome(state, me, entry).prizes));

/**
 * Whether to evolve now. A Pokemon the board keeps "ready to evolve" waits, until the board is short of what
 * it becomes, or evolving takes Prizes at once: through the Ability it has on evolving (a gust, judged like
 * Boss's Orders) or the new attack.
 */
export function mayEvolve(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  target: 'active' | number,
): boolean {
  const card = CARD_DB[cardId];
  if (noMoreOf(state, me, plan, card.name)) return false;
  // (The Knock Out search plays these, on its own terms.)
  if (plan.evolveLastResort?.includes(card.name)) return false;
  // A `never` use rule holds the evolution too (the Knock Out search still tries it).
  const barred = (rule: NonNullable<DeckStrategy['uses']>[number]) =>
    rule.use === 'never' &&
    !rule.abilityOnly &&
    matches(plan, rule.card, cardId) &&
    holds(state, me, plan, rule.when);
  if (plan.uses?.some(barred)) return false;
  if (
    plan.holdBenchEvolution?.some(
      (rule) =>
        rule.card === card.name &&
        (target !== 'active' || rule.active) &&
        holds(state, me, plan, rule.when),
    )
  )
    return false;
  if (candyFirst(state, me, plan, cardId, target)) return false;
  if (target === 'active' && holdActiveForSwap(state, me, plan, cardId)) return false;
  if (target === 'active' && strandedIfEvolved(state, me, plan, cardId)) return false;
  // The `drawer` is in play or in hand and the Active can retreat into it for free: the Active isn't evolved into a
  // Pokemon stuck there with nothing to attack with (the drawer draws, then retreats into the attacker).
  if (target === 'active' && plan.drawer && drawerAtHand(state, me, plan) && stuckIfEvolved(state, me, cardId))
    return false;
  // The user: Dragapult ex only when it can use Phantom Dive that turn (see keyAttack.ts).
  if (!keyEvolutionAllowed(state, me, plan, cardId, target)) return false;
  // The user: a drawing Pokemon (Drakloak) uses its Ability (Recon Directive) before it evolves into the key attacker.
  const from = target === 'active' ? state.players[me].active : state.players[me].bench[target];
  if (
    card.name === plan.keyAttack?.pokemon &&
    from?.card.abilities?.length &&
    abilityUnavailableReason(state, me, target, 0) === null
  )
    return false;
  const kept = plan.board?.some((piece) => piece.card === card.evolvesFrom);
  if (!kept) return true;
  // The Active evolves into one that keeps its Abilities, gives up no more Prizes, and survives the hit that would
  // Knock it Out next turn (Goldeen into Seaking: 50 HP to 110, Festival Lead kept; Mega Lucario game 16 turn 5).
  if (target === 'active' && from && survivesIfEvolved(state, me, from, cardId)) return true;
  // A Benched one kept "ready to evolve" that the opponent's damage counters would Knock Out (Riolu under Phantom
  // Dive) evolves into one that survives them (Mega Lucario ex), rather than be lost with its Energy.
  if (target !== 'active' && from) {
    const reach = benchCounterDamage(state, me);
    const evolvedOne = evolvedCopy(state, me, cardId, target).players[me].bench[target];
    if (
      reach > 0 &&
      remainingHp(from, state) <= reach &&
      !!evolvedOne &&
      remainingHp(evolvedOne, state) > reach
    )
      return true;
  }
  const slots = boardSlots(plan, state, me);
  if (slots.some((slot) => slot.card === card.name && slot.occupant !== slot.card)) return true;
  const evolved = evolvedCopy(state, me, cardId, target);
  if (card.abilities?.some((a) => a.name === 'Heave-Ho Catcher') && gustTarget(evolved, me)) {
    return true;
  }
  return target === 'active' && prizesNow(evolved, me) > prizesNow(state, me);
}

/**
 * Evolving the Active would raise its Retreat Cost past the Energy on it, while a Benched Pokemon is on its way to
 * becoming the main attacker and take its place: wait with the Active (retreat first, evolve it after).
 */
function holdActiveForSwap(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
): boolean {
  const { active, bench } = state.players[me];
  if (!active || state.turnFlags.retreated || attackerRank(plan, active.card.name) !== null)
    return false;
  // (Dudunsparce makes the swap itself, with Run Away Draw, for a plan that pivots: it was shuffled away with Lillie's
  // Determination in front of a Dunsparce that could evolve. Mega Lopunny vs Mega Lucario seed 190005, turn 4.)
  if (plan.movedUpAttackers && CARD_DB[cardId].abilities?.some((a) => a.name === 'Run Away Draw')) return false;
  // The Active itself becomes the main attacker (a Zorua into the Zoroark ex that attacks): no swap to wait for.
  if (
    growsInto(plan, active.card.name)?.rank === 0 &&
    CARD_DB[cardId].evolvesFrom === active.card.name
  )
    return false;
  const paid = energyOn(state, active).length;
  const now = retreatCostOf(state, me, active).cost;
  const evolved = evolvedCopy(state, me, cardId, 'active');
  const after = retreatCostOf(evolved, me, evolved.players[me].active!).cost;
  if (now > paid || after <= paid) return false;
  // (The Evolution may still be in the deck: Genesect ex fetches it later in the turn.)
  return bench.some((p) => {
    const grows = growsInto(plan, p.card.name);
    return grows?.rank === 0 && grows.name !== p.card.name;
  });
}

const copies = (ids: string[], name: string) =>
  ids.filter((id) => CARD_DB[id].name === name).length;

/** How readily a card in hand is given up: higher goes first. */
function discardScore(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  unbenchable = true,
): number {
  const card = CARD_DB[cardId];
  const { hand, active, bench } = state.players[me];
  const inPlay = [active, ...bench].flatMap((p) => (p ? [p.card] : []));
  const duplicate = copies(hand, card.name) > 1;
  // Never the only Energy in hand: it is the attachment of this turn, or of the next (Lunar Cycle may still spend it).
  const lastEnergy =
    card.supertype === 'Energy' &&
    hand.filter((id) => CARD_DB[id].supertype === 'Energy').length === 1;
  // Except with the turn's attachment made and an N's PP Up in hand that has nothing to bring back: paid, this Energy goes
  // on a Benched N's Pokemon this turn (N Zoroark vs Mega Lucario game 18, turn 7: a Poke Pad was paid instead).
  if (
    isBasicEnergy(cardId) &&
    state.turnFlags.energyAttached &&
    hand.some((id) => CARD_DB[id].name === "N's PP Up") &&
    !state.players[me].discard.some(isBasicEnergy) &&
    bench.some(
      (p) => p.card.name.startsWith("N's ") && (energyGoal(state, plan, p)?.short ?? 0) > 0,
    )
  )
    return 130;
  // What the plan holds on to (`keep`, most important first) goes after everything else (the last Energy too, when
  // the plan ranks it there).
  const kept = (plan.priorities?.keep ?? []).findIndex(
    (entry) => matches(plan, entry.card, cardId) && holds(state, me, plan, entry.when),
  );
  if (kept >= 0) return -100 + kept;
  if (lastEnergy) return -30;
  // A second Energy too when the deck has 3 or fewer left: it is a later turn's attachment (Festival Lead, 5 Energy in
  // all: Ultra Ball gave up a Grass Energy and the board ran dry two turns later, Mega Lucario game 29 turn 2).
  if (
    card.supertype === 'Energy' &&
    state.players[me].deck.filter((id) => CARD_DB[id].supertype === 'Energy').length <= 3
  )
    return -25;
  // A dead card goes before the spare pieces of the setup.
  if (isDeadCard(state, me, plan, card)) return 120;
  const preference = (plan.priorities?.discard ?? []).findIndex(
    (entry) => matches(plan, entry.card, cardId) && holds(state, me, plan, entry.when),
  );
  // A spare piece of the setup goes first of all.
  const spare =
    card.supertype === 'Pokemon' &&
    boardWant(boardSlots(plan, state, me), card) === null &&
    growsInto(plan, card.name)?.rank !== 0 &&
    inPlay.some((p) => p.name === card.name);
  if (spare) return 110;
  if (preference >= 0) return 100 - preference;
  if (card.supertype === 'Pokemon') {
    // Meowth ex is the turn's draw while its Supporter is to come and the hand has no new hand of its own (an Ultra Ball
    // took it and Iris's Fighting Spirit, and no card was drawn: Hydrapple Meganium vs Starmie Froslass seed 240001, turn 2).
    if (
      card.name === 'Meowth ex' &&
      state.turnNumber > 1 &&
      !state.turnFlags.supporterPlayed &&
      bench.length < state.players[me].benchLimit &&
      // (Held back late in the game, it pays: the Riolu it paid for was missed. Mega Lucario vs Dhelmise seed 1000, turn 8.)
      mayBench(state, me, plan, card) &&
      !hand.some((id) => purposesOf(id).includes('shuffleDraw')) &&
      state.players[me].deck.some((id) => purposesOf(id).includes('shuffleDraw'))
    )
      return -5;
    // A Basic with no space left on the Bench, before a Trainer that does something (Unfair Stamp went with an Ogerpon ex and a
    // Chikorita in hand behind a full Bench: Hydrapple Meganium vs Starmie Froslass seed 240006, turn 3). A Trainer that can't
    // be played goes first (Festival Lead vs Mega Lucario seed 1000, game 17, turn 8). `unbenchable` false: see `canSpare`.
    const packed = unbenchable && isBasicPokemon(card) && bench.length >= state.players[me].benchLimit;
    if (boardWant(boardSlots(plan, state, me), card) !== null) return packed ? 15 : -20;
    // An attacker's next stage waits for the one in play.
    const awaited = !!growsInto(plan, card.name) && inPlay.some((p) => p.name === card.evolvesFrom);
    if (awaited && !duplicate) return -15;
    // The main attacker's evolution is kept too while what it evolves from is still to come (Mega Lucario ex while
    // an Ultra Ball fetches the Riolu), unless the plan has set up as many as it wants.
    const coming =
      growsInto(plan, card.name)?.rank === 0 &&
      !!card.evolvesFrom &&
      !noMoreOf(state, me, plan, card.name) &&
      [...hand, ...state.players[me].deck].some((id) => CARD_DB[id].name === card.evolvesFrom);
    if (coming && !duplicate) return -15;
    if (inPlay.some((p) => p.name === card.name)) return 80; // a spare piece of the setup
    if (duplicate) return 50;
    return packed ? 15 : 0;
  }
  if (card.subtypes?.includes('Stadium') && state.stadium) {
    if (CARD_DB[state.stadium].name === card.name) return 70;
  }
  if (matches(plan, { purpose: 'gust' }, cardId)) return -10;
  // The only Supporter to set up with, and boosts a Knock Out may need, are held on to.
  const setsUp = (id: string) =>
    matches(plan, { kind: 'Supporter' }, id) &&
    (matches(plan, { purpose: 'shuffleDraw' }, id) || matches(plan, { purpose: 'draw' }, id));
  if (setsUp(cardId) && hand.filter(setsUp).length === 1) return -5;
  // Nor Unfair Stamp the turn it can be played: a new hand for each player (Hydrapple Meganium vs Dragapult seed 240006, turn 5).
  if (card.name === 'Unfair Stamp' && canPlayTrainer({ ...state, pendingChoice: null, playZone: null }, me, cardId)) return -5;
  // One boost is held for a Knock Out; a second copy goes like any duplicate (judged after the first has gone).
  if (matches(plan, { purpose: 'boost' }, cardId) && copies(hand, card.name) < 2) return -5;
  if (duplicate) return 40;
  // Buddy-Buddy Poffin has nowhere to put its Basics.
  if (card.name === 'Buddy-Buddy Poffin' && bench.length >= state.players[me].benchLimit) return 20;
  return card.supertype === 'Trainer' && trainerPriority(state, me, cardId, true) === null
    ? 20
    : 10;
}

/** Whether the hand holds as many cards worth giving up as this card asks to discard. */
export function canSpare(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
): boolean {
  const cost = DISCARD_COST[CARD_DB[cardId].name];
  if (!cost) return true;
  const others = state.players[me].hand.slice();
  others.splice(others.indexOf(cardId), 1);
  // Stranded (a lone Active, no Basic in hand): anything is spared for a search that may find a Basic.
  if (stranded(state, me)) return others.length >= cost;
  // A search the plan prefers just now (Secret Box during setup) gives up anything but what the plan keeps.
  const preferred = (plan.uses ?? []).some(
    (rule) =>
      rule.use === 'prefer' &&
      matches(plan, rule.card, cardId) &&
      holds(state, me, plan, rule.when),
  );
  const evolves = evolvesLineNow(state, me, plan, cardId);
  const floor = preferred || evolves ? -99 : 0;
  // (Not with the only copy of an evolution the plan keeps: Hydrapple ex went for a Dipplin. Hydrapple Meganium vs Starmie
  // Froslass seed 240002, turn 3.)
  const lastStage = (id: string) =>
    evolves &&
    !preferred &&
    !!CARD_DB[id].evolvesFrom &&
    copies(others, CARD_DB[id].name) === 1 &&
    !!plan.priorities?.keep?.some((entry) => matches(plan, entry.card, id) && holds(state, me, plan, entry.when));
  // (Which cards pay is settled when they are chosen. A Basic behind a full Bench is no reason to play the search: Wally's
  // Compassion went with a Makuhita for a Mega Lucario ex with no Riolu in play. N Zoroark vs Mega Lucario game 18, turn 8.)
  return (
    others.filter((id) => discardScore(state, me, plan, id, false) >= floor && !lastStage(id))
      .length >= cost
  );
}

/**
 * Whether this search finds an evolution the main attacker's line can make this turn, and no card in hand makes it,
 * while the opponent snipes the Bench: a second Drakloak, so one lives to evolve. Game dg-fix1-Mega_Excadrill 29,
 * turn 6: Fezandipiti ex sniped a Drakloak every turn, and Ultra Ball for the second waited to keep Rosa's
 * Encouragement (puzzle dragapult-two-drakloak-vs-sniper).
 */
function evolvesLineNow(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
): boolean {
  if (!benchSnipers(state, me)) return false;
  const { active, bench, hand, deck } = state.players[me];
  const ready = [active, ...bench].filter(
    (p): p is PokemonInPlay => !!p && p.turnPlayed < state.turnNumber,
  );
  const evolves = (id: string) => {
    const card = CARD_DB[id];
    return (
      card.supertype === 'Pokemon' &&
      growsInto(plan, card.name)?.rank === 0 &&
      ready.some((p) => p.card.name === card.evolvesFrom)
    );
  };
  const waiting = ready.filter((p) =>
    deck.some((id) => evolves(id) && CARD_DB[id].evolvesFrom === p.card.name),
  ).length;
  const held = hand.filter((id) => id !== cardId && evolves(id)).length;
  return held < waiting && deck.some((id) => evolves(id) && canFetch(cardId, id));
}

const DISCARD_CHOICES = [
  'ultraBallDiscard',
  'secretBoxDiscard',
  'tradeDiscard',
  'vesselDiscard',
  'superiorDiscard',
];

/**
 * The bot's picks where its plan has a say (discards, Aura Jab, Switch), or null. `played`: for the move itself, not for a Knock
 * Out line that asks what a card would cost.
 */
export function planPicks(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
  played = false,
): number[] | null {
  if (DISCARD_CHOICES.includes(choice.handler)) {
    // One at a time, so a second copy is judged after the first has gone.
    const hand = state.players[me].hand.slice();
    const left = choice.options.map((option, index) => ({ option, index }));
    const picks: number[] = [];
    const without = cloneState({ ...state, log: [] });
    without.players[me].hand = hand;
    // Trade draws after it discards: what a discard costs the Knock Out lines its draws may complete counts against it
    // (see `tradeLineCost`).
    const lineCost = choice.handler === 'tradeDiscard' ? tradeLineCost(state, me) : null;
    const lineWeight = (cardId: string) => Math.min(150, 40 * (lineCost?.get(cardId) ?? 0));
    // The draw Supporter to be played this turn doesn't pay for the Ultra Ball played before it: Lillie's Determination
    // was discarded for a Meowth ex to fetch another (Dragapult misplay review, 2026-12-24). Not one that deals the
    // opponent a hand too (Judge), and not when the hand is emptied for the deck's last card (Gladion's).
    const emptying = !!plan.lastCard && hand.some((id) => CARD_DB[id].name === plan.lastCard);
    const drawsLater = (cardId: string) =>
      choice.handler === 'ultraBallDiscard' &&
      !emptying &&
      !purposesOf(cardId).includes('disruption') &&
      !state.turnFlags.supporterPlayed &&
      state.turnNumber > 1 &&
      !!CARD_DB[cardId].subtypes?.includes('Supporter') &&
      purposesOf(cardId).includes('shuffleDraw') &&
      hand.filter((id) => purposesOf(id).includes('shuffleDraw')).length === 1 &&
      discardScore(without, me, plan, cardId) < 0;
    // Forest of Vitality is what evolves the Bulbasaur an Ultra Ball finds this turn, with the Ivysaur in hand (Mega Venusaur vs
    // Alakazam Dudunsparce seed 170004, turn 9: paid ahead of a Scoop Up Cyclone).
    const evolvesUnderForest = (cardId: string) =>
      CARD_DB[cardId].name === 'Forest of Vitality' &&
      plan.searcher?.until === 'Mega Venusaur ex' &&
      (!state.stadium || CARD_DB[state.stadium].name !== 'Forest of Vitality') &&
      hand.some((id) => CARD_DB[id].name === 'Ivysaur') &&
      copies(hand, 'Forest of Vitality') === 1;
    // Secret Box finds the deck's last card (Gladion's Final Battle, a Supporter) again, so that one pays ahead of the hand's only
    // Energy while the Active needs it to attack this turn. (Not in a Knock Out line: it spent the Box where a Grookey was
    // enough. Festival Lead vs Starmie Froslass seeds 230007, turn 4, and 230006, turn 9.)
    const active = state.players[me].active;
    const foundAgain = (cardId: string) =>
      played &&
      choice.handler === 'secretBoxDiscard' &&
      CARD_DB[cardId].name === plan.lastCard &&
      state.players[me].deck.includes(cardId) &&
      hand.filter((id) => CARD_DB[id].supertype === 'Energy').length === 1 &&
      !state.turnFlags.energyAttached &&
      !!active &&
      !hasEnergyToAttack(state, active);
    while (picks.length < choice.min && left.length > 0) {
      const scored = left.map((entry) =>
        entry.option.kind === 'hand'
          ? discardScore(without, me, plan, entry.option.cardId) -
            (keptForStack(without, me, entry.option.cardId) ? 1000 : 0) -
            (drawsLater(entry.option.cardId) ? 500 : 0) -
            (evolvesUnderForest(entry.option.cardId) ? 30 : 0) +
            (foundAgain(entry.option.cardId) ? 75 : 0) -
            lineWeight(entry.option.cardId)
          : -Infinity,
      );
      const best = scored.indexOf(Math.max(...scored));
      const [taken] = left.splice(best, 1);
      picks.push(taken.index);
      if (taken.option.kind === 'hand') hand.splice(hand.indexOf(taken.option.cardId), 1);
    }
    return picks;
  }
  if (choice.handler === 'shuffleDiscardIntoDeck') {
    // Sacred Ash: the attackers' lines first (main before secondary), then the rest as offered.
    const rank = (option: (typeof choice.options)[number]) => {
      if (option.kind !== 'discard') return 3;
      return growsInto(plan, CARD_DB[option.cardId].name)?.rank ?? 2;
    };
    return choice.options
      .map((option, index) => ({ index, rank: rank(option) }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .slice(0, choice.min)
      .map((entry) => entry.index);
  }
  if (choice.handler === 'placeCounter') return counterPick(state, me, choice);
  if (choice.handler === 'rosaEnergy') return rosaPick(state, me, choice).energy;
  if (choice.handler === 'rosaTarget') return rosaPick(state, me, choice).target;
  if (choice.handler === 'crushingHammer') return hammerPick(state, me, choice);
  if (choice.handler === 'slightShiftEnergy') {
    // The Energy that leaves the Tera Active unable to attack under Nighttime Mine, else as Crushing Hammer.
    const at = disarmIndex(state, me);
    const index = choice.options.findIndex(
      (option) => option.kind === 'energy' && option.slot === 'active' && option.index === at,
    );
    return index >= 0 ? [index] : hammerPick(state, me, choice);
  }
  if (choice.handler === 'slightShiftTarget') {
    // To the Pokemon least able to use it: no attack it then pays, not Tera, fewest Energy.
    const side = state.players[other(me)];
    const scored = choice.options.flatMap((option, index) => {
      if (option.kind !== 'pokemon') return [];
      const pokemon = option.slot === 'active' ? side.active : side.bench[option.slot as number];
      if (!pokemon) return [];
      return [
        {
          index,
          key: [
            bestPayable(state, pokemon),
            Number(isTera(pokemon.card)),
            pokemon.energyCards.length,
          ],
        },
      ];
    });
    scored.sort((a, b) => {
      const at = a.key.findIndex((value, i) => value !== b.key[i]);
      return at < 0 ? 0 : a.key[at] - b.key[at];
    });
    if (scored.length > 0) return [scored[0].index];
  }
  if (choice.handler === 'recoverToHand' && choice.source === 'Miracle Headset') {
    return headsetChoice(state, me, choice);
  }
  if (choice.handler === 'discardToHand') return recoverPicks(state, me, plan, choice);
  if (choice.handler === 'adrenaTarget') return adrenaPick(state, me, plan, choice);
  if (choice.handler === 'adrenaSource') return adrenaSourcePick(state, me, plan, choice);
  if (
    choice.handler === 'attachFromDiscard' &&
    (choice.source === 'Wondrous Patch' || choice.source === "N's PP Up")
  ) {
    // To an attacker already evolved and short of Energy (Alakazam before Clefairy ex), not one still on the way.
    const ready = choice.options
      .map((option, index) => {
        if (option.kind !== 'pokemon' || typeof option.slot !== 'number') return null;
        const pokemon = state.players[me].bench[option.slot];
        const rank = attackerRank(plan, pokemon.card.name);
        const goal = energyGoal(state, plan, pokemon);
        const blocked = Number(attackBlock(state, pokemon) !== null);
        // (N's PP Up: the one it readies first.)
        const short = choice.source === "N's PP Up" ? (goal?.short ?? 0) : 0;
        return rank !== null && goal?.short ? { index, rank, blocked, short } : null;
      })
      .filter(
        (entry): entry is { index: number; rank: 0 | 1; blocked: number; short: number } =>
          entry !== null,
      )
      .sort((a, b) => a.blocked - b.blocked || a.rank - b.rank || a.short - b.short);
    if (ready.length > 0) return [ready[0].index];
    // Otherwise to one on the way to an attacker (Zorua), not to a Pokemon that never attacks (N's Zekrom, the copy
    // source of Night Joker).
    // (N's PP Up only: Wondrous Patch keeps its own order.)
    // (One short of Energy: a Zorua, not the Zoroark ex beside it with its 2.)
    const onTheWay = choice.options.findIndex((option) => {
      if (option.kind !== 'pokemon' || typeof option.slot !== 'number') return false;
      const pokemon = state.players[me].bench[option.slot];
      if (choice.source === "N's PP Up" && !energyGoal(state, plan, pokemon)?.short) return false;
      const name = pokemon.card.name;
      return [...(plan.attackers?.main ?? []), ...(plan.attackers?.secondary ?? [])].some(
        (attacker) => attacker === name || preEvolutions(attacker).includes(name),
      );
    });
    if (onTheWay >= 0 && choice.source === "N's PP Up") return [onTheWay];
    // Wondrous Patch: where the plan's rules put a Basic Psychic Energy from the hand, in their order (a Benched
    // Slowpoke before Latias ex, the first Benched option).
    if (choice.source === 'Wondrous Patch') {
      const psychic = CARD_LIST_PSYCHIC();
      for (const rule of plan.attach ?? []) {
        if (rule.spot === 'active' || (rule.card && !matches(plan, rule.card, psychic))) continue;
        if (!holds(state, me, plan, rule.when)) continue;
        const open = choice.options.flatMap((option, index) => {
          if (option.kind !== 'pokemon' || typeof option.slot !== 'number') return [];
          const pokemon = state.players[me].bench[option.slot];
          return matches(plan, rule.to, pokemon.card.id) &&
            (rule.upTo === undefined || pokemon.energyCards.length < rule.upTo)
            ? [{ index, pokemon }]
            : [];
        });
        // (The one it readies first, as in `energyByRule`.)
        const fits =
          open.find(({ pokemon }) => readiesEvolution(state, me, plan, pokemon, psychic)) ?? open[0];
        if (fits) return [fits.index];
      }
    }
  }
  if (choice.handler === 'auraJab') {
    // To attackers short of Energy, main ones first (Riolu, Mega Lucario), then those whose attack costs 2 or
    // more (Makuhita on the way to Hariyama) before one that attacks with 1 (Solrock, which a manual attachment
    // readies), then the one closest to ready.
    const need = choice.options.map((option) => {
      if (option.kind !== 'pokemon' || typeof option.slot !== 'number') return null;
      return energyGoal(state, plan, state.players[me].bench[option.slot]);
    });
    // (One that falls on the Bench next turn takes the Energy with it.)
    const falls = choice.options.map(
      (option) =>
        option.kind === 'pokemon' &&
        typeof option.slot === 'number' &&
        snipedNext(state, me, state.players[me].bench[option.slot]),
    );
    const cheap = (goal: (typeof need)[number]) =>
      Number(!!goal && Math.max(0, ...goal.costs.map((cost) => cost.length)) <= 1);
    const order = need
      .map((goal, index) => ({ index, goal }))
      .sort(
        (a, b) =>
          Number(!a.goal?.short) - Number(!b.goal?.short) ||
          Number(falls[a.index]) - Number(falls[b.index]) ||
          (a.goal?.rank ?? 2) - (b.goal?.rank ?? 2) ||
          cheap(a.goal) - cheap(b.goal) ||
          (a.goal?.short ?? 9) - (b.goal?.short ?? 9),
      );
    return [order[0].index];
  }
  if (choice.handler === 'wallysCompassion') {
    const saved =
      wallyKeepsKnockOut(state, me, true) !== null
        ? 'active'
        : savedByHealing(state, me, { benchOnly: knockOutNow(state, me) });
    const index = choice.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === saved,
    );
    return index >= 0 ? [index] : null;
  }
  if (choice.handler === 'kieran') {
    // Both modes weighed: the switch when a Pokemon the plan wants Active waits on the Bench (the retreat having
    // failed, or Kieran would not be played), otherwise the damage, which only counts if the Active can attack.
    const labels = choice.options.map((option) => (option.kind === 'mode' ? option.label : ''));
    const switchAt = labels.findIndex((label) => /^Switch/.test(label));
    const boostAt = labels.findIndex((label) => /damage/.test(label));
    const wanted = wantedSwap(state, me, plan, { trapped: isTrapped(state, me) });
    if (switchAt >= 0 && wanted !== null) return [switchAt];
    return [boostAt >= 0 ? boostAt : 0];
  }
  if (
    choice.handler === 'switchOwn' &&
    (choice.source === 'Switch' || choice.source === 'Kieran')
  ) {
    // (Switch has been played: a stuck Slowking goes to Kangaskhan, read as before it.)
    const target =
      (choice.source === 'Switch' ? switchUnstick({ ...state, pendingChoice: null }, me) : null) ??
      wantedSwap(state, me, plan, { trapped: isTrapped(state, me) }) ??
      switchTarget(state, me, plan);
    const index = choice.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === target,
    );
    return index >= 0 ? [index] : null;
  }
  return null;
}

/** Whether this Pokemon can retreat for nothing (an Air Balloon, say). */
export const retreatsFree = (state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean =>
  retreatCostOf(state, me, pokemon).cost === 0;

/** Counters a follow-up can still add next turn (Munkidori's Adrena-Brain moves 3). */
const FOLLOW_UP = 3;

interface CounterTarget {
  index: number;
  /** Counters still needed to Knock it Out. */
  need: number;
  prizes: number;
  hp: number;
}

/** The set of targets that `left` counters can Knock Out for the most Prizes, then with the fewest counters. */
function bestKnockOuts(
  targets: CounterTarget[],
  left: number,
): { chosen: CounterTarget[]; score: number } {
  let best: CounterTarget[] = [];
  let bestScore = 0;
  const walk = (at: number, chosen: CounterTarget[], cost: number, prizes: number) => {
    const score = prizes * 100 - cost;
    if (prizes > 0 && score > bestScore) {
      best = chosen;
      bestScore = score;
    }
    for (let i = at; i < targets.length; i += 1) {
      if (cost + targets[i].need <= left)
        walk(i + 1, [...chosen, targets[i]], cost + targets[i].need, prizes + targets[i].prizes);
    }
  };
  walk(0, [], 0, 0);
  return { chosen: best, score: bestScore };
}

/**
 * Which target the next damage counter goes on, with `left` to place: the set that the counters can Knock Out for
 * the most Prizes, finished one after the other (closest to falling first); when none can be taken, the one
 * closest to falling for its Prizes, so a later spread or attack finishes it.
 */
function bestCounterTarget(targets: CounterTarget[], left: number): number | null {
  if (targets.length === 0) return null;
  const best = bestKnockOuts(targets, left).chosen;
  if (best.length > 0) return best.slice().sort((a, b) => a.need - b.need)[0].index;
  // No Knock Out this turn: spread, so next turn's counters finish several. Each counter goes to the most
  // valuable target not yet within reach of a follow-up (`FOLLOW_UP` counters: Munkidori's 3), then the rest.
  const byValue = (a: CounterTarget, b: CounterTarget) => a.hp / a.prizes - b.hp / b.prizes;
  const open = targets.filter((target) => target.need > FOLLOW_UP);
  return (open.length > 0 ? open : targets).slice().sort(byValue)[0].index;
}

/** The damage the bot's Active could still do this turn with its best usable attack (0 if none). */
function attackStillToCome(state: GameState, me: PlayerId): number {
  if (state.turnFlags.attacked) return 0;
  // With the turn's boosts (Black Belt's Training, Binding Mochi). Night Joker counts the Benched N's attacks it
  // copies (it prints 0).
  return Math.max(
    0,
    ...usableAttacks(state, me)
      .flatMap((entry) =>
        entry.attack.name === 'Night Joker'
          ? state.players[me].bench
              .filter((pokemon) => pokemon.card.name.startsWith("N's "))
              .flatMap((pokemon) =>
                (pokemon.card.attacks ?? []).map((attack) => ({ attack, source: pokemon })),
              )
          : [entry],
      )
      .map((entry) => estimateAttackDamage(state, me, entry, 'active')),
  );
}

function counterTargets(
  state: GameState,
  me: PlayerId,
  choice: PendingChoice,
  activeHelp: number,
  activeBudget = 99,
): CounterTarget[] {
  return choice.options.flatMap((option, index) => {
    if (option.kind !== 'pokemon') return [];
    const side = state.players[other(me)];
    const pokemon = option.slot === 'active' ? side.active : side.bench[option.slot];
    if (!pokemon) return [];
    // One with enough damage to be Knocked Out already (the counters land one at a time, the Knock Outs come
    // after) takes no more: a counter there is wasted.
    if (remainingHp(pokemon, state) <= 0) return [];
    // Adrena-Brain's counters go where they land, not on a Pokemon they are prevented on (Hide 'n' Sneak, Battle Cage):
    // Dragapult vs Dhelmise seed 1004 put them on a Poltchageist three turns running.
    if (
      choice.handler === 'adrenaTarget' &&
      countersPreventedReason(state, me, other(me), option.slot, pokemon, null) !== null
    )
      return [];
    const hp = remainingHp(pokemon, state) - (option.slot === 'active' ? activeHelp : 0);
    const need = Math.max(1, Math.ceil(hp / 10));
    return [
      {
        index,
        // (The Active can only take counters from `activeBudget`: a spread to come can't reach it.)
        need: option.slot === 'active' && need > activeBudget ? 999 : need,
        prizes: (pokemon.card.prizeValue ?? 1) + (growsIntoThreat(state, me, pokemon) ? 1 : 0),
        hp: Math.max(1, hp),
      },
    ];
  });
}

/**
 * The user: with no Knock Out to take, a big Pokemon is brought down to the key attack's damage (200), for a
 * Boss's Orders to finish later: the most Prizes the counters left can get there, then the closest. Null: none.
 */
function bigSetup(
  state: GameState,
  me: PlayerId,
  targets: CounterTarget[],
  left: number,
): number | null {
  const plan = planFor(state, me);
  const reach = state.players[me].active?.card.attacks?.find(
    (attack) => attack.name === plan?.keyAttack?.attack,
  )?.damage;
  if (!reach || targets.some((target) => target.need <= left)) return null;
  const short = (target: CounterTarget) => Math.ceil((target.hp - reach) / 10);
  const rank = (target: CounterTarget) =>
    short(target) <= left ? 1000 + target.prizes * 100 - short(target) : -short(target);
  const big = targets.filter((target) => target.hp > reach);
  return big.sort((a, b) => rank(b) - rank(a))[0]?.index ?? null;
}

/** An Ability that moves damage counters from its owner's Pokemon onto the other side's (Munkidori's Adrena-Brain). */
export const COUNTER_MOVER = /move .*damage counters from 1 of your Pok.mon to 1 of your opponent's/;

/** The opponent's deck can move damage counters back onto the bot's Pokemon. */
const movesCountersBack = (state: GameState, me: PlayerId): boolean =>
  threatCards(state, me).some((card) =>
    card.abilities?.some((ability) => COUNTER_MOVER.test(ability.effect)),
  );

/**
 * The user: against a deck with Munkidori, counters left on the opponent's Bench are fuel for its Adrena-Brain
 * to move back. So when the Active is Knocked Out this turn and the counters left can't Knock Out another Benched
 * Pokemon, they go on one that is already Knocked Out (overkill), leaving nothing to move back. Null otherwise.
 */
function overloadPick(
  state: GameState,
  me: PlayerId,
  choice: PendingChoice,
  targets: CounterTarget[],
  left: number,
): number | null {
  const side = state.players[other(me)];
  if (!side.active || remainingHp(side.active, state) > 0) return null;
  if (targets.some((target) => target.need <= left)) return null;
  if (!movesCountersBack(state, me)) return null;
  const index = choice.options.findIndex((option) => {
    if (option.kind !== 'pokemon' || option.slot === 'active') return false;
    const pokemon = side.bench[option.slot];
    return !!pokemon && remainingHp(pokemon, state) <= 0;
  });
  return index >= 0 ? index : null;
}

/** Phantom Dive's counters, one at a time (Benched Pokemon only). */
function counterPick(state: GameState, me: PlayerId, choice: PendingChoice): number[] | null {
  const left = Number(choice.data?.left ?? 0);
  const targets = counterTargets(state, me, choice, 0);
  const index =
    left > 0
      ? (overloadPick(state, me, choice, targets, left) ??
        bigSetup(state, me, targets, left) ??
        bestCounterTarget(targets, left))
      : null;
  return index === null ? leastWasted(state, me, choice) : [index];
}

/**
 * With an attack ready that also hits a Pokemon of our choice (Jetting Blow's 50 to the Bench), the target that makes
 * for the most Prizes from these counters, that attack and a Freezing Shroud at the Checkup together: each target is
 * tried on the board. Null when no target adds a Prize.
 */
function counterForSnipe(
  state: GameState,
  me: PlayerId,
  choice: PendingChoice,
  left: number,
): number | null {
  if (state.turnFlags.attacked) return null;
  const attacks = usableAttacks(state, me);
  if (
    !attacks.some(
      ({ attack, source }) => ATTACK_EFFECTS[`${source.card.name}|${attack.name}`]?.chosen,
    )
  )
    return null;
  const foe = other(me);
  const most = (board: GameState) =>
    Math.max(0, ...attacks.map((entry) => attackOutcome(board, me, entry).prizes));
  const without = most(state);
  const scored = choice.options.flatMap((option, index) => {
    if (option.kind !== 'pokemon') return [];
    const side = state.players[foe];
    const pokemon = option.slot === 'active' ? side.active : side.bench[option.slot];
    if (!pokemon) return [];
    const hp = remainingHp(pokemon, state);
    const drain = shroudDamage(state, pokemon);
    if (hp <= drain) return [];
    const fallsNow = hp <= 10 * left;
    const hit = { ...pokemon, damageCounters: pokemon.damageCounters + left };
    const board: GameState = {
      ...state,
      players: {
        ...state.players,
        [foe]:
          option.slot === 'active'
            ? { ...side, active: hit }
            : {
                ...side,
                // (One the counters Knock Out is gone before the attack.)
                bench: side.bench.flatMap((p, i) =>
                  i !== option.slot ? [p] : fallsNow ? [] : [hit],
                ),
              },
      },
    };
    const prizes =
      (option.slot !== 'active' && fallsNow ? knockOutPrizes(state, pokemon, false) : 0) +
      most(board);
    return prizes > without ? [{ index, prizes, need: hp }] : [];
  });
  return scored.sort((a, b) => b.prizes - a.prizes || a.need - b.need)[0]?.index ?? null;
}

/**
 * Adrena-Brain's counters, which all go to 1 Pokemon: the one that makes for the most Prizes (the Active counting
 * the attack still to come this turn, the Bench the spread still to come), otherwise where the next spread
 * finishes it.
 */
function adrenaPick(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
): number[] | null {
  const left = Number(choice.data?.left ?? 0);
  if (left <= 0) return null;
  if (choice.min === 0) {
    const from = choice.data?.slot as 'active' | number;
    const source = from === 'active' ? state.players[me].active : state.players[me].bench[from];
    if (source && movableCounters(plan, source) === 0) return []; // Done
  }
  if (choice.options.length === 1) return [0]; // the Pokemon the first counter went to
  const withSnipe = counterForSnipe(state, me, choice, left);
  if (withSnipe !== null) return [withSnipe];
  // The key attack's spread still to come this turn (Phantom Dive's 6) is planned together with these counters,
  // so Munkidori's 3 and the spread's 6 Knock Out an 80-HP Riolu between them.
  const active = state.players[me].active;
  const spread =
    plan.keyAttack?.spread &&
    active?.card.name === plan.keyAttack.pokemon &&
    !state.turnFlags.attacked &&
    keyAttackThisTurn(state, me, plan, active)
      ? plan.keyAttack.spread
      : 0;
  const onBench = (target: CounterTarget) => {
    const option = choice.options[target.index];
    return option.kind === 'pokemon' && option.slot !== 'active';
  };
  const help = attackStillToCome(state, me);
  const all = counterTargets(state, me, choice, help, left);
  // The turn's attack Knocks Out their Active without these counters: there they are wasted, so they go to the Bench
  // (Dragapult misplay review, 2026-12-24: the most frequent one, 10 of 24 games).
  const front = state.players[other(me)].active;
  const falls = !!front && help >= remainingHp(front, state);
  const benched = falls ? all.filter((target) => onBench(target)) : all;
  const targets = benched.length > 0 ? benched : all;
  // The Prizes with these counters on `target` and the spread placed best after them (on the Bench only).
  const score = (target: CounterTarget) => {
    const rest = targets.filter((entry) => entry !== target && onBench(entry));
    const need = target.need - left;
    if (need <= 0) return target.prizes * 100 + bestKnockOuts(rest, spread).score;
    return bestKnockOuts(onBench(target) ? [...rest, { ...target, need }] : rest, spread).score;
  };
  const ranked = targets
    .map((target) => ({ target, score: score(target) }))
    .sort((a, b) => b.score - a.score || a.target.need - b.target.need);
  // (Against a deck with Munkidori, counters left on the Bench are fuel for its Adrena-Brain: when they add no Knock Out
  // there, they stay on the falling Active. The user's rule, see `overloadPick`.)
  const onFalling = all.find((target) => !onBench(target));
  if (targets !== all && onFalling && movesCountersBack(state, me)) {
    const prizes = (value: number) => Math.ceil(value / 100);
    if (prizes(ranked[0].score) <= prizes(bestKnockOuts(targets, spread).score))
      return [onFalling.index];
  }
  const index =
    ranked.length > 0 && ranked[0].score > 0
      ? ranked[0].target.index
      : bestCounterTarget(targets, left + spread);
  return index === null ? leastWasted(state, me, choice) : [index];
}

/**
 * Where Adrena-Brain takes its counters from: the Pokemon worth most to save (its Prizes, then an attacker),
 * then the most damaged.
 */
function adrenaSourcePick(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
): number[] | null {
  const scored = choice.options.flatMap((option, index) => {
    if (option.kind !== 'pokemon') return [];
    const side = state.players[me];
    const pokemon = option.slot === 'active' ? side.active : side.bench[option.slot];
    if (!pokemon) return [];
    const counters = movableCounters(plan, pokemon);
    const left = remainingHp(pokemon, state);
    const falls = left <= 30 ? 1 : 0;
    // Saved: the opponent could Knock it Out next turn now, and not once these counters are moved off it.
    const threat = threatTo(state, me, pokemon);
    const saved = threat >= left && threat < left + counters * 10 ? 1 : 0;
    return [
      {
        index,
        key: [
          Number(counters > 0),
          saved * (pokemon.card.prizeValue ?? 1),
          falls * (pokemon.card.prizeValue ?? 1),
          counters,
          pokemon.card.prizeValue ?? 1,
        ],
      },
    ];
  });
  if (scored.length === 0) return null;
  scored.sort((a, b) => {
    const at = a.key.findIndex((value, i) => value !== b.key[i]);
    return at < 0 ? 0 : b.key[at] - a.key[at];
  });
  return [scored[0].index];
}

/**
 * What to take back from the discard pile, as many as the card allows (Lana's Aid: 3; Energy Retrieval: 2). One at a
 * time, each judged with the ones before it in hand, and past the first only one that has a use. (Starmie Froslass
 * game 9 turn 6: Lana's Aid took an Applin and left the Goldeen and the Grass Energy.)
 */
function recoverPicks(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
): number[] | null {
  const first = recoverPick(state, me, plan, choice);
  if (!first || choice.max <= 1) return first;
  const discard = state.players[me].discard;
  const cardAt = (index: number) => {
    const option = choice.options[index];
    return option.kind === 'discard' ? discard[option.index] : null;
  };
  const picks = [...first];
  while (picks.length < choice.max) {
    const taken = picks.flatMap((index) => cardAt(index) ?? []);
    const left = choice.options
      .map((_, index) => index)
      .filter((index) => !picks.includes(index) && cardAt(index) !== null);
    const side = state.players[me];
    const after: GameState = {
      ...state,
      players: { ...state.players, [me]: { ...side, hand: [...side.hand, ...taken] } },
    };
    const next = recoverPick(
      after,
      me,
      plan,
      { ...choice, options: left.map((index) => choice.options[index]) },
      taken.map((id) => CARD_DB[id].name),
    );
    if (!next) break;
    picks.push(left[next[0]]);
  }
  return withLastEnergy(state, me, plan, choice, picks);
}

/**
 * Those picks with a Basic Energy for the next attacker, in the last one's place when they are full: when the deck has none left
 * and the hand's, if any, is the one for this turn. (Festival Lead vs Mega Lucario seed 230003, turn 20: Lana's Aid took an
 * Applin, a Dipplin and a Grookey, and nothing could attack again.)
 */
function withLastEnergy(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
  picks: number[],
): number[] {
  const { active, bench, hand, deck, discard } = state.players[me];
  const isEnergy = (id: string) => CARD_DB[id].supertype === 'Energy';
  const cardAt = (index: number) => {
    const option = choice.options[index];
    return option.kind === 'discard' ? discard[option.index] : null;
  };
  const attackers = [active, ...bench].filter(
    (p) => !!p && growsInto(plan, p.card.name) !== null && !hasEnergyToAttack(state, p),
  );
  const held = hand.filter(isEnergy).length;
  if (attackers.length <= held || held > (state.turnFlags.energyAttached ? 0 : 1)) return picks;
  if (deck.some(isEnergy) || picks.some((index) => cardAt(index) !== null && isEnergy(cardAt(index)!))) return picks;
  const energy = choice.options.findIndex((_, index) => {
    const id = cardAt(index);
    return !!id && isBasicEnergy(id);
  });
  if (energy < 0) return picks;
  return [...picks.slice(0, choice.max - 1), energy];
}

/**
 * What to take back from the discard pile (Night Stretcher): the card that brings the key attack this turn
 * (`keyRecovery`), then a search preference that names this card in `from` (Fezandipiti ex after a Knock Out), then
 * a Pokemon that fills a place on the board this turn (`boardRecovery`). Otherwise: the Energy an attacker is
 * waiting on when none is in hand for the turn's attachment, else the Pokemon the board wants most, else any
 * Energy an attacker can use.
 */
function recoverPick(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
  taken?: string[],
): number[] | null {
  const player = state.players[me];
  const optionFor = (pick: (cardId: string) => boolean) =>
    choice.options.findIndex(
      (option) => option.kind === 'discard' && pick(player.discard[option.index]),
    );
  const key = keyRecovery(state, me, plan);
  const named = (plan.priorities?.search ?? []).filter(
    (entry) => entry.from?.includes(choice.source) && holds(state, me, plan, entry.when),
  );
  // A Grass for a Teal Dance that has none, rather than a Basic: the bot took a fourth Ogerpon, or a Bulbasaur, and nothing attacked
  // (Mega Venusaur vs Starmie Froslass seed 170001, turn 6; vs Alakazam Dudunsparce seed 170006, turn 11).
  const found = boardRecovery(state, me, plan);
  const dances = grassForDances(state, me) > 0 && !player.hand.some((id) => CARD_DB[id].name === 'Grass Energy');
  const grass = dances ? player.discard.find((id) => CARD_DB[id].name === 'Grass Energy') : undefined;
  // (An evolution comes first, and so does a Basic of the main attacker's line whose next stage is in hand: that Bulbasaur was a
  // Mega Venusaur ex under Forest of Vitality at once, and the win. Starmie Froslass seed 170004, turn 9.)
  const line =
    !!found &&
    (!!CARD_DB[found].evolvesFrom ||
      (growsInto(plan, CARD_DB[found].name)?.rank === 0 &&
        player.hand.some((id) => CARD_DB[id].evolvesFrom === CARD_DB[found].name)));
  const fire =
    plansBlasts(plan) && !!found && CARD_DB[found].name === "Ethan's Cyndaquil" && !taken && stretchesFire(state, me)
      ? player.discard.find((id) => CARD_DB[id].name === 'Fire Energy')
      : undefined;
  const board = fire ?? (grass && !line ? grass : found);
  for (const pick of [
    (id: string) => !!key && CARD_DB[id].name === CARD_DB[key].name,
    ...named.map((entry) => (id: string) => matches(plan, entry.card, id)),
    (id: string) => !!board && CARD_DB[id].name === CARD_DB[board].name,
  ]) {
    const index = optionFor(pick);
    if (index >= 0) return [index];
  }
  const energyInHand = player.hand.some((id) => CARD_DB[id].supertype === 'Energy');
  const slots = boardSlots(plan, state, me);
  const helps = (cardId: string) =>
    attackerEnergy(
      {
        ...state,
        turnFlags: { ...state.turnFlags, energyAttached: false },
        players: { ...state.players, [me]: { ...player, hand: [cardId] } },
      },
      me,
      plan,
    ) !== null;
  const scored = choice.options.flatMap((option, index) => {
    if (option.kind !== 'discard') return [];
    const cardId = player.discard[option.index];
    const card = CARD_DB[cardId];
    if (card.supertype === 'Energy') {
      if (!helps(cardId)) return [{ index, score: 6 }];
      return [{ index, score: energyInHand ? 3 : 0 }];
    }
    const want = boardWant(slots, card);
    return [{ index, score: want === null ? 5 : 1 + want / 100 }];
  });
  // (A further card of the same recovery: one with a use, and no second copy of a Pokemon.)
  if (taken) {
    const useful = scored.filter(({ index, score }) => {
      const option = choice.options[index];
      return (
        score < 5 &&
        option.kind === 'discard' &&
        (CARD_DB[player.discard[option.index]].supertype === 'Energy' ||
          !taken.includes(CARD_DB[player.discard[option.index]].name))
      );
    });
    scored.splice(0, scored.length, ...useful);
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => a.score - b.score);
  return [scored[0].index];
}

/**
 * Which opposing Energy a Crushing Hammer takes: one whose loss stops an attack that could be made, then from
 * the Pokemon worth the most Prizes, the Active before the Bench, the one that leaves no attack at all, and the one
 * with the most Energy (its build).
 */
function hammerPick(state: GameState, me: PlayerId, choice: PendingChoice): number[] | null {
  const side = state.players[other(me)];
  const scored = choice.options.flatMap((option, index) => {
    if (option.kind !== 'energy') return [];
    const pokemon = option.slot === 'active' ? side.active : side.bench[option.slot];
    if (!pokemon) return [];
    const without: PokemonInPlay = {
      ...pokemon,
      energyCards: pokemon.energyCards.filter((_, at) => at !== option.index),
    };
    // Stops an attack, or at least the strongest one (Mega Brave's 270 down to Aura Jab's 130).
    const stops = bestPayable(state, without) < bestPayable(state, pokemon) ? 1 : 0;
    // Of two Energy on the same Pokemon that both lower its best attack, the one that leaves it no attack at all
    // (Mega Garchomp Z ex with Fighting and Neo Upper Energy: Neo Upper alone still pays Dragon Avenger).
    const disarms = bestPayable(state, without) < 0 && bestPayable(state, pokemon) >= 0 ? 1 : 0;
    const key = [
      stops,
      pokemon.card.prizeValue ?? 1,
      option.slot === 'active' ? 1 : 0,
      disarms,
      pokemon.energyCards.length,
    ];
    return [{ index, key }];
  });
  if (scored.length === 0) return null;
  scored.sort((a, b) => {
    const at = a.key.findIndex((value, i) => value !== b.key[i]);
    return at < 0 ? 0 : b.key[at] - a.key[at];
  });
  return [scored[0].index];
}

/**
 * Whether this opposing Pokemon evolves into a Pokemon worth more Prizes that the opponent's list has (Riolu into
 * Mega Lucario ex): Knocking it Out now also takes their coming attacker away.
 */
function growsIntoThreat(state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean {
  const list = state.deckLists?.[other(me)];
  if (!list) return false;
  const own = pokemon.card.prizeValue ?? 1;
  return list.some((id) => {
    const card = CARD_DB[id];
    return card.evolvesFrom === pokemon.card.name && (card.prizeValue ?? 1) > own;
  });
}

/** With every target already Knocked Out by the counters so far: the one with the most HP left (none wasted on a
 * Pokemon that survives the turn being, at least, kept). Null for no Pokemon option. */
function leastWasted(state: GameState, me: PlayerId, choice: PendingChoice): number[] | null {
  const side = state.players[other(me)];
  const scored = choice.options.flatMap((option, index) => {
    if (option.kind !== 'pokemon') return [];
    const pokemon = option.slot === 'active' ? side.active : side.bench[option.slot];
    return pokemon ? [{ index, hp: remainingHp(pokemon, state) }] : [];
  });
  if (scored.length === 0) return null;
  scored.sort((a, b) => b.hp - a.hp);
  return [scored[0].index];
}

/** The most printed damage among the attacks this Pokemon has the Energy for (-1 for none). */
export function bestPayable(state: GameState, pokemon: PokemonInPlay): number {
  const energy = energyOn(state, pokemon);
  return Math.max(
    -1,
    ...(pokemon.card.attacks ?? []).map((attack) =>
      canPayCost(energy, attackCostOf(state, pokemon, attack)) ? attack.damage : -1,
    ),
  );
}

/**
 * Rosa's Encouragement (up to 2 basic Energy from the discard pile onto 1 Stage 2 Pokemon): the Energy and the
 * Pokemon that leave an attacker closest to its dearest attack (Phantom Dive, not Jet Headbutt), the Active
 * first among equals. As the picks for its two questions: the Energy (`rosaEnergy`), then the Pokemon
 * (`rosaTarget`, with the Energy already chosen).
 */
function rosaPick(
  state: GameState,
  me: PlayerId,
  choice: PendingChoice,
): { energy: number[] | null; target: number[] | null } {
  const side = state.players[me];
  // The user: a key-attack deck gives it only the key attack's types (not Darkness), and only to its key attacker.
  const plan = planFor(state, me);
  const keyed = plan?.keyAttack ? plan : null;
  const fits = (cardId: string) => !keyed || keyEnergy(keyed, cardId);
  const stage2 = [side.active, ...side.bench].flatMap((pokemon, at) =>
    pokemon &&
    pokemon.card.subtypes?.includes('Stage 2') &&
    (!keyed || pokemon.card.name === keyed.keyAttack!.pokemon)
      ? [{ pokemon, slot: at === 0 ? ('active' as const) : at - 1 }]
      : [],
  );
  const dearest = (pokemon: PokemonInPlay, cards: string[]) => {
    const energy = [
      ...energyOn(state, pokemon),
      ...cards.flatMap((id) => energyFrom(state, pokemon, id)),
    ];
    const costs = (pokemon.card.attacks ?? []).map((attack) =>
      attackCostOf(state, pokemon, attack),
    );
    return costs.length ? Math.max(...costs.map((cost) => shortfall(energy, cost))) : 99;
  };
  const best = (sets: { cards: string[]; picks: number[] }[]) => {
    let found: { picks: number[]; slot: 'active' | number; key: number[] } | null = null;
    for (const set of sets) {
      for (const { pokemon, slot } of stage2) {
        // (One the cards bring nothing comes last: not onto a Dragapult ex that is ready already.)
        const idle = dearest(pokemon, set.cards) < dearest(pokemon, []) ? 0 : 1;
        const key = [
          idle,
          dearest(pokemon, set.cards),
          slot === 'active' ? 0 : 1,
          -set.cards.length,
        ];
        if (!found || lexLess(key, found.key)) found = { picks: set.picks, slot, key };
      }
    }
    return found;
  };
  if (choice.handler === 'rosaEnergy') {
    const options = choice.options.flatMap((option, index) =>
      option.kind === 'discard' && fits(option.cardId) ? [{ index, cardId: option.cardId }] : [],
    );
    const sets: { cards: string[]; picks: number[] }[] = keyed
      ? options.map((option) => ({ cards: [option.cardId], picks: [option.index] }))
      : [];
    for (let i = 0; i < options.length; i += 1) {
      for (let j = i + 1; j < options.length; j += 1) {
        sets.push({
          cards: [options[i].cardId, options[j].cardId],
          picks: [options[i].index, options[j].index],
        });
      }
    }
    if (sets.length === 0) return { energy: null, target: null };
    return { energy: best(sets)?.picks ?? null, target: null };
  }
  const discardIds = String(choice.data?.indices ?? '')
    .split('|')
    .filter((entry) => entry !== '')
    .map((index) => side.discard[Number(index)])
    .filter((id): id is string => !!id);
  const found = best([{ cards: discardIds, picks: [] }]);
  const index = found
    ? choice.options.findIndex((option) => option.kind === 'pokemon' && option.slot === found.slot)
    : -1;
  return { energy: null, target: index >= 0 ? [index] : null };
}

/** Whether `a` comes before `b`, comparing entry by entry. */
function lexLess(a: number[], b: number[]): boolean {
  const at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && a[at] < b[at];
}
