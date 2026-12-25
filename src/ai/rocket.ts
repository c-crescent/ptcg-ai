import { CARD_DB, CARD_LIST } from '../cards/data';
import { applyAction, canPayCost, canPlayTrainer, other, type Action } from '../engine/actions';
import { stadiumEffectUnavailableReason } from '../engine/abilities';
import { attackCostOf, energyFrom, energyOn, retreatCostOf } from '../engine/passives';
import { remainingHp } from '../engine/damage';
import { estimateAttackDamage } from '../engine/effects';
import { holds } from './conditions';
import { searchChoices } from '../engine/search';
import { veilWanted } from './strategy/rocketHonchkrow';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { bestPayable } from './moves';
import { usableAttacks } from './situation';
import { bestLine } from './koPlan';
import { lastingFirst, planFor } from './plan';

/** Team Rocket's cards that need their own handling: Giovanni, Miracle Headset, Supporters held as ammunition. */

export const GIOVANNI = "Team Rocket's Giovanni";

const after = (state: GameState, action: Action): GameState | null => {
  const next = applyAction(state, action);
  return next === state ? null : next;
};

export const TRANSCEIVER = "Team Rocket's Transceiver";

const isAmmo = (id: string) =>
  CARD_DB[id].name.includes('Team Rocket') && !!CARD_DB[id].subtypes?.includes('Supporter');

interface Reached {
  state: GameState;
  steps: Action[];
}

/** Transceiver played for the first Supporter of the deck that `wanted` accepts, or null. */
export function transceive(
  state: GameState,
  me: PlayerId,
  wanted: (name: string) => boolean = (name) => name !== GIOVANNI,
): Reached | null {
  const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === TRANSCEIVER);
  if (!cardId) return null;
  const index = state.players[me].deck.findIndex((id) => isAmmo(id) && wanted(CARD_DB[id].name));
  if (index < 0) return null;
  const play: Action = { type: 'UseTrainer', player: me, cardId };
  const asked = after(state, play);
  const pick: Action = { type: 'ResolveSearch', player: me, picks: [index] };
  const next = asked && after(asked, pick);
  return next ? { state: next, steps: [play, pick] } : null;
}

/** Every Transceiver in hand, then Miracle Headset, played for more cards for Rocket Feathers. */
function reload(from: Reached, me: PlayerId): Reached {
  let { state, steps } = from;
  for (let found = transceive(state, me); found; found = transceive(state, me)) {
    state = found.state;
    steps = [...steps, ...found.steps];
  }
  const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === 'Miracle Headset');
  const play: Action | null = cardId ? { type: 'UseTrainer', player: me, cardId } : null;
  const asked = play && after(state, play);
  if (play && asked?.pendingChoice) {
    const pick: Action = {
      type: 'ResolveChoice',
      player: me,
      picks: headsetPicks(asked.pendingChoice),
    };
    const next = after(asked, pick);
    if (next) return { state: next, steps: [...steps, play, pick] };
  }
  return { state, steps };
}

const giovanniInHand = (state: GameState, me: PlayerId) =>
  state.players[me].hand.find(
    (id) => CARD_DB[id].name === GIOVANNI && canPlayTrainer(state, me, id),
  );

/** The ways to play Miracle Headset for the Giovanni in the discard pile: with a second Supporter, and alone. */
function headsetGiovanni(state: GameState, me: PlayerId): Reached[] {
  const { hand, discard } = state.players[me];
  const cardId = hand.find((id) => CARD_DB[id].name === 'Miracle Headset');
  if (!cardId || !discard.some((id) => CARD_DB[id].name === GIOVANNI)) return [];
  const play: Action = { type: 'UseTrainer', player: me, cardId };
  const asked = after(state, play);
  if (!asked) return [];
  const choice = asked.pendingChoice;
  if (!choice) return [{ state: asked, steps: [play] }];
  return headsetSets(asked, me, choice).flatMap((picks) => {
    const pick: Action = { type: 'ResolveChoice', player: me, picks };
    const next = after(asked, pick);
    return next ? [{ state: next, steps: [play, pick] }] : [];
  });
}

/**
 * What Miracle Headset may take: the usual 2, or with a Porygon2 in play Giovanni alone. Every Supporter left in the
 * discard pile is 20 more for R Command (Dragapult seed 180006, turn 13: 300 of the 320 that won).
 */
function headsetSets(state: GameState, me: PlayerId, choice: PendingChoice): number[][] {
  const usual = headsetPicks(choice);
  const { active, bench } = state.players[me];
  if (![active, ...bench].some((p) => p?.card.name === PORYGON2)) return [usual];
  const alone = choice.options.findIndex(
    (o) => o.kind === 'discard' && CARD_DB[o.cardId]?.name === GIOVANNI,
  );
  return alone < 0 || choice.min > 1 ? [usual] : [usual, [alone]];
}

/** Miracle Headset's picks: those with the best Knock Out, the usual 2 when it makes no difference. */
export function headsetChoice(state: GameState, me: PlayerId, choice: PendingChoice): number[] {
  const sets = headsetSets(state, me, choice);
  if (sets.length === 1) return sets[0];
  const asked = { ...state, pendingChoice: choice };
  const values = sets.map((picks) => {
    const next = after(asked, { type: 'ResolveChoice', player: me, picks });
    return next ? worth(next, me) : 0;
  });
  return sets[values.indexOf(Math.max(...values))];
}

/**
 * Every way Giovanni can be played now, from the hand or fetched by Transceiver or Miracle Headset, with and without reloading the
 * hand first: the position after both switches (and after the turn's Energy onto the new Active, if that is still
 * to come), the moves to it, and which of their Benched Pokemon was gusted.
 */
