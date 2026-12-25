import { CARD_DB, CARD_LIST } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canEvolve,
  canPayCost,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { attackEffectsPreventedReason, energyOn } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { GENERAL_STRATEGY } from './strategy/general';
import type { DeckStrategy } from './strategy/types';
import { threatCards } from './knowledge';
import { disarmer } from './matchup';
import { canFetch } from './canFetch';
import { holds } from './conditions';
import { attackerRank, hasEnergyToAttack } from './plan';

/**
 * Decks whose attack grows with the hand (Alakazam's Powerful Hand: 2 damage counters per card in hand). The
 * number of cards a Knock Out of the opponent's Active needs is the "KO count". Once the hand attacker is in play
 * the hand is hoarded: a card that leaves the hand without bringing others back is played only while the hand
 * stays at or above that count. Setting up has no floor (Psychic Draw refills the hand).
 */

/**
 * The opponent's Active is out of the hand attack's reach: its damage counters are an effect of an attack, which Mist
 * Energy, Rocky Fighting Energy on a Fighting Pokemon, Repelling Veil or Hide 'n' Sneak prevent. No hand is big enough
 * for it.
 */
export function handAttackBlocked(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  const them = other(me);
  const target = state.players[them].active;
  return (
    !!plan?.handAttack &&
    !!target &&
    attackEffectsPreventedReason(state, me, them, target) !== null
  );
}

/** Cards in hand that Knock Out the opponent's Active by the hand attack, or null with no hand attack or target. */
export function knockOutCount(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): number | null {
  const hand = plan?.handAttack;
  const target = state.players[other(me)].active;
  if (!hand || !target || handAttackBlocked(state, me, plan)) return null;
  // Damage counters are placed: Weakness, Resistance and damage reduction don't change them.
  const left = remainingHp(target, state);
  return Math.max(0, Math.ceil(left / hand.perCard));
}

