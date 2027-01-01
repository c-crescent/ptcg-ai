import { CARD_DB } from '../../cards/data';
import { knockOutPrizes } from '../../engine/actions';
import { remainingHp } from '../../engine/damage';
import { estimateAttackDamage } from '../../engine/effects';
import { other } from '../../engine/helpers';
import { attackCostOf, effectiveHp, energyOn, retreatCostOf } from '../../engine/passives';
import type {
  Attack,
  CardDef,
  EnergyType,
  GameState,
  PlayerId,
  PokemonInPlay,
} from '../../engine/types';
import { type Outlook, outlookOf, tryPlan } from './plans';
import weights from './weights.json';

/**
 * How good a position is for a player, as a chance to win between 0 and 1. It knows the rules, what the attacks in play
 * do, and each side's game plan (plans.ts); nothing about single decks. Everything counts for both sides alike, except that
 * a player knows their own hand.
 */

/** How the parts of a position are measured. What they are worth is in weights.json, fitted by scripts/journey-fit.mjs. */
const MEASURE = {
  /** An attack one, two, three... Energy short of its cost keeps this much. */
  short: [1, 0.72, 0.52, 0.38, 0.28],
  /** A Pokemon counts as what it evolves into for this much: with the card in hand, or still to be found. */
  evolvesHeld: 0.86,
  evolvesLater: 0.5,
  /** An attack from the Bench has to get there first. */
  fromBench: 0.6,
  fromBenchStuck: 0.15,
  /** Each Energy on a Pokemon, over what it does for its attacks. */
  attached: 0.03,
};

/** What is weighed, each mine minus theirs (the last ones for the side whose attack it is). */
export const FEATURES = [
  // Prizes still to take.
  'left1',
  'left2',
  'left3',
  'left4',
  'left5',
  // The promise of the best attacker, the next ones, ...
  'attacker1',
  'attacker2',
  'attacker3',
  'attacker4',
  // Damage on Pokemon, for each Prize they give up.
  'damage',
  // The HP left on Pokemon, in hundreds, for each Prize they give up.
  'bulk',
  'inPlay',
  'alone',
  'cards',
  'supporter',
  'energyHeld',
  // Whose attack comes first.
  'tempo',
  // The Knock Out, the win and the damage threatened by the side that moves next, and by the other.
  'koNext',
  'winNext',
  'hitNext',
  'koLater',
  'winLater',
  'hitLater',
] as const;
const AT = Object.fromEntries(FEATURES.map((name, i) => [name, i])) as Record<
  (typeof FEATURES)[number],
  number
>;
let WEIGHTS: readonly number[] = FEATURES.map((name) => weights[name]);

/** Test games only: one side plays with other numbers (weights.json, MEASURE), to compare them with the ones in use. */
let trial: string | undefined;
export type Trial = Partial<Record<string, number>>;
const IN_USE = { ...MEASURE };
export function tryNumbers(numbers?: Trial): void {
  const name = numbers && JSON.stringify(numbers);
  if (name === trial) return;
  trial = name;
  tryPlan(numbers);
  WEIGHTS = FEATURES.map((one) => numbers?.[one] ?? weights[one]);
  Object.assign(
    MEASURE,
    Object.fromEntries(
      Object.entries(IN_USE).map(([key, value]) => [key, numbers?.[key] ?? value]),
    ),
  );
}

/** Attacks that flip coins, as their average damage (the engine's estimate leaves the coins out). */
const COINS: Record<string, number> = {
  'Chansey|Egg Rolling': 60,
  'Squawkabilly|Fly': 30,
  'Lechonk|Whimsy Tackle': 35,
  'Medicham|Kick Shot': 45,
  'Tarountula|Surprise Attack': 15,
  'Floette|Magical Leaf': 45,
};

const TYPES_OF = new Map<string, EnergyType | null>();
/** The type a basic Energy provides. */
function basicType(id: string): EnergyType | null {
  let type = TYPES_OF.get(id);
  if (type === undefined) {
    const card = CARD_DB[id];
    type =
      card?.supertype === 'Energy' && card.subtypes?.includes('Basic') ? (card.type ?? null) : null;
    TYPES_OF.set(id, type);
  }
  return type;
}