export function giovanniPlays(state: GameState, me: PlayerId): (Reached & { gusted: number })[] {
  const { players, turnFlags } = state;
  // (Cheap checks first: this is asked of every position the Knock Out search tries.)
  if (turnFlags.supporterPlayed || players[me].bench.length === 0) return [];
  if (players[other(me)].bench.length === 0) return [];
  const fetched = transceive(state, me, (name) => name === GIOVANNI);
  const bases: Reached[] = giovanniInHand(state, me)
    ? [{ state, steps: [] }]
    : fetched
      ? [fetched]
      : headsetGiovanni(state, me);
  return bases
    .filter((base) => giovanniInHand(base.state, me))
    .flatMap((base) => {
      const full = reload(base, me);
      return [base, ...(full.steps.length > base.steps.length ? [full] : [])];
    })
    .flatMap((from) => switched(from, me));
}

function switched(from: Reached, me: PlayerId): (Reached & { gusted: number })[] {
  const cardId = giovanniInHand(from.state, me)!;
  const walk = (
    at: GameState,
    steps: Action[],
    gusted: number,
  ): (Reached & { gusted: number })[] => {
    const choice = at.pendingChoice;
    if (choice) {
      return choice.options.flatMap((option, index) => {
        const pick: Action = { type: 'ResolveChoice', player: me, picks: [index] };
        const next = after(at, pick);
        const slot = option.kind === 'pokemon' && typeof option.slot === 'number' ? option.slot : 0;
        // (The gust is the last question asked.)
        return next ? walk(next, [...steps, pick], slot) : [];
      });
    }
    const charged = lastingFirst(at.players[me].hand)
      .filter((id) => CARD_DB[id].supertype === 'Energy')
      .flatMap((id) => {
        const attach: Action = { type: 'AttachEnergy', player: me, cardId: id, target: 'active' };
        const next = after(at, attach);
        return next ? [{ state: next, steps: [...steps, attach], gusted }] : [];
      });
    // Brave Bangle on the new Active, for the 30 more a Knock Out on an ex may need.
    return [{ state: at, steps, gusted }, ...charged].flatMap((reached) => {
      const tool = reached.state.players[me].hand.find((id) => CARD_DB[id].name === 'Brave Bangle');
      if (!tool) return [reached];
      const wear: Action = { type: 'AttachTool', player: me, cardId: tool, target: 'active' };
      const next = after(reached.state, wear);
      return next ? [reached, { state: next, steps: [...reached.steps, wear], gusted }] : [reached];
    });
  };
  const play: Action = { type: 'UseTrainer', player: me, cardId };
  const asked = after(from.state, play);
  return asked ? walk(asked, [...from.steps, play], 0) : [];
}

const worth = (state: GameState, me: PlayerId): number => {
  const line = bestLine(state, me);
  return line ? line.prizes + (line.wins ? 10 : 0) : 0;
};

/**
 * What Transceiver takes when one Supporter makes a better Knock Out (Giovanni for a gust, or one more for Rocket
 * Feathers): its place in the deck, or null to leave the plan's search order to it.
 */
export function transceiverPick(state: GameState, me: PlayerId): number | null {
  const deck = state.players[me].deck;
  let best: number | null = null;
  // (Taking nothing is the mark to beat.)
  const none = after(state, { type: 'ResolveSearch', player: me, picks: [] });
  let most = none ? worth(none, me) : 0;
  const tried = new Set<string>();
  deck.forEach((id, index) => {
    if (!isAmmo(id) || tried.has(CARD_DB[id].name)) return;
    tried.add(CARD_DB[id].name);
    const next = after(state, { type: 'ResolveSearch', player: me, picks: [index] });
    const value = next ? worth(next, me) : 0;
    if (value > most) [best, most] = [index, value];
  });
  return best;
}

/**
 * Roto-Stick before the turn's Knock Out is chosen, when the Supporters it could find would make a better one. It
 * asks by what is left in the deck, never by the order of its cards.
 */
export function rotoStickFirst(state: GameState, me: PlayerId): Action | null {
  if (state.phase !== 'main' || state.turn !== me) return null;
  const side = state.players[me];
  const cardId = side.hand.find(
    (id) => CARD_DB[id].name === 'Roto-Stick' && canPlayTrainer(state, me, id),
  );
  if (!cardId || drainsDeck(state, me, { type: 'UseTrainer', player: me, cardId })) return null;
  // The most it could bring: 4, a Giovanni among them if the deck holds one.
  const hoped = side.deck
    .filter(isAmmo)
    .sort((a, b) => Number(CARD_DB[b].name === GIOVANNI) - Number(CARD_DB[a].name === GIOVANNI))
    .slice(0, 4);
  const hand = [...side.hand, ...hoped];
  const lucky = { ...state, players: { ...state.players, [me]: { ...side, hand } } };
  return worth(lucky, me) > worth(state, me) ? { type: 'UseTrainer', player: me, cardId } : null;
}

const HONCHKROW = "Team Rocket's Honchkrow";
const PORYGON = "Team Rocket's Porygon";
const PORYGON2 = "Team Rocket's Porygon2";
const PETREL = "Team Rocket's Petrel";
const FACTORY = "Team Rocket's Factory";

/** Night Stretcher played for the Porygon2 in the discard pile, or null. */
function stretch(state: GameState, me: PlayerId): Reached | null {
  const { hand, discard } = state.players[me];
  const cardId = hand.find((id) => CARD_DB[id].name === 'Night Stretcher');
  if (!cardId || !discard.some((id) => CARD_DB[id].name === PORYGON2)) return null;
  const play: Action = { type: 'UseTrainer', player: me, cardId };
  const asked = after(state, play);
  if (!asked) return null;
  if (!asked.pendingChoice) return { state: asked, steps: [play] };
  const index = asked.pendingChoice.options.findIndex(
    (o) => o.kind === 'discard' && CARD_DB[o.cardId].name === PORYGON2,
  );
  const pick: Action = { type: 'ResolveChoice', player: me, picks: [index] };
  const next = index < 0 ? null : after(asked, pick);
  return next && { state: next, steps: [play, pick] };
}

