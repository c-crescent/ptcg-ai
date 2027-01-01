import { giovanniPlays, headsetPicks, TRANSCEIVER, transceive } from './rocket';
import { CARD_DB, BOT_CARDS } from '../cards/data';
import {
  applyAction,
  canAttachEnergy,
  canAttachTool,
  canEvolve,
  canPlayBasicToBench,
  canPlayTrainer,
  other,
  retreatUnavailableReason,
  type Action,
  canPayCost,
} from '../engine/actions';
import { abilityUnavailableReason } from '../engine/abilities';
import { retreatCostOf, abilitiesActive, energyOn, attackCostOf } from '../engine/passives';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { cloneState } from '../engine/clone';
import { attackOutcome, compareOutcomes } from './outcome';
import { idleEnergy } from './idleEnergy';
import { keyAttackInReach, keyAttackOverGust } from './keyAttack';
import type { DeckStrategy } from './strategy/types';
import { attackerRank, isLateGame, lastingFirst, movableCounters, offType, planFor, preEvolutions, reservations, rulesFor } from './plan';
import { planPicks } from './moves';
import { OFF_ROUTE, targetEase, turnsToWin } from './prizeMap';
import { DISCARD_COST, purposesOf, usableAttacks, withAttachment } from './situation';
import { switchEpoch } from './exp';
import { holds, matches } from './conditions';
import { remainingHp } from '../engine/damage';
import { ATTACK_EFFECTS, rankTargets } from '../engine/effects';
import { drawEnergyRank, drawsAttached } from './handAttack';
import { threatCards } from './knowledge';
import { feathersReach, threatNextTurn, threatTo } from './threat';
import { inRollout } from './rollout';
import { energyFull } from './energyCap';
import { adventureOpen, kieranSwitches, recoversForLine } from './buddyLines';
import { firstPicks, searchChoices } from '../engine/search';
import { hasTag, isBasicEnergy, isBasicEnergyOfType, isBasicPokemon } from '../engine/helpers';

/**
 * The best Knock Out the bot can get this turn, looked for before anything else is spent: evolving,
 * attaching Energy, moving another Pokemon Active (retreat, Air Balloon, Switch), gusting (Boss's Orders,
 * Heave-Ho Catcher, Meowth ex fetching the Boss), boosts and a Stadium, tried together on copies of the game.
 * Nothing that draws or flips is tried. The line that takes the most (then spends the least) is followed one
 * move at a time, in that order, and then the attack.
 */

type Target = 'active' | number;
/** Where a gust comes from: Boss in hand or being fetched, Heave-Ho on evolving, or Meowth ex to fetch it. */
type GustSource = 'boss' | 'heave' | 'meowth';

export interface Line {
  prizes: number;
  wins: boolean;
  /** How much is spent: of two lines taking the same, the cheaper one. */
  cost: number;
  /** The moves before the attack, in order. */
  steps: Action[];
  /** The opposing Benched Pokemon to gust up, when the line gusts. */
  gust: number | null;
  source: GustSource | null;
  /** How easy the target is by the prize map (see `targetEase`): of lines taking the same, the lower. */
  ease: number;
  /** The Prizes the attacker gives up if the opponent's next turn Knocks it Out (0 when it survives). */
  gives: number;
  /** The attacker is Confused: half the time the attack fails. */
  shaky?: boolean;
  /** A gust onto the opponent's one main attacker line (see `denies` in `search`). */
  denies?: boolean;
  /** The attacker's own Prizes. */
  stake?: number;
  /** The Energy on the target: of two as easy, the charged one falls. */
  strips?: number;
  /** The main attackers it leaves with an attack paid for, in a `linesReady` deck (`leavesReady`). */
  ready?: number;
  /** The position the attack is made from (without the gust). */
  from?: GameState;
}

const BOSS = "Boss's Orders";

const find = (ids: string[], name: string) => ids.find((id) => CARD_DB[id].name === name);

/** The plan forbids playing this card now (a `never` rule that holds). The Knock Out search keeps to those. */
function forbidden(state: GameState, me: PlayerId, cardId: string): boolean {
  const plan = planFor(state, me);
  return (plan?.uses ?? []).some(
    (rule) =>
      rule.use === 'never' &&
      matches(plan!, rule.card, cardId) &&
      holds(state, me, plan!, rule.when),
  );
}

/** Whether Janine's Secret Art has an Energy left to find: it may be played without one, for nothing. */
export const janineFinds = (state: GameState, me: PlayerId): boolean =>
  state.players[me].deck.some((id) => CARD_DB[id].name === 'Darkness Energy');

/** One of each card name in the hand that passes. */
const distinct = (hand: string[], wanted: (id: string) => boolean) => [
  ...new Map(hand.filter(wanted).map((id) => [CARD_DB[id].name, id])).values(),
];

const spots = (state: GameState, me: PlayerId): Target[] => [
  ...(state.players[me].active ? ['active' as const] : []),
  ...state.players[me].bench.map((_, index) => index),
];

/** Every spot, the ones an `attach` rule reserves this Energy for first: of equal lines the first found is played. */
function reservedFirst(state: GameState, me: PlayerId, cardId: string): Target[] {
  const plan = planFor(state, me)!;
  const rules = reservations(plan).filter((rule) => matches(plan, rule.card!, cardId));
  const side = state.players[me];
  const wanted = (target: Target) => {
    const pokemon = target === 'active' ? side.active! : side.bench[target];
    return Number(rules.some((rule) => matches(plan, rule.to, pokemon.card.id)));
  };
  return spots(state, me).sort((a, b) => wanted(b) - wanted(a));
}

/** A `strict` attach rule keeps this Energy for another Pokemon (Darkness for Munkidori): Crispin put it on Mew ex. */
function reservedElsewhere(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  target: Target,
  cardId: string,
): boolean {
  const rules = reservations(plan).filter((rule) => rule.strict && matches(plan, rule.card!, cardId));
  const { active, bench } = state.players[me];
  const pokemon = target === 'active' ? active! : bench[target];
  return rules.length > 0 && !rules.some((rule) => matches(plan, rule.to, pokemon.card.id));
}

/**
 * How many main attackers this position leaves with an attack paid for next turn too (Ignition Energy is gone by then).
 * Of two lines for the same Prizes, a `linesReady` deck plays the one that leaves more: Crispin's Darkness and Psychic went
 * on Mew ex for its Knock Out of a Budew, with Mega Starmie ex a Water away from the same one (Starmie Froslass vs Dragapult
 * seed 250006, turn 3: +20.0 ± 7.0 points in 60 playouts), and an Ignition Energy went for Nebula Beam on a Beldum
 * (vs Mega Excadrill seed 250000, turn 3: +18.3 ± 6.0).
 */
function leavesReady(state: GameState, me: PlayerId, plan: DeckStrategy): number {
  return spots(state, me).filter((target) => {
    const { active, bench } = state.players[me];
    const pokemon = target === 'active' ? active! : bench[target];
    if (attackerRank(plan, pokemon.card.name) !== 0) return false;
    const lasting = {
      ...pokemon,
      energyCards: pokemon.energyCards.filter((id) => CARD_DB[id].name !== 'Ignition Energy'),
    };
    return (pokemon.card.attacks ?? []).some((attack) =>
      canPayCost(energyOn(state, lasting), attackCostOf(state, lasting, attack)),
    );
  }).length;
}

/** Where the turn's Energy is tried, in order: a `manualAttach` deck's attackers first (see `spare`), then the rest. */
function preferred(state: GameState, me: PlayerId): Target[] {
  const plan = planFor(state, me);
  const spare = plan?.manualAttach?.spare ?? [];
  const side = state.players[me];
  const rank = (target: Target) => {
    const name = (target === 'active' ? side.active : side.bench[target])?.card.name ?? '';
    return spare.includes(name) ? spare.indexOf(name) : spare.length;
  };
  return spots(state, me)
    .filter((target) => !unfed(state, me, plan, target))
    .sort((a, b) => rank(a) - rank(b));
}

/** Energy left on a Pokemon that never attacks, in a deck that plans its attachments by hand (`manualAttach`): Meowth ex. */
function strays(state: GameState, me: PlayerId, plan: DeckStrategy | null, target: Target): boolean {
  if (!plan?.manualAttach || !plan.switchForKnockOut) return false;
  const side = state.players[me];
  const pokemon = target === 'active' ? side.active : side.bench[target];
  return (
    !!pokemon &&
    !plan.manualAttach.spare.includes(pokemon.card.name) &&
    attackerRank(plan, pokemon.card.name) === null
  );
}

/** A Pokemon that a `switchForKnockOut` deck gives no Energy (`noEnergy`, Latias ex): no line charges it either. */
function unfed(state: GameState, me: PlayerId, plan: DeckStrategy | null, target: Target): boolean {
  if (energyFull(state, me, plan, target)) return true;
  if (!plan?.switchForKnockOut) return false;
  // (The user, 2026-12-25: only for the win. `chargesUnfed` drops the other lines.)
  if (canWinNow(state, me)) return false;
  const { active, bench } = state.players[me];
  const pokemon = target === 'active' ? active : bench[target];
  return !!pokemon && !!plan.noEnergy?.includes(pokemon.card.name);
}

/** The deck benches Meowth ex late in the game too (`neverHeldBack`). */
const meowthFreely = (plan: DeckStrategy | null): boolean => !!plan?.neverHeldBack?.includes('Meowth ex');

/** One attack may end the game: a Knock Out takes the last Prizes, or leaves the opponent no Pokemon. */
const canWinNow = (state: GameState, me: PlayerId): boolean =>
  state.players[me].prizes.length <= 3 || state.players[other(me)].bench.length === 0;

/** The moves from `from` to `to` put Energy on a Pokemon that a `switchForKnockOut` deck gives none (Latias ex). */
function chargesUnfed(from: GameState, to: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  if (!plan?.switchForKnockOut || !plan.noEnergy) return false;
  const count = (state: GameState) => {
    const { active, bench } = state.players[me];
    return [active, ...bench].reduce(
      (sum, p) => sum + (p && plan.noEnergy!.includes(p.card.name) ? p.energyCards.length : 0),
      0,
    );
  };
  return count(to) > count(from);
}

/**
 * The same for this Energy: one that draws, in a hand-attack deck, is tried on the Dunsparce line first and on the
 * attacker's own line last (of lines that do the same the first is kept: Enriching went on an Alakazam that had its [P]).
 */
function energyTargets(state: GameState, me: PlayerId, cardId: string): Target[] {
  const plan = planFor(state, me);
  const targets = preferred(state, me);
  if (!plan?.handAttack || !drawsAttached(cardId)) return targets;
  const side = state.players[me];
  const rank = (target: Target) =>
    drawEnergyRank(plan, (target === 'active' ? side.active! : side.bench[target]).card.name);
  return targets.sort((a, b) => rank(a) - rank(b));
}

/** The state after the move, or null when the engine refuses it. */
const after = (state: GameState, action: Action): GameState | null => {
  const next = applyAction(state, action);
  return next === state ? null : next;
};

interface Position {
  state: GameState;
  steps: Action[];
  cost: number;
  /** Where this turn's Energy went in this position. */
  charged?: Target;
  /** A Basic was benched from the hand for this line (`benchForKnockOut`): worth it for 2 or more Prizes. */
  benched?: boolean;
  /**
   * Basics benched to make up the numbers (`fill`): they get no Energy, and none is moved (the search would
   * try every Energy on every one of them).
   */
  filled?: boolean;
  /** Meowth ex was benched to fetch this line's Supporter (`meowthed`). */
  fetcher?: boolean;
  /** Benched for what it does at once, not to attack: Latias ex for the free retreat, Meowth ex for Crispin. */
  helper?: boolean;
  /** Only worth its cards when the line wins the game. */
  forWin?: boolean;
}

/** One of the Basics a `filled` position benched. */
const filler = (position: Position, me: PlayerId, target: Target): boolean =>
  !!position.filled &&
  target !== 'active' &&
  position.state.players[me].bench[target].turnPlayed === position.state.turnNumber;

/** What an Energy put where it is wasted adds to a line's cost: less than any card, enough to settle a tie. */
const WASTE = 0.03;

/** For an `energyForKnockOut` deck: this position, and each place Crispin's attached Energy can go (the other to hand). */
function crispined<T extends Position>(position: T, me: PlayerId): T[] {
  const { state } = position;
  const card = find(state.players[me].hand, 'Crispin');
  const plan = planFor(state, me);
  if (!plan?.energyForKnockOut || !card || !canPlayTrainer(state, me, card)) {
    return [position];
  }
  const play: Action = { type: 'UseTrainer', player: me, cardId: card };
  const asked = after(state, play);
  if (!asked?.pendingSearch) return [position];
  // Every pair of types (in name order, so the same line is found again once Crispin is asking: `crispinStep`).
  const choices = searchChoices(asked, asked.pendingSearch).filter((c) => c.valid);
  const types = [...new Map(choices.map((c) => [CARD_DB[c.cardId].name, c.index]))]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, index]) => index);
  const pairs =
    types.length < 2
      ? [types]
      : types.flatMap((first, i) => types.slice(i + 1).map((second) => [first, second]));
  const found = [position];
  // (With the turn's attachment made, the card that goes to the hand changes nothing: one try per attached card.)
  const tried = new Set<string>();
  for (const picks of pairs) {
    const pick: Action = { type: 'ResolveSearch', player: me, picks };
    const held = after(asked, pick);
    if (!held) continue;
    // With one type left in the deck there is nothing to attach: the card goes to the hand (for Golden Flame).
    if (!held.pendingAttach) {
      const steps = [...position.steps, play, pick];
      found.push({ ...position, state: held, steps, cost: position.cost + 1.2 });
    }
    held.pendingAttach?.cards.forEach((id, index) => {
      for (const target of reservedFirst(held, me, id)) {
        if (filler(position, me, target)) continue;
        if (unfed(held, me, plan, target)) continue;
        const key = `${id}|${target}`;
        if (state.turnFlags.energyAttached && tried.has(key)) continue;
        tried.add(key);
        const attach: Action = { type: 'ResolveAttach', player: me, card: index, target };
        const next = after(held, attach);
        if (!next || next.pendingAttach || next.pendingChoice || next.pendingSearch) continue;
        const steps = [...position.steps, play, pick, attach];
        // (Of lines that do the same, not the one with Crispin's Energy where it does nothing: a second Fire on a
        // Dragapult ex, vs Festival Lead seed 52000, turn 9.)
        const wasted =
          idleEnergy(held, me, target, id) || strays(held, me, plan, target) || reservedElsewhere(held, me, plan, target, id);
        const idle = wasted ? WASTE : 0;
        found.push({ ...position, state: next, steps, cost: position.cost + 1.2 + idle });
      }
    });
  }
  return found;
}

/**
 * Crispin's answer while it asks (which two Energy, then which one goes where): the ones its Knock Out line was
 * found with, read again from before it was played. Null without such a line.
 */
export function crispinStep(state: GameState, me: PlayerId): Action | null {
  const { pendingSearch, pendingAttach } = state;
  if ((pendingSearch ?? pendingAttach)?.source !== 'Crispin') return null;
  if (!planFor(state, me)?.energyForKnockOut) return null;
  const crispin = BOT_CARDS.find((c) => c.name === 'Crispin')!.id;
  const side = state.players[me];
  const before: GameState = {
    ...state,
    pendingSearch: null,
    pendingAttach: null,
    playZone: null,
    turnFlags: { ...state.turnFlags, supporterPlayed: false },
    players: {
      ...state.players,
      [me]: {
        ...side,
        hand: [...side.hand, crispin],
        deck: [...side.deck, ...(pendingAttach?.cards ?? [])],
      },
    },
  };
  const steps = turnLine(before, me)?.steps ?? [];
  const at = steps.findIndex((s) => s.type === 'UseTrainer' && s.cardId === crispin);
  const [, pick, attach] = at < 0 ? [] : steps.slice(at);
  if (pick?.type !== 'ResolveSearch') return null;
  // (The line may move other cards first, a search too: its deck is read as it is there, by card and not by place.)
  const asked = steps
    .slice(0, at + 1)
    .reduce<GameState | null>((position, step) => position && after(position, step), before);
  if (pendingSearch) {
    if (!asked) return null;
    const picks = pick.picks.map((i) => side.deck.indexOf(asked.players[me].deck[i]));
    return picks.includes(-1) ? null : { ...pick, picks };
  }
  if (attach?.type !== 'ResolveAttach') return null;
  // (The line may bench the Pokémon first, when Crispin wasn't played for it: it isn't there to attach to.)
  if (attach.target !== 'active' && !side.bench[attach.target]) return null;
  const wanted = asked && after(asked, pick)?.pendingAttach?.cards[attach.card];
  const card = pendingAttach!.cards.indexOf(wanted ?? '');
  return card < 0 ? null : { ...attach, card };
}

/** For an `energyForKnockOut` deck: this position, and the one after Golden Flame (once the manual Energy is down). */
function flamed<T extends Position>(position: T, me: PlayerId): T[] {
  const { state } = position;
  if (!planFor(state, me)?.energyForKnockOut || !state.turnFlags.energyAttached) return [position];
  for (const target of spots(state, me)) {
    const side = state.players[me];
    const pokemon = target === 'active' ? side.active : side.bench[target];
    const index = pokemon?.card.abilities?.findIndex((a) => a.name === 'Golden Flame') ?? -1;
    if (index < 0 || abilityUnavailableReason(state, me, target, index) !== null) continue;
    const use: Action = { type: 'UseAbility', player: me, target, abilityIndex: index };
    const asked = after(state, use);
    if (!asked?.pendingChoice) continue;
    const { options, max } = asked.pendingChoice;
    const cards: Action = {
      type: 'ResolveChoice',
      player: me,
      picks: options.slice(0, max).map((_, i) => i),
    };
    let next = after(asked, cards);
    const steps = [...position.steps, use, cards];
    // (Asked which Pokemon only with more than one to choose from.)
    if (next?.pendingChoice) {
      const onto: Action = { type: 'ResolveChoice', player: me, picks: [0] };
      next = after(next, onto);
      steps.push(onto);
    }
    if (!next || next.pendingChoice) continue;
    return [position, { ...position, state: next, steps, cost: position.cost + 0.1 }];
  }
  return [position];
}

const FLAMER = "Ethan's Ho-Oh ex";
const FLAMERS = BOT_CARDS.filter((c) => c.abilities?.some((a) => a.name === 'Golden Flame'));