/** How much of a cost these Energy leave unpaid, and a type that is missing. */
function unpaid(
  energy: readonly string[],
  cost: readonly EnergyType[],
): { short: number; needs: EnergyType[] } {
  const pool = energy.slice();
  const needs: EnergyType[] = [];
  let colorless = 0;
  for (const type of cost) {
    if (type === 'Colorless') colorless += 1;
    else {
      let at = pool.indexOf(type);
      if (at < 0) at = pool.indexOf('Any');
      if (at < 0) needs.push(type);
      else pool.splice(at, 1);
    }
  }
  return { short: needs.length + Math.max(0, colorless - pool.length), needs };
}

const promise = (damage: number): number => (damage <= 0 ? 0 : Math.min(1.35, 0.1 + damage / 150));

const held = (pokemon: PokemonInPlay, kinds: string[], turn: number): boolean =>
  (pokemon.effects ?? []).some(
    (effect) => kinds.includes(effect.kind) && effect.from <= turn && turn <= effect.until,
  );

interface Threat {
  /** Damage to the opposing Active, and how likely the attack is to happen. */
  damage: number;
  chance: number;
}

interface Side {
  /** By FEATURES. */
  parts: number[];
  /** What isn't fitted: the plan's pieces, an empty deck, Special Conditions. */
  worth: number;
  threats: Threat[];
}