/** Night Stretcher's pick on the way to a Porygon2 Knock Out: it, when that takes more than any other card. */
export function porygonRecover(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (choice?.source !== 'Night Stretcher') return null;
  const isPorygon2 = (o: PendingChoice['options'][number]) =>
    o.kind === 'discard' && CARD_DB[o.cardId].name === PORYGON2;
  const index = choice.options.findIndex(isPorygon2);
  if (index < 0) return null;
  const take = (k: number): Action => ({ type: 'ResolveChoice', player: me, picks: [k] });
  const taken = after(state, take(index));
  const route = taken && porygonRoute(taken, me);
  if (!route) return null;
  const others = choice.options.map((option, k) => {
    const next = isPorygon2(option) ? null : after(state, take(k));
    return next ? worth(next, me) : 0;
  });
  return worth(route.state, me) > Math.max(0, ...others) ? take(index) : null;
}

/**
 * The way to a Porygon2 that can attack: it is searched for (Poke Pad, or Petrel for the Pad) or recovered (Night
 * Stretcher) and evolved into, the
 * Active one, else a Benched one for Giovanni to bring up. The moves, and the position after them; the Knock Out
 * search takes it from there (Giovanni, Ignition, Brave Bangle).
 */
function porygonRoute(state: GameState, me: PlayerId): Reached | null {
  const { active, bench } = state.players[me];
  if (active?.card.name === PORYGON2) return { state, steps: [] };
  const target =
    active?.card.name === PORYGON ? 'active' : bench.findIndex((p) => p.card.name === PORYGON);
  if (target === -1) return null;
  const held = (at: GameState, name: string) =>
    at.players[me].hand.find((id) => CARD_DB[id].name === name);
  const search = (from: Reached, trainer: string, wanted: string): Reached | null => {
    const cardId = held(from.state, trainer);
    if (!cardId) return null;
    const play: Action = { type: 'UseTrainer', player: me, cardId };
    const asked = after(from.state, play);
    const index = asked?.players[me].deck.findIndex((id) => CARD_DB[id].name === wanted) ?? -1;
    if (!asked || index < 0) return null;
    const pick: Action = { type: 'ResolveSearch', player: me, picks: [index] };
    const next = after(asked, pick);
    return next && { state: next, steps: [...from.steps, play, pick] };
  };
  const start: Reached = { state, steps: [] };
  let at: Reached | null = start;
  if (!held(state, PORYGON2)) {
    if (!held(state, 'Poké Pad')) at = search(start, PETREL, 'Poké Pad');
    at = (at && search(at, 'Poké Pad', PORYGON2)) ?? stretch(state, me);
  }
  const cardId = at && held(at.state, PORYGON2);
  if (!at || !cardId) return null;
  const evolve: Action = { type: 'Evolve', player: me, cardId, target };
  const next = after(at.state, evolve);
  return next && { state: next, steps: [...at.steps, evolve] };
}

/**
 * Short of winning with Porygon2 only for want of a Brave Bangle that is still in the deck: the move toward
 * Team Rocket's Factory's draw, when the route leaves it open.
 */
function factoryGamble(route: Reached, me: PlayerId): Action | null {
  const { deck, hand } = route.state.players[me];
  const bangle = deck.find((id) => CARD_DB[id].name === 'Brave Bangle');
  if (!bangle) return null;
  const side = { ...route.state.players[me], hand: [...hand, bangle] };
  const lucky = { ...route.state, players: { ...route.state.players, [me]: side } };
  if (worth(lucky, me) < 10) return null;
  const use: Action = { type: 'UseStadium', player: me };
  if (after(route.state, use)) return use;
  const cardId = hand.find((id) => CARD_DB[id].name === FACTORY);
  const play: Action | null = cardId ? { type: 'UseTrainer', player: me, cardId } : null;
  const played = play && after(route.state, play);
  return played && after(played, use) ? play : null;
}

/**
 * The next move toward a Porygon2 Knock Out the Knock Out search can't see: one that takes more than it finds,
 * or the win a Factory draw may complete.
 */
export function porygonFinish(state: GameState, me: PlayerId): Action | null {
  if (state.phase !== 'main' || state.turn !== me || state.turnNumber === 1) return null;
  const route = porygonRoute(state, me);
  if (!route) return null;
  const now = worth(state, me);
  if (route.steps.length > 0 && worth(route.state, me) > now) return route.steps[0];
  if (now >= 10) return null;
  const draw = factoryGamble(route, me);
  return draw && (route.steps[0] ?? draw);
}

/** Petrel's or the Poke Pad's pick while on that route: its place in the deck, or null. */
export function porygonPick(state: GameState, me: PlayerId, source: string): number | null {
  const wanted = source === PETREL ? 'Poké Pad' : source === 'Poké Pad' ? PORYGON2 : null;
  const index = state.players[me].deck.findIndex((id) => CARD_DB[id].name === wanted);
  const next =
    index < 0 ? null : after(state, { type: 'ResolveSearch', player: me, picks: [index] });
  const route = next && porygonRoute(next, me);
  if (!next || !route) return null;
  const better = worth(route.state, me) > worth(next, me) || worth(route.state, me) >= 10;
  return better || factoryGamble(route, me) ? index : null;
}

/** A Trainer from the hand played to take the first `wanted` card of the deck, on top of the moves so far, or null. */
function fetched(from: Reached, me: PlayerId, trainer: string, wanted: string): Reached | null {
  const { hand } = from.state.players[me];
  const cardId = hand.find(
    (id) => CARD_DB[id].name === trainer && canPlayTrainer(from.state, me, id),
  );
  if (!cardId) return null;
  const play: Action = { type: 'UseTrainer', player: me, cardId };
  const asked = after(from.state, play);
  const index = asked?.players[me].deck.findIndex((id) => CARD_DB[id].name === wanted) ?? -1;
  if (!asked || index < 0) return null;
  const pick: Action = { type: 'ResolveSearch', player: me, picks: [index] };
  const next = after(asked, pick);
  return next && { state: next, steps: [...from.steps, play, pick] };
}

