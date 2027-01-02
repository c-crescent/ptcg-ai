import { inRollout } from './rollout';
import { ABILITY_NAMES, CARD_DB } from '../cards/data';
import { applyAction, canEvolve, canPlayTrainer, other, type Action } from '../engine/actions';
import { searchChoices } from '../engine/search';
import type { GameState, PlayerId } from '../engine/types';
import { candyBrings } from './candy';
import { bestLine, type Line } from './koPlan';
import { holds, matches } from './conditions';
import { attackerRank, hasEnergyToAttack, planFor } from './plan';
import { prizeValue } from './prizeMap';
import { purposesOf } from './situation';
import type { PokemonInPlay } from '../engine/types';

/**
 * Tutor lookahead: an Ability that searches the deck for one card to the hand (Thwackey's Boom Boom Groove) is a free
 * piece for this turn's Knock Out. The Knock Out search (koPlan.ts) only plays the hand it has; this tries the cards a
 * tutor (and a second one, when there is one) could find, and the Knock Out each leaves, so the tutor is used first and
 * finds what the line needs (Festival Lead: an Ultra Ball for the dead cards and a Basic for the Bench, so Gladion's Final
 * Battle is the last card; Mega Lucario game 28 turn 9 had Gladion's, two Grooves and no line). A plan's
 * `findersForKnockOut` are Trainers tried the same way (Hilda's Energy, Petrel's Fighting Gong).
 */

/** How much a line is worth: the game, then Prizes. */
export const lineValue = (line: Line | null) =>
  line ? (line.wins ? 1000 : 0) + line.prizes * 10 : 0;

/**
 * Whether one of the plan's attackers can attack this turn with the hand as it is: its evolutions played, the turn's
 * Energy, and a retreat (paid already, paid with the turn's Energy, or freed by a Tool such as Air Balloon) into a
 * Benched one. A rough look, not a line: it makes a turn with an attack worth more than one without (the user,
 * 2026-12-10: "no dead turns"; Groove took a second Thwackey over the Air Balloon that let Goldeen retreat into the
 * Dipplin it had just found, Mega Lucario game 21 turn 4).
 */
function attacks(state: GameState, me: PlayerId): boolean {
  const plan = planFor(state, me);
  if (!plan || state.turnFlags.attacked) return false;
  const isAttacker = (p: PokemonInPlay | null) => !!p && attackerRank(plan, p.card.name) !== null;
  let s = state;
  for (const id of state.players[me].hand) {
    if (!CARD_DB[id].evolvesFrom || attackerRank(plan, CARD_DB[id].name) === null) continue;
    const spots: ('active' | number)[] = ['active', ...s.players[me].bench.map((_, i) => i)];
    for (const target of spots) {
      const next = applyAction(s, { type: 'Evolve', player: me, cardId: id, target });
      if (next !== s) {
        s = next;
        break;
      }
    }
  }
  const hits = (at: GameState, p: PokemonInPlay) =>
    hasEnergyToAttack(at, p) ||
    (!at.turnFlags.energyAttached &&
      at.players[me].hand.some(
        (id) =>
          CARD_DB[id].supertype === 'Energy' &&
          hasEnergyToAttack(at, { ...p, energyCards: [...p.energyCards, id] }),
      ));
  const front = s.players[me].active;
  if (isAttacker(front) && hits(s, front!)) return true;
  if (s.turnFlags.retreated || s.players[me].bench.every((p) => !isAttacker(p))) return false;
  const hand = s.players[me].hand;
  const fronts = [
    s,
    ...hand
      .filter((id) => CARD_DB[id].subtypes?.includes('Tool'))
      .map((cardId) =>
        applyAction(s, { type: 'AttachTool', player: me, cardId, target: 'active' }),
      ),
    ...hand
      .filter((id) => CARD_DB[id].supertype === 'Energy')
      .map((cardId) =>
        applyAction(s, { type: 'AttachEnergy', player: me, cardId, target: 'active' }),
      ),
  ].filter((at, i) => i === 0 || at !== s);
  return fronts.some((at) =>
    at.players[me].bench.some((p, benchIndex) => {
      if (!isAttacker(p) || !hits(at, p)) return false;
      return applyAction(at, { type: 'Retreat', player: me, benchIndex }) !== at;
    }),
  );
}

