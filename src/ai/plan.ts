import { CARD_DB, BOT_CARDS } from '../cards/data';
import { attackCostOf, effectiveHp, energyFrom, energyOn, ownerOf } from '../engine/passives';
import { remainingHp } from '../engine/damage';
import { attackBlock } from '../engine/lasting';
import { handAbilityName } from '../engine/abilities';
import { canEvolve, canPayCost, other } from '../engine/actions';
import type {
  CardDef,
  EnergyType,
  GameState,
  PlayerId,
  PokemonInPlay,
  ProvidedEnergy,
} from '../engine/types';
import { isExposed, prizeValue } from './prizeMap';
import { strategyFor } from './strategy/decks';
import { holds, matches } from './conditions';
import { snipedNext } from './matchup';
import { keyAttacker, keyEvolutionAllowed, keyShort, winsWith, keyEnergy } from './keyAttack';
import { threatTo } from './threat';
import { DAMAGED_SHARE, GENERAL_STRATEGY, LATE_GAME_PRIZES } from './strategy/general';
import type { AttachRule, CardSelector, DeckStrategy } from './strategy/types';

/**
 * What every deck is after, worked out from its strategy: build its ideal board, attack with its attackers,
 * and keep liabilities out of reach late in the game. All questions here, no moves (see bot.ts).
 */

/** The bot's strategy, or null when its deck has no board and no attackers written down (it then plays plainly). */
export function planFor(state: GameState, me: PlayerId): DeckStrategy | null {
  const strategy = strategyFor(state.deckNames?.[me] ?? '');
  if (!strategy) return null;
  const written = (strategy.board?.length ?? 0) + (strategy.attackers?.main.length ?? 0);
  if (written === 0) return null;
  if (!strategy.later) return withDefaults(strategy);
  // (Not while a side's plan is being decided: see `currentPlan`.)
  const asked = deciding.size === 0 ? plans : null;
  const known = asked?.get(state)?.[me];
  if (known) return known;
  const plan = withDefaults(currentPlan(state, me, strategy));
  if (asked) asked.set(state, { ...asked.get(state), [me]: plan });
  return plan;
}

/** The plans of the positions one decision looks at (`onePlanEach`), or null outside of one. */
let plans: WeakMap<GameState, Partial<Record<PlayerId, DeckStrategy>>> | null = null;

/**
 * One decision, for which each position's plan is worked out once: a Knock Out search asks for it about ten times per
 * position, and the conditions of Basic Box's matchup plans were a third of its thinking. Nothing changes a position
 * while a decision is made, and nothing is kept after it (a test may change the state it asked about).
 */
export function onePlanEach<T>(work: () => T): T {
  if (plans) return work();
  plans = new WeakMap();
  try {
    return work();
  } finally {
    plans = null;
  }
}

const deciding = new Set<PlayerId>();

/**
 * The deck's plan as it stands now (`laterPlan`). A `later` condition may ask for the other side's plan (`main`,
 * `opponentMainType`, `opponentMainHp`, `handAttackLoaded`), whose own `later` may ask for this one: Mega Lopunny against
 * itself went round until the stack ran out. A side asked for again while its plan is being decided answers with its
 * first plan.
 */
function currentPlan(state: GameState, me: PlayerId, strategy: DeckStrategy): DeckStrategy {
  if (!strategy.later || deciding.has(me)) return strategy;
  deciding.add(me);
  try {
    return laterPlan(state, me, strategy);
  } finally {
    deciding.delete(me);
  }
}

const defaulted = new WeakMap<DeckStrategy, DeckStrategy>();

/** The card names a selector names outright (none for a kind or a purpose). */
const named = (card: CardSelector): string[] =>
  typeof card === 'string' ? [card] : Array.isArray(card) ? card : [];

/** The general defaults after the deck's own entries, each left out for a card the deck has entries for. */
function fill<T>(own: T[] | undefined, general: T[], key: (entry: T) => string[]): T[] {
  const mine = new Set((own ?? []).flatMap(key));
  return [
    ...(own ?? []),
    ...general.filter((entry) => !key(entry).some((name) => mine.has(name))),
  ];
}

