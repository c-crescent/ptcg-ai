import { CARD_DB } from '../cards/data';
import { knockOutPrizes, other } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { estimateAttackDamage } from '../engine/effects';
import { attackCostOf, energyOn } from '../engine/passives';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { unseenCards } from './knowledge';
import { isLateGame, isLiability, shortfall } from './plan';
import { GENERAL_STRATEGY } from './strategy/general';
import type { DeckStrategy } from './strategy/types';
import { usedAs } from './threat';

/**
 * Prize mapping: both players win on 6 Prizes, so the bot looks for the way to take exactly what it still
 * needs in the fewest attacks, over the opposing Pokemon in play: each is worth its Prize value and costs as
 * many attacks as its HP takes. Taking more than needed, or going through a tanky Pokemon where an easier one
 * is worth the same, is a waste. The other way round, the bot holds its dearest Pokemon back while cheaper
 * ones can do the job, so the opponent must take more than 6 Prizes' worth from it to win (see `promotion`).
 */

export type Slot = 'active' | number;

export interface MapTarget {
  slot: Slot;
  prizes: number;
  /** HP left. */
  hp: number;
  /** Attacks it takes with the bot's best damage on it (Infinity when nothing of the bot's hurts it). */
  hits: number;
  /** The Active, or a Benched one the bot can expect a gust for. */
  reachable: boolean;
  /** The bot's best damage on it. */
  perHit: number;
}

export interface PrizeRoute {
  /** Prizes the bot still has to take. */
  needed: number;
  targets: MapTarget[];
  /** The cheapest set of targets that gets there (all it can reach when nothing does). */
  route: MapTarget[];
  attacks: number;
  /** Whether the route gets all the Prizes needed (with the Pokemon in play, if not). */
  reaches: boolean;
  /** Prizes taken past `needed` by the route. */
  overshoot: number;
}

const GUSTERS = new Set(['Meowth ex', 'Hariyama']);

/** Cards of the deck seen in a turn: the draw, and a little more from what is played. */
const SEEN_PER_TURN = 3;

const isGuster = (id: string) =>
  GENERAL_STRATEGY.purposes[CARD_DB[id].name]?.includes('gust') || GUSTERS.has(CARD_DB[id].name);

/** The turns until one of `gusts` among `pool` cards shows up, with `held` in hand and a few more seen a turn. */
function wait(gusts: number, pool: number, held: number): number | null {
  if (gusts === 0 || pool === 0) return null;
  const chance = 1 - (1 - gusts / pool) ** (held + SEEN_PER_TURN);
  return (1 - chance) / chance;
}

/**
 * How many turns the bot expects to wait before it can bring a Benched Pokemon up: 0 with a gust in hand, null
 * with none left to draw, otherwise what drawing one takes (cards seen a turn against the gusts in the deck).
 */
export function gustWait(state: GameState, me: PlayerId): number | null {
  if (state.players[me].hand.some(isGuster)) return 0;
  return nextGustWait(state, me);
}

/** The turns the bot expects to wait for a gust from the deck, whatever the hand holds. */
function nextGustWait(state: GameState, me: PlayerId): number | null {
  const { deck } = state.players[me];
  return wait(deck.filter(isGuster).length, deck.length, 0);
}

/**
 * The same for the opponent, from their open deck list: of the cards they have not shown (hand, deck, Prizes),
 * the gusts among them against the cards they hold and draw. 0 when the list is closed, since the bot then
 * has to assume the worst.
 */
export function theirGustWait(state: GameState, me: PlayerId): number | null {
  const unseen = unseenCards(state, me);
  if (!unseen) return 0;
  const held = state.players[other(me)].hand.length;
  return wait(unseen.filter((card) => isGuster(card.id)).length, unseen.length, held);
}

/** The most damage the bot's Pokemon in play can do to this opposing one: attacks within one Energy of ready. */
function bestDamage(state: GameState, me: PlayerId, slot: Slot, copies: boolean): number {
  const side = state.players[me];
  const spots = [side.active, ...side.bench].filter((p): p is PokemonInPlay => p !== null);
  let most = 0;
  for (const attacker of spots) {
    for (const attack of attacker.card.attacks ?? []) {
      if (shortfall(energyOn(state, attacker), attackCostOf(state, attacker, attack)) > 1) continue;
      const board = {
        ...state,
        players: {
          ...state.players,
          [me]: { ...side, active: attacker, bench: spots.filter((p) => p !== attacker) },
        },
      };
      const beside = board.players[me].bench.map((p) => p.card);
      const uses = copies ? usedAs(attack, attacker.card, beside) : [{ attack, source: attacker }];
      for (const entry of uses)
        most = Math.max(most, estimateAttackDamage(board, me, entry, slot, { addon: 'free' }));
    }
  }
  return most;
}