/** What a position is worth this turn: its Knock Out, or 1 for an attack at all. */
const value = (state: GameState, me: PlayerId) =>
  Math.max(lineValue(bestLine(state, me)), attacks(state, me) ? 1 : 0);

/** Most picks looked at on top of each other (2 tutors: about 230 lines for a 20-name deck). */
const DEPTH = 2;

/**
 * Pokégear 3.0 has turned up the plan's finder: it takes the Hilda whose Energy Knocks Out, not Lucian (Mega Lopunny vs Mega
 * Excadrill seed 190004, turn 11). It isn't played for one: what its 7 cards are isn't known before.
 */
const gearSearch = (state: GameState, me: PlayerId): boolean => {
  const finders = planFor(state, me)?.findersForKnockOut;
  const { deck } = state.players[me];
  const search = state.pendingSearch;
  return (
    !!finders?.length &&
    search?.source === 'Pokégear 3.0' &&
    searchChoices(state, search).some((c) => c.valid && finders.includes(CARD_DB[deck[c.index]].name))
  );
};

/** A Trainer of the plan's `findersForKnockOut` is searching. */
const byFinder = (state: GameState, me: PlayerId) =>
  !!planFor(state, me)?.findersForKnockOut?.includes(state.pendingSearch?.source ?? '') ||
  gearSearch(state, me);

const isTutor = (state: GameState, me: PlayerId) => {
  const search = state.pendingSearch;
  return (
    !!search &&
    search.player === me &&
    ((ABILITY_NAMES.has(search.source) && search.max === 1) || byFinder(state, me)) &&
    search.destination === 'hand' &&
    (search.deckOwner ?? me) === me
  );
};

/** The tutor Abilities that can be used now, each as its UseAbility. */
export function tutors(state: GameState, me: PlayerId): Action[] {
  if (state.phase !== 'main' || state.turn !== me) return [];
  const side = state.players[me];
  const found: Action[] = [];
  [side.active, ...side.bench].forEach((pokemon, slot) => {
    pokemon?.card.abilities?.forEach((_, abilityIndex) => {
      const use: Action = {
        type: 'UseAbility',
        player: me,
        target: slot === 0 ? 'active' : slot - 1,
        abilityIndex,
      };
      const next = applyAction(state, use);
      if (next !== state && isTutor(next, me)) found.push(use);
    });
  });
  return found;
}

/** The tutor Abilities the plan's use rules let be used now (a hold that gives way to a Knock Out aside: `yieldsToLine`). */
export function allowedTutors(state: GameState, me: PlayerId): Action[] {
  // (Not while the plan holds the tutor back, unless the hold gives way to a better Knock Out: Groove waited for a Gladion's
  // that dead cards in hand kept from being played, and then for Lillie's, Mega Lucario games 98 turn 11 and 140 turn 7.)
  const plan = planFor(state, me);
  const side = state.players[me];
  return tutors(state, me).filter((use) => {
    if (use.type !== 'UseAbility' || !plan) return true;
    const pokemon = use.target === 'active' ? side.active : side.bench[use.target];
    return !(plan.uses ?? []).some(
      (rule) =>
        rule.use === 'never' &&
        !!pokemon &&
        matches(plan, rule.card, pokemon.card.id) &&
        holds(state, me, plan, rule.when) &&
        !rule.yieldsToLine,
    );
  });
}

/** The plan's `findersForKnockOut` in hand that can be played now, one of each. */
function finders(state: GameState, me: PlayerId): Action[] {
  const names = planFor(state, me)?.findersForKnockOut ?? [];
  if (names.length === 0 || state.phase !== 'main' || state.turn !== me) return [];
  const { hand } = state.players[me];
  return names.flatMap((name) => {
    const cardId = hand.find((id) => CARD_DB[id].name === name);
    return cardId && canPlayTrainer(state, me, cardId)
      ? [{ type: 'UseTrainer' as const, player: me, cardId }]
      : [];
  });
}

