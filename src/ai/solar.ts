import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  applyAction,
  canAttachTool,
  canEvolve,
  canPlayTrainer,
  freshTurnFlags,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { abilityUnavailableReason } from '../engine/abilities';
import { cloneState } from '../engine/clone';
import { remainingHp } from '../engine/damage';
import { hasTag, inPlay, isBasicEnergyOfType, isItemPokemon } from '../engine/helpers';
import { retreatBlock } from '../engine/lasting';
import { energyOn, isEnergyType, retreatCostOf } from '../engine/passives';
import { isImmobilized } from '../engine/status';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { threatCards } from './knowledge';
import { bestLine } from './koPlan';
import { planFor } from './plan';
import { attackOutcome } from './outcome';
import { usableAttacks } from './situation';
import { oneShotComing, threatTo } from './threat';
import { activeHits, WORTH } from './strike';

/**
 * Mega Venusaur ex's Solar Transfer, as the user described it (2026-12-08): the attacker of the turn gets just the
 * Energy it needs, the rest is banked on Venusaur, or spread onto the Benched Teal Mask Ogerpon ex (which attacks
 * can't damage there) when Venusaur could be Knocked Out next turn. The attacker is the first that Knocks Out their
 * Active: Venusaur, Regigigas against a Tera Pokemon, then Ogerpon and Tapu Bulu (Tapu Bulu first against a 1-Prize
 * Pokemon); with no Knock Out, Venusaur, else the Active with its cheapest attack.
 * Against a deck that can Knock Out Venusaur in one hit (the user, 2026-12-14: Fire main attackers, Team Rocket's
 * Honchkrow; Mega Froslass ex, Mega Rayquaza ex and Alakazam's Powerful Hand when they reach its HP), nothing is
 * banked on Venusaur: the attacker gets just what it needs, another attacker takes a Knock Out before Venusaur, the
 * Active attacks rather than a Benched Venusaur coming up with no Knock Out, and the rest stays spread evenly over the
 * other attackers.
 * Knock Outs count the Energy in play and the Grass still to come this turn (`comingGrass`), brought in before the
 * retreat or scoop (`feedStep`).
 * shortcut: Knock Outs are read against their Active only (no Boss's Orders); upgrade if gust lines with a moved
 * attacker turn out to matter.
 */

type Slot = 'active' | number;

const VENUSAUR = 'Mega Venusaur ex';
const OGERPON = 'Teal Mask Ogerpon ex';
const isGrass = (id: string) => isBasicEnergyOfType(id, 'Grass');
/** The Pokemon that hold the Energy spread when Venusaur isn't safe to bank on. */
const SPREAD_ON = [OGERPON, 'Tapu Bulu', 'Regigigas'];
/**
 * The cards a hand attacker's hand (Alakazam's) usually gains by its attack next turn: the draw, Psychic Draw and Run
 * Away Draw. Alakazam game 9, turn 6: a hand of 13 was 19 when Powerful Hand took the Active Venusaur and its 10 Grass.
 */
const HAND_GROWTH = 6;

const at = (state: GameState, me: PlayerId, slot: Slot) =>
  slot === 'active' ? state.players[me].active : state.players[me].bench[slot];
const slots = (state: GameState, me: PlayerId): Slot[] => [
  ...(state.players[me].active ? ['active' as const] : []),
  ...state.players[me].bench.map((_, index) => index),
];
const grassOn = (pokemon: PokemonInPlay | null | undefined) =>
  pokemon?.energyCards.filter(isGrass).length ?? 0;

/** The Venusaur whose Solar Transfer can be used now, with its slot and Ability index. */
function transferer(state: GameState, me: PlayerId) {
  for (const slot of slots(state, me)) {
    const pokemon = at(state, me, slot)!;
    const index = pokemon.card.abilities?.findIndex((a) => a.name === 'Solar Transfer') ?? -1;
    if (index >= 0 && abilityUnavailableReason(state, me, slot, index) === null) {
      return { slot, index };
    }
  }
  return null;
}

/**
 * Whether the Pokemon in `slot`, Active with exactly `n` of the Grass Energy in play (and then of `coming`, the Grass
 * still to come this turn), attacks for a Knock Out (or, with `any`, has an attack at all).
 */