/** The set (of up to a dozen) with the fewest attacks that reaches `needed`; failing that, the most Prizes. */
function cheapest(targets: MapTarget[], needed: number): MapTarget[] {
  const usable = targets.filter((t) => t.reachable && Number.isFinite(t.hits)).slice(0, 12);
  let best: MapTarget[] = [];
  let bestKey: number[] | null = null;
  for (let mask = 1; mask < 1 << usable.length; mask += 1) {
    const set = usable.filter((_, i) => mask & (1 << i));
    const prizes = set.reduce((sum, t) => sum + t.prizes, 0);
    const reaches = prizes >= needed;
    // A set that doesn't need one of its members is a wasteful one: dearer on the same count of attacks.
    const key = [
      reaches ? 0 : 1,
      reaches ? 0 : -prizes,
      set.reduce((sum, t) => sum + t.hits, 0),
      Math.max(0, prizes - needed),
      set.reduce((sum, t) => sum + t.hp, 0),
    ];
    const differs = bestKey ? key.findIndex((value, i) => value !== bestKey![i]) : 0;
    if (!bestKey || (differs >= 0 && key[differs] < bestKey[differs])) {
      best = set;
      bestKey = key;
    }
  }
  return best;
}

const known = new WeakMap<GameState, Map<PlayerId, { board: string; route: PrizeRoute }>>();

/** The boards as they stand: a Pokemon placed, damaged, powered or a Prize taken makes a different one. */
function boardKey(state: GameState): string {
  return Object.values(state.players)
    .map((side) =>
      [side.active, ...side.bench]
        .map((p) => (p ? `${p.instanceId}:${remainingHp(p, state)}:${p.energyCards.length}` : '-'))
        .concat(`${side.prizes.length}:${side.hand.length}`)
        .join('|'),
    )
    .join('/');
}

/** The bot's route to the Prizes it still needs, over the opponent's board as it is. */
export function prizeRoute(state: GameState, me: PlayerId): PrizeRoute {
  // (Read again whenever the boards differ, so a Pokemon the opponent places is on the map at once.)
  const board = boardKey(state);
  const found = known.get(state)?.get(me);
  if (found?.board === board) return found.route;
  const result = buildRoute(state, me, gustWait(state, me));
  known.set(state, (known.get(state) ?? new Map()).set(me, { board, route: result }));
  return result;
}

/**
 * `me`'s route over the other side's board. `wait`: the turns before a gust brings a Benched Pokemon up (added
 * to what it costs), or null for no gust. `copies`: Night Joker counts by what it copies (`usedAs`), for the opponent's
 * route. For its own, N Zoroark took a bare Slowpoke over a charged Slowking with it (vs Slowking seed 1006, turn 10), and
 * the learned eval is fitted without it.
 */
function buildRoute(
  state: GameState,
  me: PlayerId,
  wait: number | null,
  copies = false,
): PrizeRoute {
  const opponent = state.players[other(me)];
  const slots: Slot[] = [
    ...(opponent.active ? ['active' as const] : []),
    ...opponent.bench.map((_, i) => i),
  ];
  const targets = slots.map((slot): MapTarget => {
    const pokemon = slot === 'active' ? opponent.active! : opponent.bench[slot];
    const hp = remainingHp(pokemon, state);
    const damage = bestDamage(state, me, slot, copies);
    return {
      slot,
      prizes: knockOutPrizes(state, pokemon),
      hp,
      hits: damage > 0 ? Math.ceil(hp / damage) + (slot === 'active' ? 0 : (wait ?? 0)) : Infinity,
      reachable: slot === 'active' || wait !== null,
      perHit: damage,
    };
  });
  const needed = state.players[me].prizes.length;
  const route = cheapest(targets, needed);
  const taken = route.reduce((sum, t) => sum + t.prizes, 0);
  return {
    needed,
    targets,
    route,
    attacks: route.reduce((sum, t) => sum + t.hits, 0),
    reaches: taken >= needed,
    overshoot: Math.max(0, taken - needed),
  };
}

/**
 * What this turn's attack does on the opposing board, for `turnsToWin`: Knocks Out the Pokemon in `slot` for
 * `prizes`, or puts `damage` on it. A Benched slot is gusted up for it first, so the Active goes to the Bench.
 */
export interface RouteMove {
  slot: Slot;
  prizes: number;
  damage: number;
  /** A gust is played for it (a Boss's Orders from the hand): the next one has to be found again. */
  gusts: boolean;
}

/** What a Prize not on the board yet costs, in attacks, when the board can't give all that is needed. */
const UNSEEN_PRIZE = 1;