/**
 * This position, and the one with an Ethan's Ho-Oh ex from the hand on the Bench, when none is there to take Golden Flame's
 * Fire. (Mega Rayquaza vs Starmie Froslass seed 140000, turn 11: Golden Flame, Crispin and Energy Switch made Storm Emerald
 * a Knock Out for the last 3 Prizes, with Ho-Oh in hand.)
 */
function flamerBenched<T extends Position>(position: T, me: PlayerId): T[] {
  const { state } = position;
  const { hand, bench } = state.players[me];
  const card = find(hand, FLAMER);
  if (!card || !planFor(state, me)?.switchForKnockOut) return [position];
  if (bench.some((p) => p.card.name === FLAMER) || !hand.some((id) => isBasicEnergyOfType(id, 'Fire')))
    return [position];
  if (!canPlayBasicToBench(state, me, card) || !abilitiesActive(state, { card: FLAMERS[0] } as PokemonInPlay))
    return [position];
  const action: Action = { type: 'PlayBasicToBench', player: me, cardId: card };
  const next = after(state, action);
  if (!next || next.pendingConfirm || next.pendingChoice || next.pendingSearch) return [position];
  const steps = [...position.steps, action];
  return [position, { ...position, state: next, steps, cost: position.cost + 0.3, helper: true }];
}

/**
 * With Ethan's Ho-Oh ex Active and none on the Bench, Golden Flame needs it there: this position, and the ones where it
 * retreats first, then takes the Fire. (Mega Rayquaza vs Mega Sharpedo seed 140001, turn 2: Talon Hunt was in reach and
 * the turn passed.)
 */
function steppedBack<T extends Position>(position: T, me: PlayerId): T[] {
  const { state } = position;
  const { active, bench, hand } = state.players[me];
  if (active?.card.name !== FLAMER || !planFor(state, me)?.switchForKnockOut) return [position];
  if (!state.turnFlags.energyAttached || !hand.some((id) => isBasicEnergyOfType(id, 'Fire'))) return [position];
  if (bench.some((p) => p.card.name === FLAMER)) return [position];
  const found = [position];
  bench.forEach((_, benchIndex) => {
    if (typeof position.charged === 'number' && position.charged !== benchIndex) return;
    if (retreatUnavailableReason(state, me, benchIndex) !== null) return;
    const retreat: Action = { type: 'Retreat', player: me, benchIndex };
    const next = after(state, retreat);
    if (!next || next.pendingChoice) return;
    const kept = next.players[me].bench.find((p) => p.instanceId === active.instanceId);
    const paid = active.energyCards.length - (kept?.energyCards.length ?? 0);
    found.push({
      ...position,
      state: next,
      steps: [...position.steps, retreat],
      cost: position.cost + 0.2 + Math.max(0, paid),
      charged: position.charged === undefined ? undefined : 'active',
    });
  });
  return found;
}

/**
 * For an `energyForKnockOut` deck: this position, and each Pokemon a Ripening Charge (Hydrapple ex) can put a Grass on. It
 * comes before Teal Dance, which would take the Grass without readying anyone else. (With two Hydrapple ex, the second
 * one's Energy goes to the same Pokemon.)
 */
function ripened<T extends Position>(position: T, me: PlayerId): T[] {
  if (!planFor(position.state, me)?.energyForKnockOut) return [position];
  const found = [position];
  for (const target of spots(position.state, me)) {
    let { state } = position;
    const steps = [...position.steps];
    for (const from of spots(state, me)) {
      const side = state.players[me];
      const pokemon = from === 'active' ? side.active : side.bench[from];
      const index = pokemon?.card.abilities?.findIndex((a) => a.name === 'Ripening Charge') ?? -1;
      if (index < 0 || abilityUnavailableReason(state, me, from, index) !== null) continue;
      const use: Action = { type: 'UseAbility', player: me, target: from, abilityIndex: index };
      const asked = after(state, use);
      const k = asked?.pendingChoice?.options.findIndex(
        (option) => option.kind === 'pokemon' && option.slot === target,
      );
      if (!asked || k === undefined || k < 0) continue;
      const pick: Action = { type: 'ResolveChoice', player: me, picks: [k] };
      const next = after(asked, pick);
      if (!next || next.pendingChoice || next.pendingSearch) continue;
      state = next;
      steps.push(use, pick);
    }
    if (steps.length > position.steps.length) found.push({ ...position, state, steps });
  }
  return found;
}

/**
 * For an `energyForKnockOut` deck: this position, and the one after every Teal Dance the Grass in hand allows (after
 * Crispin and the turn's attachment, so it takes only Grass they leave). The cards drawn are not known: they stay out
 * of the position. (Basic Box vs Mega Excadrill game 28, turn 7: the 5th Energy for Bellowing Thunder, and the game.)
 */
function danced<T extends Position>(position: T, me: PlayerId): T[] {
  const plan = planFor(position.state, me);
  if (!plan?.energyForKnockOut) return [position];
  const order = spots(position.state, me);
  const dancers = order.filter((target) => {
    const { active, bench } = position.state.players[me];
    const pokemon = target === 'active' ? active : bench[target];
    const index = pokemon?.card.abilities?.findIndex((a) => a.name === 'Teal Dance') ?? -1;
    return index >= 0 && abilityUnavailableReason(position.state, me, target, index) === null;
  });
  const grass = position.state.players[me].hand.filter((id) => isBasicEnergyOfType(id, 'Grass'));
  // (With more of them than Grass, who dances first decides who can attack: each one is tried.)
  if (plan.grassEngine && dancers.length > grass.length) {
    return dancers.map((first) =>
      dancedIn(position, me, [first, ...order.filter((target) => target !== first)]),
    );
  }
  return [dancedIn(position, me, order)];
}

/** The position after every Teal Dance the Grass in hand allows, in this order. */
function dancedIn<T extends Position>(position: T, me: PlayerId, order: Target[]): T {
  let { state } = position;
  const steps = [...position.steps];
  for (const target of order) {
    const side = state.players[me];
    const pokemon = target === 'active' ? side.active : side.bench[target];
    const index = pokemon?.card.abilities?.findIndex((a) => a.name === 'Teal Dance') ?? -1;
    if (index < 0 || abilityUnavailableReason(state, me, target, index) !== null) continue;
    const use: Action = { type: 'UseAbility', player: me, target, abilityIndex: index };
    const next = after(state, use);
    if (!next || next.pendingChoice || next.pendingSearch) continue;
    // (One Grass out of the hand, then the drawn card at its end, when the deck had one.)
    const known = next.players[me].hand.slice(0, side.hand.length - 1);
    state = {
      ...next,
      players: { ...next.players, [me]: { ...next.players[me], hand: known } },
    };
    steps.push(use);
  }
  // (Never worth leaving out: it is free, and the attachment has had its pick of the Grass.)
  return { ...position, state, steps };
}

/**
 * For a `switchForKnockOut` deck: this position, and each Energy Switch that gives a Pokemon an attack it couldn't
 * pay for. (Onto the Pokemon this turn's Energy went to, when that is a Benched one: that is who is to come up.)
 */
function switched<T extends Position>(position: T, me: PlayerId): T[] {
  const { state } = position;
  const card = find(state.players[me].hand, 'Energy Switch');
  const plan = planFor(state, me);
  if (
    position.filled ||
    !plan?.switchForKnockOut ||
    !card ||
    !canPlayTrainer(state, me, card)
  ) {
    return [position];
  }
  const play: Action = { type: 'UseTrainer', player: me, cardId: card };
  const asked = after(state, play);
  const found = [position];
  const tried = new Set<string>();
  asked?.pendingChoice?.options.forEach((option, k) => {
    if (option.kind !== 'energy') return;
    const side = state.players[me];
    const from = option.slot === 'active' ? side.active : side.bench[option.slot];
    const energy = from?.energyCards[option.index];
    // (Two of a kind on one Pokemon are the same move.)
    if (tried.has(`${option.slot}|${energy}`)) return;
    tried.add(`${option.slot}|${energy}`);
    const source: Action = { type: 'ResolveChoice', player: me, picks: [k] };
    const where = after(asked, source);
    where?.pendingChoice?.options.forEach((target, j) => {
      if (target.kind !== 'pokemon') return;
      if (typeof position.charged === 'number' && position.charged !== target.slot) return;
      if (unfed(where, me, plan, target.slot)) return;
      const pick: Action = { type: 'ResolveChoice', player: me, picks: [j] };
      const next = after(where, pick);
      if (!next || next.pendingChoice) return;
      const at = (game: GameState) => {
        const { active, bench } = game.players[me];
        return target.slot === 'active' ? active! : bench[target.slot];
      };
      const payable = (game: GameState) =>
        (at(game).card.attacks ?? []).filter((attack) =>
          canPayCost(energyOn(game, at(game)), attackCostOf(game, at(game), attack)),
        ).length;
      if (payable(next) <= payable(state)) return;
      const steps = [...position.steps, play, source, pick];
      const charged = target.slot === 'active' ? position.charged : target.slot;
      found.push({ ...position, state: next, steps, charged, cost: position.cost + 1 });
    });
  });
  return found;
}

/** Energy Switch's two questions, answered as its Knock Out line has it (as `crispinStep` does). */
export function switchStep(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (choice?.source !== 'Energy Switch' || !planFor(state, me)?.switchForKnockOut) return null;
  const card = BOT_CARDS.find((c) => c.name === 'Energy Switch')!.id;
  const side = state.players[me];
  const before: GameState = {
    ...state,
    pendingChoice: null,
    playZone: null,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, card] } },
  };
  const steps = turnLine(before, me)?.steps ?? [];
  const at = steps.findIndex(
    (s) => s.type === 'UseTrainer' && CARD_DB[s.cardId].name === 'Energy Switch',
  );
  if (at < 0) return null;
  return steps[at + (choice.handler === 'energySwitchSource' ? 1 : 2)] ?? null;
}

/** How many Teal Dances and Ripening Charges can still put a Grass Energy from the hand into play this turn. */
function grassWays(state: GameState, me: PlayerId): number {
  const side = state.players[me];
  const grass = side.discard.find((id) => isBasicEnergyOfType(id, 'Grass'));
  if (!grass) return 0;
  // (They ask for a Grass in hand.)
  const fed = {
    ...state,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, grass] } },
  };
  return spots(state, me).filter((target) => {
    const pokemon = target === 'active' ? side.active : side.bench[target];
    const index = pokemon?.card.abilities?.findIndex((a) => GRASS_ABILITIES.has(a.name)) ?? -1;
    return index >= 0 && abilityUnavailableReason(fed, me, target, index) === null;
  }).length;
}
const GRASS_ABILITIES = new Set(['Teal Dance', 'Ripening Charge']);

/**
 * This position, and the ones after one Night Stretcher or more takes a Grass Energy back, while there are more ways to
 * put Grass into play this turn than Grass in hand (Mega Lopunny game 39, turn 12: 2 of them made Syrup Storm's 330 for
 * the last Prizes).
 */
function stretchedGrass<T extends Position>(position: T, me: PlayerId): T[] {
  const found = [position];
  for (let at = position; ; at = found[found.length - 1]) {
    const { state } = at;
    const { hand } = state.players[me];
    const card = find(hand, 'Night Stretcher');
    const ways = grassWays(state, me) + Number(!state.turnFlags.energyAttached);
    const grass = hand.filter((id) => isBasicEnergyOfType(id, 'Grass')).length;
    if (!card || ways <= grass || !canPlayTrainer(state, me, card)) return found;
    const play: Action = { type: 'UseTrainer', player: me, cardId: card };
    const asked = after(state, play);
    if (!asked) return found;
    const options = asked.pendingChoice?.options ?? [];
    const k = options.findIndex(
      (option) => option.kind === 'discard' && isBasicEnergyOfType(option.cardId, 'Grass'),
    );
    const pick: Action = { type: 'ResolveChoice', player: me, picks: [k] };
    // (The only card it can take is taken without asking.)
    const next = asked.pendingChoice ? (k < 0 ? null : after(asked, pick)) : asked;
    if (!next || next.pendingChoice) return found;
    const steps = [...at.steps, play, ...(asked.pendingChoice ? [pick] : [])];
    found.push({ ...at, state: next, steps, cost: at.cost + 1.5 });
  }
}

/** For a `recover` deck: this position, and each Basic Energy Night Stretcher takes back for the attachment. */
function stretched<T extends Position>(position: T, me: PlayerId): T[] {
  const { state } = position;
  const card = find(state.players[me].hand, 'Night Stretcher');
  const plan = planFor(state, me);
  if (!card || !plan || !canPlayTrainer(state, me, card)) return [position];
  if (!plan.recover && !recoversForLine(plan)) return [position];
  if (plan.grassEngine && grassWays(state, me) > 0) return stretchedGrass(position, me);
  if (state.turnFlags.energyAttached) return [position];
  const play: Action = { type: 'UseTrainer', player: me, cardId: card };
  const asked = after(state, play);
  const found = [position];
  const tried = new Set<string>();
  asked?.pendingChoice?.options.forEach((option, k) => {
    if (option.kind !== 'discard' || !isBasicEnergy(option.cardId)) return;
    if (tried.has(option.cardId)) return;
    tried.add(option.cardId);
    const pick: Action = { type: 'ResolveChoice', player: me, picks: [k] };
    const next = after(asked, pick);
    if (!next || next.pendingChoice) return;
    const steps = [...position.steps, play, pick];
    found.push({ ...position, state: next, steps, cost: position.cost + 1.5 });
  });
  return found;
}

/**
 * For a `recover` deck: each evolution Night Stretcher takes back from the discard pile and evolves at once (Mega Lucario
 * game 221 turn 12: the Dipplin for the settled Active Applin Knocked Out the Mega Lucario ex for the game).
 */
function stretchedEvolutions(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const card = find(state.players[me].hand, 'Night Stretcher');
  if (!card || !canPlayTrainer(state, me, card)) return [];
  const plan = planFor(state, me);
  if (!plan?.recover && !recoversForLine(plan)) return [];
  const play: Action = { type: 'UseTrainer', player: me, cardId: card };
  const asked = after(state, play);
  const found: (Position & { heave: boolean })[] = [];
  const tried = new Set<string>();
  asked?.pendingChoice?.options.forEach((option, k) => {
    if (option.kind !== 'discard' || !CARD_DB[option.cardId].evolvesFrom) return;
    const name = CARD_DB[option.cardId].name;
    if (tried.has(name)) return;
    tried.add(name);
    const pick: Action = { type: 'ResolveChoice', player: me, picks: [k] };
    const back = after(asked, pick);
    if (!back || back.pendingChoice || back.pendingSearch) return;
    for (const target of spots(back, me)) {
      if (!canEvolve(back, me, option.cardId, target)) continue;
      const evolve: Action = { type: 'Evolve', player: me, cardId: option.cardId, target };
      const next = after(back, evolve);
      if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) continue;
      found.push({ state: next, steps: [play, pick, evolve], cost: 1.6, heave: heaved });
    }
  });
  return found;
}

/**
 * This position, and each Benched Pokemon Wondrous Patch puts a Basic Psychic Energy on from the discard pile (to come
 * up and attack: Lillie's Clefairy ex loaded with Patch and the attachment, then a free retreat).
 */
function patchedLines<T extends Position>(position: T, me: PlayerId): T[] {
  const { state } = position;
  const card = find(state.players[me].hand, 'Wondrous Patch');
  if (!card || !canPlayTrainer(state, me, card)) return [position];
  const play: Action = { type: 'UseTrainer', player: me, cardId: card };
  // Each question is asked only with more than one answer: one Basic Psychic Energy in the discard pile or one
  // Benched Psychic Pokemon is taken without asking (the line then has fewer picks).
  let at = after(state, play);
  const steps = [...position.steps, play];
  if (at?.pendingChoice?.handler === 'wondrousPatchEnergy') {
    const energy: Action = { type: 'ResolveChoice', player: me, picks: [0] };
    at = after(at, energy);
    steps.push(energy);
  }
  if (!at || at.pendingSearch) return [position];
  const cost = position.cost + 1;
  if (!at.pendingChoice) return [position, { ...position, state: at, steps, cost }];
  const chosen = at.pendingChoice;
  if (chosen.handler !== 'attachFromDiscard') return [position];
  const found = [position];
  chosen.options.forEach((option, k) => {
    if (option.kind !== 'pokemon') return;
    const pick: Action = { type: 'ResolveChoice', player: me, picks: [k] };
    const next = after(at, pick);
    if (!next || next.pendingChoice || next.pendingSearch) return;
    found.push({ ...position, state: next, steps: [...steps, pick], cost });
  });
  return found;
}

/** Wondrous Patch's picks, when a Knock Out line plays it (as `stretchStep` does). */
export function patchStep(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (choice?.source !== 'Wondrous Patch') return null;
  if (choice.handler !== 'wondrousPatchEnergy' && choice.handler !== 'attachFromDiscard')
    return null;
  const card = BOT_CARDS.find((c) => c.name === 'Wondrous Patch')!.id;
  const side = state.players[me];
  const before: GameState = {
    ...state,
    pendingChoice: null,
    playZone: null,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, card] } },
  };
  const steps = turnLine(before, me)?.steps ?? [];
  const at = steps.findIndex(
    (s) => s.type === 'UseTrainer' && CARD_DB[s.cardId].name === 'Wondrous Patch',
  );
  if (at < 0) return null;
  // The Energy is always the first, as `patchedLines` picks it. (A line that uses up an Energy before the Patch has no
  // pick for the Energy, and its Pokemon's pick was an answer the engine rejects: Slowking vs Dragapult seed 1011,
  // turn 9.) The Pokemon is the last of the picks.
  if (choice.handler === 'wondrousPatchEnergy') return { type: 'ResolveChoice', player: me, picks: [0] };
  let last = at;
  while (last - at < 2 && steps[last + 1]?.type === 'ResolveChoice') last += 1;
  return last > at ? steps[last] : null;
}

/**
 * Lana's Aid played for the evolution that attacks this turn and the Fire Energy it lacks (up to 3 cards back), once no
 * Ethan's Adventure can bring them. (Dhelmise game 17, turn 12, one Prize left: Lillie's Determination was played with a
 * Quilava Active, its Fire Energy attached and Typhlosion in the discard pile.)
 */