function attacksWith(
  state: GameState,
  me: PlayerId,
  slot: Slot,
  n: number,
  any = false,
  coming: string[] = [],
): boolean {
  const copy = cloneState(state);
  const side = copy.players[me];
  const grass = [
    ...slots(copy, me).flatMap((s) => at(copy, me, s)!.energyCards.filter(isGrass)),
    ...coming,
  ];
  for (const s of slots(copy, me)) {
    const pokemon = at(copy, me, s)!;
    pokemon.energyCards = pokemon.energyCards.filter((id) => !isGrass(id));
  }
  const attacker = at(copy, me, slot)!;
  attacker.energyCards.push(...grass.slice(0, n));
  if (slot !== 'active') [side.active, side.bench[slot]] = [attacker, side.active!];
  return usableAttacks(copy, me).some((entry) => any || attackOutcome(copy, me, entry).prizes > 0);
}

/** Venusaur's threat is read with no Energy on it, so moving Energy off it can't change the answer. */
const threatened = (state: GameState, me: PlayerId, pokemon: PokemonInPlay) =>
  threatTo(state, me, { ...pokemon, energyCards: [] }) >= remainingHp(pokemon, state);

/** The Active can retreat this turn once it holds the Energy (Asleep, Paralyzed or a "can't retreat" effect stops it). */
function canRetreatNow(state: GameState, me: PlayerId): boolean {
  const active = state.players[me].active;
  return (
    !!active &&
    !state.turnFlags.retreated &&
    !isItemPokemon(active.card) &&
    !isImmobilized(active) &&
    retreatBlock(state, active) === null
  );
}

/**
 * Whether the opponent could Knock Out one of these Venusaur in one hit next turn: an attacker of `ONE_SHOTS` in
 * their list (or, closed, seen), else (the user, 2026-12-14) Mega Froslass ex or Mega Rayquaza ex once they reach
 * its HP left, and so a hand attacker (their plan's `handAttack`, Alakazam's Powerful Hand) in play or a Stage away,
 * on their hand and `HAND_GROWTH` more.
 * shortcut: Froslass counts the bot's hand as it is now, not as the turn ends; upgrade if Venusaur is still
 * Knocked Out by Resentful Refrain after a turn that played its hand down.
 */
function oneShotLooms(state: GameState, me: PlayerId, venusaurs: PokemonInPlay[]): boolean {
  if (oneShotComing(state, me)) return true;
  const names = threatCards(state, me).map((card) => card.name);
  const theirs = inPlay(state, other(me));
  // Resentful Refrain: 50 for each card in the bot's hand, from a Froslass in play or a Snorunt that evolves into one.
  const froslass =
    names.includes('Mega Froslass ex') &&
    theirs.some((p) => p.card.name === 'Mega Froslass ex' || p.card.name === 'Snorunt');
  // Storm Emerald: 50 for each [R] and [L] Energy on their Pokemon, and about 3 more can come in a turn.
  const charged = theirs
    .flatMap((p) => energyOn(state, p))
    .filter((energy) => isEnergyType(energy, 'Fire') || isEnergyType(energy, 'Lightning')).length;
  const hand = planFor(state, other(me))?.handAttack;
  const from = hand && CARD_LIST.find((card) => card.name === hand.pokemon)?.evolvesFrom;
  const handAttacker =
    !!hand && theirs.some((p) => p.card.name === hand.pokemon || p.card.name === from);
  const reach = Math.max(
    froslass ? 50 * state.players[me].hand.length : 0,
    names.includes('Mega Rayquaza ex') ? 50 * (charged + 3) : 0,
    handAttacker ? hand.perCard * (state.players[other(me)].hand.length + HAND_GROWTH) : 0,
  );
  return venusaurs.some((pokemon) => reach >= remainingHp(pokemon, state));
}

/** `held` moved as little as possible to add up to `total`, as evenly as it goes: the fewest get first, the most give first. */
function evenly(held: number[], total: number): number[] {
  const out = held.slice();
  let sum = out.reduce((a, b) => a + b, 0);
  for (; sum < total; sum += 1) out[out.indexOf(Math.min(...out))] += 1;
  for (; sum > total; sum -= 1) out[out.indexOf(Math.max(...out))] -= 1;
  return out;
}

const remembered = new WeakMap<GameState, ReturnType<typeof targets>>();

