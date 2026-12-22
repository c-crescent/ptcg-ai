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
import { energyOn } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { GENERAL_STRATEGY } from './strategy/general';
import type { DeckStrategy } from './strategy/types';
import { disarmer } from './matchup';
import { holds } from './conditions';
import { attackerRank } from './plan';

/**
 * Decks whose attack grows with the hand (Alakazam's Powerful Hand: 2 damage counters per card in hand). The
 * number of cards a Knock Out of the opponent's Active needs is the "KO count". Once the hand attacker is in play
 * the hand is hoarded: a card that leaves the hand without bringing others back is played only while the hand
 * stays at or above that count. Setting up has no floor (Psychic Draw refills the hand).
 */

/** Cards in hand that Knock Out the opponent's Active by the hand attack, or null with no hand attack or target. */
export function knockOutCount(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): number | null {
  const hand = plan?.handAttack;
  const target = state.players[other(me)].active;
  if (!hand || !target) return null;
  // Damage counters are placed: Weakness, Resistance and damage reduction don't change them.
  const left = remainingHp(target, state);
  return Math.max(0, Math.ceil(left / hand.perCard));
}

/** The hand is short of the KO count. */
export function handShort(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  const needed = knockOutCount(state, me, plan);
  return needed !== null && state.players[me].hand.length < needed;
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

/**
 * While digging, the turn's attachment is Enriching Energy (4 cards for 1), onto a Pokemon that isn't the hand
 * attacker: a Dunsparce or Dudunsparce first (Run Away Draw shuffles it back to be played again).
 */
export function digAttachment(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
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
  const enriching = side.hand.find((id) => CARD_DB[id].name === 'Enriching Energy');
  if (!enriching) return null;
  const spots: ('active' | number)[] = [...side.bench.map((_, index) => index), 'active'];
  const at = (spot: 'active' | number) => (spot === 'active' ? side.active : side.bench[spot]);
  // The plan's order: the Dunsparce line, then Clefairy ex, then the rest (never the hand attacker).
  const rank = (name: string) => (/Dunsparce/.test(name) ? 0 : /Clefairy/.test(name) ? 1 : 2);
  const order = spots
    .filter((spot) => at(spot) && at(spot)!.card.name !== attacker)
    .sort((a, b) => rank(at(a)!.card.name) - rank(at(b)!.card.name));
  const target =
    order.find((spot) => canAttachEnergy(state, me, enriching, spot)) ??
    (dig
      ? spots.find((spot) => at(spot) && canAttachEnergy(state, me, enriching, spot))
      : undefined);
  return target === undefined
    ? null
    : { type: 'AttachEnergy', player: me, cardId: enriching, target };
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
function shortOf(state: GameState, me: PlayerId, energy: number, cost: number): number | null {
  const short = Math.max(0, cost - energy);
  const energyInHand = state.players[me].hand.some((id) => CARD_DB[id].supertype === 'Energy');
  if (short > 1 || (short === 1 && (state.turnFlags.energyAttached || !energyInHand))) return null;
  return short;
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
  const { stage2, stage1, cost } = line(plan);
  const side = state.players[me];
  const target = state.players[other(me)].active;
  if (!stage2 || !stage1 || !target || !side.active) return null;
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
  const reaches = (energy: number, extra: number) => {
    const short = shortOf(state, me, energy, cost);
    return short !== null && side.hand.length - 2 + draws + extra - short >= needed;
  };
  if (fits(side.active) && reaches(side.active!.energyCards.length, 0)) return 'active';
  // A Benched Basic, with the most Energy first.
  const benched = side.bench
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(({ pokemon }) => fits(pokemon))
    .sort((a, b) => b.pokemon.energyCards.length - a.pokemon.energyCards.length);
  for (const { pokemon, index } of benched) {
    const away = escape(state, me, index);
    if (away && reaches(pokemon.energyCards.length, away.draws)) return index;
  }
  return null;
}

export const mayCandy = (state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean =>
  !plan?.handAttack || candyTarget(state, me, plan) !== null;

/**
 * A hand attacker set up on the Bench (Candied there) comes up when its hand Knocks Out: the Active steps aside
 * (see `escape`), then the promotion brings it up.
 */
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

export function stepAside(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): Action | null {
  if (!plan?.handAttack) return null;
  const side = state.players[me];
  const target = state.players[other(me)].active;
  if (!side.active || !target || side.active.card.name === plan.handAttack.pokemon) return null;
  const { cost } = line(plan);
  const needed = Math.ceil(remainingHp(target, state) / plan.handAttack.perCard);
  for (const [index, pokemon] of side.bench.entries()) {
    if (pokemon.card.name !== plan.handAttack.pokemon) continue;
    const away = escape(state, me, index);
    const short = shortOf(state, me, pokemon.energyCards.length, cost);
    if (away && short !== null && side.hand.length + away.draws - short >= needed)
      return away.action;
  }
  return null;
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
  const { stage1, stage2 } = line(plan);
  const active = side.active;
  const liability =
    (active.card.prizeValue ?? 1) >= 2 && attackerRank(plan, active.card.name) === null;
  if (active.card.name !== stage1?.name && !liability) return null;
  const lineNames = [stage1?.evolvesFrom, stage1?.name, stage2?.name];
  const rank = (pokemon: PokemonInPlay) => {
    if (/Dunsparce/.test(pokemon.card.name)) return 0;
    if (pokemon.card.abilities?.some((ability) => ability.name === 'Teleporter')) return 1;
    if (lineNames.includes(pokemon.card.name) || (pokemon.card.prizeValue ?? 1) > 1) return null;
    return 2;
  };
  const pivots = side.bench
    .map((pokemon, index) => ({ index, rank: rank(pokemon) }))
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
 *    Stage 1 that can evolve, an older Basic with Rare Candy. Not a Stage 1 that evolved this turn: it can only wait;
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
    const attach = !state.turnFlags.energyAttached && energy.some((id) => feeds(pokemon, [id]));
    if (!isCharged(pokemon) && !attach) return null;
    const evolves = inHand && pokemon.turnPlayed < state.turnNumber;
    const candy = hand.some((id) => CARD_DB[id].name === 'Rare Candy');
    const name = pokemon.card.name;
    const step =
      name === stage2.name
        ? 3
        : name === stage1.name && evolves
          ? 2
          : name === stage1.evolvesFrom && evolves && candy
            ? 1
            : 0;
    return step === 0 ? null : 1.9e9 + step * 2e7 + (isCharged(pokemon) ? 1e7 : 0);
  }
  const ready = bench.some(
    (p) => p.card.name === stage2.name && (isCharged(p) || energy.some((id) => feeds(p, [id]))),
  );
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