function aided(state: GameState, me: PlayerId, heaved: boolean): (Position & { heave: boolean })[] {
  const card = find(state.players[me].hand, "Lana's Aid");
  if (!card || !canPlayTrainer(state, me, card) || adventureOpen(state, me)) return [];
  if (!recoversForLine(planFor(state, me))) return [];
  const play: Action = { type: 'UseTrainer', player: me, cardId: card };
  const asked = after(state, play);
  const options = asked?.pendingChoice?.options ?? [];
  if (!asked || options.length === 0) return [];
  const at = (name: string) =>
    options.findIndex((o) => o.kind === 'discard' && CARD_DB[o.cardId].name === name);
  const main = attackersOf(state, me).map(at).filter((k) => k >= 0);
  const energy = options.findIndex((o) => o.kind === 'discard' && isBasicEnergy(o.cardId));
  // (The third card: the start of the next line.)
  const rest = attackersOf(state, me).flatMap(preEvolutions).map(at).filter((k) => k >= 0).reverse();
  const picks = [...new Set([...main, ...(energy >= 0 ? [energy] : []), ...rest])].slice(0, 3);
  if (picks.length === 0) return [];
  const pick: Action = { type: 'ResolveChoice', player: me, picks };
  const back = after(asked, pick);
  if (!back || back.pendingChoice || back.pendingSearch) return [];
  const found: (Position & { heave: boolean })[] = [
    { state: back, steps: [play, pick], cost: 2, heave: heaved },
  ];
  for (const cardId of distinct(back.players[me].hand, () => true)) {
    for (const target of spots(back, me)) {
      if (!canEvolve(back, me, cardId, target)) continue;
      const evolve: Action = { type: 'Evolve', player: me, cardId, target };
      const next = after(back, evolve);
      if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) continue;
      found.push({ state: next, steps: [play, pick, evolve], cost: 2.1, heave: heaved });
    }
  }
  return found;
}

/** The Items that find the evolution that attacks, the one that costs no cards first. */
const EVOLUTION_FINDERS = ['Poké Pad', 'Ultra Ball'];

/** A main attacker that a Pokemon in play could evolve into this turn, with none in hand. */
function attackerToFind(state: GameState, me: PlayerId): string | null {
  const side = state.players[me];
  const ready = spots(state, me).map((t) => (t === 'active' ? side.active! : side.bench[t]));
  const name = attackersOf(state, me).find((attacker) => {
    const from = BOT_CARDS.find((c) => c.name === attacker)?.evolvesFrom;
    return !!from && ready.some((p) => p.card.name === from && p.turnPlayed < state.turnNumber);
  });
  return name && !find(side.hand, name) ? name : null;
}

/**
 * The attacker found in the deck and evolved at once, by Poké Pad or Ultra Ball; with every copy in the discard pile,
 * Sacred Ash puts them back first. (Mega Lucario game 16, turn 13: a Quilava Active with its Energy, three Typhlosion in
 * the discard pile, and Secret Box for Sacred Ash and Kieran won the game. See `boxed`.)
 */
function evolvedFromDeck(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const plan = planFor(state, me);
  if (!plan || !recoversForLine(plan)) return [];
  const attacker = attackerToFind(state, me);
  if (!attacker) return [];
  let start = state;
  const steps: Action[] = [];
  if (!find(state.players[me].deck, attacker)) {
    const ash = find(state.players[me].hand, 'Sacred Ash');
    if (!ash || !find(state.players[me].discard, attacker)) return [];
    const play: Action = { type: 'UseTrainer', player: me, cardId: ash };
    const asked = canPlayTrainer(state, me, ash) ? after(state, play) : null;
    if (!asked?.pendingChoice) return [];
    const picks = planPicks({ ...asked, pendingChoice: null }, me, rulesFor(plan), asked.pendingChoice);
    const back: Action | null = picks && { type: 'ResolveChoice', player: me, picks };
    const shuffled = back && after(asked, back);
    if (!back || !shuffled || shuffled.pendingChoice) return [];
    start = shuffled;
    steps.push(play, back);
  }
  const lines: (Position & { heave: boolean })[] = [];
  for (const name of EVOLUTION_FINDERS) {
    const finder = find(start.players[me].hand, name);
    if (!finder || !canPlayTrainer(start, me, finder)) continue;
    const play: Action = { type: 'UseTrainer', player: me, cardId: finder };
    const path = [...steps, play];
    let at = after(start, play);
    if (at?.pendingChoice) {
      const picks = planPicks({ ...at, pendingChoice: null }, me, rulesFor(plan), at.pendingChoice);
      if (!picks) continue;
      const discard: Action = { type: 'ResolveChoice', player: me, picks };
      at = after(at, discard);
      path.push(discard);
    }
    if (!at?.pendingSearch) continue;
    const pick = searchChoices(at, at.pendingSearch).find(
      (c) => c.valid && CARD_DB[c.cardId].name === attacker,
    );
    if (!pick) continue;
    const take: Action = { type: 'ResolveSearch', player: me, picks: [pick.index] };
    const held = after(at, take);
    if (!held || held.pendingChoice || held.pendingSearch) continue;
    for (const target of spots(held, me)) {
      if (!canEvolve(held, me, pick.cardId, target)) continue;
      const evolve: Action = { type: 'Evolve', player: me, cardId: pick.cardId, target };
      const next = after(held, evolve);
      if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) continue;
      const cost = 0.1 + (steps.length ? 1 : 0) + (name in DISCARD_COST ? 2.5 : 1);
      lines.push({ state: next, steps: [...path, take, evolve], cost, heave: heaved });
    }
  }
  return lines;
}

const attackersOf = (state: GameState, me: PlayerId): string[] =>
  planFor(state, me)?.attackers?.main ?? [];

/** The answers of Lana's Aid and Kieran's switch, when a Knock Out line plays them (as `crispinStep` does). */
export function supporterStep(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  const source = choice?.source;
  if (!choice || (source !== "Lana's Aid" && source !== 'Kieran')) return null;
  const plan = planFor(state, me);
  if (plan?.deck !== "Ethan's Typhlosion") return null;
  const card = BOT_CARDS.find((c) => c.name === source)!.id;
  const side = state.players[me];
  const before: GameState = {
    ...state,
    pendingChoice: null,
    playZone: null,
    turnFlags: { ...state.turnFlags, supporterPlayed: false },
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, card] } },
  };
  const steps = turnLine(before, me)?.steps ?? [];
  const at = steps.findIndex((s) => s.type === 'UseTrainer' && CARD_DB[s.cardId].name === source);
  if (at < 0) return null;
  const step = steps[at + (choice.handler === 'switchOwn' ? 2 : 1)];
  return step?.type === 'ResolveChoice' ? step : null;
}

/** Secret Box's discards, when a Knock Out line plays it and needs a card in hand kept (as `supporterStep` does). */
export function boxStep(state: GameState, me: PlayerId): Action | null {
  if (state.pendingChoice?.handler !== 'secretBoxDiscard') return null;
  const plan = planFor(state, me);
  if (!recoversForLine(plan) && !plan?.lastCard) return null;
  const card = BOT_CARDS.find((c) => c.name === 'Secret Box')!.id;
  const side = state.players[me];
  const before: GameState = {
    ...state,
    pendingChoice: null,
    playZone: null,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, card] } },
  };
  const steps = turnLine(before, me)?.steps ?? [];
  const at = steps.findIndex(
    (s) => s.type === 'UseTrainer' && CARD_DB[s.cardId].name === 'Secret Box',
  );
  return at < 0 ? null : steps[at + 1];
}

/** Night Stretcher's pick, when a Knock Out line plays it (as `crispinStep` does). */
export function stretchStep(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (choice?.source !== 'Night Stretcher') return null;
  const plan = planFor(state, me);
  if (!plan?.recover && !recoversForLine(plan)) return null;
  const card = BOT_CARDS.find((c) => c.name === 'Night Stretcher')!.id;
  const side = state.players[me];
  const before: GameState = {
    ...state,
    pendingChoice: null,
    playZone: null,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, card] } },
  };
  const steps = turnLine(before, me)?.steps ?? [];
  const at = steps.findIndex(
    (s) => s.type === 'UseTrainer' && CARD_DB[s.cardId].name === 'Night Stretcher',
  );
  return at < 0 ? null : steps[at + 1];
}

/** Rare Candy played onto a Basic for a Stage 2 card in hand (`candyForKnockOut`). */
function candied(state: GameState, me: PlayerId, heaved: boolean): (Position & { heave: boolean })[] {
  if (!planFor(state, me)?.candyForKnockOut) return [];
  const candy = find(state.players[me].hand, 'Rare Candy');
  if (!candy || !canPlayTrainer(state, me, candy)) return [];
  const play: Action = { type: 'UseTrainer', player: me, cardId: candy };
  const found: (Position & { heave: boolean })[] = [];
  // (Which Basic, then which Stage 2 card: a question with one answer isn't asked.)
  const answer = (at: GameState | null, steps: Action[]): void => {
    if (!at || at.pendingSearch || at.pendingConfirm) return;
    if (!at.pendingChoice) {
      found.push({ state: at, steps, cost: 1, heave: heaved });
      return;
    }
    if (at.pendingChoice.source !== 'Rare Candy') return;
    at.pendingChoice.options.forEach((_, k) => {
      const pick: Action = { type: 'ResolveChoice', player: me, picks: [k] };
      answer(after(at, pick), [...steps, pick]);
    });
  };
  answer(after(state, play), [play]);
  return found;
}

/** Rare Candy's Basic and Stage 2 card, when a Knock Out line plays it (as `stretchStep` does). */
export function candyStep(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (choice?.source !== 'Rare Candy' || !planFor(state, me)?.candyForKnockOut) return null;
  const card = BOT_CARDS.find((c) => c.name === 'Rare Candy')!.id;
  const side = state.players[me];
  const before: GameState = {
    ...state,
    pendingChoice: null,
    playZone: null,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, card] } },
  };
  const steps = turnLine(before, me)?.steps ?? [];
  const at = steps.findIndex(
    (s) => s.type === 'UseTrainer' && CARD_DB[s.cardId].name === 'Rare Candy',
  );
  if (at < 0) return null;
  // (The Stage 2 card is the last of the answers.)
  const answers = steps.slice(at + 1, at + 3).filter((s) => s.type === 'ResolveChoice');
  return (choice.handler === 'rareCandyCard' ? answers[answers.length - 1] : answers[0]) ?? null;
}

/** The last `positions` asked for: with no Knock Out in it, `hitLine` goes through the same ones as `bestLine` just did. */
let lastPositions: { key: string; lists: unknown; found: ReturnType<typeof positions> } | null = null;

function positionsOf(state: GameState, me: PlayerId, heaved: boolean): ReturnType<typeof positions> {
  const key = `${switchEpoch}|${me}|${heaved}|${positionKey(state)}`;
  if (state.deckLists && lastPositions?.key === key && lastPositions.lists === state.deckLists)
    return lastPositions.found;
  const found = positions(state, me, heaved);
  lastPositions = { key, lists: state.deckLists, found };
  return found;
}

/** Evolving (or not), then Energy (or not), then who is Active. */
function positions(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const start: Position & { heave: boolean } = { state, steps: [], cost: 0, heave: heaved };
  const evolved = [start];
  for (const cardId of distinct(state.players[me].hand, () => true)) {
    for (const target of spots(state, me)) {
      if (!canEvolve(state, me, cardId, target)) continue;
      const action: Action = { type: 'Evolve', player: me, cardId, target };
      let next = after(state, action);
      if (!next) continue;
      const heave = next.pendingConfirm?.key === 'Hariyama|Heave-Ho Catcher';
      if (next.pendingConfirm) {
        next = after(next, { type: 'ResolveConfirm', player: me, yes: false });
      }
      if (!next || next.pendingChoice || next.pendingSearch) continue;
      evolved.push({ state: next, steps: [action], cost: 0.1, heave });
    }
  }
  evolved.push(...stretchedEvolutions(state, me, heaved));
  evolved.push(...aided(state, me, heaved));
  evolved.push(...evolvedFromDeck(state, me, heaved));
  evolved.push(...candied(state, me, heaved));
  // A Basic from the hand benched to come up and attack (`benchForKnockOut`): only for 2 or more Prizes.
  const plan = planFor(state, me);
  const benching = plan?.benchForKnockOut;
  if (benching) {
    const cards = [...benching.cards, ...(benching.fill ?? [])];
    const wanted = distinct(
      state.players[me].hand,
      (id) => cards.includes(CARD_DB[id].name) && canPlayBasicToBench(state, me, id),
    );
    // (`fill`: which ones doesn't matter, only how many: one set of each size, in the plan's order.)
    const place = (id: string) => cards.indexOf(CARD_DB[id].name);
    if (benching.fill) wanted.sort((a, b) => place(a) - place(b));
    if (wanted.length > 0 && holds(state, me, plan, benching.when)) {
      // Each level benches one more, in the order of `wanted` (so each set is tried once).
      let level: { state: GameState; steps: Action[]; from: number }[] = [
        { state, steps: [], from: 0 },
      ];
      for (let depth = 0; depth < (benching.upTo ?? 1); depth++) {
        const deeper: typeof level = [];
        for (const base of level) {
          for (let index = base.from; index < wanted.length; index++) {
            const cardId = base.state.players[me].hand.find(
              (id) => CARD_DB[id].name === CARD_DB[wanted[index]].name,
            );
            if (!cardId || !canPlayBasicToBench(base.state, me, cardId)) continue;
            const action: Action = { type: 'PlayBasicToBench', player: me, cardId };
            let next = after(base.state, action);
            const steps = [...base.steps, action];
            // (An Ability for being benched, Meowth ex's Last-Ditch Catch: the line doesn't count on it.)
            if (next?.pendingConfirm) {
              const no: Action = { type: 'ResolveConfirm', player: me, yes: false };
              next = after(next, no);
              steps.push(no);
            }
            if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) continue;
            evolved.push({
              state: next,
              steps,
              cost: 1.5 * steps.length,
              heave: heaved,
              benched: true,
              filled:
                !!benching.fill &&
                (steps.length > 1 || benching.fill.includes(CARD_DB[cardId].name)),
            });
            // (With `fill` the next one may be another copy of the same card.)
            deeper.push({ state: next, steps, from: index });
            if (benching.fill) break;
          }
        }
        level = deeper;
      }
    }
  }

  evolved.push(...chainsBenched(state, me, heaved));
  evolved.push(...copierBenched(state, me, heaved));
  evolved.push(...fetchedBenchers(state, me, heaved));
  evolved.push(...boxed(state, me, heaved));
  evolved.push(...meowthed(state, me, heaved));
  evolved.push(...helped(state, me, heaved));

  const charged = evolved
    .flatMap((p) => flamerBenched(p, me))
    .flatMap((p) => stretched(p, me))
    .flatMap((p) => patchedLines(p, me))
    .flatMap((p) => crispined(p, me))
    .flatMap((position) => {
      const found = [position];
      const hand = position.state.players[me].hand;
      // (Of two Energy that do the same, the line found first is kept: the one that stays attached.)
      for (const cardId of lastingFirst(
        distinct(hand, (id) => CARD_DB[id].supertype === 'Energy'),
      )) {
        for (const target of energyTargets(position.state, me, cardId)) {
          if (filler(position, me, target)) continue;
          if (!canAttachEnergy(position.state, me, cardId, target)) continue;
          const action: Action = { type: 'AttachEnergy', player: me, cardId, target };
          const next = after(position.state, action);
          if (next && !next.pendingSearch && !next.pendingChoice) {
            const steps = [...position.steps, action];
            // (One attached for its draw isn't there to move that Pokemon up.)
            const draws = !!planFor(state, me)?.handAttack && drawsAttached(cardId);
            // (Nor the key attack's Fire or Psychic for a Colorless cost another Energy in hand pays.)
            const holder = target === 'active' ? position.state.players[me].active! : position.state.players[me].bench[target];
            const cost = position.cost + (plan && offType(position.state, plan, holder, cardId) ? WASTE : 0);
            found.push({ ...position, state: next, steps, cost, charged: draws ? undefined : target });
          }
        }
      }
      return found;
    });

  // Janine's Secret Art: Energy from the deck onto the Active (Poisoned, which turns Binding Mochi on) and/or one
  // Benched Darkness Pokemon. (The Active alone, a Benched one alone, or the Active and one Benched.)
  const janined = charged
    .flatMap((p) => steppedBack(p, me))
    .flatMap((p) => flamed(p, me))
    .flatMap((p) => ripened(p, me))
    .flatMap((p) => danced(p, me))
    .flatMap((p) => surged(p, me))
    .flatMap((p) => switched(p, me))
    .flatMap((position) => {
      const janine = find(position.state.players[me].hand, "Janine's Secret Art");
      if (!janine || !canPlayTrainer(position.state, me, janine)) return [position];
      if (!janineFinds(position.state, me)) return [position];
      const play: Action = { type: 'UseTrainer', player: me, cardId: janine };
      const asked = after(position.state, play);
      const options = asked?.pendingChoice?.options ?? [];
      if (!asked || options.length === 0) return [position];
      const active = options.findIndex((o) => o.kind === 'pokemon' && o.slot === 'active');
      const sets = [
        ...(active >= 0 ? [[active]] : []),
        ...options.flatMap((_, k) =>
          k === active ? [] : [[k], ...(active >= 0 ? [[active, k]] : [])],
        ),
      ];
      const found = [position];
      for (const picks of sets) {
        const pick: Action = { type: 'ResolveChoice', player: me, picks };
        const searching = after(asked, pick);
        if (!searching?.pendingSearch) continue;
        const take: Action = {
          type: 'ResolveSearch',
          player: me,
          picks: firstPicks(searching, searching.pendingSearch),
        };
        const next = after(searching, take);
        if (!next || next.pendingChoice || next.pendingSearch) continue;
        found.push({
          ...position,
          state: next,
          steps: [...position.steps, play, pick, take],
          cost: position.cost + 1.2,
        });
      }
      return found;
    });

  // N's PP Up: an Energy from the discard pile onto a Benched N's Pokemon, to come up and attack.
  const pumped = janined.flatMap((position) => {
    const ppUp = find(position.state.players[me].hand, "N's PP Up");
    if (!ppUp || !canPlayTrainer(position.state, me, ppUp)) return [position];
    const play: Action = { type: 'UseTrainer', player: me, cardId: ppUp };
    const asked = after(position.state, play);
    if (!asked) return [position];
    // (Which Basic Energy: the first. With one Energy in the discard pile that choice isn't asked, and the first
    // choice is already where it goes: zr-n300 game 20, turn 5, every line put it on the first Benched N's Pokemon.)
    const energy: Action[] =
      asked.pendingChoice?.handler === 'ppUpEnergy'
        ? [{ type: 'ResolveChoice', player: me, picks: [0] }]
        : [];
    const where = energy.length ? after(asked, energy[0]) : asked;
    if (!where) return [position];
    const found = [position];
    const add = (state: GameState, steps: Action[]) =>
      found.push({
        ...position,
        state,
        steps: [...position.steps, ...steps],
        cost: position.cost + 1,
      });
    if (!where.pendingChoice) add(where, [play, ...energy]);
    where.pendingChoice?.options.forEach((_, k) => {
      const pick: Action = { type: 'ResolveChoice', player: me, picks: [k] };
      const next = after(where, pick);
      if (next && !next.pendingChoice) add(next, [play, ...energy, pick]);
    });
    return found;
  });

  return pumped.flatMap((position) => {
    const at = position.state;
    const { bench, hand } = at.players[me];
    // (As it stands: not for Energy on the Bench, which changes nothing there, except on a Munkidori: it turns
    // Adrena-Brain on.)
    const onBench = typeof position.charged === 'number' ? bench[position.charged] : null;
    const found =
      !onBench || onBench.card.abilities?.some((a) => a.name === 'Adrena-Brain') ? [position] : [];
    const balloon = find(hand, 'Air Balloon');
    const switcher = find(hand, 'Switch');
    // The Balloon and the Switch are the same for every Benched Pokemon, and the Stadium loop below reads the
    // plain retreats again: each is worked out once (when first needed, as before).
    const once = <T>(work: () => T): (() => T) => {
      let done = false;
      let value: T;
      return () => {
        if (!done) [value, done] = [work(), true];
        return value;
      };
    };
    const wornBalloon = once(() =>
      balloon && canAttachTool(at, me, balloon, 'active')
        ? after(at, { type: 'AttachTool', player: me, cardId: balloon, target: 'active' })
        : undefined,
    );
    const askedSwitch = once(() =>
      switcher && canPlayTrainer(at, me, switcher)
        ? after(at, { type: 'UseTrainer', player: me, cardId: switcher })
        : undefined,
    );
    const kieran = find(hand, 'Kieran');
    const askedKieran = once(() => {
      if (!kieran || !canPlayTrainer(at, me, kieran) || !kieranSwitches(at, me, planFor(at, me)))
        return null;
      const play: Action = { type: 'UseTrainer', player: me, cardId: kieran };
      const modes = after(at, play);
      const k =
        modes?.pendingChoice?.options.findIndex((o) => o.kind === 'mode' && /^Switch/.test(o.label)) ??
        -1;
      if (!modes || k < 0) return null;
      const mode: Action = { type: 'ResolveChoice', player: me, picks: [k] };
      const next = after(modes, mode);
      return next && { state: next, steps: [play, mode] };
    });
    const plainRetreats = new Map<number, GameState | null>();
    const plainRetreat = (benchIndex: number) => {
      if (!plainRetreats.has(benchIndex))
        plainRetreats.set(benchIndex, after(at, { type: 'Retreat', player: me, benchIndex }));
      return plainRetreats.get(benchIndex)!;
    };
    bench.forEach((_, benchIndex) => {
      // Energy put on one Benched Pokemon is for moving that one up.
      if (typeof position.charged === 'number' && position.charged !== benchIndex) return;
      const retreat: Action = { type: 'Retreat', player: me, benchIndex };
      const add = (state: GameState, steps: Action[], cost: number) =>
        found.push({
          ...position,
          state,
          steps: [...position.steps, ...steps],
          cost: position.cost + cost,
        });
      const plain =
        retreatUnavailableReason(at, me, benchIndex) === null && plainRetreat(benchIndex);
      if (plain) {
        // (Retreating for nothing costs nothing; paying Energy is a small cost.)
        const leaving = at.players[me].active!;
        const left = plain.players[me].bench.find((p) => p.instanceId === leaving.instanceId);
        const paid = leaving.energyCards.length - (left?.energyCards.length ?? 0);
        add(plain, [retreat], 0.2 + Math.max(0, paid));
      }
      const worn = wornBalloon();
      if (worn !== undefined) {
        const tool: Action = { type: 'AttachTool', player: me, cardId: balloon!, target: 'active' };
        const gone = worn && after(worn, retreat);
        if (gone) add(gone, [tool, retreat], 0.8);
      }
      const asked = askedSwitch();
      if (asked !== undefined) {
        const play: Action = { type: 'UseTrainer', player: me, cardId: switcher! };
        const option = asked?.pendingChoice?.options.findIndex(
          (o) => o.kind === 'pokemon' && o.slot === benchIndex,
        );
        const gone =
          asked && option !== undefined && option >= 0
            ? after(asked, { type: 'ResolveChoice', player: me, picks: [option] })
            : null;
        if (gone) add(gone, [play], 1);
      }
      const swap = askedKieran();
      if (swap) {
        const asks = swap.state.pendingChoice;
        const option = asks?.options.findIndex((o) => o.kind === 'pokemon' && o.slot === benchIndex);
        const pick: Action = { type: 'ResolveChoice', player: me, picks: [option ?? 0] };
        const gone = !asks ? swap.state : option! >= 0 ? after(swap.state, pick) : null;
        if (gone && !gone.pendingChoice) add(gone, [...swap.steps, ...(asks ? [pick] : [])], 1.5);
      }
    });
    // A Stadium that frees the retreat (N's Castle) played first, then the retreat.
    for (const stadium of distinct(
      hand,
      (id) => !!CARD_DB[id].subtypes?.includes('Stadium') && !forbidden(at, me, id),
    )) {
      const play: Action = { type: 'UseTrainer', player: me, cardId: stadium };
      const placed = canPlayTrainer(at, me, stadium) ? after(at, play) : null;
      // (A Stadium can Knock Out your own Active: Gravity Mountain takes 30 HP off every Stage 2 Pokemon.)
      if (!placed || placed.pendingChoice || placed.pendingSearch) continue;
      if (placed.phase !== 'main' || !placed.players[me].active) continue;
      bench.forEach((_, benchIndex) => {
        if (typeof position.charged === 'number' && position.charged !== benchIndex) return;
        const retreat: Action = { type: 'Retreat', player: me, benchIndex };
        const leaving = placed.players[me].active!;
        if (
          leaving.energyCards.length > 0 &&
          retreatUnavailableReason(at, me, benchIndex) === null
        ) {
          // (Only worth the Stadium when it saves Energy the plain retreat would pay.)
          const plainCost = plainRetreat(benchIndex);
          const kept = plainCost?.players[me].bench.find(
            (p) => p.instanceId === leaving.instanceId,
          );
          if (kept && kept.energyCards.length === leaving.energyCards.length) return;
        }
        const gone =
          retreatUnavailableReason(placed, me, benchIndex) === null && after(placed, retreat);
        if (!gone) return;
        const kept = gone.players[me].bench.find((p) => p.instanceId === leaving.instanceId);
        if (kept && kept.energyCards.length < leaving.energyCards.length) return;
        found.push({
          ...position,
          state: gone,
          steps: [...position.steps, play, retreat],
          cost: position.cost + 1,
        });
      });
    }
    // Subjugating Chains (Pecharunt ex) brings a Benched Darkness Pokemon in, Poisoned (Binding Mochi then adds
    // 40). After a retreat it brings the one that just left straight back: the user's reset of Rampaging
    // Thunder's lock, which ends when the Pokemon goes to the Bench.
    // (Chains needs no retreat first: Energy put on the Bench can come up by it alone.)
    const from = found.includes(position) ? found : [position, ...found];
    // (A Pokemon that has just stepped back is charged by Sinister Surge on the Bench before Chains brings it up again.)
    const left = at.players[me].active?.instanceId;
    const charged = from.flatMap((reached) =>
      reached.state.players[me].active?.instanceId === left ? [reached] : surged(reached, me, left),
    );
    return [...found, ...charged.flatMap((reached) => chained(reached, me))];
  });
}