/** The damage the Active does now to their Active. */
const hitNow = (state: GameState, me: PlayerId): number =>
  Math.max(
    0,
    ...usableAttacks(state, me).map((entry) => estimateAttackDamage(state, me, entry, 'active')),
  );

/**
 * With an Active Murkrow, Energy for it and no Honchkrow in hand: Petrel (from the hand, or by Transceiver) for the
 * Poke Pad that finds one, evolved and charged. The moves, and the position after them.
 */
function krowRoute(state: GameState, me: PlayerId): Reached | null {
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow") return null;
  const { active, hand, deck } = state.players[me];
  const held = (name: string) => hand.some((id) => CARD_DB[id].name === name);
  if (active?.card.name !== MURKROW || held(HONCHKROW) || deck.length < RESERVE + 3) return null;
  // (An empty Bench takes the Pad's find for a Basic, see `refillPick`.)
  if (state.players[me].bench.length === 0 && !hand.some(isBasic)) return null;
  const energy = lastingFirst(hand).find((id) => CARD_DB[id].supertype === 'Energy');
  if (active.energyCards.length === 0 && (!energy || state.turnFlags.energyAttached)) return null;
  const start: Reached = { state, steps: [] };
  let at: Reached | null = start;
  if (!held('Poké Pad')) {
    at = held(PETREL) ? start : fetched(start, me, TRANSCEIVER, PETREL);
    at = at && fetched(at, me, PETREL, 'Poké Pad');
  }
  at = at && fetched(at, me, 'Poké Pad', HONCHKROW);
  const cardId = at?.state.players[me].hand.find((id) => CARD_DB[id].name === HONCHKROW);
  if (!at || !cardId) return null;
  const evolve: Action = { type: 'Evolve', player: me, cardId, target: 'active' };
  const evolved = after(at.state, evolve);
  if (!evolved) return null;
  const steps = [...at.steps, evolve];
  if (active.energyCards.length > 0) return { state: evolved, steps };
  const attach: Action = { type: 'AttachEnergy', player: me, cardId: energy!, target: 'active' };
  const charged = after(evolved, attach);
  return charged && { state: charged, steps: [...steps, attach] };
}

/** That route takes more than the Knock Out search finds, or hits for two Supporters or more on a turn with no attack. */
function krowPays(route: Reached, state: GameState, me: PlayerId): boolean {
  const now = worth(state, me);
  return (
    worth(route.state, me) > now ||
    (now === 0 && hitNow(state, me) === 0 && hitNow(route.state, me) >= 120)
  );
}

/** The next move toward a Honchkrow that attacks this turn (see `krowRoute`). */
export function krowFinish(state: GameState, me: PlayerId): Action | null {
  if (state.phase !== 'main' || state.turn !== me || state.turnNumber === 1) return null;
  const route = krowRoute(state, me);
  return route && krowPays(route, state, me) ? route.steps[0] : null;
}

/** Transceiver's, Petrel's or the Poke Pad's pick on that route: its place in the deck, or null. */
export function krowPick(state: GameState, me: PlayerId, source: string): number | null {
  const next = { [TRANSCEIVER]: PETREL, [PETREL]: 'Poké Pad', 'Poké Pad': HONCHKROW }[source];
  if (!next) return null;
  const index = state.players[me].deck.findIndex((id) => CARD_DB[id].name === next);
  if (index < 0) return null;
  const taken = after(state, { type: 'ResolveSearch', player: me, picks: [index] });
  if (!taken || source === 'Poké Pad') return null; // (The Pad takes the Honchkrow the turn waits on anyway.)
  const route = krowRoute(taken, me);
  if (!route || !krowPays(route, taken, me)) return null;
  // (Transceiver: only when no Supporter it could take makes a Knock Out of its own.)
  if (source === TRANSCEIVER && transceiverPick(state, me) !== null && worth(route.state, me) === 0)
    return null;
  return index;
}

/** Lower is better to leave in the opponent's Active Spot: unable to attack, then unable to retreat. */
function threatening(state: GameState, owner: PlayerId, pokemon: PokemonInPlay): number {
  const energy = energyOn(state, pokemon).length;
  const { cost } = retreatCostOf(state, owner, pokemon);
  const attacks = Number(bestPayable(state, pokemon) >= 0);
  return attacks * 1000 + Number(energy >= cost) * 100 + energy * 10 - cost;
}

/**
 * Giovanni's two questions: the picks that lead to the best Knock Out. Without one, our Pokemon with the most
 * Energy comes up, and theirs least able to attack or get away.
 */
export function giovanniChoice(state: GameState, me: PlayerId, choice: PendingChoice): Action {
  const value = (at: GameState): number => {
    if (at.pendingChoice) {
      return Math.max(
        0,
        ...at.pendingChoice.options.map((_, index) => {
          const next = after(at, { type: 'ResolveChoice', player: me, picks: [index] });
          return next ? value(next) : 0;
        }),
      );
    }
    return worth(at, me) || (winsWithDraw(at, me) ? 0.3 : 0);
  };
  const scores = choice.options.map((option, index) => {
    const next = after(state, { type: 'ResolveChoice', player: me, picks: [index] });
    const pokemon =
      option.kind === 'pokemon' && typeof option.slot === 'number'
        ? state.players[option.owner].bench[option.slot]
        : undefined;
    const tie = !pokemon
      ? 0
      : option.kind === 'pokemon' && option.owner === me
        ? // Honchkrow first; a Porygon stays back (see `heldForGiovanni`).
          pokemon.energyCards.length +
          (pokemon.card.name === "Team Rocket's Honchkrow" ? 100 : 0) -
          (pokemon.card.name.startsWith(PORYGON) ? 100 : 0)
        : -threatening(state, other(me), pokemon);
    return (next ? value(next) : 0) * 10000 + tie;
  });
  const best = scores.indexOf(Math.max(...scores));
  return { type: 'ResolveChoice', player: me, picks: [dearest(state, me, choice, scores, best)] };
}