/** The deck's plan with the general defaults filled in (see `GENERAL_STRATEGY.defaults`). */
function withDefaults(plan: DeckStrategy): DeckStrategy {
  const found = defaulted.get(plan);
  if (found) return found;
  const general = GENERAL_STRATEGY.defaults;
  const attacker = (name: string) => attackerRank(plan, name) !== null;
  const full: DeckStrategy = {
    ...plan,
    uses: fill(
      plan.uses,
      // (A deck with `recover` has its own reasons for Night Stretcher.)
      general.uses.filter((rule) => !(plan.recover && named(rule.card).includes('Night Stretcher'))),
      (rule) => named(rule.card),
    ),
    benchOnly: fill(
      plan.benchOnly,
      general.benchOnly.filter((rule) => !attacker(rule.card)),
      (rule) => [rule.card],
    ),
    attacks: fill(
      plan.attacks,
      general.attacks.filter((rule) => !attacker(rule.pokemon)),
      (rule) => [rule.pokemon],
    ),
    attach: fill(plan.attach, general.attach, (rule) => named(rule.to)),
    earlyLead: plan.earlyLead ?? general.earlyLead,
    guardLastPrizes: plan.guardLastPrizes ?? true,
    retreatLastPrizes: plan.retreatLastPrizes ?? true,
    noWastedEnergy: plan.noWastedEnergy ?? true,
    searchOnlyToUse: plan.searchOnlyToUse ?? true,
    buildMainFirst: plan.buildMainFirst ?? !!plan.attackers?.secondary?.length,
    priorities: {
      ...plan.priorities,
      keep: fill(plan.priorities?.keep, general.keep, (rule) => named(rule.card)),
      search: fill(plan.priorities?.search, general.search, (rule) =>
        named(rule.card).map((name) => `${name}|${(rule.from ?? []).join(',')}`),
      ),
    },
  };
  defaulted.set(plan, full);
  return full;
}

/** The plan followed now: a `later` plan whose condition holds, and its own `later` in turn. */
function laterPlan(state: GameState, me: PlayerId, strategy: DeckStrategy): DeckStrategy {
  const { later } = strategy;
  return later && holds(state, me, strategy, later.when)
    ? laterPlan(state, me, later.plan)
    : strategy;
}

const PLAIN: DeckStrategy = { deck: '' };
const merged = new WeakMap<DeckStrategy, DeckStrategy>();

/**
 * What the bot follows when it reads its rules for using cards and for discarding: its deck's strategy (or
 * none, for a deck that plays plainly) with the general strategy's rules after its own.
 */
export function rulesFor(plan: DeckStrategy | null): DeckStrategy {
  const base = plan ?? PLAIN;
  const found = merged.get(base);
  if (found) return found;
  const rules: DeckStrategy = {
    ...base,
    uses: [...(base.uses ?? []), ...GENERAL_STRATEGY.uses],
    lines: [...(base.lines ?? []), ...GENERAL_STRATEGY.lines],
    priorities: {
      ...base.priorities,
      // (General discards are dead cards, which go before a deck's own preferences.)
      discard: [
        ...(GENERAL_STRATEGY.priorities.discard ?? []),
        ...(base.priorities?.discard ?? []),
      ],
    },
  };
  merged.set(base, rules);
  return rules;
}

/** The attach rules that keep their Energy for whom they name (all with a `card`, unless `reserves: false`). */
export const reservations = (plan: DeckStrategy | null | undefined): AttachRule[] =>
  (plan?.attach ?? []).filter((rule) => rule.card && rule.reserves !== false);

/** Late in the game: either player is close enough to winning. */
export const isLateGame = (state: GameState): boolean =>
  state.phase !== 'setup' &&
  Object.values(state.players).some((player) => player.prizes.length <= LATE_GAME_PRIZES);

const EVOLVES_FROM = new Map(
  BOT_CARDS.flatMap((card) =>
    card.evolvesFrom ? [[card.name, card.evolvesFrom] as const] : ([] as const),
  ),
);

/** The names below this one in its evolution line, nearest first (Alakazam: Kadabra, Abra). */
export function preEvolutions(name: string): string[] {
  const below: string[] = [];
  for (let from = EVOLVES_FROM.get(name); from; from = EVOLVES_FROM.get(from)) below.push(from);
  return below;
}