/**
 * This position, and each Benched attacker Toxtricity's Sinister Surge can charge from the deck (once with each
 * Toxtricity, on the same one), to come up and attack. `only`: just that Pokemon.
 */
function surged<T extends Position>(position: T, me: PlayerId, only?: string): T[] {
  const plan = planFor(position.state, me);
  if (!plan?.finderLoop) return [position];
  const found = [position];
  position.state.players[me].bench.forEach((target, slot) => {
    if (only !== undefined && target.instanceId !== only) return;
    if (only === undefined && typeof position.charged === 'number' && position.charged !== slot) return;
    if (attackerRank(plan, target.card.name) === null) return;
    let { state } = position;
    const steps = [...position.steps];
    for (const from of spots(state, me)) {
      const side = state.players[me];
      const index =
        (from === 'active' ? side.active : side.bench[from])?.card.abilities?.findIndex(
          (a) => a.name === 'Sinister Surge',
        ) ?? -1;
      if (index < 0 || abilityUnavailableReason(state, me, from, index) !== null) continue;
      const use: Action = { type: 'UseAbility', player: me, target: from, abilityIndex: index };
      const asked = after(state, use);
      if (!asked?.pendingSearch) continue;
      const take: Action = {
        type: 'ResolveSearch',
        player: me,
        picks: firstPicks(asked, asked.pendingSearch),
      };
      const holding = after(asked, take);
      if (!holding?.pendingAttach) continue;
      const attach: Action = { type: 'ResolveAttach', player: me, card: 0, target: slot };
      const next = after(holding, attach);
      if (!next || next.pendingAttach || next.pendingChoice || next.pendingSearch) continue;
      if (next.phase !== 'main' || next.players[me].bench[slot]?.instanceId !== target.instanceId) break;
      state = next;
      steps.push(use, take, attach);
      found.push({
        ...position,
        state,
        steps: [...steps],
        cost: position.cost + 0.05 * (steps.length - position.steps.length),
        charged: only === undefined ? slot : position.charged,
      });
    }
  });
  return found;
}

const hasChains = (cardId: string) =>
  !!CARD_DB[cardId].abilities?.some((a) => a.name === 'Subjugating Chains');

/**
 * Pecharunt ex benched for Subjugating Chains (the mobility play): from the hand, or fetched with Ultra Ball (the
 * bot's own discards). Only for 2 or more Prizes, like a Basic benched for a Knock Out.
 */
function chainsBenched(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const side = state.players[me];
  if ([side.active, ...side.bench].some((p) => p && hasChains(p.card.id))) return [];
  const found = benchedBy(state, me, heaved, hasChains, ['Ultra Ball']);
  // (A `finderLoop` deck benches the one in hand anyway: that costs a line nothing, whatever it takes. A Toxtricity's Knock
  // Out went unseen with Pecharunt ex in hand: Mega Sharpedo vs Festival Lead seed 130005, turn 8.)
  if (!planFor(state, me)?.finderLoop || !side.hand.some(hasChains)) return found;
  return found.map((position) => ({ ...position, benched: false, cost: 0.1 }));
}

/** An attack that copies one of the Pokemon Benched beside it: "Choose 1 of your Benched N's Pokémon's attacks". */
const COPIES_BENCH = /Choose 1 of your Benched (.+?'s) Pok.mon's attacks/;

/**
 * Whose attacks a Pokemon in play copies from the Bench ("N's", for Night Joker), while it has the Energy (or one short,
 * with an Energy in hand) and nothing there to copy that hits harder than a Zorua. Null when there is no such Pokemon.
 */
function copiesNothing(state: GameState, me: PlayerId): string | null {
  const { active, bench, hand } = state.players[me];
  const spare = hand.some((id) => CARD_DB[id].supertype === 'Energy') ? 1 : 0;
  for (const pokemon of [active, ...bench]) {
    for (const attack of pokemon?.card.attacks ?? []) {
      const whose = attack.text?.match(COPIES_BENCH)?.[1];
      if (!pokemon || !whose || pokemon.energyCards.length + spare < attack.cost.length) continue;
      if (bench.some((p) => copySource(p.card.id, whose))) return null;
      return whose;
    }
  }
  return null;
}

/** A Basic Pokemon of theirs ("N's") with a big attack to copy: N's Zekrom. */
const copySource = (cardId: string, whose: string): boolean => {
  const card = CARD_DB[cardId];
  return (
    card.name.startsWith(`${whose} `) &&
    !!card.subtypes?.includes('Basic') &&
    (card.attacks ?? []).some((attack) => attack.damage >= 100)
  );
};

/**
 * The Pokemon an attack copies (N's Zekrom, for Night Joker), benched for a Knock Out worth 2 Prizes or more: from the
 * hand, or found with Poké Pad or Ultra Ball. mr-hydrapple-meganium game 4, turn 5: a Secret Box line took 1 Prize with
 * Scratch, and the Ultra Ball for Zekrom that took 2 was no line at all (puzzle zoro-ball-zekrom-over-box).
 */
function copierBenched(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const side = state.players[me];
  if (side.bench.length >= side.benchLimit) return [];
  const whose = copiesNothing(state, me);
  if (!whose) return [];
  return benchedBy(state, me, heaved, (id) => copySource(id, whose), ['Poké Pad', 'Ultra Ball']);
}

/** The positions with a wanted Basic Pokemon benched: from the hand, or found with the first of these Items held. */
function benchedBy(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
  wanted: (cardId: string) => boolean,
  items: string[],
): (Position & { heave: boolean })[] {
  const side = state.players[me];
  const found: (Position & { heave: boolean })[] = [];
  const bench = (at: GameState, steps: Action[], cost: number) => {
    const cardId = at.players[me].hand.find(
      (id) => wanted(id) && canPlayBasicToBench(at, me, id),
    );
    if (!cardId) return;
    const action: Action = { type: 'PlayBasicToBench', player: me, cardId };
    const next = after(at, action);
    if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) return;
    found.push({ state: next, steps: [...steps, action], cost, heave: heaved, benched: true });
  };
  if (side.hand.some(wanted)) {
    bench(state, [], 1.5);
    return found;
  }
  const ball = items
    .map((name) => find(side.hand, name))
    .find((id) => !!id && canPlayTrainer(state, me, id));
  if (!ball) return found;
  const play: Action = { type: 'UseTrainer', player: me, cardId: ball };
  const asked = after(state, play);
  if (!asked) return found;
  // (With exactly 2 other cards in hand the discard needs no choice.)
  let steps: Action[] = [play];
  let searching: GameState | null = asked;
  if (asked.pendingChoice) {
    const picks = planPicks(
      { ...asked, pendingChoice: null },
      me,
      rulesFor(planFor(state, me)),
      asked.pendingChoice,
    );
    if (!picks) return found;
    const discard: Action = { type: 'ResolveChoice', player: me, picks };
    searching = after(asked, discard);
    steps = [play, discard];
  }
  const search = searching?.pendingSearch;
  if (!searching || !search) return found;
  const pick = searchChoices(searching, search).find((c) => c.valid && wanted(c.cardId));
  if (!pick) return found;
  const take: Action = { type: 'ResolveSearch', player: me, picks: [pick.index] };
  const fetched = after(searching, take);
  if (fetched && !fetched.pendingChoice && !fetched.pendingSearch) {
    bench(fetched, [...steps, take], CARD_DB[ball].name in DISCARD_COST ? 2.5 : 1.5);
  }
  return found;
}

/** The Items that find a Basic for the Bench, and how many each takes: Poffin puts up to 2 onto it. */
const BENCH_FETCHERS: Record<string, number> = {
  'Buddy-Buddy Poffin': 2,
  'Poké Pad': 1,
  'Ultra Ball': 1,
};

/**
 * A `benchForKnockOut` Basic fetched from the deck and benched, with any in hand (`upTo` in all): Victini found by
 * Poffin, Poké Pad or Ultra Ball for Victory Cheer's 10 more. Ultra Ball discards as the plan does (Ethan's Adventures
 * first, which Buddy Blast counts). The second Victini that made the winning Knock Out stayed in the deck (Cynthia's
 * Garchomp game 12, turn 15).
 */
function fetchedBenchers(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const plan = planFor(state, me);
  const benching = plan?.benchForKnockOut;
  if (!benching || !holds(state, me, plan, benching.when)) return [];
  const wanted = (cardId: string) => benching.cards.includes(CARD_DB[cardId].name);
  const found: (Position & { heave: boolean })[] = [];
  for (const ball of distinct(state.players[me].hand, (id) => CARD_DB[id].name in BENCH_FETCHERS)) {
    if (!canPlayTrainer(state, me, ball)) continue;
    const play: Action = { type: 'UseTrainer', player: me, cardId: ball };
    let at = after(state, play);
    const steps: Action[] = [play];
    if (at?.pendingChoice) {
      const picks = planPicks({ ...at, pendingChoice: null }, me, rulesFor(plan), at.pendingChoice);
      if (!picks) continue;
      const discard: Action = { type: 'ResolveChoice', player: me, picks };
      at = after(at, discard);
      steps.push(discard);
    }
    const search = at?.pendingSearch;
    if (!at || !search) continue;
    const room = at.players[me].benchLimit - at.players[me].bench.length;
    const most = Math.min(BENCH_FETCHERS[CARD_DB[ball].name], benching.upTo ?? 1, room);
    const picks = searchChoices(at, search)
      .filter((c) => c.valid && wanted(c.cardId))
      .slice(0, most)
      .map((c) => c.index);
    if (picks.length === 0) continue;
    const take: Action = { type: 'ResolveSearch', player: me, picks };
    let next = after(at, take);
    steps.push(take);
    // Then the ones in hand onto the Bench, the found ones with them (`upTo` in all).
    const direct = search.destination === 'hand' ? 0 : picks.length;
    for (let benched = direct; next && benched < (benching.upTo ?? 1); benched++) {
      if (next.pendingChoice || next.pendingSearch || next.pendingConfirm) break;
      const cardId = next.players[me].hand.find(
        (id) => wanted(id) && canPlayBasicToBench(next!, me, id),
      );
      if (!cardId) break;
      const bench: Action = { type: 'PlayBasicToBench', player: me, cardId };
      const placed = after(next, bench);
      if (!placed) break;
      next = placed;
      steps.push(bench);
    }
    if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) continue;
    found.push({ state: next, steps, cost: 2.5, heave: heaved, benched: true });
  }
  return found;
}

/** A Supporter that a Knock Out line plays itself: a boost (Black Belt's Training), or Janine's Secret Art's Energy. */
const lineSupporter = (cardId: string) =>
  !!CARD_DB[cardId].subtypes?.includes('Supporter') &&
  (CARD_DB[cardId].name === "Janine's Secret Art" || purposesOf(cardId).includes('boost'));

/**
 * The same, with Crispin for a deck that plans its Energy to the turn's attack (`switchForKnockOut`): Cyrano was played
 * and the turn passed with Meowth ex in hand, a Crispin away from 3 Prizes (Basic Box vs Mega Lucario seed 91002, turn 9).
 */
const fetchedSupporter = (state: GameState, me: PlayerId, cardId: string) =>
  lineSupporter(cardId) ||
  (CARD_DB[cardId].name === 'Crispin' && !!planFor(state, me)?.switchForKnockOut);

