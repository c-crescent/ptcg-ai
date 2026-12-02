import { cloneState } from '../engine/clone';
import { abilityKind } from './abilityKind';
import { CARD_DB } from '../cards/data';
import {
  canAttachTool,
  canAttack,
  canPlayTrainer,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { isDeadCard } from './fodder';
import { savedByHealing } from './threat';
import { isBasicEnergyOfType } from '../engine/helpers';
import { energyOn, retreatCostOf } from '../engine/passives';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { holds, matches } from './conditions';
import { attackOutcome } from './outcome';
import {
  attackerRank,
  boardSlots,
  boardWant,
  energyGoal,
  growsInto,
  hasEnergyToAttack,
  isDamaged,
  isLiability,
  noMoreOf,
} from './plan';
import { isExposed } from './prizeMap';
import {
  DISCARD_COST,
  gustTarget,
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
  const stepBack = shouldStepBack(state, me, plan, active);
  if (ready(state, plan, active) && !stepBack) return null;
  const liability = isLiability(plan, active.card);
  const unready = attackerRank(plan, active.card.name) !== null;
  const mustLeave = isExposed(state, me, plan, active) || (trapped && (liability || unready));
  const options = bench
    .map((pokemon, index) => ({
      index,
      pokemon,
      rank: ready(state, plan, pokemon) ? attackerRank(plan, pokemon.card.name)! : 2,
    }))
    .filter(({ pokemon, rank }) => {
      if (isExposed(state, me, plan, pokemon)) return false;
      // A damaged one steps back only for a healthy copy of itself.
      if (stepBack) {
        return rank < 2 && pokemon.card.name === active.card.name && !isDamaged(state, pokemon);
      }
      return rank < 2 || mustLeave;
    })
    .sort((a, b) => a.rank - b.rank);
  return options[0]?.index ?? null;
}

/**
 * How many more Energy the Active needs to retreat into the Pokemon the plan wants up (a set-up attacker), when
 * that is the only thing in the way; 0 otherwise.
 */
export function retreatShortfall(state: GameState, me: PlayerId, plan: DeckStrategy): number {
  const active = state.players[me].active;
  if (!active || state.turnFlags.retreated) return 0;
  const to = wantedSwap(state, me, plan);
  if (to === null || !retreatUnavailableReason(state, me, to)?.startsWith('Needs')) return 0;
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

/** A Pokemon Tool from hand, onto the first Pokemon the plan's attach rules name that can take it. */
export function toolToAttach(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { hand, active, bench } = state.players[me];
  const spots = [active, ...bench];
  for (const rule of plan.attach ?? []) {
    if (!holds(state, me, plan, rule.when)) continue;
    for (const cardId of hand) {
      if (rule.card && !matches(plan, rule.card, cardId)) continue;
      for (const [index, pokemon] of spots.entries()) {
        if (!pokemon || !matches(plan, rule.to, pokemon.card.id)) continue;
        const target = index === 0 ? 'active' : index - 1;
        if (canAttachTool(state, me, cardId, target)) {
          return { type: 'AttachTool', player: me, cardId, target };
        }
      }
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
  const kept = plan.board?.some((piece) => piece.card === card.evolvesFrom);
  if (!kept) return true;
  const slots = boardSlots(plan, state, me);
  if (slots.some((slot) => slot.card === card.name && slot.occupant !== slot.card)) return true;
  const evolved = evolvedCopy(state, me, cardId, target);
  if (card.abilities?.some((a) => a.name === 'Heave-Ho Catcher') && gustTarget(evolved, me)) {
    return true;
  }
  return target === 'active' && prizesNow(evolved, me) > prizesNow(state, me);
}

const copies = (ids: string[], name: string) =>
  ids.filter((id) => CARD_DB[id].name === name).length;

/** How readily a card in hand is given up: higher goes first. */
function discardScore(state: GameState, me: PlayerId, plan: DeckStrategy, cardId: string): number {
  const card = CARD_DB[cardId];
  const { hand, active, bench } = state.players[me];
  const inPlay = [active, ...bench].flatMap((p) => (p ? [p.card] : []));
  const duplicate = copies(hand, card.name) > 1;
  // Never the only Energy before this turn's attachment.
  const lastEnergy =
    card.supertype === 'Energy' &&
    !state.turnFlags.energyAttached &&
    hand.filter((id) => CARD_DB[id].supertype === 'Energy').length === 1;
  if (lastEnergy) return -30;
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
    if (boardWant(boardSlots(plan, state, me), card) !== null) return -20;
    // An attacker's next stage waits for the one in play.
    const awaited = !!growsInto(plan, card.name) && inPlay.some((p) => p.name === card.evolvesFrom);
    if (awaited && !duplicate) return -15;
    if (inPlay.some((p) => p.name === card.name)) return 80; // a spare piece of the setup
    return duplicate ? 50 : 0;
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
  if (matches(plan, { purpose: 'boost' }, cardId) && copies(hand, card.name) < 3) return -5;
  if (duplicate) return 40;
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
  return others.filter((id) => discardScore(state, me, plan, id) >= 0).length >= cost;
}

const DISCARD_CHOICES = ['ultraBallDiscard', 'secretBoxDiscard', 'tradeDiscard'];

/** The bot's picks where its plan has a say (discards, Aura Jab, Switch), or null. */
export function planPicks(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
): number[] | null {
  if (DISCARD_CHOICES.includes(choice.handler)) {
    // One at a time, so a second copy is judged after the first has gone.
    const hand = state.players[me].hand.slice();
    const left = choice.options.map((option, index) => ({ option, index }));
    const picks: number[] = [];
    const without = cloneState({ ...state, log: [] });
    without.players[me].hand = hand;
    while (picks.length < choice.min && left.length > 0) {
      const scored = left.map((entry) =>
        entry.option.kind === 'hand'
          ? discardScore(without, me, plan, entry.option.cardId)
          : -Infinity,
      );
      const best = scored.indexOf(Math.max(...scored));
      const [taken] = left.splice(best, 1);
      picks.push(taken.index);
      if (taken.option.kind === 'hand') hand.splice(hand.indexOf(taken.option.cardId), 1);
    }
    return picks;
  }
  if (choice.handler === 'auraJab') {
    // To attackers short of Energy, main ones first.
    const need = choice.options.map((option) => {
      if (option.kind !== 'pokemon' || typeof option.slot !== 'number') return null;
      return energyGoal(state, plan, state.players[me].bench[option.slot]);
    });
    const order = need
      .map((goal, index) => ({ index, goal }))
      .sort(
        (a, b) =>
          Number(!a.goal?.short) - Number(!b.goal?.short) ||
          (a.goal?.rank ?? 2) - (b.goal?.rank ?? 2) ||
          (a.goal?.short ?? 9) - (b.goal?.short ?? 9),
      );
    return [order[0].index];
  }
  if (choice.handler === 'wallysCompassion') {
    const saved = savedByHealing(state, me);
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
    const target =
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