/** How many Grass Energy each of the bot's Pokemon should hold this turn, and who comes up to attack. */
export function solarTargets(state: GameState, me: PlayerId) {
  let found = remembered.get(state);
  if (!found) remembered.set(state, (found = targets(state, me)));
  return found;
}

function targets(state: GameState, me: PlayerId) {
  const side = state.players[me];
  const foe = state.players[other(me)].active;
  const pool = slots(state, me).reduce<number>((sum, s) => sum + grassOn(at(state, me, s)), 0);
  // The Knock Out may count the Grass still to come this turn: `feedStep` brings it in before the retreat or the scoop.
  const coming = comingGrass(state, me);
  const want = new Map<Slot, number>(slots(state, me).map((s) => [s, 0]));
  const canRetreat = canRetreatNow(state, me);
  // (Less Air Balloon's 2, put on before the retreat: `balloonFor`.)
  const retreatCost = side.active
    ? Math.max(0, retreatCostOf(state, me, side.active).cost - (balloonFor(state, me) ? 2 : 0))
    : 0;
  const venusaurs = slots(state, me).filter((s) => at(state, me, s)!.card.name === VENUSAUR);
  const scoop = scoopTarget(state, me, venusaurs);
  const exposed = oneShotLooms(
    state,
    me,
    venusaurs.filter((s) => s !== scoop).map((s) => at(state, me, s)!),
  );

  const nonVenusaur = [
    ...(foe && hasTag(foe.card, 'Tera') ? ['Regigigas'] : []),
    ...((foe?.card.prizeValue ?? 1) <= 1 ? ['Tapu Bulu', OGERPON] : [OGERPON, 'Tapu Bulu']),
  ];
  // A Venusaur that could be Knocked Out in one hit takes the Knock Out last: an Ogerpon that takes it risks 2 Prizes,
  // not 3 and the engine (Alakazam game 9, turn 6: Jungle Dump on Alakazam, then Powerful Hand on Venusaur).
  const order = exposed ? [...nonVenusaur, VENUSAUR] : [VENUSAUR, ...nonVenusaur];
  let attacker: { slot: Slot; n: number } | null = null;
  for (const name of order) {
    for (const slot of slots(state, me)) {
      if (attacker || at(state, me, slot)!.card.name !== name || slot === scoop) continue;
      // A Benched attacker comes up by retreating, or is promoted after Scoop Up Cyclone takes the Active.
      if (slot !== 'active' && !canRetreat && scoop !== 'active') continue;
      const budget =
        pool + coming.length - (slot === 'active' || scoop === 'active' ? 0 : retreatCost);
      for (let n = 1; n <= budget && !attacker; n += 1) {
        if (attacksWith(state, me, slot, n, false, coming)) attacker = { slot, n };
      }
    }
  }
  // No Knock Out: Venusaur attacks (Jungle Dump's 4), else the Active with its cheapest attack. A Benched Venusaur
  // doesn't come up for it when it could be Knocked Out in one hit.
  if (!attacker) {
    const main = venusaurs.find(
      (s) =>
        s !== scoop &&
        (s === 'active' ||
          (!exposed && canRetreat && scoop !== 'active' && pool - retreatCost >= 4)),
    );
    if (main !== undefined && attacksWith(state, me, main, pool, true)) {
      attacker = { slot: main, n: 4 };
    } else if (side.active && scoop !== 'active') {
      for (let n = 0; n <= pool && !attacker; n += 1) {
        if (attacksWith(state, me, 'active', n, true)) attacker = { slot: 'active', n };
      }
    }
  }

  let rest = pool;
  const give = (slot: Slot, n: number) => {
    const given = Math.min(n, rest);
    want.set(slot, want.get(slot)! + given);
    rest -= given;
  };
  const retreatTo =
    attacker && attacker.slot !== 'active' && scoop !== 'active' ? attacker.slot : null;
  if (retreatTo !== null) give('active', retreatCost);
  if (attacker) give(attacker.slot, attacker.n);
  // The attacker needs Grass that isn't in play yet.
  const short = !!attacker && want.get(attacker.slot)! < attacker.n;

  // Venusaur could be Knocked Out in one hit: the rest is spread evenly over the other attackers (else the other
  // Pokemon), moving as little as it can. A Venusaur keeps only what it attacks with.
  const others = exposed
    ? slots(state, me).filter(
        (s) =>
          s !== attacker?.slot &&
          s !== scoop &&
          !(s === 'active' && retreatTo !== null) &&
          at(state, me, s)!.card.name !== VENUSAUR,
      )
    : [];
  const spreadOn = others.filter((s) => SPREAD_ON.includes(at(state, me, s)!.card.name));
  const holders = spreadOn.length > 0 ? spreadOn : others;
  if (holders.length > 0) {
    const shares = evenly(
      holders.map((s) => grassOn(at(state, me, s))),
      rest,
    );
    holders.forEach((s, i) => give(s, shares[i]));
    return { want, retreatTo, scoop, attacking: attacker !== null, short, attacker: attacker?.slot ?? null };
  }

  // The bank: a Venusaur (the attacking one first), or the Benched Ogerpon when Venusaur could be Knocked Out.
  const bank = venusaurs
    .filter((s) => s !== scoop)
    .sort((a, b) => Number(b === attacker?.slot) - Number(a === attacker?.slot))[0];
  const ogerpons = side.bench
    .map((p, index) => ({ p, index }))
    .filter(({ p, index }) => p.card.name === OGERPON && index !== attacker?.slot)
    // Those already holding Grass first, so a spread doesn't shuffle Energy from one Ogerpon to another.
    .sort((a, b) => grassOn(b.p) - grassOn(a.p))
    .map(({ index }) => index);
  const spread =
    ogerpons.length > 0 && (bank === undefined || threatened(state, me, at(state, me, bank)!));
  if (spread) {
    for (let i = 0; rest > 0; i += 1) give(ogerpons[i % ogerpons.length], 1);
  } else if (bank !== undefined) give(bank, rest);
  else if (attacker) give(attacker.slot, rest);
  else if (scoop === 'active' && side.bench.length > 0) {
    // The Active goes back to the hand: the Energy stays in play on the Bench, where most of it already is.
    const holder = side.bench
      .map((p, index) => ({ held: grassOn(p), index }))
      .sort((a, b) => b.held - a.held)[0].index;
    give(holder, rest);
  } else give('active', rest);
  return { want, retreatTo, scoop, attacking: attacker !== null, short, attacker: attacker?.slot ?? null };
}