/** One side by itself, and what it can do to the opposing Active. */
function sideOf(
  state: GameState,
  who: PlayerId,
  outlook: Outlook,
  seen: boolean,
  turn: number,
): Side {
  const side = state.players[who];
  const { plan, evolutions } = outlook;
  const mons = side.active ? [side.active, ...side.bench] : side.bench;
  const view: GameState = { ...state, turnNumber: turn };
  const foe = state.players[other(who)].active;
  const hand = seen ? side.hand : [];
  let worth = 0;
  const parts = FEATURES.map(() => 0);
  const left = side.prizes.length;
  if (left >= 1 && left <= 5) parts[left - 1] = 1;

  let escape = MEASURE.fromBenchStuck;
  const { active } = side;
  if (active && !held(active, ['cantRetreat'], turn) && !active.status.some(stops)) {
    const cost = retreatCostOf(view, who, active).cost;
    if (active.energyCards.length >= cost) escape = MEASURE.fromBench;
    if (cost === 0) escape = 0.9;
  }
  if (seen && hand.some((id) => CARD_DB[id]?.name === 'Switch')) escape = 0.9;

  const around = `${who}${turn}${state.stadium}|${state.players.player.prizes.length}${state.players.bot.prizes.length}|${sign(foe)}|${state.players[other(who)].bench.map((p) => p.card.id)}|${side.bench.map((p) => p.card.id)}|${state.turnFlags.damageBoosts?.length ?? 0}|`;
  const promises: number[] = [];
  const threats: Threat[] = [];
  const wanted = new Set<EnergyType>();
  mons.forEach((pokemon, slot) => {
    const energy = energyOn(state, pokemon) as string[];
    const asActive =
      slot === 0 && active
        ? view
        : { ...view, players: { ...view.players, [who]: { ...side, active: pokemon } } };
    const reach = (card: CardDef, factor: number, own: boolean) => {
      const weight = (plan.attackers[card.name] ?? plan.others ?? 1) * factor;
      const as = own ? pokemon : { ...pokemon, card };
      const board = own
        ? asActive
        : { ...view, players: { ...view.players, [who]: { ...side, active: as } } };
      const stuck = held(pokemon, ['cantAttack'], turn);
      let best = 0;
      for (const attack of card.attacks ?? []) {
        const cost = attackCostOf(board, as, attack);
        const { short, needs } = unpaid(energy, cost);
        const damage = foe ? damageOfAttack(board, who, card, attack, around) : attack.damage;
        // (Against a weak Pokemon in front a big attack is still a big attack.)
        const value =
          weight *
          promise(Math.max(damage, attack.damage * 0.8)) *
          (MEASURE.short[short] ?? 0.2) *
          (stuck ? 0.75 : 1);
        if (value > best) best = value;
        if (short > 0 && short < 4) {
          needs.forEach((type) => wanted.add(type));
          if (needs.length < short) wanted.add('Colorless');
        }
        if (own && foe && damage > 0 && short <= 1 && !stuck) {
          if (
            (pokemon.effects ?? []).some(
              (e) =>
                e.kind === 'cantUseAttack' &&
                e.attack === attack.name &&
                e.from <= turn &&
                turn <= e.until,
            )
          )
            continue;
          let chance = slot === 0 && active ? 1 : escape;
          if (slot === 0 && active)
            for (const status of active.status)
              chance *=
                status === 'Paralyzed'
                  ? MEASURE.fromBenchStuck
                  : status === 'Asleep' || status === 'Confused'
                    ? 0.55
                    : 1;
          if (short === 1)
            chance *= seen
              ? hand.some((id) => {
                  const type = basicType(id);
                  return !!type && (needs.length === 0 || type === needs[0]);
                })
                ? 1
                : 0.35
              : 0.75;
          threats.push({ damage, chance });
        }
      }
      return best;
    };
    let best = reach(pokemon.card, 1, true);
    const next = (from: string, factor: number) => {
      for (const card of evolutions.get(from) ?? []) {
        const inHand = seen && hand.includes(card.id);
        const left =
          inHand || side.deck.includes(card.id) || (!seen && side.hand.includes(card.id));
        if (!left) continue;
        const now = factor * (inHand ? MEASURE.evolvesHeld : MEASURE.evolvesLater);
        best = Math.max(best, reach(card, now, false));
        next(card.name, now);
      }
    };
    next(pokemon.card.name, 1);
    promises.push(
      best * (0.55 + 0.45 * (remainingHp(pokemon, state) / effectiveHp(state, pokemon))),
    );
    const lost = 1 - remainingHp(pokemon, state) / effectiveHp(state, pokemon);
    const prizes = knockOutPrizes(state, pokemon);
    parts[AT.damage] += lost * prizes;
    parts[AT.bulk] += remainingHp(pokemon, state) / 100 / Math.max(1, prizes);
    // (Energy on any Pokemon is better than Energy in hand, even when it isn't needed yet.)
    worth += MEASURE.attached * Math.min(4, pokemon.energyCards.length);
    // (Exp. Share waits for the Active to fall: it is for the next attacker.)
    if (slot > 0 && pokemon.tools.some((id) => CARD_DB[id]?.name === 'Exp. Share')) worth += 0.12;
  });
  promises.sort((a, b) => b - a);
  for (let i = 0; i < 4; i += 1) parts[AT.attacker1 + i] = promises[i] ?? 0;
  parts[AT.inPlay] = Math.min(4, mons.length);
  parts[AT.alone] = side.bench.length === 0 ? 1 : 0;
  for (const [name, piece] of Object.entries(plan.pieces ?? {})) {
    const count = mons.filter((pokemon) => pokemon.card.name === name).length;
    worth += piece.worth * Math.min(count, piece.upTo ?? 1);
  }

  // The hand: the opponent's is a number of cards, the player's own is what it is.
  parts[AT.cards] = Math.min(8, side.hand.length);
  if (seen) {
    if (hand.some((id) => CARD_DB[id]?.subtypes?.includes('Supporter'))) parts[AT.supporter] = 1;
    if (
      hand.some((id) => {
        const type = basicType(id);
        return !!type && (wanted.has(type) || wanted.has('Colorless'));
      })
    )
      parts[AT.energyHeld] = 1;
    if (plan.hand) for (const id of hand) worth += plan.hand[CARD_DB[id]?.name ?? ''] ?? 0;
  }
  if (side.deck.length < 6) worth -= 0.15 * (6 - side.deck.length);
  if (side.deck.length < 2) worth -= 1.5 * (2 - side.deck.length);
  if (active) {
    const poisoned = active.status.includes('Poisoned');
    const drain =
      (poisoned ? (active.poisonCounters ?? 1) * 10 : 0) +
      (active.status.includes('Burned') ? 20 : 0);
    if (drain > 0) {
      const hp = remainingHp(active, state);
      const prizes = knockOutPrizes(state, active, false);
      worth -= drain >= hp ? 0.9 * prizes : 0.1 + 0.5 * prizes * (drain / hp);
    }
    if (active.status.some((status) => status !== 'Poisoned' && status !== 'Burned')) worth -= 0.15;
  }
  return { parts, worth, threats };
}

const stops = (status: string): boolean => status === 'Asleep' || status === 'Paralyzed';

/** A Pokemon as text: all that changes what its attacks do and what it costs to use them. */
const sign = (p: PokemonInPlay | null): string =>
  p
    ? `${p.card.id},${p.damageCounters},${p.energyCards},${p.tools},${p.status}${p.effects?.length ? JSON.stringify(p.effects) : ''}`
    : '-';

