import { CARD_DB } from '../cards/data';
import { canAttack, retreatUnavailableReason } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { estimateAttackDamage } from '../engine/effects';
import type { GameState, PlayerId } from '../engine/types';
import { isBasicPokemon } from '../engine/helpers';
import { handLockReason } from '../engine/lasting';
import { holds } from './conditions';
import { benchCounterDamage } from './matchup';
import { wantedSwap } from './moves';
import { boardSlots, energyGoal, growsInto, noMoreOf, preEvolutions } from './plan';
import { DISCARD_COST, gustTarget, purposesOf, settingUp, usableAttacks } from './situation';
import type { DeckStrategy } from './strategy/types';

/**
 * Sequencing: the order a turn is played in. Thin the deck before drawing from it (search first, then draw),
 * search before paying a discard cost, use an Ability that works only from the Active Spot before that Pokemon
 * leaves it, and sequence everything toward the one card the turn needs.
 */

export { abilityKind, type AbilityKind } from './abilityKind';
export { canFetch } from './canFetch';
import { canFetch, searchBreadth, stacksDeck } from './canFetch';

/** "Once during your turn, if this Pokémon is in the Active Spot, you may use this Ability": moving it loses it. */
export const worksOnlyActive = (ability: { effect: string }): boolean =>
  // (Or draws less off it: Coin Bonus.)
  /if this Pok[eé]mon is in the Active Spot, (you may|draw 1 more)/i.test(ability.effect) &&
  // (Moving itself out of the way is what Teleporter is for.)
  !/shuffle it and all attached cards into your deck/i.test(ability.effect);

/** The one card the turn is waiting on, and which cards in the deck would be it. */
export interface Need {
  kind: 'basic' | 'opening' | 'gust' | 'boost' | 'switch' | 'evolution' | 'energy';
  finds: (cardId: string) => boolean;
}

const BOOST_REACH = 60;

const isSupporter = (id: string) => !!CARD_DB[id].subtypes?.includes('Supporter');
const isItem = (id: string) => !!CARD_DB[id].subtypes?.includes('Item');

const known = new WeakMap<GameState, Map<string, Need | null>>();

/**
 * The one card this turn is waiting on, or null, as the first of these that applies: a gust Supporter, when a
 * gust would take 2 or more Prizes (or win); a damage boost, when the attack falls a little short of a Knock
 * Out; a way to get a ready attacker Active, when retreating can't; the evolution of an attacker's Pokemon in
 * play; an Energy for an attacker that has none to get on with. Only a card that is in the deck and not
 * already in hand counts.
 */
export function neededCard(state: GameState, me: PlayerId, plan: DeckStrategy | null): Need | null {
  const key = `${me}`;
  const found = known.get(state)?.get(key);
  if (found !== undefined) return found;
  const need = work(state, me, plan);
  known.set(state, (known.get(state) ?? new Map()).set(key, need));
  return need;
}

/**
 * The card the opening is waiting on (see `DeckStrategy.opening`), while the board is being set up: the first
 * in the list that isn't in hand and is in the deck, and what finds it (a Supporter that searches for it, an
 * Item that finds that Supporter). Nothing once one of them is in hand: the way to the board is held. Nor with 2
 * or fewer Bench spaces left and one of its Items in hand (Poffin fills them: no Trolley is looked for).
 */
function openingNeed(state: GameState, me: PlayerId, plan: DeckStrategy | null): Need | null {
  if (!plan?.opening?.length || !settingUp(state, me)) return null;
  if (!holds(state, me, plan, plan.openingWhen)) return null;
  const { hand, deck, bench, benchLimit } = state.players[me];
  // (Nothing to set up a Bench for when it is full.)
  if (bench.length >= benchLimit) return null;
  const { opening } = plan;
  const heldItem = hand.some((id) => isItem(id) && opening.includes(CARD_DB[id].name));
  if (benchLimit - bench.length <= 2 && heldItem) return null;
  // (Under Itchy Pollen no Item can be played, and one of its Supporters is in hand: Petrel took Precious Trolley instead of
  // Brock's Scouting putting Genesect ex out. Mega Excadrill vs Dragapult seed 210000, turn 3.)
  if (
    handLockReason(state, me, 'Item') !== null &&
    hand.some((id) => isSupporter(id) && opening.includes(CARD_DB[id].name))
  )
    return null;
  for (const name of opening) {
    if (hand.some((id) => CARD_DB[id].name === name)) return null;
    const wanted = deck.filter((id) => CARD_DB[id].name === name);
    if (wanted.length === 0) continue;
    // A Supporter can be played unless one has been, or this is the first turn of the player who goes first.
    const supporterOpen =
      !state.turnFlags.supporterPlayed && !(state.turnNumber === 1 && state.firstPlayer === me);
    const finds = (id: string) =>
      CARD_DB[id].name === name ||
      (supporterOpen &&
        isSupporter(id) &&
        wanted.some((target) => canFetch(id, target)) &&
        // (Not the Supporter itself once it is in hand: it is played, not searched for.)
        !hand.some((held) => CARD_DB[held].name === CARD_DB[id].name));
    return { kind: 'opening', finds };
  }
  return null;
}