/** More Grass can still come into play this turn: the turn's attachment, or a Teal Dance, with Grass in hand. */
function grassComing(state: GameState, me: PlayerId): boolean {
  if (!state.players[me].hand.some(isGrass)) return false;
  return (
    !state.turnFlags.energyAttached ||
    slots(state, me).some((slot) => {
      const index = at(state, me, slot)!.card.abilities?.findIndex((a) => a.name === 'Teal Dance') ?? -1;
      return index >= 0 && abilityUnavailableReason(state, me, slot, index) === null;
    })
  );
}

/** Teal Mask Ogerpon ex's Teal Dance, usable now from this slot: its Ability index, else -1. */
function tealDance(state: GameState, me: PlayerId, slot: Slot): number {
  const index = at(state, me, slot)!.card.abilities?.findIndex((a) => a.name === 'Teal Dance') ?? -1;
  return index >= 0 && abilityUnavailableReason(state, me, slot, index) === null ? index : -1;
}

/** Night Stretcher in hand, playable, with a Grass Energy in the discard for it to take back. */
function stretcherForGrass(state: GameState, me: PlayerId): string | undefined {
  const side = state.players[me];
  if (!side.discard.some(isGrass)) return undefined;
  return side.hand.find(
    (id) => CARD_DB[id].name === 'Night Stretcher' && canPlayTrainer(state, me, id),
  );
}

/**
 * The Grass Energy that can still come into play this turn: the hand's, then one Night Stretcher takes back, as many
 * as there are ways in (the turn's attachment and each Teal Dance not used yet).
 */
function comingGrass(state: GameState, me: PlayerId): string[] {
  const side = state.players[me];
  const ways =
    (state.turnFlags.energyAttached ? 0 : 1) +
    slots(state, me).filter((slot) => tealDance(state, me, slot) >= 0).length;
  const back = stretcherForGrass(state, me) ? side.discard.filter(isGrass).slice(0, 1) : [];
  return [...side.hand.filter(isGrass), ...back].slice(0, ways);
}

