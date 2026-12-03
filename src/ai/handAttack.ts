import { CARD_DB, CARD_LIST } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import { other, retreatUnavailableReason, type Action } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { GENERAL_STRATEGY } from './strategy/general';
import type { DeckStrategy } from './strategy/types';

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
  const count = knockOutCount(state, me, plan);
  return (
    count === null ||
    state.players[me].hand.length - 1 >= handFloor(state.players[me].hand.length, count)
  );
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