/** 0 for a main attacker, 1 for a secondary one, null for neither. */
export function attackerRank(plan: DeckStrategy, name: string): 0 | 1 | null {
  if (plan.attackers?.main.includes(name)) return 0;
  return plan.attackers?.secondary?.includes(name) ? 1 : null;
}

/** The attacker this Pokemon is, or is on the way to being: the best one in its line. */
export function growsInto(plan: DeckStrategy, name: string): { name: string; rank: 0 | 1 } | null {
  const attackers = [...(plan.attackers?.main ?? []), ...(plan.attackers?.secondary ?? [])];
  const found = attackers.find(
    (attacker) => attacker === name || preEvolutions(attacker).includes(name),
  );
  return found ? { name: found, rank: attackerRank(plan, found)! } : null;
}

/**
 * One of the last lines of its main attacker the deck needs (`keepsLines`), still to evolve: an N's Zorua with no more
 * than 2 Zorua and Zoroark ex in play. It isn't given up to save `front`, unless that is of the same line itself or
 * its Knock Out is the last Prizes the opponent needs.
 */
export function neededLine(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
  front: PokemonInPlay,
): boolean {
  const goal = growsInto(plan, pokemon.card.name);
  if (!plan.keepsLines || goal?.rank !== 0 || goal.name === pokemon.card.name) return false;
  const ofLine = (p: PokemonInPlay | null) =>
    !!p && growsInto(plan, p.card.name)?.name === goal.name;
  if (ofLine(front) || prizeValue(state, front) >= state.players[other(me)].prizes.length)
    return false;
  const { active, bench } = state.players[me];
  return [active, ...bench].filter(ofLine).length <= plan.keepsLines;
}

/**
 * A Pokemon that is easy to take, or worth a lot, for what it does. The deck may list them; otherwise it is
 * one that neither is nor becomes an attacker and gives up 2 or more Prizes or has 80 HP or less. They are
 * played early all the same, as they help set up (Fezandipiti ex draws) or protect the plan (Shaymin).
 */
export function isLiability(plan: DeckStrategy, card: CardDef): boolean {
  if (card.supertype !== 'Pokemon') return false;
  if (plan.liabilities) return plan.liabilities.includes(card.name);
  if (growsInto(plan, card.name)) return false;
  return (card.prizeValue ?? 1) >= 2 || (card.hp ?? 0) <= 80;
}

/** How many of this card are in play or have been Knocked Out. */
const setUpSoFar = (state: GameState, me: PlayerId, name: string): number =>
  [state.players[me].active, ...state.players[me].bench].filter((p) => p?.card.name === name)
    .length +
  (state.knockedOutNames ?? []).filter((gone) => gone.player === me && gone.name === name).length;

/** Whether this card, or one below it, is not worth setting up any more (`setUpAtMost`). */
export const noMoreOf = (
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  name: string,
): boolean =>
  Object.entries(plan.setUpAtMost ?? {}).some(
    ([limited, most]) =>
      (limited === name || preEvolutions(limited).includes(name)) &&
      setUpSoFar(state, me, limited) >= most!,
  );

/** One Pokemon of the ideal board, and what of its line is in play for it now. */
export interface Slot {
  card: string;
  /** Its place in the board list: lower matters more. */
  rank: number;
  occupant: string | null;
}

/** The ideal board against the Pokemon in play: each is counted for one slot. */
export function boardSlots(plan: DeckStrategy, state: GameState, me: PlayerId): Slot[] {
  const player = state.players[me];
  // (A badly damaged one to be swapped out doesn't count: the board wants another.)
  const free = [player.active, ...player.bench].flatMap((p) =>
    p && !(isDamaged(state, p) && plan.swapWhenDamaged?.includes(p.card.name)) ? [p.card.name] : [],
  );
  const slots: Slot[] = (plan.board ?? []).flatMap((piece, rank) => {
    if (!holds(state, me, plan, piece.when)) return [];
    // (One already in play keeps its place; no new one is looked for.)
    const spent =
      noMoreOf(state, me, plan, piece.card) && !free.includes(piece.card) ? 0 : (piece.count ?? 1);
    return Array.from({ length: spent }, () => ({ card: piece.card, rank, occupant: null }));
  });
  const claim = (slot: Slot, name: string) => {
    const index = free.indexOf(name);
    if (slot.occupant || index < 0) return;
    slot.occupant = free.splice(index, 1)[0];
  };
  // In board order: each takes one of its own, or else one on the way to it.
  for (const slot of slots) {
    for (const name of [slot.card, ...preEvolutions(slot.card)]) claim(slot, name);
  }
  return slots;
}