/**
 * The move that brings in the Grass a Knock Out still needs, before the retreat or the scoop (after Scoop Up
 * Cyclone, nothing moves it): Teal Dance (the attacker's own first), the turn's attachment to the attacker, else
 * Night Stretcher for a Grass. Mega Lopunny game 2, turn 7: with 8 Grass in play, Night Stretcher's Grass and Teal Dance
 * made the 10 for a Myriad Leaf Shower Knock Out on Mega Lopunny ex; the bot scooped first and hit for 240 instead.
 */
function feedStep(state: GameState, me: PlayerId, attacker: Slot): Action | null {
  const side = state.players[me];
  const grass = side.hand.find(isGrass);
  if (grass) {
    const dancer = [attacker, ...slots(state, me)].find((slot) => tealDance(state, me, slot) >= 0);
    if (dancer !== undefined) {
      return {
        type: 'UseAbility',
        player: me,
        target: dancer,
        abilityIndex: tealDance(state, me, dancer),
      };
    }
    if (!state.turnFlags.energyAttached) {
      return { type: 'AttachEnergy', player: me, cardId: grass, target: attacker };
    }
    return null;
  }
  const stretcher = stretcherForGrass(state, me);
  return stretcher ? { type: 'UseTrainer', player: me, cardId: stretcher } : null;
}

/** An Air Balloon in hand that the Active can take, to put on before it retreats. */
function balloonFor(state: GameState, me: PlayerId): string | undefined {
  const { active, bench, hand } = state.players[me];
  const balloons = hand.filter((id) => CARD_DB[id].name === 'Air Balloon');
  // (The only one is for Venusaur's retreat of 4, not for an Ogerpon's 1 with Grass to spare: Venusaur later paid 4.
  // Alakazam Dudunsparce seed 170001, turn 6.)
  const forVenusaur = bench.some((p) => p.card.name === VENUSAUR && p.tools.length === 0);
  if (
    balloons.length === 1 &&
    forVenusaur &&
    active &&
    retreatCostOf(state, me, active).cost <= 1 &&
    slots(state, me).reduce<number>((sum, s) => sum + grassOn(at(state, me, s)), 0) > 5
  )
    return undefined;
  return balloons.find((id) => canAttachTool(state, me, id, 'active'));
}

/** The Venusaur to take back with Scoop Up Cyclone: one in hand to play, and a Venusaur about to be Knocked Out. */
function scoopTarget(state: GameState, me: PlayerId, venusaurs: Slot[]): Slot | null {
  const card = state.players[me].hand.find((id) => CARD_DB[id].name === 'Scoop Up Cyclone');
  if (!card || !canPlayTrainer(state, me, card) || slots(state, me).length < 2) return null;
  return endangered(state, me, venusaurs);
}

// (Not an undamaged one on the Bench: it came back into play the same turn, the ACE SPEC spent on nothing. Alakazam
// Dudunsparce seed 170007, turn 8.)
const endangered = (state: GameState, me: PlayerId, venusaurs: Slot[]) =>
  venusaurs.find((s) => {
    const pokemon = at(state, me, s)!;
    return (s === 'active' || pokemon.damageCounters > 0) && threatened(state, me, pokemon);
  }) ?? null;

/** The next Energy to move: from a Pokemon holding more than it should, to one holding less. */
function nextMove(state: GameState, me: PlayerId) {
  const { want } = solarTargets(state, me);
  const has = (s: Slot) => grassOn(at(state, me, s));
  const from = slots(state, me).find((s) => has(s) > want.get(s)!);
  const to = slots(state, me).find((s) => has(s) < want.get(s)!);
  return from !== undefined && to !== undefined ? { from, to } : null;
}