/**
 * A find that can't be played this turn: a Supporter after one, the Stadium in play, Energy after the attachment, a Basic
 * for a full Bench, an evolution with nothing settled to evolve. It is never a better pick than one that plays (a dead card
 * in hand only waits, or feeds an outlet as any card does). A Supporter beside the deck's last card (Gladion's) still
 * plays: the last card is held, not owed (Mega Lucario game 217 turn 12: Boss's Orders on a Lunatone won, Gladion's didn't).
 */
function dead(state: GameState, me: PlayerId, cardId: string): boolean {
  const card = CARD_DB[cardId];
  const side = state.players[me];
  if (card.subtypes?.includes('Supporter')) return state.turnFlags.supporterPlayed;
  if (card.subtypes?.includes('Stadium'))
    return !!state.stadium && CARD_DB[state.stadium].name === card.name;
  if (card.supertype === 'Energy') return state.turnFlags.energyAttached;
  if (card.supertype === 'Pokemon') {
    if (!card.evolvesFrom) return side.bench.length >= side.benchLimit;
    return (
      ![side.active, ...side.bench].some(
        (p) => !!p && p.card.name === card.evolvesFrom && p.turnPlayed < state.turnNumber,
      ) && !candyBrings(state, me, planFor(state, me), cardId)
    );
  }
  return false;
}

/**
 * A lone Active with nothing in hand to bench: a finder brings a Basic before it goes for a Knock Out that doesn't win.
 * (Petrel took Premium Power Pro for a Riolu, and the lone Gible fell next turn in 103 of 132 playouts, none with the
 * Poffin: Mega Lucario game 3 of seed 1000, turn 2.)
 */
const mustBench = (state: GameState, me: PlayerId): boolean => {
  const { bench, hand } = state.players[me];
  return (
    bench.length === 0 &&
    !hand.some((id) => {
      const { name, supertype, evolvesFrom } = CARD_DB[id];
      return name === 'Buddy-Buddy Poffin' || (supertype === 'Pokemon' && !evolvesFrom);
    })
  );
};

/** Whether a Trainer found by a `findersForKnockOut` card can add to a Knock Out line: a boost, a switch, another finder. */
const forLine = (state: GameState, me: PlayerId, cardId: string): boolean => {
  const { name, supertype } = CARD_DB[cardId];
  if (supertype !== 'Trainer') return true;
  const plan = planFor(state, me);
  return (
    !!plan?.findersForKnockOut?.includes(name) ||
    (!!plan?.candyForKnockOut && name === 'Rare Candy') ||
    purposesOf(cardId).some((purpose) => purpose === 'boost' || purpose === 'switch')
  );
};

/**
 * The choices of an open tutor search that can be played, one per card name, in name order. A Trainer that finds more
 * than one card (Hilda's evolution and Energy): each one, and each pair.
 */
function picks(asked: GameState, me: PlayerId): { name: string; indices: number[] }[] {
  const search = asked.pendingSearch!;
  const finder = byFinder(asked, me);
  const seen = new Set<string>();
  const out: { name: string; indices: number[] }[] = [];
  for (const choice of searchChoices(asked, search)) {
    const name = CARD_DB[choice.cardId].name;
    if (!choice.valid || seen.has(name) || dead(asked, me, choice.cardId)) continue;
    if (finder && !forLine(asked, me, choice.cardId)) continue;
    seen.add(name);
    out.push({ name, indices: [choice.index] });
  }
  out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (search.max < 2) return out;
  const { deck } = asked.players[me];
  const kind = (pick: { indices: number[] }) => CARD_DB[deck[pick.indices[0]]].supertype;
  const pairs = out.flatMap((a, i) =>
    out
      .slice(i + 1)
      .filter((b) => kind(a) !== kind(b))
      .map((b) => ({ name: a.name, indices: [...a.indices, ...b.indices] })),
  );
  // (A pair does what each of its cards does.)
  const paired = new Set(pairs.flatMap((pair) => pair.indices));
  return [...pairs, ...out.filter((pick) => !paired.has(pick.indices[0]))];
}

/**
 * The Bench evolved from the hand into what isn't a main attacker (Roserade's 30 more damage, a Gabite with another
 * Champion's Call), for a plan with `findersForKnockOut`: the bot plays those anyway.
 */