/**
 * How much the board wants this Pokemon card now (lower is more), or null if it doesn't: it starts an empty
 * slot's line, or is the next stage for a slot's occupant.
 */
export function boardWant(slots: Slot[], card: CardDef, taken = 0): number | null {
  const wanted = slots
    .filter((slot) => {
      const line = [slot.card, ...preEvolutions(slot.card)];
      if (!line.includes(card.name)) return false;
      // (One that enters from the hand by its Ability, Talonflame ex, is looked for like a Basic.)
      return card.evolvesFrom && !handAbilityName(card.id)
        ? slot.occupant === card.evolvesFrom
        : slot.occupant === null;
    })
    .map((slot) => slot.rank)
    .sort((a, b) => a - b);
  // (`taken` copies are spoken for already: the next one fills the next place, so a second Beldum ranks where
  // the third Metang does and a Drilbur can come before it.)
  return wanted.length > 0 ? wanted[Math.min(taken, wanted.length - 1)] : null;
}

/**
 * The Pokemon in the discard pile that, taken back to the hand (Night Stretcher), fills a place on the board
 * this turn: a Basic with room on the Bench, or the next stage of a Pokemon in play that can evolve now. Not when
 * a copy in hand does the job already. The one the board wants most, or null.
 */
export function boardRecovery(state: GameState, me: PlayerId, plan: DeckStrategy): string | null {
  const side = state.players[me];
  const slots = boardSlots(plan, state, me);
  let best: { id: string; want: number } | null = null;
  for (const id of side.discard) {
    const card = CARD_DB[id];
    if (card.supertype !== 'Pokemon') continue;
    if (side.hand.some((held) => CARD_DB[held].name === card.name)) continue;
    const want = boardWant(slots, card);
    if (want === null || (best && best.want <= want)) continue;
    const playable = card.evolvesFrom
      ? [side.active, ...side.bench].some((p, index) => {
          if (!p || p.card.name !== card.evolvesFrom) return false;
          const taken = {
            ...state,
            players: { ...state.players, [me]: { ...side, hand: [...side.hand, id] } },
          };
          const target = index === 0 ? 'active' : index - 1;
          // (Not the key attacker onto the last drawing Pokemon unless it attacks: `evolveOnlyToAttack`.)
          return (
            canEvolve(taken, me, id, target) && keyEvolutionAllowed(taken, me, plan, id, target)
          );
        })
      : side.bench.length < side.benchLimit;
    if (playable) best = { id, want };
  }
  return best?.id ?? null;
}

/** How much of an attack's cost these Energy leave unpaid. */
export function shortfall(energy: ProvidedEnergy[], cost: EnergyType[]): number {
  const pool = energy.slice();
  let missing = 0;
  for (const type of cost.filter((t) => t !== 'Colorless')) {
    const exact = pool.indexOf(type);
    const index = exact >= 0 ? exact : pool.indexOf('Any');
    if (index < 0) missing += 1;
    else pool.splice(index, 1);
  }
  const colorless = cost.filter((t) => t === 'Colorless').length;
  return missing + Math.max(0, colorless - pool.length);
}

/** "If you don't have Lunatone on your Bench, this attack does nothing." */
const NEEDS_PARTNER = /If you don't have (.+?) on your Bench, this attack does nothing/;

/**
 * How many damage counters Adrena-Brain may take off one of our Pokemon: all but one from the finder loop's attacker and
 * what evolves into it, whose attack does 150 more while it has any (Mega Sharpedo ex's Hungry Jaws).
 */
export function movableCounters(plan: DeckStrategy | null, pokemon: PokemonInPlay): number {
  const attacker = plan?.finderLoop?.attacker;
  // (A Carvanha keeps its counters when it evolves.)
  const needsOne =
    !!attacker &&
    (pokemon.card.name === attacker ||
      preEvolutions(attacker).includes(pokemon.card.name));
  return Math.max(0, Math.min(3, pokemon.damageCounters - (needsOne ? 1 : 0)));
}