/**
 * A Basic the plan's board still wants (a copy attacker) that is in the deck, not in hand, with room on the Bench.
 * A search Item stays worth playing while the board lacks one.
 */
export function missingPiece(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): Need | null {
  const { hand, deck, bench, benchLimit } = state.players[me];
  if (!plan || bench.length >= benchLimit) return null;
  const slot = boardSlots(plan, state, me).find(
    (s) => s.occupant === null && !CARD_DB[s.card]?.evolvesFrom,
  );
  if (!slot) return null;
  const finds = (id: string) => CARD_DB[id].name === slot.card;
  return !hand.some(finds) && deck.some(finds) ? { kind: 'evolution', finds } : null;
}

function work(state: GameState, me: PlayerId, plan: DeckStrategy | null): Need | null {
  if (state.phase !== 'main' || state.turn !== me) return null;
  const opening = openingNeed(state, me, plan);
  if (opening) return opening;
  if (state.turnNumber === 1) return null;
  const { hand, deck, active, bench } = state.players[me];
  // Wanted, in the deck, and not already in hand.
  const missing = (kind: Need['kind'], finds: Need['finds']): Need | null =>
    !hand.some(finds) && deck.some(finds) ? { kind, finds } : null;

  if (
    !state.turnFlags.supporterPlayed &&
    gustTarget({ ...state, pendingChoice: null, pendingSearch: null }, me) !== null
  ) {
    const gust = missing(
      'gust',
      (id) =>
        isSupporter(id) &&
        purposesOf(id).includes('gust') &&
        // Giovanni moves our Active too, so the Active's gust is not his
        CARD_DB[id].name !== "Team Rocket's Giovanni",
    );
    if (gust) return gust;
  }

  const target = state.players[me === 'bot' ? 'player' : 'bot'].active;
  if (target && canAttack({ ...state, pendingChoice: null, pendingSearch: null }, me)) {
    const reach = Math.max(
      0,
      ...usableAttacks(state, me).map((entry) => estimateAttackDamage(state, me, entry, 'active')),
    );
    const short = remainingHp(target, state) - reach;
    if (reach > 0 && short > 0 && short <= BOOST_REACH) {
      const boost = missing('boost', (id) => isItem(id) && purposesOf(id).includes('boost'));
      if (boost) return boost;
    }
  }

  if (plan && active) {
    const to = wantedSwap(state, me, plan);
    if (to !== null && retreatUnavailableReason(state, me, to) !== null) {
      const swap = missing('switch', (id) => purposesOf(id).includes('switch'));
      if (swap) return swap;
    }
    const counters = benchCounterDamage(state, me);
    for (const name of plan.attackers?.main ?? []) {
      const inPlay = [active, ...bench].map((p) => p.card.name);
      const below = preEvolutions(name);
      // A Benched one on its way that the opponent's damage counters would Knock Out (Riolu under Phantom Dive)
      // still wants its evolution, though one is in play: it survives them (see `mayEvolve`).
      const hp = CARD_DB[[...hand, ...deck].find((id) => CARD_DB[id].name === name) ?? '']?.hp ?? 0;
      const threatened = bench.some(
        (p) =>
          below.includes(p.card.name) &&
          p.turnPlayed < state.turnNumber &&
          counters > 0 &&
          remainingHp(p, state) <= counters &&
          hp - p.damageCounters * 10 > counters,
      );
      if (
        (inPlay.includes(name) && !threatened) ||
        noMoreOf(state, me, plan, name) ||
        !growsInto(plan, name)
      )
        continue;
      if (!below.some((lower) => inPlay.includes(lower))) continue;
      // With only the Basic of a Stage 2 to hand (no Stage 1 in play or hand, no Rare Candy held), the Stage 2
      // can't be played yet: the turn waits on the Stage 1, or Rare Candy once the Stage 2 is held (Hilda took
      // Garchomp ex to a lone Gible; Petrel took Rare Candy with no Garchomp ex to play it on).
      const held = (card: string) => hand.some((id) => CARD_DB[id].name === card);
      const stuck =
        below.length > 1 && !inPlay.includes(below[0]) && !held(below[0]) && !held('Rare Candy');
      const evolve = missing('evolution', (id) =>
        stuck
          ? CARD_DB[id].name === below[0] || (held(name) && CARD_DB[id].name === 'Rare Candy')
          : CARD_DB[id].name === name || (below.length > 1 && CARD_DB[id].name === 'Rare Candy'),
      );
      if (evolve) return evolve;
    }
  }

  if (!state.turnFlags.energyAttached && !hand.some((id) => CARD_DB[id].supertype === 'Energy')) {
    const short = [active, ...bench].some(
      (p) => !!p && !!plan && (energyGoal(state, plan, p)?.short ?? 0) > 0,
    );
    if (short) return missing('energy', (id) => CARD_DB[id].supertype === 'Energy');
  }
  return null;
}