/** The hand is short of the KO count. */
export function handShort(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  if (handAttackBlocked(state, me, plan)) return true;
  const needed = knockOutCount(state, me, plan);
  if (needed === null) return false;
  return state.players[me].hand.length < needed;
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
 * 1 when the Active hand attacker still needs its Energy and this turn's attachment (from the hand) is to give it,
 * else 0: that card leaves the hand before the attack.
 */
function energyFromHand(state: GameState, me: PlayerId, plan: DeckStrategy): number {
  const active = state.players[me].active;
  if (!active || active.card.name !== plan.handAttack!.pokemon || state.turnFlags.energyAttached)
    return 0;
  return active.energyCards.length < line(plan).cost ? 1 : 0;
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
  const known = knockOutCount(state, me, plan);
  if (known === null) return true;
  // The attacker's Energy still to come from the hand this turn leaves the hand too: one card more to hold.
  const count = known + energyFromHand(state, me, plan);
  const held = state.players[me].hand.length;
  // Digging: the draws to come this turn reach the Knock Out, so nothing else is spent on the way.
  return held - 1 >= (digging(state, me, plan) ? count : handFloor(held, count));
}

/** Cards a Supporter adds to the hand beyond itself (Dawn finds 3, Hilda 2). */
const SUPPORTER_GAIN: Record<string, number> = { Dawn: 2, Hilda: 1 };

/**
 * The cards the hand can still gain this turn, net of what is played for them: Run Away Draw (3 each), Enriching
 * Energy as the turn's attachment (4 for 1), an evolution with Psychic Draw onto something it can evolve (Kadabra
 * 2 for 1, Alakazam 3 for 1), and the best draw or search Supporter.
 */
export function drawsToCome(state: GameState, me: PlayerId): number {
  const side = state.players[me];
  let gain = 0;
  [side.active, ...side.bench].forEach((pokemon, index) => {
    (pokemon?.card.abilities ?? []).forEach((ability, which) => {
      const target = index === 0 ? 'active' : index - 1;
      if (
        ability.name === 'Run Away Draw' &&
        abilityUnavailableReason(state, me, target, which) === null
      ) {
        gain += Math.min(3, side.deck.length);
      }
    });
  });
  const hand = side.hand.map((id) => CARD_DB[id]);
  if (!state.turnFlags.energyAttached && hand.some((card) => card.name === 'Enriching Energy'))
    gain += 3;
  const spots: ('active' | number)[] = ['active', ...side.bench.map((_, index) => index)];
  const used = new Set<'active' | number>();
  for (const card of hand) {
    const draws = /evolve.*draw (\d)/i.exec(card.abilities?.map((a) => a.effect).join(' ') ?? '');
    if (!draws) continue;
    const spot = spots.find((at) => !used.has(at) && canEvolve(state, me, card.id, at));
    if (spot === undefined) continue;
    used.add(spot);
    gain += Number(draws[1]) - 1;
  }
  if (!state.turnFlags.supporterPlayed) {
    gain += Math.max(0, ...hand.map((card) => SUPPORTER_GAIN[card.name] ?? 0));
  }
  return gain;
}

/** Short of the Knock Out, with the draws to reach it this turn. */
export function digging(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  const count = knockOutCount(state, me, plan);
  if (count === null || !plan || !hoarding(state, me, plan)) return false;
  const held = state.players[me].hand.length;
  return held < count && held + drawsToCome(state, me) >= count;
}

/** The hand attacker's line, lowest stage first (Abra, Kadabra, Alakazam). */
function lineOf(plan: DeckStrategy): string[] {
  const { stage1, stage2 } = line(plan);
  return [stage1?.evolvesFrom, stage1?.name, stage2?.name].flatMap((name) => name ?? []);
}

/**
 * Where an Energy that draws (Enriching Energy) goes, best first: the Dunsparce line (Run Away Draw shuffles it back to
 * be played again), Clefairy ex (Full Moon Rondo uses the [C]), anyone else, and last the hand attacker's line, which
 * attacks for [P] and would need a second Energy.
 */
export function drawEnergyRank(plan: DeckStrategy, name: string): number {
  if (/Dunsparce/.test(name)) return 0;
  if (/Clefairy/.test(name)) return 1;
  const stage = lineOf(plan).indexOf(name);
  return stage < 0 ? 2 : 3 + stage;
}
/** The first `drawEnergyRank` of the hand attacker's line. */
const ON_THE_LINE = 3;

/** An Energy that draws as it is attached (Enriching Energy). */
export const drawsAttached = (cardId: string): boolean =>
  CARD_DB[cardId].supertype === 'Energy' && refills(cardId);

/** An Energy in hand that gives a Pokemon of the hand attacker's line its attack (a [P] for an Abra without one). */
function lineEnergyInHand(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const { active, bench, hand } = state.players[me];
  const names = lineOf(plan);
  return [active, ...bench].some(
    (p) =>
      p &&
      names.includes(p.card.name) &&
      !pays(state, plan, p, p.energyCards) &&
      hand.some((id) => CARD_DB[id].supertype === 'Energy' && pays(state, plan, p, [id])),
  );
}

/** Whether the Pokemon could pay the hand attack with these Energy cards on it. */
function pays(state: GameState, plan: DeckStrategy, pokemon: PokemonInPlay, energyCards: string[]) {
  const cost = line(plan).stage2?.attacks?.find((a) => a.name === plan.handAttack!.attack)?.cost;
  return !!cost && canPayCost(energyOn(state, { ...pokemon, energyCards }), cost);
}

/**
 * The mirror (user's rule): Mist Energy onto a hand attacker whose attack is paid, because it stops the counters of the
 * opponent's hand attack. The Active, or with `bench` a Benched one. Only while the hand can spare the card.
 */
export function mirrorMist(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  bench = false,
): Action | null {
  if (!plan?.handAttack || state.turnFlags.energyAttached) return null;
  const { pokemon: attacker } = plan.handAttack;
  const side = state.players[me];
  const isMist = (id: string) => CARD_DB[id].name === 'Mist Energy';
  const cardId = side.hand.find(isMist);
  if (!cardId || !maySpend(state, me, plan, cardId)) return null;
  if (!holds(state, me, plan, { count: attacker, in: 'remaining', of: 'opponent' })) return null;
  const spots: ('active' | number)[] = bench ? side.bench.map((_, index) => index) : ['active'];
  const target = spots.find((spot) => {
    const pokemon = spot === 'active' ? side.active : side.bench[spot];
    return (
      pokemon?.card.name === attacker &&
      !pokemon.energyCards.some(isMist) &&
      pays(state, plan, pokemon, pokemon.energyCards) &&
      canAttachEnergy(state, me, cardId, spot)
    );
  });
  return target === undefined ? null : { type: 'AttachEnergy', player: me, cardId, target };
}

/** Text that discards the other side's Energy (Crushing Hammer, an attack or Ability that does the same). */
const REMOVES_ENERGY =
  /discard (?!pile)[^.]*Energy(?: cards?)? (?:attached to|from) (?:all of |1 of )?your opponent's/i;

/** A card the opponent can still have discards the bot's Energy. */
export function energyRemovalLooms(state: GameState, me: PlayerId): boolean {
  return threatCards(state, me).some((card) =>
    [
      card.text,
      ...(card.attacks ?? []).map((attack) => attack.text),
      ...(card.abilities ?? []).map((ability) => ability.effect),
    ].some((text) => REMOVES_ENERGY.test(text ?? '')),
  );
}

/**
 * An Energy that does nothing for the Pokemon of the hand attacker's line it would go on: it doesn't pay for the hand
 * attack, or that is paid already. It is 20 damage more in hand. (A second one that pays is a spare against a deck that
 * discards Energy.)
 */
export function idleOnLine(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  action: Action | null,
): boolean {
  if (!plan?.handAttack || action?.type !== 'AttachEnergy') return false;
  const { active, bench } = state.players[me];
  const onto = action.target === 'active' ? active : bench[action.target];
  if (!onto || !lineOf(plan).includes(onto.card.name)) return false;
  if (!pays(state, plan, onto, [action.cardId])) return true;
  return pays(state, plan, onto, onto.energyCards) && !energyRemovalLooms(state, me);
}

/**
 * The turn's attachment as a draw: Enriching Energy (4 cards for 1), onto the best Pokemon for it (`drawEnergyRank`).
 * `more`: what can still come before the attachment. 'basic': a Basic in hand is about to be benched, which may be the
 * Dunsparce it belongs on. 'turn': the rest of the turn, so the attacker's line waits. 'none': this is the turn's last
 * chance, and the line takes it when nothing else is in play and no Energy in hand is of use to the line.
 */
export function digAttachment(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  more: 'basic' | 'turn' | 'none' = 'none',
): Action | null {
  if (!plan?.handAttack || state.turnFlags.energyAttached) return null;
  // While digging for the Knock Out; and while setting up, unless an Alakazam still needs its [P] (that comes
  // first): 4 cards build the board more than an Energy for a small attack (Super Psy Bolt). A Knock Out this turn
  // is found before this (see koPlan.ts).
  const dig = digging(state, me, plan);
  const side = state.players[me];
  const attacker = plan.handAttack.pokemon;
  const unpowered = [side.active, ...side.bench].some(
    (p) => p?.card.name === attacker && p.energyCards.length < line(plan).cost,
  );
  if (!dig && (unpowered || !holds(state, me, plan, { settingUp: true }))) return null;
  // The Active attacker without its Energy needs this turn's attachment to attack at all: no dig with it.
  if (side.active?.card.name === attacker && side.active.energyCards.length < line(plan).cost)
    return null;
  const cardId = side.hand.find(drawsAttached);
  if (!cardId) return null;
  const spots: ('active' | number)[] = [...side.bench.map((_, index) => index), 'active'];
  const [best] = spots
    .flatMap((target) => {
      const pokemon = target === 'active' ? side.active : side.bench[target];
      if (!pokemon || !canAttachEnergy(state, me, cardId, target)) return [];
      return [{ target, rank: drawEnergyRank(plan, pokemon.card.name) }];
    })
    .sort((a, b) => a.rank - b.rank);
  if (!best) return null;
  const attach: Action = { type: 'AttachEnergy', player: me, cardId, target: best.target };
  if (dig) return attach;
  if (best.rank > 0 && more === 'basic') return null;
  if (best.rank < ON_THE_LINE) return attach;
  const onAttacker = best.rank === drawEnergyRank(plan, attacker);
  return more !== 'none' || onAttacker || lineEnergyInHand(state, me, plan) ? null : attach;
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

/** Abilities that take the Active away (shuffled into the deck), and the cards each draws on the way. */
const ESCAPES: Record<string, number> = { 'Run Away Draw': 3, Teleporter: 0 };

/**
 * How the Active can step aside this turn without a hand card: an Ability that shuffles it away (Dudunsparce's
 * Run Away Draw, which also draws 3; Abra's Teleporter) or a retreat it can pay. Null when it can't.
 */
function escape(
  state: GameState,
  me: PlayerId,
  benchIndex: number,
): { action: Action; draws: number } | null {
  const active = state.players[me].active;
  if (!active) return null;
  for (const [index, ability] of (active.card.abilities ?? []).entries()) {
    const draws = ESCAPES[ability.name];
    if (draws === undefined || abilityUnavailableReason(state, me, 'active', index) !== null)
      continue;
    const drawn = Math.min(draws, state.players[me].deck.length);
    return {
      action: { type: 'UseAbility', player: me, target: 'active', abilityIndex: index },
      draws: drawn,
    };
  }
  return retreatUnavailableReason(state, me, benchIndex) === null
    ? { action: { type: 'Retreat', player: me, benchIndex }, draws: 0 }
    : null;
}

/** The hand attack's Stage 2 card, its Stage 1 and the attack's Energy cost. */
function line(plan: DeckStrategy) {
  const attack = plan.handAttack!;
  const stage2 = CARD_LIST.find(
    (card) => card.name === attack.pokemon && card.subtypes?.includes('Stage 2'),
  );
  const stage1 = stage2 && CARD_LIST.find((card) => card.name === stage2.evolvesFrom);
  const cost = stage2?.attacks?.find((a) => a.name === attack.attack)?.cost.length ?? 1;
  return { stage2, stage1, cost };
}

/** Energy the Pokemon is short of the attack, if this turn's attachment covers it (else null). */
function shortOf(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): number | null {
  const { hand } = state.players[me];
  if (pays(state, plan, pokemon, pokemon.energyCards)) return 0;
  const paid = hand.some(
    (id) =>
      CARD_DB[id].supertype === 'Energy' &&
      pays(state, plan, pokemon, [...pokemon.energyCards, id]),
  );
  return paid && !state.turnFlags.energyAttached ? 1 : null;
}

/**
 * Rare Candy into the hand attacker (Abra to Alakazam) is played only when it Knocks Out at once, and onto which
 * Basic (see `candyTarget`). The Basic is the Active, or a Benched one when the Active steps aside freely
 * (Dunsparce/Dudunsparce, Teleporter Abra, a retreat it can pay); it can pay the attack (with this turn's Energy if
 * need be); and the hand left after Candy, the Stage 2, Psychic Draw and the step aside reaches the KO count. A Stage 1
 * whose own attack Knocks Out (Kadabra's Super Psy Bolt on a Budew) is evolved into instead. Otherwise the Candy
 * waits and the line evolves through the Stage 1, which draws on each step.
 */
export function candyTarget(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): 'active' | number | null {
  if (!plan?.handAttack) return null;
  const { stage2, stage1 } = line(plan);
  const side = state.players[me];
  const target = state.players[other(me)].active;
  if (!stage2 || !stage1 || !target || !side.active) return null;
  if (handAttackBlocked(state, me, plan)) return null;
  const left = remainingHp(target, state);
  const activeAttack = Math.max(0, ...(stage1.attacks ?? []).map((a) => a.damage));
  const weak = target.card.weakness !== undefined && target.card.weakness === stage1.type ? 2 : 1;
  // The Stage 1's own attack Knocks Out: evolve into it instead.
  if (side.hand.some((id) => CARD_DB[id].name === stage1.name) && activeAttack * weak >= left)
    return null;
  const draws = stage2.abilities?.some((a) => /evolve.*draw 3/i.test(a.effect))
    ? Math.min(3, side.deck.length)
    : 0;
  const needed = Math.ceil(left / plan.handAttack.perCard);
  const fits = (pokemon: PokemonInPlay | null) =>
    !!pokemon && pokemon.card.name === stage1.evolvesFrom && pokemon.turnPlayed < state.turnNumber;
  const reaches = (pokemon: PokemonInPlay, extra: number) => {
    const short = shortOf(state, me, plan, pokemon);
    return short !== null && side.hand.length - 2 + draws + extra - short >= needed;
  };
  if (fits(side.active) && reaches(side.active!, 0)) return 'active';
  // A Benched Basic, with the most Energy first.
  const benched = side.bench
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(({ pokemon }) => fits(pokemon))
    .sort((a, b) => b.pokemon.energyCards.length - a.pokemon.energyCards.length);
  for (const { pokemon, index } of benched) {
    const away = escape(state, me, index);
    if (away && reaches(pokemon, away.draws)) return index;
  }
  return null;
}

export const mayCandy = (state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean =>
  !plan?.handAttack || candyTarget(state, me, plan) !== null;

/** A Basic about to take Rare Candy for a Knock Out doesn't evolve into the Stage 1 first. */
export const candyFirst = (
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  target: 'active' | number,
): boolean =>
  !!plan.handAttack &&
  CARD_DB[cardId].name === line(plan).stage1?.name &&
  ['Rare Candy', plan.handAttack.pokemon].every((name) =>
    state.players[me].hand.some((id) => CARD_DB[id].name === name),
  ) &&
  candyTarget(state, me, plan) === target;

/**
 * Elgyem + Nighttime Mine against a Tera attacker the main attackers can't Knock Out: a Benched Elgyem that can
 * Slight Shift the Active's Energy away comes up (the free escape first, see `escape`). Asked after the Knock Out
 * search found nothing; the promotion then picks Elgyem (`disarmer`).
 */
export function disarmStep(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): Action | null {
  if (!plan?.handAttack) return null;
  const active = state.players[me].active;
  if (!active || active.card.name === 'Elgyem') return null;
  const index = disarmer(state, me);
  return index === null ? null : (escape(state, me, index)?.action ?? null);
}

/**
 * A hand attacker set up on the Bench (Candied there) comes up when its hand Knocks Out: the Active steps aside
 * (see `escape`), then the promotion brings it up.
 */
export function stepAside(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): Action | null {
  if (!plan?.handAttack) return null;
  const side = state.players[me];
  const target = state.players[other(me)].active;
  if (!side.active || !target || side.active.card.name === plan.handAttack.pokemon) return null;
  if (handAttackBlocked(state, me, plan)) return null;
  const needed = Math.ceil(remainingHp(target, state) / plan.handAttack.perCard);
  for (const [index, pokemon] of side.bench.entries()) {
    if (pokemon.card.name !== plan.handAttack.pokemon) continue;
    const away = escape(state, me, index);
    const short = shortOf(state, me, plan, pokemon);
    if (away && short !== null && side.hand.length + away.draws - short >= needed)
      return away.action;
  }
  return null;
}

/** Who the hand attacker's Stage 1 goes back behind, best first (see `shelter`), or null. */
function pivotRank(plan: DeckStrategy, pokemon: PokemonInPlay): number | null {
  if (/Dunsparce/.test(pokemon.card.name)) return 0;
  if (pokemon.card.abilities?.some((ability) => ability.name === 'Teleporter')) return 1;
  if (lineOf(plan).includes(pokemon.card.name) || (pokemon.card.prizeValue ?? 1) > 1) return null;
  return 2;
}

/**
 * Out of the Active Spot when there is no Knock Out this turn (asked after the Knock Out search), to a pivot:
 * - the hand attacker's Stage 1 (Kadabra), to stay safe on the Bench and evolve, when the Energy on it pays;
 * - a 2-Prize Pokemon that is not one of the plan's attackers (Fezandipiti ex, left Active from the start), when
 *   the Energy on it pays or this turn's attachment completes the retreat (Enriching Energy first: it draws 4
 *   before the retreat discards it).
 * The pivot: the Dunsparce line, then Teleporter Abra, then another 1-Prize Pokemon outside the attacker's line.
 */
export function shelter(state: GameState, me: PlayerId, plan: DeckStrategy | null): Action | null {
  const side = state.players[me];
  if (!plan?.handAttack || !side.active) return null;
  const { stage1 } = line(plan);
  const active = side.active;
  const liability =
    (active.card.prizeValue ?? 1) >= 2 && attackerRank(plan, active.card.name) === null;
  if (active.card.name !== stage1?.name && !liability) return null;
  const pivots = side.bench
    .map((pokemon, index) => ({ index, rank: pivotRank(plan, pokemon) }))
    .filter((entry): entry is { index: number; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank);
  if (pivots.length === 0) return null;
  const pivot = pivots.find((entry) => retreatUnavailableReason(state, me, entry.index) === null);
  if (pivot) return { type: 'Retreat', player: me, benchIndex: pivot.index };
  if (!liability || state.turnFlags.energyAttached) return null;
  // This turn's Energy onto it, when that completes the retreat.
  const energy = side.hand
    .filter((id) => CARD_DB[id].supertype === 'Energy')
    .sort(
      (a, b) =>
        Number(CARD_DB[b].name === 'Enriching Energy') -
        Number(CARD_DB[a].name === 'Enriching Energy'),
    );
  for (const cardId of energy) {
    const attach: Action = { type: 'AttachEnergy', player: me, cardId, target: 'active' };
    const after = applyAction(state, attach);
    if (after === state || after.pendingSearch || after.pendingChoice) continue;
    if (pivots.some((entry) => retreatUnavailableReason(after, me, entry.index) === null))
      return attach;
  }
  return null;
}

/** The smallest deck Run Away Draw still draws from for the Knock Out (the plan's `uses` rule for Dudunsparce). */
const SHORT_DECK = 6;

/**
 * Who goes Active for a hand-attack deck, as a score to add to the usual one, or null to leave it to the usual promotion
 * (docs/ai/alakazam-dudunsparce.md, "Who is promoted"):
 *  - in the middle of the bot's own turn, whoever becomes a charged hand attacker this turn: the attacker itself, a
 *    Stage 1 that can evolve, an older Basic with Rare Candy. Not a Stage 1 that evolved this turn: it can only wait.
 *    With none of them, and nobody that attacks, the Pokemon the Stage 1 would go back behind (`shelter`): a charged Kadabra
 *    came up past a Benched Dunsparce and paid its Energy to change places with it (vs Dragapult seed 220001, turn 4);
 *  - with no hand attacker ready and none in hand, a secondary attacker with Energy on it, in front of a big Pokemon
 *    Weak to it (Lillie's Clefairy ex and Mega Lucario ex: 3 Prizes with one more Energy);
 *  - then, when nothing on the Bench takes a Prize as it is, a Pokemon that draws and clears itself off the Active Spot
 *    (Dudunsparce), to dig for the attacker.
 * With the attacker in hand the usual choice, the Stage 1 it evolves from, is the right one.
 */
export function handPromotion(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  index: number,
  takesPrize: () => boolean,
): number | null {
  if (!plan.handAttack) return null;
  const { stage2, stage1 } = line(plan);
  if (!stage2 || !stage1) return null;
  const { bench, hand, deck } = state.players[me];
  const pokemon = bench[index];
  const energy = hand.filter((id) => CARD_DB[id].supertype === 'Energy');
  const feeds = (p: PokemonInPlay, more: string[]) => {
    const attack = stage2.attacks?.find((a) => a.name === plan.handAttack!.attack);
    const attacker = { ...p, card: stage2, energyCards: [...p.energyCards, ...more] };
    return !!attack && canPayCost(energyOn(state, attacker), attack.cost);
  };
  const isCharged = (p: PokemonInPlay) => feeds(p, []);
  const inHand = hand.some((id) => CARD_DB[id].name === stage2.name);
  const resume = state.promotionResume?.kind;
  if (state.turn === me && (!resume || resume === 'continue')) {
    const candy = hand.some((id) => CARD_DB[id].name === 'Rare Candy');
    const stepOf = (p: PokemonInPlay): number => {
      const attach = !state.turnFlags.energyAttached && energy.some((id) => feeds(p, [id]));
      if (!isCharged(p) && !attach) return 0;
      const evolves = inHand && p.turnPlayed < state.turnNumber;
      if (p.card.name === stage2.name) return 3;
      if (p.card.name === stage1.name && evolves) return 2;
      return p.card.name === stage1.evolvesFrom && evolves && candy ? 1 : 0;
    };
    const step = stepOf(pokemon);
    if (step > 0) return 1.9e9 + step * 2e7 + (isCharged(pokemon) ? 1e7 : 0);
    const pivot = pivotRank(plan, pokemon);
    const attacks = (p: PokemonInPlay) =>
      attackerRank(plan, p.card.name) !== null && hasEnergyToAttack(state, p);
    if (pivot === null || pivot > 1 || takesPrize()) return null;
    // (Nor with a Kadabra that evolves this turn once the hand's search has found the Alakazam: it would pay to come up.)
    const found = hand.some(
      (id) =>
        // (`canPlayTrainer` says no to everything while the new Active is chosen.)
        !(CARD_DB[id].subtypes?.includes('Supporter') && state.turnFlags.supporterPlayed) &&
        deck.some((card) => CARD_DB[card].name === stage2.name && canFetch(id, card)),
    );
    const grows = (p: PokemonInPlay) =>
      found && p.card.name === stage1.name && p.turnPlayed < state.turnNumber;
    if (bench.some((p) => stepOf(p) > 0 || attacks(p) || grows(p))) return null;
    return 1.8e9 - pivot * 1e7;
  }
  const ready = bench.some(
    (p) => p.card.name === stage2.name && (isCharged(p) || energy.some((id) => feeds(p, [id]))),
  );
  // Between turns too, the attacker that is ready goes up before the Stage 1 that would have to evolve first.
  if (ready && state.turn !== me && !handAttackBlocked(state, me, plan)) {
    if (pokemon.card.name !== stage2.name) return null;
    if (isCharged(pokemon)) return 1.9e9;
    return energy.some((id) => feeds(pokemon, [id])) ? 1.89e9 : null;
  }
  if (ready || inHand) return null;
  const facing = state.players[other(me)].active;
  if (
    attackerRank(plan, pokemon.card.name) === 1 &&
    pokemon.energyCards.length > 0 &&
    facing &&
    (facing.card.prizeValue ?? 1) >= 2 &&
    facing.card.weakness === pokemon.card.type
  ) {
    return 1.85e9;
  }
  const clears = pokemon.card.abilities?.some((ability) => ability.name === 'Run Away Draw');
  return clears && deck.length >= SHORT_DECK && !takesPrize() ? 1.8e9 : null;
}