/**
 * Meowth ex benched to fetch the Supporter the Knock Out needs (`lineSupporter`; Boss's Orders is a gust source, see
 * `gustSources`). Not late in the game for less than the win, as for the Boss. (zb-s0 game 9, turn 12, one Prize left:
 * Janine's Secret Art and the turn's Energy ready the Benched Zoroark ex, Chains brings it in, and Night Joker wins.)
 */
function meowthed(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const { hand, deck } = state.players[me];
  const meowth = find(hand, 'Meowth ex');
  if (
    !meowth ||
    state.turnFlags.supporterPlayed ||
    state.turnFlags.abilitiesUsed.includes('group:Last-Ditch') ||
    !deck.some((id) => fetchedSupporter(state, me, id)) ||
    !canPlayBasicToBench(state, me, meowth) ||
    !abilitiesActive(state, { card: CARD_DB[meowth] } as PokemonInPlay)
  )
    return [];
  const bench: Action = { type: 'PlayBasicToBench', player: me, cardId: meowth };
  const yes: Action = { type: 'ResolveConfirm', player: me, yes: true };
  const benched = after(state, bench);
  const at = benched?.pendingConfirm ? after(benched, yes) : null;
  const search = at?.pendingSearch;
  if (!at || !search) return [];
  const seen = new Set(hand.map((id) => CARD_DB[id].name));
  return searchChoices(at, search).flatMap((choice) => {
    const { name } = CARD_DB[choice.cardId];
    if (!choice.valid || !fetchedSupporter(state, me, choice.cardId) || seen.has(name)) return [];
    seen.add(name);
    const take: Action = { type: 'ResolveSearch', player: me, picks: [choice.index] };
    const next = after(at, take);
    if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) return [];
    const steps = [bench, yes, take];
    const helper = name === 'Crispin';
    return [{ state: next, steps, cost: 2.5, heave: heaved, benched: true, fetcher: true, helper }];
  });
}

const SKYLINER = 'Latias ex';
const MEOWTH_CARD = BOT_CARDS.find((c) => c.name === 'Meowth ex')!;

/** The Active has a Retreat Cost that Latias ex's Skyliner would take away: none is in play. */
function skylinerFrees(state: GameState, me: PlayerId): boolean {
  const { active, bench } = state.players[me];
  return (
    !!active &&
    !active.card.evolvesFrom &&
    !state.turnFlags.retreated &&
    bench.length > 0 &&
    ![active, ...bench].some((p) => p.card.name === SKYLINER) &&
    retreatCostOf(state, me, active).cost > 0
  );
}

/** Who Ultra Ball could find for `helped`: Latias ex to free the retreat, Meowth ex for a Crispin (or the winning Boss's Orders) still in the deck. */
function helpersFor(state: GameState, me: PlayerId): string[] {
  const { hand, deck, bench, benchLimit } = state.players[me];
  if (!planFor(state, me)?.switchForKnockOut || bench.length >= benchLimit) return [];
  const catches =
    !state.turnFlags.supporterPlayed &&
    !state.turnFlags.abilitiesUsed.includes('group:Last-Ditch') &&
    !find(hand, 'Meowth ex') &&
    abilitiesActive(state, { card: MEOWTH_CARD } as PokemonInPlay);
  const crispin = !find(hand, 'Crispin') && !!find(deck, 'Crispin');
  const boss = !find(hand, BOSS) && !!find(deck, BOSS) && canWinNow(state, me);
  return [
    ...(!find(hand, SKYLINER) && find(deck, SKYLINER) && skylinerFrees(state, me) ? [SKYLINER] : []),
    ...(catches && (crispin || boss) ? ['Meowth ex'] : []),
  ];
}

/**
 * For a `switchForKnockOut` deck (Basic Box): Latias ex benched so that the retreat is free, from the hand or found by
 * Ultra Ball, and Ultra Ball for the Meowth ex that fetches Crispin (`meowthed`). (Seed 91006 vs Dragapult, turn 9: a
 * Kangaskhan paid 3 Energy to retreat with Latias ex in hand. Seed 91007 vs N Zoroark, turn 10: Ultra Ball for Latias ex
 * brought up a charged Teal Mask for 2 Prizes. Seed 91001 vs Mega Lucario, turn 8: the turn passed.)
 */
function helped(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
): (Position & { heave: boolean })[] {
  const plan = planFor(state, me);
  if (!plan?.switchForKnockOut || state.players[me].bench.length >= state.players[me].benchLimit)
    return [];
  const frees = skylinerFrees(state, me);
  const benchLatias = (from: GameState, steps: Action[], cost: number) => {
    const latias = find(from.players[me].hand, SKYLINER);
    if (!latias || !canPlayBasicToBench(from, me, latias)) return [];
    const bench: Action = { type: 'PlayBasicToBench', player: me, cardId: latias };
    const next = after(from, bench);
    return next
      ? [{ state: next, steps: [...steps, bench], cost, heave: heaved, helper: true }]
      : [];
  };
  const found: (Position & { heave: boolean })[] = frees ? benchLatias(state, [], 0.3) : [];
  const ball = find(state.players[me].hand, 'Ultra Ball');
  if (!ball || !canPlayTrainer(state, me, ball)) return found;
  const wanted = helpersFor(state, me);
  if (wanted.length === 0) return found;
  const play: Action = { type: 'UseTrainer', player: me, cardId: ball };
  const asked = after(state, play);
  if (!asked?.pendingChoice) return found;
  const picks = planPicks(
    { ...asked, pendingChoice: null },
    me,
    rulesFor(plan),
    asked.pendingChoice,
  );
  if (!picks) return found;
  const discard: Action = { type: 'ResolveChoice', player: me, picks };
  const at = after(asked, discard);
  if (!at?.pendingSearch) return found;
  for (const name of wanted) {
    const choice = searchChoices(at, at.pendingSearch).find(
      (c) => c.valid && CARD_DB[c.cardId].name === name,
    );
    if (!choice) continue;
    const take: Action = { type: 'ResolveSearch', player: me, picks: [choice.index] };
    const next = after(at, take);
    if (!next || next.pendingChoice || next.pendingSearch) continue;
    const steps = [play, discard, take];
    if (name === SKYLINER) {
      found.push(...benchLatias(next, steps, 2).map((p) => ({ ...p, benched: true })));
    } else {
      found.push(
        ...meowthed(next, me, heaved)
          .filter((p) => p.helper)
          .map((p) => ({ ...p, steps: [...steps, ...p.steps], cost: p.cost + 2 })),
      );
      // (Meowth ex in hand is a gust: see `gustSources`. For the win only: Starmie Froslass vs Mega Lucario seed 250001,
      // turn 12, with a Mega Lucario ex 20 HP from falling on the Bench.)
      if (canWinNow(state, me)) found.push({ state: next, steps, cost: 2, heave: heaved, forWin: true });
    }
  }
  return found;
}

/** The damage Tools a Knock Out line puts on the Active (see `extras`). */
const DAMAGE_TOOLS = ['Brave Bangle', 'Binding Mochi'];

/**
 * The Items Secret Box can take to bring the attacker a Pokemon in play evolves into: Night Stretcher from the discard
 * pile; Poké Pad from the deck; Sacred Ash with a finder in hand, when every copy is in the discard pile.
 */
function boxFinders(state: GameState, me: PlayerId): string[] {
  if (!recoversForLine(planFor(state, me))) return [];
  const attacker = attackerToFind(state, me);
  if (!attacker) return [];
  const { hand, deck, discard } = state.players[me];
  const holds = EVOLUTION_FINDERS.some((name) => find(hand, name));
  const inDeck = !!find(deck, attacker);
  return [
    ...(find(discard, attacker) ? ['Night Stretcher'] : []),
    ...(inDeck && !find(hand, 'Poké Pad') ? ['Poké Pad'] : []),
    ...(!inDeck && holds ? ['Sacred Ash'] : []),
  ];
}

/**
 * The deck's last card when Secret Box may be paid with the whole hand for it: with 3 Pokemon
 * on the Bench. (A lone Applin on
 * turn 2 gave up its Lillie's Determination, Dipplin and Bug Catching Set for 1 Prize, and lost.)
 */
const paysForLastCard = (state: GameState, me: PlayerId): string | null =>
  (!state.turnFlags.supporterPlayed && state.players[me].bench.length >= 3 && planFor(state, me)?.lastCard) || null;

/**
 * What an open Secret Box search could take for a Knock Out, as sets of picks: each Stadium the deck has (one set
 * each, then one with none), with the plan's own Knock Out Supporter (else a boost one), a damage Tool and a boost
 * Item. Empty when the search is not Secret Box's or finds none of them.
 */
export function boxPickSets(state: GameState, me: PlayerId): number[][] {
  const search = state.pendingSearch;
  if (!search || search.source !== 'Secret Box' || search.player !== me) return [];
  const choices = searchChoices(state, search).filter((c) => c.valid);
  const own = planFor(state, me)?.knockOutSupporters ?? [];
  const is = (id: string, subtype: string) => !!CARD_DB[id].subtypes?.includes(subtype);
  const firstOf = (test: (id: string) => boolean) => choices.find((c) => test(c.cardId))?.index;
  const supporter =
    firstOf((id) => is(id, 'Supporter') && own.includes(CARD_DB[id].name)) ??
    firstOf((id) => is(id, 'Supporter') && purposesOf(id).includes('boost'));
  const tool = firstOf((id) => DAMAGE_TOOLS.includes(CARD_DB[id].name));
  const item = firstOf((id) => is(id, 'Item') && purposesOf(id).includes('boost'));
  const inPlay = state.stadium ? CARD_DB[state.stadium].name : null;
  const seen = new Set<string>();
  const stadiums = choices.filter((c) => {
    const name = CARD_DB[c.cardId].name;
    if (!is(c.cardId, 'Stadium') || name === inPlay || seen.has(name)) return false;
    seen.add(name);
    return !forbidden(state, me, c.cardId);
  });
  const base = [supporter, tool, item].filter((index): index is number => index !== undefined);
  const sets = [...stadiums.map((c) => [c.index, ...base]), base];
  // The Item that brings the evolution that attacks (see `evolvedFromDeck`).
  for (const name of boxFinders(state, me)) {
    const finder = firstOf((id) => CARD_DB[id].name === name);
    if (finder === undefined) continue;
    const with_ = [supporter, tool, finder].filter((index): index is number => index !== undefined);
    sets.push(...stadiums.map((c) => [c.index, ...with_]), with_);
  }
  // N's PP Up for the Benched attacker's last Energy, with the boost Supporter or with Boss's Orders (zb-s0 game 14,
  // turn 7: a Thunder-locked Active, a Benched Zoroark ex one Energy short and a Mega Kangaskhan ex at 250 damage).
  const side = state.players[me];
  const ppUp = firstOf((id) => CARD_DB[id].name === "N's PP Up");
  const boss = state.turnFlags.supporterPlayed
    ? undefined
    : firstOf((id) => CARD_DB[id].name === BOSS);
  if (ppUp !== undefined && side.discard.some((id) => isBasicEnergy(id))) {
    for (const with_ of new Set([boss, supporter])) {
      sets.push([with_, tool, ppUp].filter((index): index is number => index !== undefined));
    }
  }
  // The deck's last card (Gladion's Final Battle) and a damage Tool alone: anything else would stay in the hand with it.
  const last = paysForLastCard(state, me);
  if (last) {
    const held = find(side.hand, last) ? undefined : firstOf((id) => CARD_DB[id].name === last);
    sets.push([held, tool].filter((index): index is number => index !== undefined));
  }
  return sets.filter((set) => set.length > 0);
}

/**
 * Secret Box's discards for a deck that plays its last card alone (Gladion's Final Battle): the cards the rest of the turn
 * can't play out, a Supporter first, and never the turn's Energy (see `withEmptiedHand`). Null for any other deck.
 */
function deadPay(state: GameState, me: PlayerId, choice: PendingChoice): number[] | null {
  const last = paysForLastCard(state, me);
  if (!last) return null;
  const inPlay = state.stadium ? CARD_DB[state.stadium].name : null;
  const rank = (id: string): number => {
    const card = CARD_DB[id];
    if (card.name === last) return 9;
    if (card.subtypes?.includes('Supporter') || card.name === inPlay) return 0;
    if (card.supertype === 'Energy') return state.turnFlags.energyAttached ? 0 : 5;
    if (card.evolvesFrom) return 1;
    return card.name === 'Bug Catching Set' ? 2 : 3;
  };
  const cards = choice.options.flatMap((option, k) =>
    option.kind === 'hand' ? [{ k, rank: rank(option.cardId) }] : [],
  );
  const picks = cards.sort((a, b) => a.rank - b.rank || a.k - b.k).slice(0, choice.min);
  if (picks.length < choice.min || picks.some((pick) => pick.rank === 9)) return null;
  return picks.map((pick) => pick.k).sort((a, b) => a - b);
}

/**
 * Secret Box played for the Knock Out: its 3 discards as the plan makes them (Ethan's Adventures first, each 60 more
 * for Buddy Blast), then the boosts it finds (`boxPickSets`), which `extras` plays. Gravity Mountain and Kieran
 * stayed in the deck beside a Secret Box on a turn they Knocked Out a Cynthia's Garchomp ex (Cynthia's Garchomp).
 */
function boxed(state: GameState, me: PlayerId, heaved: boolean): (Position & { heave: boolean })[] {
  const box = find(state.players[me].hand, 'Secret Box');
  if (!box || !canPlayTrainer(state, me, box)) return [];
  const play: Action = { type: 'UseTrainer', player: me, cardId: box };
  const asked = after(state, play);
  if (!asked?.pendingChoice) return [];
  const plan = planFor(state, me);
  const choice = asked.pendingChoice;
  const pay = (kept?: string): number[] | null => {
    // (Without the card it keeps among the options.)
    const open = choice.options.flatMap((option, k) =>
      kept && option.kind === 'hand' && CARD_DB[option.cardId].name === kept ? [] : [k],
    );
    if (open.length < choice.min) return null;
    const options = open.map((k) => choice.options[k]);
    const picks = planPicks({ ...asked, pendingChoice: null }, me, rulesFor(plan), { ...choice, options });
    return picks && picks.map((k) => open[k]).sort((x, y) => x - y);
  };
  // The plan's discards; and, for the evolution that attacks, ones that keep the Item that finds it.
  const keeps =
    recoversForLine(plan) && attackerToFind(state, me)
      ? EVOLUTION_FINDERS.find((name) => find(state.players[me].hand, name))
      : undefined;
  // (And every Supporter the plan plays for its damage, discarded: Boss's Orders or Kieran is then the turn's Supporter.
  // Two Ethan's Adventure in hand, and only one went: Mega Lucario game 14, turn 9.)
  const own = plan?.knockOutSupporters ?? [];
  const spent = choice.options.flatMap((option, k) =>
    option.kind === 'hand' && own.includes(CARD_DB[option.cardId].name) ? [k] : [],
  );
  const usual = pay();
  const all =
    spent.length > 1 && usual
      ? [...new Set([...spent, ...usual])].slice(0, choice.min).sort((x, y) => x - y)
      : null;
  const ways = new Map([usual, all, ...(keeps ? [pay(keeps)] : []), deadPay(asked, me, choice)].map((picks) => [String(picks), picks]));
  return [...ways.values()].flatMap((picks) => {
    if (!picks) return [];
    const discard: Action = { type: 'ResolveChoice', player: me, picks };
    const at = after(asked, discard);
    if (!at?.pendingSearch) return [];
    return boxPickSets(at, me).flatMap((set) => {
      const take: Action = { type: 'ResolveSearch', player: me, picks: set };
      const next = after(at, take);
      if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) return [];
      const steps = [play, discard, take];
      const evolving = recoversForLine(plan)
        ? [...stretchedEvolutions(next, me, heaved), ...evolvedFromDeck(next, me, heaved)]
        : [];
      return [
        { state: next, steps, cost: 3, heave: heaved },
        ...evolving.map((p) => ({ ...p, steps: [...steps, ...p.steps], cost: 3 + p.cost })),
      ];
    });
  });
}

/**
 * The search picks that make a Knock Out line that isn't there without them (Pecharunt ex fetched for Subjugating
 * Chains, see `chainsBenched`; a `benchForKnockOut` Basic, see `fetchedBenchers`): one card, else two alike (Poffin's
 * two Victini). Null when none does.
 */
export function fetchPicks(state: GameState, me: PlayerId): number[] | null {
  const search = state.pendingSearch;
  if (!search) return null;
  // (Subjugating Chains' Pecharunt ex, or a Basic the deck benches for Do the Wave: Poffin's find.)
  const benches = planFor(state, me)?.benchForKnockOut?.cards ?? [];
  const whose = copiesNothing(state, me);
  const evolves = recoversForLine(planFor(state, me)) ? attackerToFind(state, me) : null;
  const ballHelpers = search.source === 'Ultra Ball' ? helpersFor(state, me) : [];
  const valid = searchChoices(state, search).filter(
    (c) =>
      c.valid &&
      (hasChains(c.cardId) ||
        (whose !== null && copySource(c.cardId, whose)) ||
        benches.includes(CARD_DB[c.cardId].name) ||
        CARD_DB[c.cardId].name === evolves ||
        (search.source === 'Last-Ditch Catch' && fetchedSupporter(state, me, c.cardId)) ||
        ballHelpers.includes(CARD_DB[c.cardId].name)),
  );
  const boxSets = boxPickSets(state, me);
  if (valid.length === 0 && boxSets.length === 0) return null;
  // (Without the pick, a line may still find the card another way, at more cost: Poffin played for a Victini that
  // the line could also get with Poké Pad took nothing, and the Poké Pad went too.)
  const without0 = { ...state, pendingSearch: null, playZone: null };
  const without = bestLine({ ...state, pendingSearch: null }, me);
  const hitsWith =
    !!planFor(state, me)?.switchForKnockOut &&
    ['Ultra Ball', 'Last-Ditch Catch'].includes(search.source);
  let hits: boolean | null = null;
  const hitsAlready = () => (hits ??= !!hitLine(without0, me));
  const makes = (picks: number[]) => {
    const next = applyAction(state, { type: 'ResolveSearch', player: me, picks });
    if (next === state || next.pendingChoice || next.pendingSearch) return false;
    const line = bestLine(next, me);
    // (A `switchForKnockOut` deck's helpers are fetched for a big hit too, when there is no Knock Out either way.)
    if (!line) return !without && hitsWith && !hitsAlready() && !!hitLine(next, me);
    if (!without) return true;
    if (line.wins !== without.wins) return line.wins;
    return (
      line.prizes > without.prizes || (line.prizes === without.prizes && line.cost < without.cost)
    );
  };
  // (Secret Box's boosts, see `boxed`.)
  let box: { set: number[]; line: Line } | null = null;
  for (const set of boxSets) {
    if (!makes(set)) continue;
    const line = bestLine(applyAction(state, { type: 'ResolveSearch', player: me, picks: set }), me)!;
    if (!box || (line.wins && !box.line.wins) || line.prizes > box.line.prizes) box = { set, line };
  }
  if (box) return box.set;
  const names = new Set<string>();
  // (Between Latias ex and Meowth ex, the one whose line is best, not the first in the deck.)
  let helper: { picks: number[]; line: Line | null } | null = null;
  for (const c of valid) {
    if (names.has(CARD_DB[c.cardId].name)) continue;
    names.add(CARD_DB[c.cardId].name);
    if (!makes([c.index])) continue;
    if (!hitsWith) return [c.index];
    const line = bestLine(
      applyAction(state, { type: 'ResolveSearch', player: me, picks: [c.index] }),
      me,
    );
    if (!helper || (line && (!helper.line || better(line, helper.line, false))))
      helper = { picks: [c.index], line };
  }
  if (helper) return helper.picks;
  for (const name of names) {
    const [first, second] = valid.filter((c) => CARD_DB[c.cardId].name === name);
    if (second && makes([first.index, second.index])) return [first.index, second.index];
  }
  return null;
}