/** Whether this Pokemon of `me` has the Energy, and any Benched partner, for one of its attacks. */
export function hasEnergyToAttack(state: GameState, pokemon: PokemonInPlay): boolean {
  const owner = ownerOf(state, pokemon);
  return (pokemon.card.attacks ?? []).some((attack) => {
    const partner = attack.text?.match(NEEDS_PARTNER)?.[1];
    const there =
      !partner ||
      !owner ||
      state.players[owner].bench.some((p) => p !== pokemon && p.card.name === partner);
    return there && canPayCost(energyOn(state, pokemon), attackCostOf(state, pokemon, attack));
  });
}

/** Down to `DAMAGED_SHARE` of its HP or less. */
export const isDamaged = (state: GameState, pokemon: PokemonInPlay): boolean =>
  remainingHp(pokemon, state) <= effectiveHp(state, pokemon) * DAMAGED_SHARE;

/**
 * What an attacker, or a Pokemon on the way to one, still needs Energy for: the costs of the attacker's
 * attacks, and how many Energy short of the dearest it is. Null for anything else.
 */
export function energyGoal(state: GameState, plan: DeckStrategy, pokemon: PokemonInPlay) {
  const goal = growsInto(plan, pokemon.card.name);
  if (!goal) return null;
  const evolved = goal.name === pokemon.card.name;
  const owner = ownerOf(state, pokemon);
  // Nothing goes into a Pokemon on its way to one that won't be set up.
  if (!evolved && owner && noMoreOf(state, owner, plan, goal.name)) return null;
  const attacks = evolved
    ? (pokemon.card.attacks ?? [])
    : (BOT_CARDS.find((card) => card.name === goal.name && card.attacks?.length)?.attacks ?? []);
  const costs = attacks.map((attack) => attackCostOf(state, pokemon, attack));
  const now = energyOn(state, pokemon);
  // What the deck asks beyond the attack costs (Excadrill's 5, against decks with something big to Knock Out).
  const entry = owner ? energyBenchmark(state, owner, plan, goal.name) : undefined;
  const benchmark = entry?.total ?? 0;
  const extra = !!owner && holds(state, owner, plan, entry?.extraWhen);
  const short = Math.max(0, benchmark - now.length, ...costs.map((cost) => shortfall(now, cost)));
  return { name: goal.name, rank: goal.rank, evolved, costs, short, benchmark, extra };
}

/** The Energy the plan wants on this attacker, by the first benchmark whose condition holds (0 for none). */
function energyBenchmark(state: GameState, me: PlayerId, plan: DeckStrategy, name: string) {
  return (plan.energyBenchmarks ?? []).find(
    (entry) => entry.pokemon === name && holds(state, me, plan, entry.when),
  );
}

/** The user: a key attack's Energy that none of this Pokemon's attacks (or evolved ones) asks for. */
export function offType(
  state: GameState,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
  cardId: string,
): boolean {
  if (!plan.keyAttack || !keyEnergy(plan, cardId)) return false;
  const type = (CARD_DB[cardId].provides ?? CARD_DB[cardId].type) as EnergyType;
  return !energyGoal(state, plan, pokemon)?.costs.some((cost) => cost.includes(type));
}

/** Whether a Benched attacker, or one on the way, is short of Energy. */
export const benchNeedsEnergy = (state: GameState, me: PlayerId, plan: DeckStrategy): boolean =>
  state.players[me].bench.some((pokemon) => (energyGoal(state, plan, pokemon)?.short ?? 0) > 0);

/**
 * For a deck with a key attack: this Energy would go to waste on the Active, which the opponent Knocks Out next
 * turn, as it doesn't bring the key attack this turn (the Active evolved into the key attacker from the hand
 * counts). It waits in hand instead.
 */
export function wastedOnActive(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  spare: string[] = [],
): boolean {
  if (!plan.keyAttack) return false;
  const active = state.players[me].active;
  if (!active || threatTo(state, me, active) < remainingHp(active, state)) return false;
  const key = keyAttacker(state, me, plan);
  if (!key) return true;
  if (keyShort(state, me, plan, [cardId], key.pokemon) === 0) return false;
  // `spare`: Energy in hand that the turn's unused manual attachment can still add (this one is Crispin's).
  return !spare.some((id) => keyShort(state, me, plan, [cardId, id], key.pokemon) === 0);
}