/**
 * A lone Active with an empty Bench and no Basic in hand needs a Basic before anything else (its Knock Out ends the
 * game): the Trainers that find one go first, and no other need puts its finder ahead of the usual order. Hilda
 * went ahead of Petrel for an Energy, and the lone Gible fell on turn 3 (gc-luc-3 game 271).
 */
function loneBasic(state: GameState, me: PlayerId): Need | null {
  const { bench, hand, deck } = state.players[me];
  const basic = (id: string) => isBasicPokemon(CARD_DB[id]);
  if (bench.length > 0 || hand.some(basic) || !deck.some(basic)) return null;
  return { kind: 'basic', finds: basic };
}

/** This Supporter finds the opening's first card, an Item that puts any number of Basics onto the Bench. */
const fillsBench = (state: GameState, me: PlayerId, plan: DeckStrategy | null, supporter: string): boolean =>
  isSupporter(supporter) &&
  state.players[me].deck.some(
    (id) =>
      CARD_DB[id].name === plan?.opening?.[0] &&
      isItem(id) &&
      /any number of [^.]*onto your Bench/i.test(CARD_DB[id].text ?? '') &&
      canFetch(supporter, id),
  );

/**
 * The Trainers to play, in order, with the need in mind: those whose search could find the needed card come
 * first (Items, then Supporters), and a Supporter that throws the hand away for a new one (Judge, Lillie) is
 * held back while one of them can find it instead.
 */
export function orderForNeed(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  ordered: string[],
): string[] {
  const need = loneBasic(state, me) ?? neededCard(state, me, plan);
  if (!need) return ordered;
  const targets = state.players[me].deck.filter(need.finds);
  const fetchers = ordered.filter(
    (id) =>
      // (Ciphermaniac's puts what it finds on top of the deck: no help this turn.)
      !stacksDeck(id) && targets.some((target) => canFetch(id, target)),
  );
  if (fetchers.length === 0) return ordered;
  const rest = ordered.filter(
    (id) => !fetchers.includes(id) && !purposesOf(id).includes('shuffleDraw'),
  );
  // Of two that find it, the narrower one first (Buddy-Buddy Poffin before Poké Pad), so the wider one is left for
  // what only it can find (games dpz-base 17 and 29: Poké Pad took a Dreepy, Poffin the next two, and no Pad was left
  // for the Drakloak). The paid ones still wait behind the free ones, as in `trainersToPlay`.
  const breadth = (id: string) => searchBreadth(id, state.players[me].deck);
  // A Supporter that brings the opening's Item for a whole Bench, ahead of one that finds a Basic or two: Brock's Scouting was
  // played with Petrel in hand and Precious Trolley in the deck (Mega Excadrill vs Mega Lucario seed 210005, turn 2).
  const filler =
    need.kind === 'basic' && !fetchers.some(isItem) && handLockReason(state, me, 'Item') === null
      ? ordered.find((id) => !isItem(id) && fillsBench(state, me, plan, id))
      : undefined;
  if (filler) return [filler, ...ordered.filter((id) => id !== filler)];
  const items = fetchers
    .filter(isItem)
    .sort((a, b) => Number(costsDiscards(a)) - Number(costsDiscards(b)) || breadth(a) - breadth(b));
  // A free look at the top of the deck may find it too: before the ones that discard for it, which paid with the Bug Catching Set
  // itself (Mega Venusaur vs Dragapult seed 170005, turn 2).
  const free = items.filter((id) => !costsDiscards(id));
  const paid = items.filter(costsDiscards);
  const looks = paid.length > 0 ? rest.filter((id) => CARD_DB[id].name === 'Bug Catching Set') : [];
  return [
    ...free,
    ...looks,
    ...paid,
    ...fetchers.filter((id) => !isItem(id)),
    ...rest.filter((id) => !looks.includes(id)),
  ];
}

const costsDiscards = (cardId: string) => CARD_DB[cardId].name in DISCARD_COST;