/** The bot's move for Solar Transfer this turn: an Energy to move, then the retreat or Scoop Up Cyclone it was for. */
export function solarStep(state: GameState, me: PlayerId): Action | null {
  const venusaur = transferer(state, me);
  if (!venusaur) return null;
  // With no attack yet, the Energy waits for the Grass still to come (else it is spread, then moved back).
  if (!solarTargets(state, me).attacking && grassComing(state, me)) return null;
  if (nextMove(state, me)) {
    return { type: 'UseAbility', player: me, target: venusaur.slot, abilityIndex: venusaur.index };
  }
  const { retreatTo, scoop, short, attacker } = solarTargets(state, me);
  const feed = short && attacker !== null ? feedStep(state, me, attacker) : null;
  if (feed) return feed;
  if (scoop !== null) {
    const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === 'Scoop Up Cyclone')!;
    return { type: 'UseTrainer', player: me, cardId };
  }
  if (retreatTo !== null && retreatUnavailableReason(state, me, retreatTo) === null) {
    const balloon = balloonFor(state, me);
    if (balloon) return { type: 'AttachTool', player: me, cardId: balloon, target: 'active' };
    return { type: 'Retreat', player: me, benchIndex: retreatTo };
  }
  return null;
}

/**
 * With a Mega Venusaur ex just evolved in the Active Spot, Solar Transfer (and the Grass still to come) pays it this turn's
 * Knock Out, and nothing Knocks it Out in one hit next turn. An Active Ivysaur that Knocked Out as well was never evolved,
 * because the Venusaur itself held too little Grass (Mega Lucario seed 170006, turn 5).
 */
export function solarKnocksOut(state: GameState, me: PlayerId): boolean {
  const { active } = state.players[me];
  if (active?.card.name !== VENUSAUR || !transferer(state, me)) return false;
  if (threatened(state, me, active) || oneShotLooms(state, me, [active])) return false;
  const coming = comingGrass(state, me);
  const pool = slots(state, me).reduce<number>((sum, s) => sum + grassOn(at(state, me, s)), 0);
  return attacksWith(state, me, 'active', pool + coming.length, false, coming);
}

/** Answers Solar Transfer's two questions (which Energy, then where) and Scoop Up Cyclone's (which Venusaur). */
export function solarChoice(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (choice?.player !== me) return null;
  const before = { ...state, pendingChoice: null };
  const pick = (index: number): Action | null =>
    index < 0 ? null : { type: 'ResolveChoice', player: me, picks: [index] };
  if (choice.source === 'Scoop Up Cyclone') {
    const venusaurs = slots(before, me).filter((s) => at(before, me, s)!.card.name === VENUSAUR);
    const slot = endangered(before, me, venusaurs);
    return pick(choice.options.findIndex((o) => o.kind === 'pokemon' && o.slot === slot));
  }
  if (choice.source !== 'Solar Transfer') return null;
  const move = nextMove(before, me);
  if (!move) return null;
  if (choice.handler === 'abilityMoveEnergy') {
    return pick(choice.options.findIndex((o) => o.kind === 'energy' && o.slot === move.from));
  }
  return pick(choice.options.findIndex((o) => o.kind === 'pokemon' && o.slot === move.to));
}

/** The deck plays for Mega Venusaur ex. */
const forVenusaur = (state: GameState, me: PlayerId) =>
  planFor(state, me)?.searcher?.until === 'Mega Venusaur ex';

/** This evolution can be made this turn with the cards in hand (as it is, or its Stage 1 first under Forest of Vitality). */
function finishesLine(state: GameState, me: PlayerId, name: string): boolean {
  const { hand } = state.players[me];
  const top = hand.find((id) => CARD_DB[id].name === name);
  if (!top) return false;
  const all = slots(state, me);
  if (all.some((slot) => canEvolve(state, me, top, slot))) return true;
  const middle = hand.find((id) => CARD_DB[id].name === CARD_DB[top].evolvesFrom);
  const forest = hand.find((id) => CARD_DB[id].name === 'Forest of Vitality');
  if (!middle) return false;
  const view =
    forest && canPlayTrainer(state, me, forest)
      ? applyAction(state, { type: 'UseTrainer', player: me, cardId: forest })
      : state;
  return all.some((slot) => {
    if (!canEvolve(view, me, middle, slot)) return false;
    const grown = applyAction(view, { type: 'Evolve', player: me, cardId: middle, target: slot });
    return canEvolve(grown, me, top, slot);
  });
}

/**
 * The bot's move would put a Grass on a Benched Pokemon (the turn's attachment, Teal Dance), or end the turn, while the
 * Active Teal Mask Ogerpon ex has nothing that hits for `WORTH`: when the Grass in hand gives it Myriad Leaf Shower
 * this turn (its own Teal Dance, the attachment), it goes there first. (Mega Lucario game 36, turn 7: a third Ogerpon
 * danced with the Grass the Active was one short of, the attachment wasn't made, and the turn ended with no attack.)
 * With Solar Transfer in play the Energy moves anyway (`solarStep`). Mega Venusaur's deck only: not measured for the
 * other decks with Ogerpon.
 */