/** Ignition Energy is discarded at the end of the turn: any other Energy is tried first. */
export const lastingFirst = (ids: string[]): string[] =>
  [...ids].sort(
    (a, b) =>
      Number(CARD_DB[a].name === 'Ignition Energy') - Number(CARD_DB[b].name === 'Ignition Energy'),
  );

/**
 * `spareEnergyBenched`: an Active attacker that can already attack and falls next turn leaves the turn's Energy to a
 * Benched one, unless it brings a Knock Out (a second Energy on Garchomp ex fell with it).
 */
function spareForBench<T extends { cardId: string; target: 'active' | number }>(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  options: T[],
  knockOut: (cardId: string) => boolean,
): T[] {
  const active = state.players[me].active;
  if (!plan.spareEnergyBenched || !active || !hasEnergyToAttack(state, active)) return options;
  if (attackerRank(plan, active.card.name) === null) return options;
  const benched = options.filter((o) => o.target !== 'active');
  if (benched.length === 0 || benched.length === options.length) return options;
  if (options.some((o) => o.target === 'active' && knockOut(o.cardId))) return options;
  return threatTo(state, me, active) >= remainingHp(active, state) ? benched : options;
}

/**
 * The Energy to attach this turn and where: toward an attacker's attacks. First one that lets the Active
 * attacker attack, then main attackers before secondary ones, evolved before not, the Active first, and the
 * one closest to ready. With `buildMainFirst`, arming a secondary attacker only goes first if it gets a
 * Knock Out (`knockOut` asks). Null when no Energy in hand helps any attacker.
 */