/**
 * Between gusts with a Knock Out for as many Prizes and no more Supporters, the Pokemon they need most: a Riolu with 2
 * Energy, the next Mega Lucario ex, was left on the Bench for a Makuhita with none (Mega Lucario seed 180000, turn 9).
 */
function dearest(
  state: GameState,
  me: PlayerId,
  choice: PendingChoice,
  scores: number[],
  best: number,
): number {
  const target = (index: number): PokemonInPlay | undefined => {
    const option = choice.options[index];
    return option.kind === 'pokemon' && option.owner !== me && typeof option.slot === 'number'
      ? state.players[option.owner].bench[option.slot]
      : undefined;
  };
  const prizes = (index: number) => Math.round(scores[index] / 10000);
  const current = target(best);
  // (Without a Knock Out it is the one least able to hurt us that comes up.)
  if (!current || prizes(best) < 1) return best;
  const hits = (pokemon: PokemonInPlay) => {
    if (state.players[me].active?.card.name !== HONCHKROW) return 0;
    const weak = pokemon.card.weakness === 'Darkness' ? 2 : 1;
    return Math.ceil(remainingHp(pokemon, state) / (60 * weak));
  };
  // (A Drakloak is worth more to them than a Munkidori with one Energy.)
  const matters = (pokemon: PokemonInPlay) =>
    energyOn(state, pokemon).length + (growsBig(pokemon.card.name) ? 2 : 0);
  let chosen = best;
  choice.options.forEach((_, index) => {
    const pokemon = target(index);
    if (!pokemon || prizes(index) !== prizes(best) || hits(pokemon) > hits(current)) return;
    if (matters(pokemon) > matters(target(chosen)!)) chosen = index;
  });
  return chosen;
}

/** Whether this Pokemon is on its way to one worth 2 Prizes or more (Riolu, Dreepy). */
const growsBig = (name: string): boolean =>
  CARD_LIST.some((c) => c.evolvesFrom === name && ((c.prizeValue ?? 1) > 1 || growsBig(c.name)));

/** The Factory's 2 cards are still to be drawn, and an Energy or a Brave Bangle among them would win this turn. */
function winsWithDraw(state: GameState, me: PlayerId): boolean {
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow") return false;
  if (state.players[me].deck.length < 2 || !after(state, { type: 'UseStadium', player: me }))
    return false;
  return DRAWN_TO_WIN.some((name) => withDrawn(state, me, name, (at) => worth(at, me) >= 10));
}

const DRAWN_TO_WIN = ['Ignition Energy', "Team Rocket's Energy", 'Brave Bangle'];

/** Whether `test` holds with this card of the deck in hand. */
function withDrawn(
  state: GameState,
  me: PlayerId,
  name: string,
  test: (at: GameState) => boolean,
): boolean {
  const side = state.players[me];
  const cardId = side.deck.find((id) => CARD_DB[id].name === name);
  if (!cardId) return false;
  const lucky = { ...side, hand: [...side.hand, cardId] };
  return test({ ...state, players: { ...state.players, [me]: lucky } });
}

/**
 * No Knock Out now, but Giovanni's switches and one Energy or Bangle from the Factory's draw would win the game: he goes
 * before any other Supporter for those 2 cards (Dragapult seed 180002, turn 13: 1 Prize left, a Proton that found nothing
 * was played, and the draw brought the Ignition Energy). Ariana and Archer draw more, so they go first.
 */
export function winningDraw(state: GameState, me: PlayerId): Action | null {
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow") return null;
  if (state.phase !== 'main' || state.turn !== me || state.players[me].deck.length < 2) return null;
  const cardId = giovanniInHand(state, me);
  if (!cardId || !factoryDraws(state, me) || worth(state, me) > 0) return null;
  const playable = (name: string) =>
    state.players[me].hand.some((id) => CARD_DB[id].name === name && canPlayTrainer(state, me, id));
  if (playable(ARIANA) || playable("Team Rocket's Archer")) return null;
  const factory = state.players[me].hand.find((id) => CARD_DB[id].name === FACTORY);
  if (!state.stadium || CARD_DB[state.stadium].name !== FACTORY) {
    const down = factory && after(state, { type: 'UseTrainer', player: me, cardId: factory });
    return down && winningDraw(down, me)
      ? { type: 'UseTrainer', player: me, cardId: factory }
      : null;
  }
  const wins = DRAWN_TO_WIN.some((name) => withDrawn(state, me, name, (at) => worth(at, me) >= 10));
  return wins ? { type: 'UseTrainer', player: me, cardId } : null;
}