export function feedActive(state: GameState, me: PlayerId, action: Action): Action | null {
  const away =
    action.type === 'EndTurn' ||
    (action.type === 'AttachEnergy' && isGrass(action.cardId) && action.target !== 'active') ||
    (action.type === 'UseAbility' &&
      action.target !== 'active' &&
      tealDance(state, me, action.target) === action.abilityIndex);
  const side = state.players[me];
  if (
    !away ||
    state.phase !== 'main' ||
    !forVenusaur(state, me) ||
    side.active?.card.name !== OGERPON
  )
    return null;
  if (state.turnNumber === 1 || transferer(state, me) || hitsFor(state, me)) return null;
  const grass = side.hand.filter(isGrass);
  const steps: Action[] = [];
  const index = tealDance(state, me, 'active');
  if (index >= 0)
    steps.push({ type: 'UseAbility', player: me, target: 'active', abilityIndex: index });
  if (!state.turnFlags.energyAttached && grass.length > 0)
    steps.push({ type: 'AttachEnergy', player: me, cardId: grass[0], target: 'active' });
  const short = 3 - grassOn(side.active);
  if (short <= 0 || steps.length < short || grass.length < short) return null;
  const fed = cloneState(state);
  fed.players[me].active!.energyCards.push(...grass.slice(0, short));
  // A Knock Out some other way comes first: the Grass on the Bench may be for it.
  if (!hitsFor(fed, me) || bestLine(state, me)) return null;
  return steps[0];
}

/**
 * Dawn's Bulbasaur, Ivysaur and Mega Venusaur ex all come down this turn under Forest of Vitality: she goes before anything that
 * discards or shuffles the hand, or looks for one of them. (Ultra Ball paid with the Forest for a Bulbasaur, then Dawn brought
 * the other two, and Venusaur waited a turn that never came: Alakazam Dudunsparce seed 170004, turn 5.) The Dawn card, or null.
 */
export function dawnUnderForest(state: GameState, me: PlayerId): string | null {
  const side = state.players[me];
  if (!forVenusaur(state, me) || state.turnNumber <= 2 || side.bench.length >= side.benchLimit) return null;
  const dawn = side.hand.find((id) => CARD_DB[id].name === 'Dawn');
  if (!dawn || !canPlayTrainer(state, me, dawn)) return null;
  const line = ['Bulbasaur', 'Ivysaur', VENUSAUR];
  if (slots(state, me).some((s) => line.includes(at(state, me, s)!.card.name))) return null;
  const forest =
    (state.stadium && CARD_DB[state.stadium].name === 'Forest of Vitality') ||
    side.hand.some((id) => CARD_DB[id].name === 'Forest of Vitality' && canPlayTrainer(state, me, id));
  const held = (name: string) => side.hand.some((id) => CARD_DB[id].name === name);
  const inDeck = (name: string) => side.deck.some((id) => CARD_DB[id].name === name);
  if (!forest || !line.every((name) => held(name) || inDeck(name))) return null;
  return line.every(held) ? null : dawn;
}

/**
 * The turn's Grass isn't for an Active Bulbasaur that is Knocked Out next turn: Bind Down's 10 is no attack, and the Grass is
 * lost with it (Alakazam Dudunsparce seed 170006, turn 9: the next turn's Knock Out was one Grass short). The Benched Ogerpon with
 * the most Grass that still can't attack takes it, else null. Narrower than "no Energy on an Active that falls", which
 * was measured and dropped for other decks: those Actives hit for real.
 */
export function grassOffBulbasaur(state: GameState, me: PlayerId, action: Action): Action | null {
  if (action.type !== 'AttachEnergy' || action.target !== 'active' || !isGrass(action.cardId)) return null;
  const { active, bench } = state.players[me];
  if (!forVenusaur(state, me) || active?.card.name !== 'Bulbasaur') return null;
  if (threatTo(state, me, active) < remainingHp(active, state)) return null;
  const fed = cloneState(state);
  fed.players[me].active!.energyCards.push(action.cardId);
  if (usableAttacks(fed, me).some((entry) => attackOutcome(fed, me, entry).prizes > 0)) return null;
  const target = bench
    .map((p, index) => ({ p, index, held: grassOn(p) }))
    .filter(({ p, held }) => p.card.name === OGERPON && held < 3)
    .sort((a, b) => b.held - a.held)[0]?.index;
  return target === undefined ? null : { ...action, target };
}