export function attackerEnergy(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  knockOut: (cardId: string) => boolean = () => false,
  spare: string[] = [],
): { cardId: string; target: 'active' | number } | null {
  const player = state.players[me];
  const first = (id: string) => Number(CARD_DB[id].name === plan.manualAttach?.first);
  const energyCards = lastingFirst(player.hand.filter((id) => CARD_DB[id].supertype === 'Energy'))
    // (A stable sort: only the plan's first Energy moves up.)
    .sort((a, b) => first(b) - first(a));
  const spots = [
    ...(player.active ? [{ pokemon: player.active, target: 'active' as const }] : []),
    ...player.bench.map((pokemon, target) => ({ pokemon, target })),
  ];
  const found = spots.flatMap(({ pokemon, target }) => {
    const goal = energyGoal(state, plan, pokemon);
    if (!goal || isExposed(state, me, plan, pokemon)) return [];
    const now = energyOn(state, pokemon);
    return energyCards.flatMap((cardId) => {
      // Ignition is only for an Active Evolution that attacks this turn.
      if (
        CARD_DB[cardId].name === 'Ignition Energy' &&
        (target !== 'active' || !pokemon.card.evolvesFrom || state.turnNumber === 1)
      )
        return [];
      // Team Rocket's Energy gives 2 of the 3 R Command wants: kept for Honchkrow.
      if (
        CARD_DB[cardId].name === "Team Rocket's Energy" &&
        /^Team Rocket's Porygon/.test(pokemon.card.name)
      )
        return [];
      const wins = target === 'active' && !!plan.keyAttack && winsWith(state, me, plan, cardId);
      if (target === 'active' && !wins && wastedOnActive(state, me, plan, cardId, spare)) return [];
      if (!wins && offType(state, plan, pokemon, cardId)) return [];
      // The user: a reserved Energy (Darkness) goes only to who it is reserved for, not on toward Jet Headbutt,
      // unless that wins the game.
      const reservedFor = reservations(plan).filter((rule) => matches(plan, rule.card!, cardId));
      if (
        (plan.keyAttack || reservedFor.some((rule) => rule.strict)) &&
        !wins &&
        reservedFor.length > 0 &&
        !reservedFor.some((rule) => matches(plan, rule.to, pokemon.card.id))
      )
        return [];
      // (Luminous Energy gives only Colorless beside another Special Energy, so it is counted with the rest.)
      const luminous = [cardId, ...pokemon.energyCards].some(
        (id) => CARD_DB[id].name === 'Luminous Energy',
      );
      const then = luminous
        ? energyOn(state, { ...pokemon, energyCards: [...pokemon.energyCards, cardId] })
        : [...now, ...energyFrom(state, pokemon, cardId)];
      const helped = goal.costs.filter((cost) => shortfall(then, cost) < shortfall(now, cost));
      const toBenchmark = goal.evolved && goal.extra && now.length < goal.benchmark;
      if (helped.length === 0 && !toBenchmark) return [];
      const enables =
        target === 'active' &&
        goal.evolved &&
        !hasEnergyToAttack(state, pokemon) &&
        helped.some((cost) => shortfall(then, cost) === 0);
      const leads = [plan.lead ?? []]
        .flat()
        .some((lead) => lead.card === pokemon.card.name && holds(state, me, plan, lead.when));
      const usual = plan.buildMainFirst
        ? enables && knockOut(cardId)
          ? 0
          : goal.rank === 0
            ? 1
            : enables
              ? 2
              : 3
        : enables
          ? 0
          : 1;
      // (Nor does the lead wait for this Energy while it is what lets the Active main attacker attack this turn: Metal Maker's
      // went on a Benched Fezandipiti ex, and the turn passed. Mega Excadrill vs Dragapult seeds 210000 and 210002.)
      const first = leads ? Math.min(usual, 0.5) : plan.lead && enables && goal.rank === 0 ? 0 : usual;
      // An Energy of the type an attack asks for before one that only fills its Colorless (Darkness is not Fire).
      const typed = (helped.length > 0 ? helped : goal.costs).some((cost) =>
        energyFrom(state, pokemon, cardId).some((type) => cost.includes(type as EnergyType)),
      )
        ? 0
        : 1;
      // How far from its dearest attack (Phantom Dive, not Jet Headbutt) it is after this Energy.
      const dearest = Math.max(...goal.costs.map((cost) => shortfall(then, cost)));
      // Energy goes first to one that can attack this turn (not a Zoroark ex just after Rampaging Thunder)
      const blocked = attackBlock(state, pokemon) !== null ? 1 : 0;
      // Evolutions still to go: a Drakloak attacks as Dragapult ex a turn before a Dreepy does (game dpz-base 0,
      // turn 5: the Fire went on the Active Dreepy, not the Benched Drakloak with a Psychic).
      const steps = goal.evolved ? 0 : preEvolutions(goal.name).indexOf(pokemon.card.name) + 1;
      const order = plan.keyAttack
        ? // A deck with a key attack completes one attacker before starting another (not Fire on one
          // Drakloak and Psychic on the other).
          [blocked, first, typed, goal.rank, dearest, steps, target === 'active' ? 0 : 1]
        : [
            // (Nor one that falls on the Bench next turn: Riolu with 30 HP left before Jetting Blow, two Solrock without
            // Energy beside it. Mega Lucario vs Starmie Froslass seed 150007, turn 6.)
            target !== 'active' && snipedNext(state, me, pokemon) ? 1 : 0,
            blocked,
            first,
            typed,
            goal.rank,
            // `spreadEnergy`: one still to evolve that can already pay an attack waits behind the rest.
            // (`'evolved'`: a Mega with its attack paid too. Not Legacy Energy, which goes on whoever attacks: the owner.)
            plan.spreadEnergy &&
            (!goal.evolved || (plan.spreadEnergy === 'evolved' && CARD_DB[cardId].name !== 'Legacy Energy')) &&
            goal.costs.some((cost) => shortfall(now, cost) === 0)
              ? 1
              : 0,
            goal.evolved ? 0 : 1,
            target === 'active' ? 0 : 1,
            Math.min(...helped.map((cost) => shortfall(then, cost))),
          ];
      return [{ cardId, target, order }];
    });
  });
  const options = spareForBench(state, me, plan, found, knockOut);
  options.sort((a, b) => {
    const differs = a.order.findIndex((value, i) => value !== b.order[i]);
    return differs < 0 ? 0 : a.order[differs] - b.order[differs];
  });
  return options.length > 0 ? { cardId: options[0].cardId, target: options[0].target } : null;
}