/** Damage worked out before, by everything it depends on: a turn asks for the same attack hundreds of times. */
const DAMAGE = new Map<string, number>();

function damageOfAttack(
  board: GameState,
  who: PlayerId,
  card: CardDef,
  attack: Attack,
  around: string,
): number {
  const flips = COINS[`${card.name}|${attack.name}`];
  if (flips !== undefined) return flips;
  const key = `${around}${attack.name}|${card.id}|${sign(board.players[who].active)}`;
  let damage = DAMAGE.get(key);
  if (damage === undefined) {
    if (DAMAGE.size > 60_000) DAMAGE.clear();
    damage = estimateAttackDamage(board, who, { attack, source: { card } }, 'active');
    DAMAGE.set(key, damage);
  }
  return damage;
}

/** What the threats of one side do to the other's Active, added to `parts` from `at` on (koNext or koLater). */
function press(
  state: GameState,
  threats: Threat[],
  victim: PlayerId,
  parts: number[],
  at: number,
  sign_: number,
): void {
  const { active, bench } = state.players[victim];
  const taker = state.players[other(victim)];
  if (!active || threats.length === 0) return;
  const left = remainingHp(active, state);
  const prizes = knockOutPrizes(state, active);
  const wins = bench.length === 0 || prizes >= taker.prizes.length;
  let out = 0;
  let hit = 0;
  for (const { damage, chance } of threats) {
    if (damage >= left) out = Math.max(out, chance);
    else hit = Math.max(hit, chance * (damage / left));
  }
  parts[at + (wins ? 1 : 0)] += sign_ * out * (wins ? 1 : prizes);
  parts[at + 2] += sign_ * Math.max(0, hit - out) * prizes;
}

/** A game won or lost stands well apart from any position, so that a sure win is always taken. */
const WON = 1.1;

/** The same side, seen again and again while the other one plays its turn on. */
const SIDES = new Map<string, Side>();

/** The position in numbers, by FEATURES, and what isn't fitted. */
export function measure(
  state: GameState,
  me: PlayerId,
  mover: PlayerId,
): { parts: number[]; fixed: number } {
  const them = other(me);
  const lists = state.deckLists;
  const turnOf = (who: PlayerId) =>
    who === state.turn && who === mover
      ? state.turnNumber
      : state.turnNumber + (who === mover || state.turn === mover ? 1 : 2);
  const read = (who: PlayerId) =>
    sideOf(
      state,
      who,
      outlookOf(state.deckNames?.[who], lists?.[who] ?? state.players[who].deck),
      who === me,
      turnOf(who),
    );
  const mine = read(me);
  const key = [
    trial,
    them,
    turnOf(them),
    sign(state.players[them].active),
    state.players[them].bench.map(sign),
    state.players[them].hand.length,
    state.players[them].deck.join(),
    state.players.player.prizes.length,
    state.players.bot.prizes.length,
    sign(state.players[me].active),
    state.players[me].bench.map((p) => p.card.id),
    state.stadium,
  ].join('|');
  let theirs = SIDES.get(key);
  if (!theirs) {
    if (SIDES.size > 5_000) SIDES.clear();
    SIDES.set(key, (theirs = read(them)));
  }
  const parts = mine.parts.map((value, i) => value - theirs.parts[i]);
  const first = mover === me;
  parts[AT.tempo] = first ? 1 : -1;
  press(state, mine.threats, them, parts, first ? AT.koNext : AT.koLater, 1);
  press(state, theirs.threats, me, parts, first ? AT.koLater : AT.koNext, -1);
  return { parts, fixed: mine.worth - theirs.worth };
}

/**
 * The chance that `me` wins from here (a little more than 1 for a game won, less than 0 for one lost). `mover` is who plays the next turn or is playing this one: their attack comes first.
 */
export function chance(state: GameState, me: PlayerId, mover: PlayerId): number {
  if (state.phase === 'game-over') return state.winner === me ? WON : state.winner ? 1 - WON : 0.5;
  const { parts, fixed } = measure(state, me, mover);
  let score = fixed;
  for (let i = 0; i < parts.length; i += 1) score += parts[i] * WEIGHTS[i];
  // (The second part keeps a good move better than a bad one when the game is all but decided.)
  return 0.8 / (1 + Math.exp(-score)) + 0.2 * (0.5 + Math.max(-15, Math.min(15, score)) / 30);
}