/** The Active hits for `WORTH`, or takes a Prize, with the Energy on it. */
const hitsFor = (state: GameState, me: PlayerId) =>
  usableAttacks(state, me).some((entry) => {
    const { prizes, damage } = attackOutcome(state, me, entry);
    return prizes > 0 || damage >= WORTH;
  });

/**
 * Before the plan's `searcher.until` (Mega Venusaur ex, Meganium) is in play, with no Knock Out to take this turn, a
 * Benched Celebi comes up to use Traverse Time (the user, 2026-12-08, for Mega Venusaur): the turn's Grass Energy goes
 * on it first if it has none, then the Active retreats.
 */
export function celebiStep(state: GameState, me: PlayerId): Action | null {
  const side = state.players[me];
  const searcher = planFor(state, me)?.searcher;
  if (!searcher || state.turnNumber === 1) return null;
  if (!side.active || side.active.card.name === searcher.card) return null;
  if (slots(state, me).some((s) => at(state, me, s)!.card.name === searcher.until)) return null;
  const index = side.bench.findIndex((p) => p.card.name === searcher.card);
  if (index < 0 || retreatUnavailableReason(state, me, index) !== null) return null;
  const grass = grassOn(side.bench[index]) > 0 ? null : side.hand.find(isGrass);
  if (grass === undefined || (grass && state.turnFlags.energyAttached)) return null;
  if (bestLine(state, me)) return null;
  // Venusaur can come down this turn, or the Active already hits for `WORTH`: Celebi stays put. Measured for Mega
  // Venusaur only; the Hydrapple and Meganium decks search as before.
  if (forVenusaur(state, me) && (finishesLine(state, me, searcher.until) || activeHits(state, me)))
    return null;
  return grass
    ? { type: 'AttachEnergy', player: me, cardId: grass, target: index }
    : { type: 'Retreat', player: me, benchIndex: index };
}

/**
 * After Scoop Up Cyclone takes the Active Venusaur during the bot's turn, the Benched Pokemon that Knocks Out their
 * Active now with the Energy it holds (the attacker Solar Transfer charged before the scoop).
 */
export function solarPromotion(state: GameState, me: PlayerId): number | null {
  if (state.turn !== me) return null;
  const index = state.players[me].bench.findIndex((_, i) => {
    const copy = cloneState(state);
    const mine = copy.players[me];
    mine.active = mine.bench[i];
    mine.bench.splice(i, 1);
    copy.phase = 'main';
    copy.pendingPromotions = [];
    return usableAttacks(copy, me).some((entry) => attackOutcome(copy, me, entry).prizes > 0);
  });
  return index < 0 ? null : index;
}

/**
 * The user: the Benched Teal Mask Ogerpon ex to promote instead of Celebi, one that Knocks Out their Active next
 * turn with the Grass in hand (Teal Dance's and the turn's attachment, so up to 2).
 * shortcut: counts only the hand as it is now, not next turn's draw; upgrade if Ogerpon Knock Outs are missed.
 */
export function ogerponPromotion(state: GameState, me: PlayerId): number | null {
  const side = state.players[me];
  const more = side.hand.filter(isGrass).slice(0, 2);
  const index = side.bench.findIndex((pokemon, i) => {
    if (pokemon.card.name !== OGERPON) return false;
    const copy = cloneState(state);
    const mine = copy.players[me];
    const ogerpon = mine.bench[i];
    ogerpon.energyCards.push(...more);
    mine.active = ogerpon;
    mine.bench.splice(i, 1);
    copy.turn = me;
    copy.phase = 'main';
    copy.pendingPromotions = [];
    // (Their attack has just been made: read with its flags, no attack was ever usable, and Ogerpon never went up.)
    copy.turnFlags = freshTurnFlags();
    return usableAttacks(copy, me).some((entry) => attackOutcome(copy, me, entry).prizes > 0);
  });
  return index < 0 ? null : index;
}