/** The positions Subjugating Chains reaches from this one: its UseAbility, then the choice of who comes in. */
function chained(
  position: Position & { heave: boolean },
  me: PlayerId,
): (Position & { heave: boolean })[] {
  const at = position.state;
  const side = at.players[me];
  const found: (Position & { heave: boolean })[] = [];
  for (const target of spots(at, me)) {
    const pokemon = target === 'active' ? side.active : side.bench[target];
    const index = pokemon?.card.abilities?.findIndex((a) => a.name === 'Subjugating Chains') ?? -1;
    if (index < 0) continue;
    const use: Action = { type: 'UseAbility', player: me, target, abilityIndex: index };
    const asked = after(at, use);
    if (!asked) continue;
    const choice = asked.pendingChoice;
    if (!choice) {
      // (A single Pokemon to bring in is chosen by itself.)
      if (!asked.pendingSearch) {
        found.push({
          ...position,
          state: asked,
          steps: [...position.steps, use],
          cost: position.cost + 0.6,
        });
      }
      break;
    }
    choice.options.forEach((_, pick) => {
      const pickAction: Action = { type: 'ResolveChoice', player: me, picks: [pick] };
      const next = after(asked, pickAction);
      if (!next || next.pendingChoice || next.pendingSearch) return;
      found.push({
        ...position,
        state: next,
        steps: [...position.steps, use, pickAction],
        cost: position.cost + 0.6,
      });
    });
    break; // (One Subjugating Chains a turn.)
  }
  return found;
}

/** Where a gust could come from in this position. */
function gustSources(
  state: GameState,
  me: PlayerId,
  heave: boolean,
  fetching: boolean,
): GustSource[] {
  if (state.players[other(me)].bench.length === 0) return [];
  const sources: GustSource[] = heave ? ['heave'] : [];
  if (state.turnFlags.supporterPlayed) return sources;
  const { hand, deck } = state.players[me];
  const boss = find(hand, BOSS);
  if (fetching || (boss && canPlayTrainer(state, me, boss))) return [...sources, 'boss'];
  const meowth = find(hand, 'Meowth ex');
  const card = meowth ? CARD_DB[meowth] : null;
  if (
    meowth &&
    find(deck, BOSS) &&
    canPlayBasicToBench(state, me, meowth) &&
    !state.turnFlags.abilitiesUsed.includes('group:Last-Ditch') &&
    abilitiesActive(state, { card } as PokemonInPlay)
  ) {
    sources.push('meowth');
  }
  return sources;
}

/**
 * A `lastCard` deck (Gladion's Final Battle: only as the last card in hand): each position, and it with the rest of the
 * hand played out (Poffin, Basics, Energy, Tools, a Stadium), when that leaves the card alone: the boost step after it
 * then works.
 */
function withEmptiedHand<T extends Position>(list: T[], me: PlayerId): T[] {
  // Gladion's Final Battle needs the hand played out first: the Knock Out line plays Poffin, Basics, Energy, Tools and a
  // Stadium, then Gladion's, instead of never reaching it (0 of 40 Festival Lead games played it).
  return list.flatMap((position) => {
    const plan = planFor(position.state, me);
    const last = plan?.lastCard;
    if (!last || !find(position.state.players[me].hand, last)) return [position];
    let state = position.state;
    const steps: Action[] = [];
    const take = (action: Action | null, next?: GameState | null): boolean => {
      const result = next ?? (action ? after(state, action) : null);
      if (!result || result.pendingChoice || result.pendingSearch || result.pendingConfirm)
        return false;
      if (action) steps.push(action);
      state = result;
      return true;
    };
    /** A Basic the plan benches for a Knock Out (or any Basic), while the Bench has room: as search picks. */
    const benchPick = (asked: GameState): number[] => {
      const { bench, benchLimit } = asked.players[me];
      if (!asked.pendingSearch || bench.length >= benchLimit) return [];
      const valid = searchChoices(asked, asked.pendingSearch).filter(
        (c) => c.valid && isBasicPokemon(CARD_DB[c.cardId]),
      );
      const wanted = plan?.benchForKnockOut?.cards ?? [];
      const best =
        wanted.flatMap((n) => valid.filter((c) => CARD_DB[c.cardId].name === n))[0] ?? valid[0];
      return best ? [best.index] : [];
    };
    /** Plays a Trainer through its discard choice (`discard` picks the hand cards) and its search (`search`). */
    const playWithPicks = (
      cardId: string,
      discard: ((cardId: string) => boolean) | null,
      search: (asked: GameState) => number[],
    ): boolean => {
      let next = after(state, { type: 'UseTrainer', player: me, cardId });
      const added: Action[] = [{ type: 'UseTrainer', player: me, cardId }];
      if (next?.pendingChoice && discard) {
        const asked = next.pendingChoice;
        // (A second copy of the last card is discarded too: one is kept.)
        let kept = false;
        const picks = asked.options.flatMap((option, index) => {
          if (option.kind !== 'hand') return [];
          if (discard(option.cardId)) return [index];
          if (kept) return [index];
          kept = true;
          return [];
        });
        if (picks.length !== asked.min) return false;
        const answer: Action = { type: 'ResolveChoice', player: me, picks };
        next = after(next, answer);
        added.push(answer);
      }
      if (next?.pendingSearch) {
        const answer: Action = { type: 'ResolveSearch', player: me, picks: search(next) };
        next = after(next, answer);
        added.push(answer);
      }
      if (!next || next.pendingChoice || next.pendingSearch || next.pendingConfirm) return false;
      steps.push(...added);
      state = next;
      return true;
    };
    /** An outlet that discards exactly the rest of the hand: Ultra Ball 2 (and it fetches a Basic to bench), Secret Box 3. */
    const outlet = (name: string, discards: number) => {
      const { hand } = state.players[me];
      const id = find(hand, name);
      if (!id || hand.length !== discards + 2 || !canPlayTrainer(state, me, id)) return false;
      return playWithPicks(
        id,
        (option) => CARD_DB[option].name !== last,
        name === 'Ultra Ball' ? benchPick : () => [],
      );
    };
    const isLast = () =>
      state.players[me].hand.length === 1 && CARD_DB[state.players[me].hand[0]].name === last;
    // The outlet played as soon as the hand is its size, with playable cards among its discards (Brave Bangle
    // discarded with a second Festival Grounds): each such branch is a position of its own.
    const branches: T[] = [];
    const branch = () => {
      // (Not while a Basic in hand could be benched instead: it is one more Benched Pokemon for Do the Wave.)
      if (state.players[me].hand.some((id) => canPlayBasicToBench(state, me, id))) return;
      const saved = { state, length: steps.length };
      if (outlet('Ultra Ball', 2) || outlet('Secret Box', 3)) {
        for (let guard = 0; guard < 2 && !isLast(); guard++) {
          const basic = state.players[me].hand.find(
            (id) => CARD_DB[id].name !== last && canPlayBasicToBench(state, me, id),
          );
          if (!basic || !take({ type: 'PlayBasicToBench', player: me, cardId: basic })) break;
        }
        if (isLast()) {
          branches.push({
            ...position,
            state,
            steps: [...position.steps, ...steps],
            cost: position.cost + 0.5 * steps.length,
          });
        }
      }
      state = saved.state;
      steps.length = saved.length;
    };
    for (let guard = 0; guard < 12 && state.players[me].hand.length > 1; guard++) {
      branch();
      const { hand } = state.players[me];
      const done = hand.some((cardId) => {
        const card = CARD_DB[cardId];
        const cardName = card.name;
        if (cardName === last) return false;
        if (card.supertype === 'Energy') {
          return preferred(state, me).some(
            (target) =>
              canAttachEnergy(state, me, cardId, target) &&
              take({ type: 'AttachEnergy', player: me, cardId, target }),
          );
        }
        if (card.subtypes?.includes('Pokémon Tool') || card.subtypes?.includes('Tool')) {
          // (Brave Bangle on the Active for the hit; any other Tool on the bench, a Goldeen first.)
          const rank = (t: Target) =>
            cardName === 'Brave Bangle'
              ? 0
              : t === 'active'
                ? 2
                : state.players[me].bench[t]?.card.name === 'Goldeen'
                  ? 0
                  : 1;
          return [...spots(state, me)]
            .sort((a, b) => rank(a) - rank(b))
            .some(
              (target) =>
                canAttachTool(state, me, cardId, target) &&
                take({ type: 'AttachTool', player: me, cardId, target }),
            );
        }
        if (card.supertype === 'Pokemon') {
          return (
            canPlayBasicToBench(state, me, cardId) &&
            take({ type: 'PlayBasicToBench', player: me, cardId })
          );
        }
        if (card.name === 'Buddy-Buddy Poffin' && canPlayTrainer(state, me, cardId)) {
          const play: Action = { type: 'UseTrainer', player: me, cardId };
          const asked = after(state, play);
          const benching = plan?.benchForKnockOut?.cards ?? [];
          const picks = asked?.pendingSearch
            ? benching
                .flatMap((n) =>
                  searchChoices(asked, asked.pendingSearch!).filter(
                    (c) => c.valid && CARD_DB[c.cardId].name === n,
                  ),
                )
                .slice(0, 2)
                .map((c) => c.index)
            : [];
          const next =
            asked && picks.length
              ? after(asked, { type: 'ResolveSearch', player: me, picks })
              : null;
          return (
            take(play, next) && (steps.push({ type: 'ResolveSearch', player: me, picks }), true)
          );
        }
        if (
          card.subtypes?.includes('Stadium') &&
          !forbidden(state, me, cardId) &&
          canPlayTrainer(state, me, cardId)
        ) {
          return take({ type: 'UseTrainer', player: me, cardId });
        }
        // An evolution onto a Pokemon that can take it, a Benched one first (Seaking, Thwackey, Rabsca, Dipplin).
        if (card.evolvesFrom) {
          const targets = [
            ...state.players[me].bench.map((_, i) => i as Target),
            'active' as Target,
          ];
          return targets.some(
            (target) =>
              canEvolve(state, me, cardId, target) &&
              take({ type: 'Evolve', player: me, cardId, target }),
          );
        }
        // Poke Pad for a Basic to bench (it is benched on the next pass): the hand gives up a card, the Bench gains one.
        // With the Bench full it finds nothing, one card fewer in hand.
        if (card.name === 'Poké Pad' && canPlayTrainer(state, me, cardId)) {
          // (After Buddy-Buddy Poffin, which can't be played onto a full Bench: Mega Lucario game 9, turn 12.)
          const poffin = find(hand, 'Buddy-Buddy Poffin');
          if (poffin && canPlayTrainer(state, me, poffin)) return false;
          return playWithPicks(cardId, null, benchPick);
        }
        // A look at the top of the deck (Bug Catching Set) takes nothing: what is there isn't known, and the hand is
        // one card closer to the last one (Mega Lucario game 11 turn 10: it was left in hand and Gladion's never came).
        if (card.subtypes?.includes('Item') && canPlayTrainer(state, me, cardId)) {
          const asked = after(state, { type: 'UseTrainer', player: me, cardId });
          if (asked?.pendingSearch?.scope.kind === 'top' && asked.pendingSearch.min === 0)
            return playWithPicks(cardId, null, () => []);
        }
        return false;
      });
      if (!done) break;
    }
    // The dead cards left (spare Supporters, a second Stadium) go to the outlet (see `outlet`).
    if (state.players[me].hand.length > 1 && !outlet('Ultra Ball', 2)) outlet('Secret Box', 3);
    for (let guard = 0; guard < 2 && state.players[me].hand.length > 1; guard++) {
      const basic = state.players[me].hand.find(
        (id) => CARD_DB[id].name !== last && canPlayBasicToBench(state, me, id),
      );
      if (!basic || !take({ type: 'PlayBasicToBench', player: me, cardId: basic })) break;
    }
    const emptied =
      state.players[me].hand.length === 1 && CARD_DB[state.players[me].hand[0]].name === last;
    return emptied && steps.length > 0
      ? [
          position,
          ...branches,
          {
            ...position,
            state,
            steps: [...position.steps, ...steps],
            cost: position.cost + 0.5 * steps.length,
          },
        ]
      : [position, ...branches];
  });
}

/**
 * The boosts in hand, as sequences of the moves that play them: each Stadium in hand (or none) first, then the boost
 * Items, Tools and Abilities, then one boost Supporter (each in its own sequence). Every prefix of a sequence is a
 * line of its own (see `search`).
 */
function extras(state: GameState, me: PlayerId): Action[][] {
  const { hand } = state.players[me];
  const play = (cardId: string): Action => ({ type: 'UseTrainer', player: me, cardId });
  // Every Stadium, each in a sequence of its own: the first in hand was the only one tried, and a Battle Cage held
  // ahead of Gravity Mountain kept its -30 HP out of every line (Cynthia's Garchomp game 12, turn 15).
  const stadiums = distinct(
    hand,
    (id) => !!CARD_DB[id].subtypes?.includes('Stadium') && !forbidden(state, me, id),
  );
  const boosts = hand.filter(
    (id) => purposesOf(id).includes('boost') && !!CARD_DB[id].subtypes?.includes('Item'),
  );
  // A boost Supporter too (Black Belt's Training, Kieran's 30 more), or one the plan plays for its damage (Ethan's
  // Adventure): one per sequence, as it takes the turn's Supporter (so not after a Boss's Orders).
  const own = planFor(state, me)?.knockOutSupporters ?? [];
  // (The plan's own first: of two that both Knock Out, the line found first is played, and an Adventure played stays
  // in the discard pile for every later Buddy Blast.)
  const supporters = distinct(
    hand,
    (id) =>
      !!CARD_DB[id].subtypes?.includes('Supporter') &&
      (purposesOf(id).includes('boost') || own.includes(CARD_DB[id].name)),
  ).sort((a, b) => Number(own.includes(CARD_DB[b].name)) - Number(own.includes(CARD_DB[a].name)));
  // A damage Tool on the Active, when that is what makes the Knock Out: Brave Bangle, Binding Mochi (+40 while
  // Poisoned, e.g. after Subjugating Chains).
  const worn: Action[] = ['Brave Bangle', 'Binding Mochi'].flatMap((name) => {
    const tool = find(hand, name);
    return tool && canAttachTool(state, me, tool, 'active')
      ? [{ type: 'AttachTool' as const, player: me, cardId: tool, target: 'active' as const }]
      : [];
  });
  // Every Transceiver, ahead of the one Miracle Headset.
  const transceivers = hand.filter((id) => CARD_DB[id].name === TRANSCEIVER);
  const headset = find(hand, 'Miracle Headset');
  const moves: Action[] = boosts.map(play);
  moves.push(...transceivers.map(play), ...worn, ...(headset ? [play(headset)] : []));
  // Munkidori's Adrena-Brain: up to 3 damage counters from one of ours onto their Active (the user's finisher).
  spots(state, me).forEach((target) => {
    const side = state.players[me];
    const pokemon = target === 'active' ? side.active : side.bench[target];
    const index = pokemon?.card.abilities?.findIndex((a) => a.name === 'Adrena-Brain') ?? -1;
    if (index >= 0 && abilityUnavailableReason(state, me, target, index) === null) {
      moves.push({ type: 'UseAbility', player: me, target, abilityIndex: index });
    }
  });
  const ends = supporters.length > 0 ? supporters.map((id) => [play(id)]) : [[]];
  // (The Stadium sequences first: of two lines that spend as many cards, the one with the Stadium keeps the Items.)
  return [...stadiums, null].flatMap((stadium) =>
    ends.map((end) => [...(stadium ? [play(stadium)] : []), ...moves, ...end]),
  );
}

/**
 * A boost Supporter's question, answered for its damage: Kieran's mode (30 more to their Active ex), a search the plan
 * plays the card for (`knockOutSupporters`) taking nothing. Null when it asks something else.
 */
function boostAnswer(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (choice?.handler === 'kieran') {
    const boost = choice.options.findIndex((o) => o.kind === 'mode' && /damage/.test(o.label));
    return boost < 0 ? null : { type: 'ResolveChoice', player: me, picks: [boost] };
  }
  const search = state.pendingSearch;
  const own = planFor(state, me)?.knockOutSupporters ?? [];
  if (search && !state.pendingChoice && own.includes(search.source)) {
    return { type: 'ResolveSearch', player: me, picks: [] };
  }
  return null;
}

/**
 * Adrena-Brain played out onto the opponent's Active: from our most damaged Pokemon, every counter it can move.
 * Null when it can't land there. (The bot's own choice handler aims it the same way once the line is followed.)
 */