/** Repelling Veil already keeps Alakazam's damage counters off this Basic: it may stay as a wall. */
function veiled(state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean {
  const mine = [state.players[me].active, ...state.players[me].bench];
  const theirs = [state.players[other(me)].active, ...state.players[other(me)].bench];
  return (
    !pokemon.card.evolvesFrom &&
    mine.some((p) => p?.card.name === "Team Rocket's Articuno") &&
    theirs.some((p) => !!p && /^(Abra|Kadabra|Alakazam)$/.test(p.card.name))
  );
}

/**
 * Giovanni with no Knock Out: only to get a Porygon or Articuno that can't retreat out of the way of a Benched
 * Honchkrow.
 */
export function unstick(state: GameState, me: PlayerId): Action | null {
  const { active, bench } = state.players[me];
  const cardId = giovanniInHand(state, me);
  if (!cardId || !active || state.players[me].deck.length === 0) return null;
  if (!/^Team Rocket's (Porygon|Articuno)/.test(active.card.name)) return null;
  if (state.turnFlags.retreated || active.energyCards.length > 0) return null;
  if (veiled(state, me, active)) return null;
  if (drawsFirst(state, me)) return null;
  return bench.some((p) => p.card.name === "Team Rocket's Honchkrow")
    ? { type: 'UseTrainer', player: me, cardId }
    : null;
}

const ARIANA = "Team Rocket's Ariana";

/**
 * Ariana goes before a Giovanni that only brings up a Honchkrow with no Energy to attack with: she may draw it, and
 * the bare Honchkrow only falls instead.
 */
function drawsFirst(state: GameState, me: PlayerId): boolean {
  const { bench, hand } = state.players[me];
  const energy =
    !state.turnFlags.energyAttached && hand.some((id) => CARD_DB[id].supertype === 'Energy');
  const armed = bench.some((p) => p.card.name.endsWith('Honchkrow') && p.energyCards.length > 0);
  if (energy || armed || hand.length > 7) return false;
  const ariana = hand.find((id) => CARD_DB[id].name === ARIANA && canPlayTrainer(state, me, id));
  if (!ariana || drainsDeck(state, me, { type: 'UseTrainer', player: me, cardId: ariana }))
    return false;
  return true;
}

/** Team Rocket's Factory draws 2 for a Rocket Supporter played now: it is in play, or in hand to be played. */
export function factoryDraws(state: GameState, me: PlayerId): boolean {
  if (state.stadium && CARD_DB[state.stadium].name === FACTORY) return true;
  return state.players[me].hand.some(
    (id) => CARD_DB[id].name === FACTORY && canPlayTrainer(state, me, id),
  );
}

/**
 * With no Supporter left to play and no attack, Giovanni still draws 2 through the Factory, and their Active has to come
 * back: better than ending the turn with him in hand.
 */
export function idleGiovanni(state: GameState, me: PlayerId): Action | null {
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow") return null;
  const cardId = giovanniInHand(state, me);
  if (!cardId || state.players[me].bench.length === 0) return null;
  if (state.players[other(me)].bench.length === 0 || !factoryDraws(state, me)) return null;
  if (state.players[me].deck.length < RESERVE + 2) return null;
  if (
    usableAttacks(state, me).some((entry) => estimateAttackDamage(state, me, entry, 'active') > 0)
  )
    return null;
  return { type: 'UseTrainer', player: me, cardId };
}

/**
 * An Active Murkrow that wouldn't use Deceit even with the Energy: its Team Rocket's Energy goes to a Benched
 * Murkrow, out of the way of the next attack.
 */
export function benchedEnergy(state: GameState, me: PlayerId): Action | null {
  const { active, bench, hand } = state.players[me];
  if (active?.card.name !== "Team Rocket's Murkrow") return null;
  const cardId = hand.find((id) => CARD_DB[id].name === "Team Rocket's Energy");
  const target = bench.findIndex(
    (p) => p.card.name === "Team Rocket's Murkrow" && p.energyCards.length === 0,
  );
  if (!cardId || target < 0) return null;
  const charged = after(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' });
  const deceits =
    !!charged && usableAttacks(charged, me).some((entry) => entry.attack.name === 'Deceit');
  return deceits ? null : { type: 'AttachEnergy', player: me, cardId, target };
}

/**
 * No Supporter in hand and no card that finds one: Team Rocket's Energy goes on the Active Murkrow, whose Deceit fetches
 * next turn's. It went on a Benched Honchkrow and the turn passed (Starmie Froslass seed 180003, turn 8).
 */
export function deceitEnergy(state: GameState, me: PlayerId): Action | null {
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow" || state.turnFlags.energyAttached) return null;
  const { active, hand, deck } = state.players[me];
  if (active?.card.name !== MURKROW || active.energyCards.length > 0) return null;
  const finds = (id: string) =>
    !!CARD_DB[id].subtypes?.includes('Supporter') || waitsForAriana(id) || CARD_DB[id].name === 'Miracle Headset';
  if (hand.some(finds) || !deck.some(isAmmo)) return null;
  const cardId = hand.find((id) => CARD_DB[id].name === "Team Rocket's Energy");
  const attach: Action | null = cardId
    ? { type: 'AttachEnergy', player: me, cardId, target: 'active' }
    : null;
  const charged = attach && after(state, attach);
  return charged && usableAttacks(charged, me).some((entry) => entry.attack.name === 'Deceit')
    ? attach
    : null;
}

/** Miracle Headset takes 2: Ariana (to draw) and Giovanni first, though any is ammunition. */
export function headsetPicks(choice: PendingChoice): number[] {
  const order = ['Ariana', 'Giovanni', 'Archer', 'Petrel', 'Proton'];
  // (Its options are cards in the discard pile; `label` is not needed.)
  return choice.options
    .map((option, index) => ({
      index,
      rank: order.findIndex(
        (short) => option.kind === 'discard' && CARD_DB[option.cardId]?.name.endsWith(short),
      ),
    }))
    .sort((a, b) => (a.rank + 1 || 9) - (b.rank + 1 || 9))
    .slice(0, choice.max)
    .map((entry) => entry.index);
}

/** Cards the Rocket draws leave in the deck, for the turns still to be drawn. */
const RESERVE = 3;

/** The most each search takes out of the deck (it only asks after the card is played). */
const SEARCHES: Record<string, number> = {
  'Roto-Stick': 4,
  "Team Rocket's Proton": 3,
  "Team Rocket's Petrel": 1,
  "Team Rocket's Transceiver": 1,
  'Poké Pad': 1,
};

/**
 * A Rocket draw or search that would leave the deck nearly empty: not worth losing by deck-out, unless what is left
 * in it could win this turn.
 */
export function drainsDeck(state: GameState, me: PlayerId, action: Action): boolean {
  const cardId = action.type === 'UseTrainer' ? action.cardId : state.stadium;
  if (!cardId || !planFor(state, me)) return false;
  if (planFor(state, me)!.deck !== "Rocket's Honchkrow") return false;
  const { name } = CARD_DB[cardId];
  const draws =
    action.type === 'UseStadium'
      ? name === FACTORY
      : name === "Team Rocket's Ariana" || name === "Team Rocket's Archer";
  const takes = action.type === 'UseTrainer' ? (SEARCHES[name] ?? 0) : 0;
  if (!draws && !takes) return false;
  const next = after(state, action);
  if (!next) return false;
  const { deck, hand } = next.players[me];
  const left = deck.length - takes;
  if (left >= RESERVE || left >= state.players[me].deck.length) return false;
  if (worth(state, me) >= 10) return true; // (Winning already: nothing to draw for.)
  // As if the whole deck were in hand, the order of its cards being unknown.
  const side = { ...state.players[me], hand: [...hand, ...deck] };
  const flags = { ...state, turnFlags: next.turnFlags };
  return worth({ ...flags, players: { ...state.players, [me]: side } }, me) < 10;
}

/**
 * The user: Transceiver and Roto-Stick wait until after Ariana, who draws more with fewer cards in hand. Her card
 * id while she can go first (the bot also asks that she is the Supporter it means to play): not when the turn's Knock Out takes Giovanni, or needs her in hand.
 */
export function arianaFirst(state: GameState, me: PlayerId): string | null {
  const { hand } = state.players[me];
  const ariana = hand.find(
    (id) => CARD_DB[id].name === "Team Rocket's Ariana" && canPlayTrainer(state, me, id),
  );
  if (!ariana || spoilsKnockOut(state, me, ariana)) return null;
  if (drainsDeck(state, me, { type: 'UseTrainer', player: me, cardId: ariana })) return null;
  const gusts = bestLine(state, me)?.steps.some(
    (step) => step.type === 'UseTrainer' && CARD_DB[step.cardId].name === GIOVANNI,
  );
  return gusts ? null : ariana;
}

/**
 * Ariana goes next as the only Supporter in hand, and the Active Honchkrow has no Energy for Rocket Feathers: it goes on
 * first, a card more for her to draw. (The attack does nothing until she has drawn, as Rocket Feathers keeps her, so no other
 * rule attaches it: Mega Lucario seed 180002, turn 9.)
 */
export function feathersEnergy(state: GameState, me: PlayerId): Action | null {
  const { active, hand } = state.players[me];
  const feathers = active?.card.attacks?.find((attack) => attack.name === 'Rocket Feathers');
  if (!active || !feathers || state.turnFlags.energyAttached) return null;
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow" || !arianaFirst(state, me)) return null;
  if (hand.filter(isAmmo).length !== 1) return null;
  const cost = attackCostOf(state, active, feathers);
  const now = energyOn(state, active);
  if (canPayCost(now, cost)) return null;
  const cardId = ["Team Rocket's Energy", 'Ignition Energy']
    .map((name) => hand.find((id) => CARD_DB[id].name === name))
    .find((id) => !!id && canPayCost([...now, ...energyFrom(state, active, id)], cost));
  const attach: Action | null = cardId
    ? { type: 'AttachEnergy', player: me, cardId, target: 'active' }
    : null;
  return attach && after(state, attach) ? attach : null;
}

/** Whether this card is one that waits for Ariana (see `arianaFirst`). */
export const waitsForAriana = (id: string): boolean =>
  CARD_DB[id].name === TRANSCEIVER || CARD_DB[id].name === 'Roto-Stick';

/**
 * The user: a Supporter is played every turn, except when it would cost a Knock Out of 2+ Prizes or the game
 * (Rocket Feathers counts it).
 */
export function spoilsKnockOut(state: GameState, me: PlayerId, cardId: string): boolean {
  const card = CARD_DB[cardId];
  if (!card.name.startsWith("Team Rocket's ") || !card.subtypes?.includes('Supporter'))
    return false;
  const line = bestLine(state, me);
  if (!line || (!line.wins && line.prizes < 2)) return false;
  const side = state.players[me];
  const hand = side.hand.slice();
  hand.splice(hand.indexOf(cardId), 1);
  const without = { ...state, players: { ...state.players, [me]: { ...side, hand } } };
  return (bestLine(without, me)?.prizes ?? 0) < line.prizes;
}

/** Against Dragapult or Alakazam with an Articuno out: what stays a Basic stays under Repelling Veil. */
function underVeil(state: GameState, me: PlayerId): boolean {
  const { active, bench } = state.players[me];
  const plan = planFor(state, me);
  return (
    [active, ...bench].some((p) => p?.card.name === "Team Rocket's Articuno") &&
    !!plan &&
    holds(state, me, plan, veilWanted)
  );
}

/**
 * No Supporter for Rocket Feathers, and nothing else hits with the Energy already on. (Not counting an Energy
 * from hand toward Hammer In: the plan never attaches one for it.)
 */
function idleKrow(state: GameState, me: PlayerId, cardId: string): boolean {
  if (state.players[me].hand.some(isAmmo)) return false;
  const evolved = after(state, { type: 'Evolve', player: me, cardId, target: 'active' });
  return (
    !!evolved &&
    !usableAttacks(evolved, me).some(
      (entry) => estimateAttackDamage(evolved, me, entry, 'active') > 0,
    )
  );
}

/** Evolving the Active gives it an attack that does something this turn. */
function evolvesToHit(state: GameState, me: PlayerId, cardId: string): boolean {
  const evolved = after(state, { type: 'Evolve', player: me, cardId, target: 'active' });
  if (!evolved) return false;
  const charged = lastingFirst(evolved.players[me].hand).flatMap(
    (id) =>
      after(evolved, { type: 'AttachEnergy', player: me, cardId: id, target: 'active' }) ?? [],
  );
  return [evolved, ...charged].some((at) =>
    usableAttacks(at, me).some((entry) => estimateAttackDamage(at, me, entry, 'active') > 0),
  );
}

/**
 * Where an Evolution goes with no Energy for the Active to attack with: the Bench, so it isn't lost before it
 * swings. Nowhere yet while a draw (Ariana, the Factory) may still bring the Energy.
 *
 * Under the Veil (the user): only the Active, to attack, or anywhere to leave `Ariana` one more card to draw.
 */
export function evolveTargets(
  state: GameState,
  me: PlayerId,
  cardId: string,
  targets: ('active' | number)[],
  arianaNext: boolean,
): ('active' | number)[] {
  const { active, hand } = state.players[me];
  if (!/^Team Rocket's (Honchkrow|Porygon2)$/.test(CARD_DB[cardId].name)) return targets;
  if (underVeil(state, me)) {
    // She draws to 8: with 9 cards (herself among them) or fewer, one less is one more drawn.
    const thins = arianaNext && hand.length <= 9;
    const hits = evolvesToHit(state, me, cardId);
    if (thins) return hits ? targets : targets.filter((target) => target !== 'active');
    if (hits) return targets.filter((target) => target === 'active');
    // (No Energy yet: wait and see what is drawn, then ask again.)
    return [];
  }
  if (!active || active.card.name !== CARD_DB[cardId].evolvesFrom) return targets;
  if (CARD_DB[cardId].name.endsWith('Honchkrow') && idleKrow(state, me, cardId))
    return targets.filter((target) => target !== 'active');
  const powered =
    active.energyCards.length > 0 ||
    (!state.turnFlags.energyAttached && hand.some((id) => CARD_DB[id].supertype === 'Energy'));
  if (powered) return targets;
  const drawn = (action: Action) => !drainsDeck(state, me, action);
  const drawing =
    hand.some(
      (id) =>
        CARD_DB[id].name === "Team Rocket's Ariana" &&
        canPlayTrainer(state, me, id) &&
        drawn({ type: 'UseTrainer', player: me, cardId: id }),
    ) ||
    (!!state.stadium &&
      CARD_DB[state.stadium].name === FACTORY &&
      stadiumEffectUnavailableReason(state, me) === null &&
      drawn({ type: 'UseStadium', player: me }));
  return drawing ? [] : targets.filter((target) => target !== 'active');
}

/**
 * The user: a Porygon is kept on the Bench, for Giovanni to bring up as Porygon2 late. Whether promoting this one
 * would leave none there.
 */
export function heldForGiovanni(state: GameState, me: PlayerId, index: number): boolean {
  const line = (p: PokemonInPlay) => p.card.name === PORYGON || p.card.name === PORYGON2;
  const { bench } = state.players[me];
  return line(bench[index]) && bench.filter(line).length === 1;
}

const MURKROW = "Team Rocket's Murkrow";

/** The user: a Murkrow with Energy is the next attacker, not a body to put in front. */
export function guardedKrow(state: GameState, me: PlayerId, index: number): boolean {
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow") return false;
  const pokemon = state.players[me].bench[index];
  return pokemon.card.name === MURKROW && pokemon.energyCards.length > 0;
}
const PROTON = "Team Rocket's Proton";
const isBasic = (id: string) => CARD_DB[id].supertype === 'Pokemon' && !CARD_DB[id].evolvesFrom;
/** Which Basic to bring first to an empty Bench. */
const basicRank = (id: string) => [MURKROW, PORYGON].indexOf(CARD_DB[id].name) + 1 || 3;

/**
 * The user: every Basic is benched, as long as spaces stay for the Murkrow not Prized (those in hand or deck).
 * An empty Bench takes anyone.
 */
export function crowdsMurkrow(state: GameState, me: PlayerId, cardId: string): boolean {
  const { hand, deck, bench, benchLimit } = state.players[me];
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow" || bench.length === 0) return false;
  if (CARD_DB[cardId].name === MURKROW) return false;
  const coming = [...hand, ...deck].filter((id) => CARD_DB[id].name === MURKROW).length;
  return benchLimit - bench.length - 1 < coming;
}

/**
 * The user: no turn ends with an empty Bench while a card can still fill it. The next move toward that: a Basic
 * from hand, else Proton, Poke Pad, Night Stretcher, or Transceiver / Petrel for one of those.
 */
export function refillBench(state: GameState, me: PlayerId): Action | null {
  const { hand, deck, discard, bench } = state.players[me];
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow" || bench.length > 0) return null;
  if (state.phase !== 'main' || state.turn !== me) return null;
  const held = hand.find(isBasic);
  if (held) return { type: 'PlayBasicToBench', player: me, cardId: held };
  const findable = deck.some(isBasic);
  const protonLeft = deck.some((id) => CARD_DB[id].name === PROTON);
  const outs: [string, boolean][] = [
    [PROTON, findable],
    ['Poké Pad', findable],
    ['Night Stretcher', discard.some(isBasic)],
    [TRANSCEIVER, findable && protonLeft && !state.turnFlags.supporterPlayed],
    [PETREL, findable && deck.some((id) => CARD_DB[id].name === 'Poké Pad')],
  ];
  for (const [name, useful] of outs) {
    const cardId = useful
      ? hand.find((id) => CARD_DB[id].name === name && canPlayTrainer(state, me, id))
      : undefined;
    if (cardId) return { type: 'UseTrainer', player: me, cardId };
  }
  return null;
}

/** With an empty Bench and no Basic in hand, what Proton, the Poke Pad or Night Stretcher takes: Basics. */
export function refillPick(state: GameState, me: PlayerId): Action | null {
  const { hand, bench } = state.players[me];
  if (planFor(state, me)?.deck !== "Rocket's Honchkrow") return null;
  if (bench.length > 0 || hand.some(isBasic)) return null;
  const { pendingSearch: search, pendingChoice: choice } = state;
  if (search && (search.source === PROTON || search.source === 'Poké Pad')) {
    const picks = searchChoices(state, search)
      .filter((found) => found.valid && isBasic(found.cardId))
      .sort((a, b) => basicRank(a.cardId) - basicRank(b.cardId))
      .slice(0, search.max)
      .map((found) => found.index);
    return picks.length > 0 ? { type: 'ResolveSearch', player: me, picks } : null;
  }
  if (choice?.source !== 'Night Stretcher') return null;
  const index = choice.options.findIndex((o) => o.kind === 'discard' && isBasic(o.cardId));
  return index < 0 ? null : { type: 'ResolveChoice', player: me, picks: [index] };
}