function supported(state: GameState, me: PlayerId): GameState {
  const plan = planFor(state, me);
  if (!plan?.findersForKnockOut) return state;
  let s = state;
  for (const cardId of state.players[me].hand) {
    const { evolvesFrom, name } = CARD_DB[cardId];
    if (!evolvesFrom || attackerRank(plan, name) === 0) continue;
    const target = s.players[me].bench.findIndex((_, i) => canEvolve(s, me, cardId, i));
    if (target < 0) continue;
    const next = applyAction(s, { type: 'Evolve', player: me, cardId, target });
    if (!next.pendingChoice && !next.pendingSearch && !next.pendingConfirm) s = next;
  }
  return s;
}

/**
 * This position, and those up to `depth` more finds lead to (an Ability's picks in name order: the same hand once; the
 * plan's finders in its order, so that two are tried one way round).
 */
function* reached(
  start: GameState,
  me: PlayerId,
  depth: number,
  floor = '',
  from = 0,
): Generator<GameState> {
  yield start;
  const state = supported(start, me);
  if (state !== start) yield state;
  if (depth === 0) return;
  const names = planFor(state, me)?.findersForKnockOut ?? [];
  const uses = [
    ...finders(state, me).map((use) => ({
      use,
      at: names.indexOf(use.type === 'UseTrainer' ? CARD_DB[use.cardId].name : ''),
    })),
    ...tutors(state, me)
      .slice(0, 1)
      .map((use) => ({ use, at: names.length })),
  ];
  for (const { use, at } of uses) {
    if (at < from) continue;
    const asked = applyAction(state, use);
    if (asked === state || !isTutor(asked, me)) continue;
    for (const { name, indices } of picks(asked, me)) {
      if (use.type === 'UseAbility' && name < floor) continue;
      const next = applyAction(asked, { type: 'ResolveSearch', player: me, picks: indices });
      if (next === asked || next.pendingSearch || next.pendingChoice) continue;
      yield* reached(next, me, depth - 1, use.type === 'UseAbility' ? name : '', at);
    }
  }
}

/** The best this position reaches with up to `depth` more finds. */
function reach(state: GameState, me: PlayerId, depth: number, floor: string): number {
  let best = 0;
  for (const at of reached(state, me, depth, floor)) {
    best = Math.max(best, value(at, me));
    if (best >= 1000) break;
  }
  return best;
}

/** The Knock Out lines of this position and, for a plan with `findersForKnockOut`, of those its finds lead to. */
export function* reachedLines(state: GameState, me: PlayerId): Generator<Line> {
  const more = planFor(state, me)?.findersForKnockOut && !inRollout() ? DEPTH : 0;
  for (const at of reached(state, me, more)) {
    const line = bestLine(at, me);
    if (line) yield line;
  }
}

/**
 * The tutor to use now, before anything else: its finds make a better Knock Out than the hand has (more Prizes, or the
 * game). Null when they don't (the plan's own order then decides when it is used, and what it takes).
 */
export function tutorStep(state: GameState, me: PlayerId): Action | null {
  if (inRollout()) return null;
  const list = allowedTutors(state, me);
  const found = finders(state, me);
  if (list.length === 0 && found.length === 0) return null;
  const now = value(state, me);
  if (now >= 1000) return null;
  // (The Abilities are free: they go first when they alone do it.)
  if (list.length > 0) {
    const depth = Math.min(DEPTH, list.length);
    if (abilityReach(state, me, depth) > now) return list[0];
  }
  if (found.length === 0 || now >= mostToTake(state, me)) return null;
  // (A Trainer is spent for a Knock Out only, not for an attack at all.)
  const least = mustBench(state, me) ? 999 : Math.max(now, 9);
  let best = least;
  let first: Action | null = null;
  // (A Supporter last: Petrel was played for a Knock Out that the Poké Pad in hand found as well.)
  const supporter = (use: Action) =>
    Number(use.type === 'UseTrainer' && !!CARD_DB[use.cardId].subtypes?.includes('Supporter'));
  const uses = [...list.slice(0, 1), ...found].sort((a, b) => supporter(a) - supporter(b));
  for (const use of uses) {
    const asked = applyAction(state, use);
    if (asked === state || !isTutor(asked, me)) continue;
    for (const { indices } of picks(asked, me)) {
      const next = applyAction(asked, { type: 'ResolveSearch', player: me, picks: indices });
      if (next === asked || next.pendingSearch || next.pendingChoice) continue;
      const worthIt = reach(next, me, DEPTH - 1, '');
      if (worthIt > best) {
        best = worthIt;
        first = use;
      }
    }
  }
  return first;
}