function adrenaOnActive(state: GameState, me: PlayerId, use: Action): GameState | null {
  const asked = after(state, use);
  if (!asked?.pendingChoice) return null;
  const side = asked.players[me];
  const plan = planFor(state, me);
  const { handler, options, data } = asked.pendingChoice;
  const at = (slot: 'active' | number) => (slot === 'active' ? side.active : side.bench[slot]);
  let next: GameState | null = asked;
  // (With one damaged Pokemon the source is not asked for.)
  let from = handler === 'adrenaTarget' ? at(data?.slot as 'active' | number) : null;
  if (handler === 'adrenaSource') {
    // By what it can move, then the most damaged.
    const damage = (o: (typeof options)[number]) => {
      const pokemon = o.kind === 'pokemon' ? at(o.slot) : null;
      return pokemon ? movableCounters(plan, pokemon) * 100 + pokemon.damageCounters : -1;
    };
    const source = options.reduce((best, o, i) => (damage(o) > damage(options[best]) ? i : best), 0);
    const option = options[source];
    from = option?.kind === 'pokemon' ? at(option.slot) : null;
    next = after(next, { type: 'ResolveChoice', player: me, picks: [source] });
  }
  const most = from ? movableCounters(plan, from) : 0;
  if (most === 0) return null;
  for (let moved = 0; next?.pendingChoice && moved < most; moved += 1) {
    const onActive = next.pendingChoice.options.findIndex(
      (o) => o.kind === 'pokemon' && o.owner === other(me) && o.slot === 'active',
    );
    if (onActive < 0) return moved > 0 ? next : null;
    next = after(next, { type: 'ResolveChoice', player: me, picks: [onActive] });
  }
  if (next?.pendingChoice) {
    next = after(next, { type: 'ResolveChoice', player: me, picks: [] }); // Done
  }
  return next && !next.pendingChoice && !next.pendingSearch ? next : null;
}

const winsBy = (state: GameState, me: PlayerId, prizes: number, slot: Target): boolean => {
  if (prizes === 0) return false;
  const opponent = state.players[other(me)];
  // The last Prize, or the last Pokemon they have.
  return (
    prizes >= state.players[me].prizes.length || (slot === 'active' && opponent.bench.length === 0)
  );
};

/**
 * The game after a gust from the hand: Boss's Orders (or Meowth ex, which fetches it) leaves the hand, which a hand
 * attack (Powerful Hand) counts. Heave-Ho Catcher costs no card.
 */
function afterGustCard(state: GameState, me: PlayerId, sources: GustSource[]): GameState {
  if (sources.length === 0 || sources.includes('heave')) return state;
  const side = state.players[me];
  const card = find(side.hand, BOSS) ?? find(side.hand, 'Meowth ex');
  if (!card) return state;
  const hand = side.hand.slice();
  hand.splice(hand.indexOf(card), 1);
  return { ...state, players: { ...state.players, [me]: { ...side, hand } } };
}

/**
 * The names of the opponent's one main attacker line (Ceruledge ex, Charcadet), or none when they have several. By
 * their deck's plan; without one, by the Evolution Pokemon ex in their list.
 */
export function mainLine(state: GameState, me: PlayerId): string[] {
  const mains =
    planFor(state, other(me))?.attackers?.main ??
    threatCards(state, me)
      .filter((card) => card.evolvesFrom && hasTag(card, 'ex'))
      .map((card) => card.name);
  const tops = [...new Set(mains)].filter(
    (name) => !mains.some((higher) => preEvolutions(higher).includes(name)),
  );
  return tops.length === 1 ? [tops[0], ...preEvolutions(tops[0])] : [];
}

/** The most this position can take, without a gust and with each gust it has. */
function outcomes(state: GameState, me: PlayerId, slots: Target[], sources: GustSource[]) {
  const attacks = usableAttacks(state, me);
  const gusted = afterGustCard(state, me, sources);
  return slots.map((slot) => {
    const at = slot === 'active' ? state : gusted;
    const prizes = Math.max(
      0,
      ...attacks.map((entry) => attackOutcome(at, me, entry, slot).prizes),
    );
    return { slot, prizes: Math.floor(prizes), wins: winsBy(state, me, Math.floor(prizes), slot) };
  });
}

/** What a line is worth, a Confused attacker's at half. */
const odds = (line: Line, value: number) => (line.shaky ? value / 2 : value);

/**
 * `theirs`: the Prizes the opponent still needs. Of lines for the same Prizes, not the one whose attacker falls next turn
 * for the game, in any deck. (Not `weighsReply`, which counts every Prize given up: a Mega Sharpedo ex came up for the
 * Seaking a 1-Prize Toxtricity Knocked Out too, with 3 Prizes left to take, and fell. Mega Sharpedo vs Festival Lead seed
 * 130000, turn 7.)
 */
const better = (a: Line, b: Line | null, weighsReply = false, theirs = Infinity) => {
  if (!b) return true;
  const wins = odds(a, Number(a.wins)) - odds(b, Number(b.wins));
  if (wins !== 0) return wins > 0;
  const prizes = odds(a, a.prizes) - odds(b, b.prizes);
  if (prizes !== 0) return prizes > 0;
  // (Sure before a coin flip.)
  if (!a.shaky !== !b.shaky) return !a.shaky;
  if (weighsReply && !a.wins && a.gives !== b.gives) return a.gives < b.gives;
  // (The reply is a costly read: only with an attacker worth the game.)
  if (!a.wins && a.stake !== b.stake && Math.max(a.stake ?? 0, b.stake ?? 0) >= theirs) {
    const loses = (line: Line) => (line.stake ?? 0) >= theirs && line.gives >= theirs;
    const lost = Number(loses(a)) - Number(loses(b));
    if (lost !== 0) return lost < 0;
  }
  // (A win is a win: the cheaper one. Otherwise the target the prize map likes.)
  if (!a.wins && a.ease !== b.ease) return a.ease < b.ease;
  if (!a.wins && a.ready !== b.ready) return (a.ready ?? 0) > (b.ready ?? 0);
  // (Of two as easy, the one with the Energy: Boss's Orders took a bare Drakloak and left the one with Fire and Psychic.
  // Mega Sharpedo vs Dragapult seed 130000, turn 9.)
  if (!a.wins && a.cost === b.cost) return (a.strips ?? 0) > (b.strips ?? 0);
  return a.cost < b.cost;
};

/** The Prizes our Active gives up to the opponent's next turn, once the Pokemon in `slot` is Knocked Out. */
function givesUp(state: GameState, me: PlayerId, slot: Target): number {
  const active = state.players[me].active;
  if (!active) return 0;
  const them = other(me);
  const side = state.players[them];
  const left =
    slot === 'active'
      ? { ...side, active: null }
      : { ...side, bench: side.bench.filter((_, i) => i !== slot) };
  const reply = { ...state, players: { ...state.players, [them]: left } };
  // (Rocket Feathers counts cards in hand the threat can't see, for a deck that weighs who gives up less.)
  const feathers = !!planFor(state, me)?.weighsReply && feathersReach(reply, me, active);
  return feathers || threatNextTurn(reply, me, active) >= remainingHp(active, state)
    ? (active.card.prizeValue ?? 1)
    : 0;
}

/**
 * Whether an attack that picks its target (Cruel Arrow) Knocks Out this Benched Pokemon as it stands and would be aimed
 * at it, by the plan's `targets` or as the best hit: then no gust is needed for it.
 */
function reachesBenched(state: GameState, me: PlayerId, slot: number): boolean {
  const attacker = state.players[me].active;
  const foe = state.players[other(me)];
  const plan = planFor(state, me);
  return !!attacker && usableAttacks(state, me).some(({ attack, source }) => {
    const chosen = ATTACK_EFFECTS[`${source.card.name}|${attack.name}`]?.chosen;
    if (!chosen || chosen.count !== 1) return false;
    const slots = [...(chosen.from === 'any' ? ['active' as const] : []), ...foe.bench.map((_, i) => i)].filter(
      (at) => chosen.only?.(at === 'active' ? foe.active! : foe.bench[at]) ?? true,
    );
    const damage = typeof chosen.damage === 'function' ? chosen.damage(state, attacker) : chosen.damage;
    const hits = rankTargets(state, me, slots, damage, chosen.noWeakness);
    const hit = hits.find((entry) => entry.slot === slot);
    if (!hit?.knockOut) return false;
    const aimed = plan?.attacks?.find((rule) => rule.pokemon === source.card.name && rule.attack === attack.name);
    return hits[0].slot === slot || !!aimed?.targets?.some((rule) => matches(plan!, rule.card, hit.pokemon.card.id));
  });
}

const COSTS: Record<GustSource, number> = { heave: 0.5, boss: 1, meowth: 2.5 };

/**
 * The best line, or null when nothing can be Knocked Out. `heaved`: Heave-Ho Catcher is asking or choosing
 * right now. `fetching`: the Boss is being searched for.
 */
export function bestLine(
  state: GameState,
  me: PlayerId,
  { heaved = false, fetching = false } = {},
): Line | null {
  // (One decision asks more than once.)
  const key = `${me}|${heaved}|${fetching}`;
  const known = remembered.get(state)?.get(key);
  if (known !== undefined) return known;
  const line = sameLine(state, key, () => lineWithLastResort(state, me, heaved, fetching));
  remembered.set(state, (remembered.get(state) ?? new Map()).set(key, line));
  return line;
}

/** How much a hit must do for `hitLine`, and how much more than the Active would do as it stands. */
export const HIT = { least: 150, more: 100 };

/**
 * For a `hitLine` deck with nothing to Knock Out: the line (Energy and a retreat, as the Knock Out lines) to the most
 * damage on their Active, when the Active as it stands does little. Not one that puts up a Pokemon worth the game
 * to them. (Basic Box vs Mega Lucario game 10, turn 7: Sob for 20 with 280 from the Benched Clefairy ex payable.)
 */
export function hitLine(state: GameState, me: PlayerId): Action[] | null {
  const plan = planFor(state, me);
  const hits = plan?.hitLine || !!plan?.handAttack;
  if (!hits || state.phase !== 'main' || state.turn !== me || state.turnNumber === 1)
    return null;
  if (bestLine(state, me)) return null;
  // (One decision asks it of the same position many times: `reachPicks` for each discard Ultra Ball could pay and again
  // for each Trainer weighed. Basic Box thought for over a minute about one move against Crustle.)
  return sameHit(state, String(me), () => searchHit(state, me, plan));
}

function searchHit(state: GameState, me: PlayerId, plan: DeckStrategy | null): Action[] | null {
  const clear = { ...state, pendingChoice: null, pendingConfirm: null, pendingSearch: null };
  const at = { ...clear, pendingAttach: null, log: [] };
  const damage = (from: GameState) =>
    Math.max(0, ...usableAttacks(from, me).map((e) => attackOutcome(from, me, e).damage));
  const now = damage(at);
  const benchHit = now === 0 ? plan?.benchForKnockOut?.hits : undefined;
  const enough = benchHit ?? HIT.least;
  const least = benchHit ?? Math.max(HIT.least, now + HIT.more);
  const theirs = state.players[other(me)].prizes.length;
  const before = state.players[me].active;
  const loses = (pokemon: PokemonInPlay | null) =>
    !!pokemon && (pokemon.card.prizeValue ?? 1) >= theirs;
  // The Prizes given up if this one, left Active, falls next turn.
  const risk = (from: GameState, pokemon: PokemonInPlay | null) =>
    pokemon && threatTo(from, me, pokemon) >= remainingHp(pokemon, from)
      ? (pokemon.card.prizeValue ?? 1)
      : 0;
  const stays = risk(at, before);
  let found: { steps: Action[]; damage: number; cost: number; risk: number; spends: boolean } | null = null;
  for (const position of positionsOf(at, me, false)) {
    if ((position.benched && !position.helper && !benchHit) || position.forWin || position.steps.length === 0) continue;
    if (position.fetcher && isLateGame(state) && !meowthFreely(plan)) continue;
    if (chargesUnfed(state, position.state, me, plan)) continue;
    const front = position.state.players[me].active;
    if (front?.instanceId !== before?.instanceId && loses(front) && !loses(before)) continue;
    // (An Ultra Ball or a Meowth ex for a helper only when nothing hits without it, as `fetchPicks` takes one: both went for a
    // Lillie's Determination never played, with Talon Hunt payable. Mega Rayquaza vs Mega Lucario seed 140005, turn 4.)
    const spends = !!position.benched || !!position.fetcher;
    if (found && spends && !found.spends) continue;
    const does = damage(position.state);
    if (does < enough) continue;
    const lost = risk(position.state, front);
    // (Nor one that falls next turn for the game when the Active, worth as much, stands: a Mega Sharpedo ex with 60 HP left
    // went in for a fresh one, 270 on a Mega Lucario ex with 340. Mega Sharpedo vs Mega Lucario seed 130003, turn 12.)
    if (lost >= theirs && stays < theirs) continue;
    // A hurt Active that falls next turn makes way for a fresh one that hits nearly as hard.
    if (does < least && !(stays > lost && before?.damageCounters && does >= now * 0.75)) continue;
    if (
      !found ||
      (found.spends && !spends) ||
      does > found.damage ||
      (does === found.damage &&
        (lost < found.risk || (lost === found.risk && position.cost < found.cost)))
    )
      found = { steps: position.steps, damage: does, cost: position.cost, risk: lost, spends };
  }
  return found && found.steps;
}

/** The line this turn is played by: a Knock Out's, else a big hit's. */
function turnLine(state: GameState, me: PlayerId): { steps: Action[] } | null {
  const line = bestLine(state, me);
  if (line) return line;
  const steps = hitLine(state, me);
  return steps && { steps };
}

const remembered = new WeakMap<GameState, Map<string, Line | null>>();

/**
 * The line of a position already searched as another state object (a search tried out on a copy, Basic Box asking
 * `fetchesLine` of each copy of a card, a condition on a copy with a field cleared): about a third of the searches
 * in a Basic Box game. By the position's content, the log aside; kept per game (by its deck lists, made once for
 * it), so a switch read for a game is read in that game, and only while the switches stay as they were.
 */
const sameLine = keptByContent<Line>();
/** The same for `hitLine`. */
const sameHit = keptByContent<Action[]>();

function keptByContent<T>() {
  const byContent = new WeakMap<object, Map<string, T | null>>();
  return (state: GameState, key: string, work: () => T | null): T | null => {
    const game = state.deckLists;
    if (!game) return work();
    let lines = byContent.get(game);
    if (!lines || lines.size >= MAX_POSITIONS) byContent.set(game, (lines = new Map()));
    const position = `${switchEpoch}|${key}|${positionKey(state)}`;
    const known = lines.get(position);
    if (known !== undefined) return known;
    const line = work();
    lines.set(position, line);
    return line;
  };
}

/** (A game searches a few hundred positions; the map starts over past this.) */
const MAX_POSITIONS = 2000;

/** The state as text, its log and deck lists aside; a card in play by its id when it is the card as printed. */
const positionKey = (state: GameState): string =>
  JSON.stringify({ ...state, log: undefined, deckLists: undefined }, (name, value) =>
    name === 'card' && value && CARD_DB[value.id] === value ? value.id : value,
  );

/** Whether this move evolves into a card the plan keeps for when nothing better is there (`evolveLastResort`). */
const isLastResort = (plan: DeckStrategy | null, step: Action): boolean =>
  step.type === 'Evolve' && !!plan?.evolveLastResort?.includes(CARD_DB[step.cardId].name);

/**
 * The best line, without the plan's `evolveLastResort` cards first (Dudunsparce ex). The owner: one of those is worth its 2
 * Prizes for a Knock Out of 2 Prizes or more, or when nothing better is there. So its line has to take more than the line
 * without it, and one that takes a single Prize also waits until the draws are used, the key attack is out of reach and
 * losing it doesn't lose the game. (vs Mega Lucario seed 52003, turn 6: it took Crispin's Energy for a 1-Prize Knock Out,
 * with a Dragapult ex in hand that the same Crispin readied for Phantom Dive. This search never asked the plan.)
 */
function lineWithLastResort(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
  fetching: boolean,
): Line | null {
  const plan = planFor(state, me);
  const line = search(state, me, heaved, fetching);
  if (!plan?.evolveLastResort || line?.wins) return line;
  const { active, bench, hand } = state.players[me];
  const playable = hand.some(
    (id) =>
      plan.evolveLastResort!.includes(CARD_DB[id].name) &&
      spots(state, me).some((target) => canEvolve(state, me, id, target)),
  );
  if (!playable) return line;
  const resort = search(state, me, heaved, fetching, true);
  if (!resort || !resort.steps.some((step) => isLastResort(plan, step))) return line;
  if (resort.wins) return resort;
  if (resort.prizes >= 2) return resort.prizes > (line?.prizes ?? 0) ? resort : line;
  if (line) return line;
  const draws = [active, ...bench].some(
    (p, i) =>
      p?.card.name === plan.keyAttack?.keepOne &&
      !!p?.card.abilities?.length &&
      abilityUnavailableReason(state, me, i === 0 ? 'active' : i - 1, 0) === null,
  );
  if (draws || keyAttackInReach(state, me, plan)) return null;
  return resort.gives >= state.players[other(me)].prizes.length ? null : resort;
}