/**
 * The fewest attacks that take `needed` Prizes from these, a Prize the board can't give at `UNSEEN_PRIZE`. Each gust in
 * hand (`held`) brings up one Benched Pokemon; every one after that waits for the next gust (`wait`).
 */
function fewestAttacks(
  hits: { prizes: number; hits: number; benched: boolean }[],
  needed: number,
  gusts: { held: number; wait: number },
): number {
  if (needed <= 0) return 0;
  const usable = hits.filter((t) => Number.isFinite(t.hits)).slice(0, 12);
  let fewest = needed * UNSEEN_PRIZE;
  for (let mask = 1; mask < 1 << usable.length; mask += 1) {
    let prizes = 0;
    let attacks = 0;
    let benched = 0;
    usable.forEach((t, i) => {
      if (!(mask & (1 << i))) return;
      [prizes, attacks] = [prizes + t.prizes, attacks + t.hits];
      if (t.benched) benched += 1;
    });
    attacks += Math.max(0, benched - gusts.held) * gusts.wait;
    fewest = Math.min(fewest, attacks + Math.max(0, needed - prizes) * UNSEEN_PRIZE);
  }
  return fewest;
}

/**
 * Multi-turn prize mapping: the attacks the bot needs to win when this turn's attack is `move`, this one counted.
 * A Knock Out that takes 1 Prize now can still be the slower way: Knocking Out two 1-Prize Pokemon is two attacks
 * for 2 Prizes, where hitting a 3-Prize one now and Knocking it Out next turn is two for 3. The board after the move
 * is read as the prize map reads it (each Pokemon at the bot's best damage on it, a Benched one a gust away), and a
 * Prize the board can't give costs an attack. The opponent's answers (a heal, a switch) are not read.
 */
export function turnsToWin(state: GameState, me: PlayerId, move: RouteMove): number {
  const needed = state.players[me].prizes.length - move.prizes;
  if (needed <= 0) return 1;
  const { targets } = prizeRoute(state, me);
  const side = state.players[me];
  // (One Boss's Orders in hand is one gust: read as one for every Benched target, it made holding it look faster than
  // playing it, and Mega Sharpedo ex took a 1-Prize Metang with Boss's Orders in hand and Genesect ex in reach.)
  const held = side.hand.filter(isGuster).length - (move.gusts ? 1 : 0);
  const next = nextGustWait(state, me);
  // The Knocked Out Active's place is taken by the opponent's pick: every one left is read as Benched.
  const front: Slot | null =
    move.prizes > 0 ? (move.slot === 'active' ? null : 'active') : move.slot;
  const after = targets.flatMap((t) => {
    if (t.slot === move.slot && move.prizes > 0) return [];
    const benched = t.slot !== front;
    if (t.perHit <= 0 || (benched && held <= 0 && next === null)) return [];
    const hp = t.slot === move.slot ? t.hp - move.damage : t.hp;
    return [{ prizes: t.prizes, hits: Math.ceil(hp / t.perHit), benched }];
  });
  return 1 + fewestAttacks(after, needed, { held: Math.max(0, held), wait: next ?? needed });
}

/** The attacks a route takes, or Infinity when it never gets there. */
const turnsOf = (route: PrizeRoute): number => (route.reaches ? route.attacks : Infinity);

/** Whether the opponent's route over the bot's board, with `withIt` against `without`, decides the race. */
function losesRace(
  state: GameState,
  me: PlayerId,
  withIt: GameState,
  without: GameState,
  draws: boolean,
): boolean {
  const mine = turnsOf(prizeRoute(state, me));
  const needs = Number.isFinite(mine) && draws ? Math.max(1, mine - 1) : mine;
  const them = other(me);
  const before = turnsOf(buildRoute(without, them, theirGustWait(state, me), true));
  const after = turnsOf(buildRoute(withIt, them, theirGustWait(state, me), true));
  return after < before && after < needs;
}

const asked = new WeakMap<GameState, Map<string, { board: string; answer: unknown }>>();

/** One answer per question and board, as the bot asks the same one for every card it weighs. */
function remember<T>(state: GameState, key: string, work: () => T): T {
  const board = boardKey(state);
  const found = asked.get(state)?.get(key);
  if (found?.board === board) return found.answer as T;
  const answer = work();
  asked.set(state, (asked.get(state) ?? new Map()).set(key, { board, answer }));
  return answer;
}

/**
 * Light planning for the opponent's prize map: whether putting this Pokemon on the Bench hands them the game.
 * The opponent's route to the Prizes they need over the bot's board (they are assumed to have a gust, since
 * the bot can't see their hand) is read with the Pokemon there and without. It hands the game over when
 * it makes their route shorter than before, and shorter than the bot's own: the bot attacks first, so it wins
 * the race when it needs no more attacks than they do. `draws`: the Pokemon's Ability may speed the bot up
 * (Fezandipiti ex drawing into the Knock Out), taken as one attack fewer.
 */