/**
 * The most a Knock Out this turn could be worth to a plan with `findersForKnockOut` (whose attacks hit one Pokemon): the
 * Active, or any of theirs with a Boss's Orders in hand. Once the hand has that, nothing a finder brings is worth more.
 */
function mostToTake(state: GameState, me: PlayerId): number {
  const { active, bench } = state.players[other(me)];
  const gust =
    !state.turnFlags.supporterPlayed &&
    state.players[me].hand.some((id) => CARD_DB[id].name === "Boss's Orders");
  const values = [active, ...(gust ? bench : [])].map((p) => (p ? prizeValue(state, p) : 0));
  const most = Math.max(0, ...values);
  const wins = most >= state.players[me].prizes.length || bench.length === 0;
  return (wins ? 1000 : 0) + most * 10;
}

/** What a position is worth with its tutor Abilities used. */
export const tutoredWorth = (state: GameState, me: PlayerId): number =>
  abilityReach(state, me, inRollout() ? 0 : DEPTH);

/** `reach` with the Abilities alone. */
function abilityReach(state: GameState, me: PlayerId, depth: number, floor = ''): number {
  let best = value(state, me);
  const [use] = depth > 0 ? tutors(state, me) : [];
  if (!use) return best;
  const asked = applyAction(state, use);
  for (const { name, indices } of picks(asked, me)) {
    if (name < floor) continue;
    const next = applyAction(asked, { type: 'ResolveSearch', player: me, picks: indices });
    if (next === asked || next.pendingSearch || next.pendingChoice) continue;
    best = Math.max(best, abilityReach(next, me, depth - 1, name));
  }
  return best;
}

/**
 * The pick of an open tutor search that makes the best Knock Out (with the tutors still to use), when it is better than
 * taking nothing: its places in the deck, or null (the plan's preferences pick). `usual`: what those pick, taken all the
 * same by a plan with `findersForKnockOut` when it leads as far with one find more: Poké Pad's Gabite, whose Champion's
 * Call finds the Roserade, over the Roserade itself.
 */
export function tutorPick(
  state: GameState,
  me: PlayerId,
  usual: () => Action | null = () => null,
): number[] | null {
  if (!isTutor(state, me)) return null;
  const none = applyAction(state, { type: 'ResolveSearch', player: me, picks: [] });
  // (A search that must take a card, Recon Directive's 1 of the top 2: the picks are weighed against each other. It
  // took Buddy-Buddy Poffin over the Brave Bangle that Knocked Out a Cynthia's Garchomp ex, Cynthia's Garchomp game
  // 284 turn 11.)
  const must = none === state;
  // (`reach` stops by itself when no tutor is left.)
  const more = inRollout() ? 0 : DEPTH - 1;
  const chains = !!planFor(state, me)?.findersForKnockOut;
  if (!must && chains && lineValue(bestLine(none, me)) >= mostToTake(none, me)) return null;
  const depth = must || chains ? more : Math.min(more, tutors(none, me).length);
  let best = must ? -Infinity : reach(none, me, depth, '');
  let worst = Infinity;
  let pick: number[] | null = null;
  for (const { name, indices } of picks(state, me)) {
    const next = applyAction(state, { type: 'ResolveSearch', player: me, picks: indices });
    if (next === state || next.pendingSearch || next.pendingChoice) continue;
    const value = reach(next, me, depth, name);
    worst = Math.min(worst, value);
    if (value > best) {
      best = value;
      pick = indices;
    }
  }
  // (When one must be taken, only a pick worth more than another is chosen: of picks worth the same, the plan's
  // preferences choose.)
  if (must && best <= worst) return null;
  if (best < 1000 && byFinder(state, me) && mustBench(state, me)) return null;
  if (pick && chains && !inRollout()) {
    const plain = usual();
    const next = plain ? applyAction(state, plain) : state;
    if (next !== state && !next.pendingSearch && reach(next, me, DEPTH, '') >= best) return null;
  }
  return pick;
}