function search(
  state: GameState,
  me: PlayerId,
  heaved: boolean,
  fetching: boolean,
  lastResort = false,
): Line | null {
  if (state.phase !== 'main' || state.turn !== me || state.turnNumber === 1) return null;
  const clear = {
    ...state,
    pendingChoice: null,
    pendingConfirm: null,
    pendingSearch: null,
    pendingAttach: null,
    log: [],
  };
  const ease = targetEase(state, me);
  const minBenchedPrizes = planFor(state, me)?.benchForKnockOut?.minPrizes ?? 2;
  // A key-attack deck (Dragapult) doesn't move a Pokemon on the way to its key attacker (Dreepy, Drakloak) into the
  // Active Spot for a Knock Out short of the game: the opponent Knocks it Out back, and the line and the Energy on
  // it are lost (the user's game, seed 98192930: Drakloak retreated into for Dragon Headbutt on a Dunsparce). The
  // same rule as promotion's `lineGuard`.
  const plan = planFor(state, me);
  const guarded = plan?.keyAttack ? preEvolutions(plan.keyAttack.pokemon) : [];
  const before = state.players[me].active?.instanceId;
  const exposes = (at: GameState) => {
    const front = at.players[me].active;
    return !!front && front.instanceId !== before && guarded.includes(front.card.name);
  };
  // The user: a reserved Energy (Darkness) goes off whom it is reserved for only to win, or to pay a retreat.
  const misplaces = (steps: Action[]) =>
    !!plan?.keyAttack &&
    steps.some((step) => {
      if (step.type !== 'AttachEnergy') return false;
      if (step.target === 'active' && steps.some((later) => later.type === 'Retreat')) return false;
      const { active, bench } = clear.players[me];
      const onto = step.target === 'active' ? active! : bench[step.target];
      const rules = reservations(plan).filter((rule) => matches(plan, rule.card!, step.cardId));
      if (rules.length === 0 || rules.some((rule) => matches(plan, rule.to, onto.card.id))) return false;
      // (Off the key attacker's line, a spare one is better than the Fire or Psychic the key attack needs: Dudunsparce ex
      // took Psychic with a Darkness in hand and one already on Munkidori, vs Mega Excadrill seed 52003, turn 6.)
      const spare = rules.every((rule) =>
        [active!, ...bench].some(
          (p) =>
            rule.upTo !== undefined &&
            matches(plan, rule.to, p.card.id) &&
            p.energyCards.filter((id) => matches(plan, rule.card!, id)).length >= rule.upTo,
        ),
      );
      return !spare || guarded.includes(onto.card.name) || onto.card.name === plan.keyAttack!.pokemon;
    });
  const theirs = state.players[other(me)].prizes.length;
  const foe = state.players[other(me)];
  const energyAt = (slot: Target) =>
    (slot === 'active' ? foe.active : foe.bench[slot])?.energyCards.length ?? 0;
  let found: Line | null = null;
  let plain = 0; // the most without gusting
  const gusting: Line[] = [];
  const switching: Line[] = []; // Team Rocket's Giovanni: our switch and the gust in one card
  const starts = positionsOf(clear, me, heaved).filter(
    (position) => lastResort || !position.steps.some((step) => isLastResort(plan, step)),
  );
  for (const position of withEmptiedHand(starts, me)) {
    for (const found of giovanniPlays(position.state, me)) {
      const [result] = outcomes(found.state, me, ['active'], []);
      if (!result || result.prizes === 0) continue;
      switching.push({
        prizes: result.prizes,
        wins: result.wins,
        cost: position.cost + 1,
        steps: [...position.steps, ...found.steps],
        gust: null,
        source: null,
        get ease() {
          return ease(found.gusted);
        },
        get gives() {
          return givesUp(found.state, me, 'active');
        },
      });
    }
    if (usableAttacks(position.state, me).length === 0) continue;
    const sources = gustSources(position.state, me, position.heave, fetching);
    const slots: Target[] = [
      'active',
      ...(sources.length > 0 ? position.state.players[other(me)].bench.map((_, i) => i) : []),
    ];
    const bare = outcomes(position.state, me, slots, sources);
    // Everything that adds damage, one more at a time: only kept where it takes more.
    const tried = [{ position, results: bare }];
    const seen = new Set<string>();
    for (const chain of extras(position.state, me)) {
      let boosted = position;
      for (const action of chain) {
        // (Transceiver is its search too: two moves.)
        const fetched =
          action.type === 'UseTrainer' && CARD_DB[action.cardId].name === TRANSCEIVER
            ? transceive(boosted.state, me)
            : null;
        if (fetched) {
          boosted = {
            ...boosted,
            state: fetched.state,
            steps: [...boosted.steps, ...fetched.steps],
            cost: boosted.cost + 1,
          };
          tried.push({ position: boosted, results: outcomes(fetched.state, me, slots, sources) });
          continue;
        }
        let next =
          action.type === 'UseAbility'
            ? adrenaOnActive(boosted.state, me, action)
            : after(boosted.state, action);
        // Miracle Headset: the Supporters it takes back are more cards for Rocket Feathers.
        if (next?.pendingChoice?.source === 'Miracle Headset') {
          const picks = headsetPicks(next.pendingChoice);
          next = after(next, { type: 'ResolveChoice', player: me, picks });
        }
        const answer = next && boostAnswer(next, me);
        if (answer) next = after(next!, answer);
        if (!next || next.pendingChoice || next.pendingSearch) continue;
        boosted = {
          ...boosted,
          state: next,
          steps: [...boosted.steps, action],
          cost: boosted.cost + 1,
        };
        // (Each sequence starts with the same moves: a prefix already tried is not tried again.)
        const key = boosted.steps.map((s) => JSON.stringify(s)).join();
        if (seen.has(key)) continue;
        seen.add(key);
        tried.push({ position: boosted, results: outcomes(next, me, slots, sources) });
      }
    }
    for (const { position: at, results } of tried) {
      for (const { slot, prizes, wins } of results) {
        if (prizes === 0) continue;
        if (!wins && (at.forWin || (at.benched && prizes < minBenchedPrizes))) continue;
        if (!wins && chargesUnfed(state, at.state, me, plan)) continue;
        // (Late, Meowth ex is only for the win, unless the deck runs on it: `neverHeldBack`.)
        if (!wins && at.fetcher && isLateGame(state) && !meowthFreely(plan)) continue;
        if (!wins && (exposes(at.state) || misplaces(at.steps))) continue;
        // (A boost that took the turn's Supporter (Kieran) leaves no Boss's Orders: Cynthia's Garchomp game 284
        // turn 11 played Boss's Orders for Gravity Mountain + Kieran, then couldn't play Kieran.)
        const used: (GustSource | null)[] =
          slot === 'active'
            ? [null]
            : sources.filter(
                (s) =>
                  s !== 'boss' ||
                  !at.state.turnFlags.supporterPlayed ||
                  position.state.turnFlags.supporterPlayed,
              );
        for (const source of used) {
          const line: Line = {
            prizes,
            wins,
            cost: at.cost + (source ? COSTS[source] : 0),
            steps: at.steps,
            gust: slot === 'active' ? null : slot,
            source,
            get ease() {
              return ease(slot);
            },
            get gives() {
              return givesUp(at.state, me, slot);
            },
            shaky: at.state.players[me].active?.status.includes('Confused'),
            stake: at.state.players[me].active?.card.prizeValue ?? 1,
            strips: energyAt(slot),
            get ready() {
              return plan?.linesReady ? leavesReady(at.state, me, plan) : 0;
            },
            from: at.state,
          };
          if (source) gusting.push(line);
          else {
            plain = Math.max(plain, prizes);
            if (better(line, found, plan?.weighsReply, theirs)) found = line;
          }
        }
      }
    }
  }
  // Giovanni is for a Knock Out that takes more than there is without him.
  for (const line of switching) {
    if ((line.wins || line.prizes > plain) && better(line, found, plan?.weighsReply, theirs)) found = line;
  }
  // A gust is worth it to win, or for 2 or more Prizes and more than without; Meowth ex is not risked late
  // for less than the game. For the same Prizes as without, it is worth it to go round an Active the Prize
  // map doesn't go through, to a Pokemon it does (a liability, easier to Knock Out than the main attacker).
  const late = isLateGame(state);
  const aside = () => ease('active') >= OFF_ROUTE;
  // The plan's use rules for Boss's Orders hold for a gust short of the game.
  const bossId = find(state.players[me].hand, BOSS);
  const bossRuled = !!bossId && bossRuledOut(state, me, bossId);
  const line1 = mainLine(state, me);
  const onLine = (slot: Target) => {
    const side = state.players[other(me)];
    return line1.includes((slot === 'active' ? side.active : side.bench[slot])?.card.name ?? '');
  };
  const dives = !!plan && keyAttackOverGust(state, me, plan);
  // (The best line without a gust, and no other: a retreat to Fezandipiti ex would reach a charged Dreepy too, but Mega
  // Excadrill ex then only took the Budew in front. Game 1, turn 8 of the same seed.)
  const straight = found?.from;
  const reached = (slot: number) => !!straight && reachesBenched(straight, me, slot);
  for (const line of gusting) {
    if (line.source === 'boss' && (bossRuled || dives) && !line.wins) continue;
    // The user: with one main attacker line, Knocking it Out comes first, for no fewer Prizes than the Active gives.
    const denies =
      line.source === 'boss' &&
      line.gust !== null &&
      line.prizes >= plain &&
      onLine(line.gust) &&
      !onLine('active') &&
      // (Not for one the attack Knocks Out on the Bench: Boss's Orders brought up a Drakloak for Cruel Arrow. Mega
      // Excadrill vs Dragapult seed 210000 game 4, turn 5.)
      !reached(line.gust);
    const sameButEasier =
      // (Never past their one attacker line: the user.)
      !onLine('active') &&
      line.prizes >= 2 &&
      line.prizes === plain &&
      // (Past an Active that is off the route, or past one that isn't the opponent's critical Pokemon when the
      // target is.)
      (aside() || (line.ease < 0 && ease('active') >= 0)) &&
      line.ease < OFF_ROUTE &&
      line.source !== 'meowth';
    const worth = line.wins || (line.prizes >= 2 && line.prizes > plain) || sameButEasier || denies;
    if (!worth || (line.source === 'meowth' && late && !line.wins && !meowthFreely(plan))) continue;
    // (A denial replaces the line on the Active for the same Prizes, whatever the Prize map says.)
    if (better(line, found, plan?.weighsReply, theirs) || (denies && !!found && found.gust === null && !found.wins)) {
      // (Set in place: a spread would read the lazy `ease`.)
      if (denies) line.denies = true;
      found = line;
    }
  }
  return found;
}

/** The plan's use rules keep this Boss's Orders for later (an `only` that doesn't hold, a `never` that does). */
function bossRuledOut(state: GameState, me: PlayerId, bossId: string): boolean {
  const plan = planFor(state, me);
  return (
    !!plan &&
    (plan.uses ?? []).some(
      (rule) =>
        matches(plan, rule.card, bossId) &&
        (rule.use === 'only'
          ? !holds(state, me, plan, rule.when)
          : rule.use === 'never' && holds(state, me, plan, rule.when)),
    )
  );
}

/** What the turn's attack goes for instead of the best Knock Out line: a gust onto this Benched slot, or the Active. */
export interface RouteChoice {
  gust: number | null;
}

/**
 * Multi-turn prize mapping (see `turnsToWin`): the turn's attack is aimed where the bot needs the fewest attacks
 * to win, not where it takes the most Prizes now. Against the best Knock Out line, each other way is read: hitting
 * the Active, or a Boss's Orders onto each Benched Pokemon, for a Knock Out or for damage on one the route goes
 * through next turn. Null when there is no line or it is as fast as any; a choice only when one is strictly faster. `gusting`: a Boss's Orders is being resolved, so a gust
 * is there whatever the hand holds.
 */
export function routeChoice(
  state: GameState,
  me: PlayerId,
  { gusting = false } = {},
): RouteChoice | null {
  const key = `${me}|${gusting}`;
  const known = routed.get(state)?.get(key);
  if (known !== undefined) return known;
  const choice = chooseRoute(state, me, gusting);
  routed.set(state, (routed.get(state) ?? new Map()).set(key, choice));
  return choice;
}

const routed = new WeakMap<GameState, Map<string, RouteChoice | null>>();

function chooseRoute(state: GameState, me: PlayerId, gusting: boolean): RouteChoice | null {
  if (state.phase !== 'main' || state.turn !== me || state.turnNumber === 1) return null;
  if (state.players[me].prizes.length === 0 || usableAttacks(state, me).length === 0) return null;
  const opponent = state.players[other(me)];
  if (!opponent.active || opponent.bench.length === 0) return null;
  const line = bestLine(state, me);
  const plan = planFor(state, me);
  // (Only with a Knock Out line: choosing without one too added nothing over 1200 paired games. Nor past a denial: the user's rule, which the count of attacks doesn't see.)
  if (!line || line.wins || line.denies) return null;
  const bossId = find(state.players[me].hand, BOSS);
  const canGust =
    gusting ||
    (!!bossId &&
      !state.turnFlags.supporterPlayed &&
      canPlayTrainer(state, me, bossId) &&
      !bossRuledOut(state, me, bossId) &&
      !(plan && keyAttackOverGust(state, me, plan)));
  // (Nothing to choose: the Active is hit either way.)
  if (!canGust && line.gust === null) return null;
  // (Measured in 5200 paired games of Mega Lucario and Mega Excadrill against both: +0.4 ± 0.1. Other decks weren't.)
  const boards = [state, ...withAttachment(state, me)];
  const outcome = (slot: 'active' | number) =>
    boards
      .flatMap((board) =>
        usableAttacks(board, me).map((entry) => attackOutcome(board, me, entry, slot)),
      )
      .reduce((a, b) => (compareOutcomes(b, a) > 0 ? b : a), { prizes: 0, damage: 0 });
  const turns = (slot: 'active' | number, gusts: boolean) => {
    const { prizes, damage } = outcome(slot);
    return turnsToWin(state, me, { slot, prizes: Math.floor(prizes), damage, gusts });
  };
  const base = turnsToWin(state, me, {
    slot: line.gust ?? 'active',
    prizes: line.prizes,
    damage: 0,
    gusts: line.source === 'boss',
  });
  const options: { gust: number | null; turns: number }[] = [];
  if (line.gust !== null) options.push({ gust: null, turns: turns('active', false) });
  if (canGust) {
    opponent.bench.forEach((_, slot) => {
      if (slot !== line.gust) options.push({ gust: slot, turns: turns(slot, true) });
    });
  }
  // (Strictly faster only: of ways as fast, the Prizes now. Of the faster ones, no gust first, then by the Bench.)
  const [best] = options.filter((o) => o.turns < base).sort((a, b) => a.turns - b.turns);
  return best ? { gust: best.gust } : null;
}

/**
 * The next move of the best line, or null when there is nothing to do first (the attack can be made as things
 * are, or nothing can be Knocked Out).
 */
export function lineMove(state: GameState, me: PlayerId): Action | null {
  const line = bestLine(state, me);
  if (!line) return null;
  if (line.steps.length > 0 && line.steps[0].type !== 'UseTrainer') return line.steps[0];
  // Switch is part of getting into place; the gust then comes before the boosts and the Stadium.
  const first = line.steps[0];
  if (first?.type === 'UseTrainer' && CARD_DB[first.cardId].name === 'Switch') return first;
  const { hand } = state.players[me];
  // (Meowth ex once there is room for it: on a full Bench the line makes the room first, with Area Zero Underdepths. A
  // Basic Box bot benched it onto a full Bench, Basic Box vs Dragapult seed 1102 turn 5.)
  const meowth = line.source === 'meowth' ? find(hand, 'Meowth ex') : undefined;
  if (meowth && canPlayBasicToBench(state, me, meowth)) {
    return { type: 'PlayBasicToBench', player: me, cardId: meowth };
  }
  // (A Boss drawn on the way, by Enriching Energy, isn't in the hand yet: the line's own steps come first. Alakazam
  // Dudunsparce vs Basic Box seed 138 turn 11 played a Boss's Orders it didn't have.)
  const boss = line.source === 'boss' ? find(hand, BOSS) : undefined;
  if (boss) return { type: 'UseTrainer', player: me, cardId: boss };
  return first ?? null;
}

/** Whether an attack Knocks something Out as things stand. */
export const knockOutNow = (state: GameState, me: PlayerId): boolean =>
  usableAttacks(state, me).some((entry) => attackOutcome(state, me, entry).prizes >= 1);

/** A card no Knock Out line can use from the hand (a Stage 2), standing in for an unknown draw. */
const BLANK = Object.keys(CARD_DB).find((id) => CARD_DB[id].subtypes?.includes('Stage 2'))!;

/**
 * What each card of the hand costs the Knock Out lines one more card from the deck would open, if Trade discards it
 * (Trade discards, then draws 2). For each card name left in the deck, the line found with one copy added to the hand
 * (`bestLine`) counts by that card's copies in the deck and the line's Prizes; a card costs the lines that need it,
 * measured from the card whose discard leaves the most. An Energy put in the discard pile is tried there too while the
 * hand holds a card that attaches Energy from the discard (N's PP Up): zr-n300 game 20, turn 5, Trade threw away the
 * PP Up, where throwing away the Darkness Energy would let the PP Up and a drawn Energy ready a fresh Zoroark ex for
 * Boss's Orders onto a 3-Prize Mega Kangaskhan ex. While a line exists without a draw, a card costs what that line loses
 * without it, the 2 cards drawn counted as blanks (they still pay for a Secret Box; zb-s0 game 14, turn 7: Trade, used
 * before the line's Secret Box, threw the Box away).
 */
export function tradeLineCost(state: GameState, me: PlayerId): Map<string, number> {
  const costs = new Map<string, number>();
  if (inRollout()) return costs;
  const base = cloneState({ ...state, log: [] });
  base.pendingChoice = null;
  const { hand } = base.players[me];
  const ready = bestLine(base, me);
  if (ready) {
    for (const id of new Set(hand)) {
      const discarded = cloneState(base);
      const side = discarded.players[me];
      side.discard.push(...side.hand.splice(side.hand.indexOf(id), 1));
      side.hand.push(...side.deck.slice(0, 2).map(() => BLANK));
      const rest = bestLine(discarded, me);
      const lost = ready.prizes - (rest?.prizes ?? 0) + (ready.wins && !rest?.wins ? 1 : 0);
      if (lost > 0) costs.set(id, 4 * lost);
    }
    return costs;
  }
  const held = (id: string) => hand.filter((x) => x === id).length;
  // The lines one card away, each with its weight and the hand's cards it needs.
  const linesFrom = (from: GameState) =>
    [...deckNames(from.players[me].deck)].flatMap(({ id, count }) => {
      const probe = cloneState(from);
      const side = probe.players[me];
      side.deck.splice(side.deck.indexOf(id), 1);
      side.hand.push(id);
      const line = bestLine(probe, me);
      if (!line) return [];
      const uses = new Map<string, number>();
      for (const step of line.steps) {
        const cardId = 'cardId' in step ? (step.cardId as string | undefined) : undefined;
        if (cardId) uses.set(cardId, (uses.get(cardId) ?? 0) + 1);
      }
      // (One of them is the drawn copy.)
      uses.set(id, (uses.get(id) ?? 0) - 1);
      return [{ weight: count * Math.max(1, line.prizes), uses }];
    });
  const lines = linesFrom(base);
  const reattaches = hand.some((id) =>
    /Energy card from your discard pile to/i.test(CARD_DB[id].text ?? ''),
  );
  const left = new Map<string, number>();
  for (const id of new Set(hand)) {
    if (reattaches && CARD_DB[id].supertype === 'Energy') {
      const discarded = cloneState(base);
      const side = discarded.players[me];
      side.discard.push(...side.hand.splice(side.hand.indexOf(id), 1));
      left.set(id, linesFrom(discarded).reduce((sum, line) => sum + line.weight, 0));
      continue;
    }
    left.set(
      id,
      lines.reduce(
        (sum, line) => sum + (Math.min(line.uses.get(id) ?? 0, held(id)) >= held(id) ? 0 : line.weight),
        0,
      ),
    );
  }
  const most = Math.max(0, ...left.values());
  for (const [id, value] of left) if (most > value) costs.set(id, most - value);
  return costs;
}

/** Each card name in a deck once, with one of its ids and its copies. */
function deckNames(deck: string[]) {
  const names = new Map<string, { id: string; count: number }>();
  for (const id of deck) {
    const known = names.get(CARD_DB[id].name);
    names.set(CARD_DB[id].name, { id: known?.id ?? id, count: (known?.count ?? 0) + 1 });
  }
  return names.values();
}