export function givesUpTheGame(
  state: GameState,
  me: PlayerId,
  card: CardDef,
  { draws = false } = {},
): boolean {
  return remember(state, `${me}|put|${card.id}|${draws}`, () => {
    const side = state.players[me];
    const placed: PokemonInPlay = {
      instanceId: 'prize-map-placed',
      card,
      damageCounters: 0,
      energyCards: [],
      evolvedFrom: [],
      status: [],
      turnPlayed: state.turnNumber,
      tools: [],
    };
    const withIt = {
      ...state,
      players: { ...state.players, [me]: { ...side, bench: [...side.bench, placed] } },
    };
    return losesRace(state, me, withIt, state, draws);
  });
}

/** The same question for a Pokemon already in play (promoting it, powering it, keeping it): it is there to be taken. */
export function costsTheGame(state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean {
  return remember(state, `${me}|in|${pokemon.instanceId}`, () => {
    const side = state.players[me];
    const without = {
      ...state,
      players: {
        ...state.players,
        [me]: {
          ...side,
          active: side.active === pokemon ? null : side.active,
          bench: side.bench.filter((p) => p !== pokemon),
        },
      },
    };
    return losesRace(state, me, state, without, false);
  });
}

/**
 * A liability the bot keeps out of the way: late in the game, and one the opponent's prize map says would
 * decide the race for them. (Early, or when it changes nothing, it is just another Pokemon.)
 */
export const isExposed = (
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): boolean =>
  isLateGame(state) && isLiability(plan, pokemon.card) && costsTheGame(state, me, pokemon);

/** What `ease` gives a target that isn't on the route. */
export const OFF_ROUTE = 1_000_000;

/**
 * Opposing Pokemon whose Knock Out slows the opponent's own route to their last Prizes, when they are ahead in
 * the race (they need fewer attacks than the bot does): their fastest route goes through them, so of targets
 * worth the same these are the ones to take. Empty when the bot is the one ahead.
 */
export function criticalSlots(state: GameState, me: PlayerId): Slot[] {
  return remember(state, `${me}|critical`, () => {
    const them = other(me);
    const theirs = turnsOf(buildRoute(state, them, theirGustWait(state, me), true));
    if (!(theirs < turnsOf(prizeRoute(state, me)))) return [];
    const side = state.players[them];
    const slots: Slot[] = [
      ...(side.active ? ['active' as const] : []),
      ...side.bench.map((_, i) => i),
    ];
    return slots.filter((slot) => {
      const gone =
        slot === 'active'
          ? { ...side, active: null }
          : { ...side, bench: side.bench.filter((_, i) => i !== slot) };
      const without = { ...state, players: { ...state.players, [them]: gone } };
      return turnsOf(buildRoute(without, them, theirGustWait(state, me), true)) > theirs;
    });
  });
}

/**
 * How easy this opposing Pokemon is to go after, lower first: the HP left of one on the route, or past
 * `OFF_ROUTE` for one that isn't. Of targets worth the same, the bot goes for the lowest, except that one the
 * opponent's own fastest route depends on, while they are winning the race, comes before all of them.
 */
export function targetEase(state: GameState, me: PlayerId): (slot: Slot) => number {
  // Read on the first question only: most callers never need to break a tie, and the map is a costly read.
  let map: { route: MapTarget[]; targets: MapTarget[]; critical: Slot[] } | null = null;
  const side = state.players[other(me)];
  return (slot) => {
    map ??= { ...prizeRoute(state, me), critical: criticalSlots(state, me) };
    const { route, targets, critical } = map;
    const target = targets.find((t) => t.slot === slot);
    if (!target) return Infinity;
    // (The route names one of two alike, the first: the other is as easy. Mega Sharpedo's Boss's Orders took a bare
    // Drakloak beside a charged one, vs Dragapult seed 130000, turn 9.)
    const name = (at: Slot) => (at === 'active' ? side.active : side.bench[at])?.card.name;
    const routed = route.some(
      (t) =>
        t === target ||
        (slot !== 'active' &&
          t.slot !== 'active' &&
          t.hp === target.hp &&
          t.prizes === target.prizes &&
          name(t.slot) === name(slot)),
    );
    const base = (routed ? 0 : OFF_ROUTE) + target.hp;
    return critical.includes(slot) ? base - 2 * OFF_ROUTE : base;
  };
}

/** What the opponent takes by Knocking this Pokemon Out. */
export const prizeValue = (state: GameState, pokemon: PokemonInPlay): number =>
  knockOutPrizes(state, pokemon);
