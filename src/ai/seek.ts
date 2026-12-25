import { CARD_DB } from '../cards/data';
import { stadiumEffectUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  canEvolve,
  canPlayTrainer,
  knockOutPrizes,
  other,
  retreatUnavailableReason,
  trainerKind,
} from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { attackEffectsPreventedReason, retreatCostOf } from '../engine/passives';
import { rankTargets } from '../engine/effects';
import type { Action } from '../engine/actions';
import type {
  CardDef,
  GameState,
  PendingChoice,
  PendingSearch,
  PlayerId,
  PokemonInPlay,
} from '../engine/types';
import {
  attackOutcome,
  compareOutcomes,
  copyOutcome,
  knownTop,
  knownTopCards,
  type Outcome,
} from './outcome';
import { holds } from './conditions';
import { growsInto, hasEnergyToAttack, planFor, preEvolutions } from './plan';
import { usableAttacks } from './situation';
import { threatTo } from './threat';

/**
 * Slowking's Seek Inspiration with a stacked top card (the user, docs/ai/slowking.md): pick the copy target, reach
 * it, put it on top as the last move before the attack, and attack before anything draws or shuffles it away.
 */

const SEEK = 'Seek Inspiration';
const ACADEMY = 'Academy at Night';
const CIPHER = "Ciphermaniac's Codebreaking";
/** On a Prize tie, the earlier one: Metagross is saved for the big Active Knock Outs. */
const TARGETS = ['Kyurem', 'Zeraora', 'Metagross', 'Annihilape'];

type Zone = 'hand' | 'deck' | 'discard';
interface Target {
  cardId: string;
  zone: Zone;
  outcome: Outcome;
}

const isSlowkingActive = (state: GameState, me: PlayerId) =>
  state.players[me].active?.card.name === 'Slowking' && !state.turnFlags.attacked;

/**
 * Destined Fight (both Active Pokemon are Knocked Out): on an ex, unless the Prize for Slowking ends the game for
 * them. (Metagross, ahead of it on a tie, takes the ones it can Knock Out.)
 */
function destinedOutcome(state: GameState, me: PlayerId): Outcome | null {
  const mine = state.players[me].active;
  const theirs = state.players[other(me)].active;
  if (!mine || !theirs) return null;
  // Against Mist Energy it does nothing and still Knocks Out Slowking (sk0-lop: 13 of 14 copies took no Prize).
  if (attackEffectsPreventedReason(state, me, other(me), theirs, mine)) return null;
  const prizes = knockOutPrizes(state, theirs);
  if (prizes < 2) return null;
  if (state.players[other(me)].prizes.length <= knockOutPrizes(state, mine)) return null;
  return { prizes, damage: remainingHp(theirs, state) };
}

/** What copying this card gets, or null when the user's rules for it say no. */
function valueOf(state: GameState, me: PlayerId, cardId: string): Outcome | null {
  const card = CARD_DB[cardId];
  if (card.attacks?.some((attack) => attack.name === 'Destined Fight')) {
    const destined = destinedOutcome(state, me);
    const plain = copyOutcome(state, me, cardId);
    return destined && compareOutcomes(destined, plain) > 0 ? destined : plain;
  }
  const outcome = copyOutcome(state, me, cardId);
  // The user: Zeraora only for a Knock Out.
  if (card.name === 'Zeraora' && outcome.prizes === 0) return null;
  return outcome;
}

/** Most Prizes; on a Prize tie the user's order when it takes some, else the most damage. */
function rank(a: Target, b: Target): number {
  const order = (t: Target) => TARGETS.indexOf(CARD_DB[t.cardId].name);
  if (a.outcome.prizes !== b.outcome.prizes) return b.outcome.prizes - a.outcome.prizes;
  if (a.outcome.prizes > 0) return order(a) - order(b);
  return compareOutcomes(b.outcome, a.outcome) || order(a) - order(b);
}

/** The best attack the Active has without Seek Inspiration (what a stack must beat). */
function otherBest(state: GameState, me: PlayerId): Outcome {
  return usableAttacks(state, me)
    .filter((entry) => entry.attack.name !== SEEK)
    .map((entry) => attackOutcome(state, me, entry))
    .reduce((a, b) => (compareOutcomes(b, a) > 0 ? b : a), { prizes: 0, damage: 0 });
}

/** The copy targets in these zones worth stacking, best first. */
function targets(
  state: GameState,
  me: PlayerId,
  zones: Zone[],
  floor: Outcome = otherBest(state, me),
): Target[] {
  const side = state.players[me];
  const seen = new Set<string>();
  const found: Target[] = [];
  for (const zone of zones) {
    for (const cardId of side[zone]) {
      if (!TARGETS.includes(CARD_DB[cardId].name) || seen.has(`${zone}|${cardId}`)) continue;
      seen.add(`${zone}|${cardId}`);
      const outcome = valueOf(state, me, cardId);
      if (outcome && compareOutcomes(outcome, floor) > 0) found.push({ cardId, zone, outcome });
    }
  }
  return found.sort(rank);
}

const inHand = (state: GameState, me: PlayerId, name: string) =>
  state.players[me].hand.find((id) => CARD_DB[id].name === name && canPlayTrainer(state, me, id));

/** How Academy at Night can be used this turn: the one in play, or one from the hand played first. */
function academy(state: GameState, me: PlayerId): Action | null {
  if (state.stadium && CARD_DB[state.stadium].name === ACADEMY) {
    return stadiumEffectUnavailableReason(state, me) === null
      ? { type: 'UseStadium', player: me }
      : null;
  }
  const card = inHand(state, me, ACADEMY);
  return card ? { type: 'UseTrainer', player: me, cardId: card } : null;
}

/** The cards a stack is built from: kept in hand through discards (Secret Box, Ultra Ball) while Slowking stacks. */
export function keptForStack(state: GameState, me: PlayerId, cardId: string): boolean {
  const free = { ...state, pendingSearch: null, pendingChoice: null };
  const pieces = [
    ACADEMY,
    'Poké Pad',
    'Ultra Ball',
    'Night Stretcher',
    CIPHER,
    'Meowth ex',
    ...TARGETS,
  ];
  const name = CARD_DB[cardId].name;
  const energy = CARD_DB[cardId].supertype === 'Energy' && !state.turnFlags.energyAttached;
  // Also for the Slowking that Ultra Ball fetches to Seek this turn (`kingNow`): game 86 of slk-drg-on discarded the
  // Psychic Energy, and game 5 of slk-luc-d the Meowth ex that was to fetch Ciphermaniac's.
  if (!canSeek(state, me))
    return (energy || pieces.includes(name)) && kingSpot(free, me, null) !== null;
  // The Energy the Seek still waits for (game 6 threw its only Telepathic to Ultra Ball one Seek from the game).
  if (energy && !seekIndex(free, me)) return true;
  return pieces.includes(name);
}

/** Cards each search discards from the hand as its cost. */
const DISCARDS: Record<string, number> = { 'Ultra Ball': 2, 'Secret Box': 3 };

/**
 * Playing this card leaves an Energy in hand for Seek Inspiration when the Active Slowking still needs the turn's
 * attachment (the discards keep Energy while they can, `keptForStack`). Game 171 of slk-luc-d played Secret Box early
 * with 3 other cards in hand, and it took the Boomerang Energy the Seek was waiting for.
 */
function keepsEnergy(state: GameState, me: PlayerId, cardId: string): boolean {
  const discards = DISCARDS[CARD_DB[cardId].name] ?? 0;
  const free = { ...state, pendingSearch: null, pendingChoice: null };
  if (discards === 0 || seekIndex(free, me) || state.turnFlags.energyAttached) return true;
  const others = state.players[me].hand.slice();
  others.splice(others.indexOf(cardId), 1);
  const energy = others.filter((id) => CARD_DB[id].supertype === 'Energy').length;
  return energy > discards - (others.length - energy);
}

/** The first move toward stacking this target, or null when it can't be reached this turn. */
function route(state: GameState, me: PlayerId, target: Target): Action | null {
  const play = (name: string): Action | null => {
    const card = inHand(state, me, name);
    return card ? { type: 'UseTrainer', player: me, cardId: card } : null;
  };
  // The user: Academy at Night first; Ciphermaniac's when the target can't reach the hand, or there's no Stadium.
  const viaAcademy = academy(state, me);
  if (viaAcademy) {
    if (target.zone === 'hand') return viaAcademy;
    if (target.zone === 'discard') return play('Night Stretcher');
    const found = play('Poké Pad') ?? play('Ultra Ball');
    if (found) return found;
  }
  if (target.zone === 'deck') {
    const cipher = play(CIPHER);
    if (cipher) return cipher;
  }
  return boxRoute(state, me, target) ?? meowthRoute(state, me, target);
}

/**
 * Meowth ex's Last-Ditch Catch can still fetch Ciphermaniac's this turn: no Supporter played, none in hand, the
 * Ability unused, room on the Bench.
 */
function catchReady(state: GameState, me: PlayerId): boolean {
  const side = state.players[me];
  // (Team Rocket's Watchtower turns it off: game 27 of slk22-exc-base, turn 8, discarded Metagross and Academy at Night,
  // the stack itself, to an Ultra Ball for a Meowth ex that fetched nothing.)
  if (state.stadium && CARD_DB[state.stadium].name === "Team Rocket's Watchtower") return false;
  return (
    !state.turnFlags.supporterPlayed &&
    !state.turnFlags.abilitiesUsed.includes('group:Last-Ditch') &&
    side.bench.length < side.benchLimit &&
    !side.hand.some((id) => CARD_DB[id].name === CIPHER) &&
    side.deck.some((id) => CARD_DB[id].name === CIPHER)
  );
}

/**
 * The user: Meowth ex only for a Supporter the Knock Out needs. A copy target in the deck that Knocks Out, with no
 * Ciphermaniac's in hand: Meowth ex (from the hand, else Ultra Ball for it) fetches it. Games 86 and 244 of slk-hon-b
 * played Lillie's on turn 2 with Meowth ex in hand and Kyurem in the deck, and stacked nothing.
 */
function meowthRoute(state: GameState, me: PlayerId, target: Target): Action | null {
  if (target.zone !== 'deck' || target.outcome.prizes < 1 || !catchReady(state, me)) return null;
  const side = state.players[me];
  const meowth = side.hand.find((id) => CARD_DB[id].name === 'Meowth ex');
  if (meowth) return { type: 'PlayBasicToBench', player: me, cardId: meowth };
  const isMeowth = (id: string) => CARD_DB[id].name === 'Meowth ex';
  // Night Stretcher (no discards) for the one in the discard pile (games 239 of slk-exc-c and 265 of slk-luc-d),
  // else Ultra Ball.
  const stretcher = inHand(state, me, 'Night Stretcher');
  if (stretcher && side.discard.some(isMeowth))
    return { type: 'UseTrainer', player: me, cardId: stretcher };
  const ball = inHand(state, me, 'Ultra Ball');
  if (ball && side.hand.length >= 3 && side.deck.some(isMeowth))
    return { type: 'UseTrainer', player: me, cardId: ball };
  return null;
}

/**
 * The last open Bench spot is kept for the Meowth ex this turn's stack fetches Ciphermaniac's with (`meowthRoute`):
 * game 239 of slk-exc-c benched Mega Kangaskhan ex into it, and Seek Inspiration copied nothing.
 */
export function benchKeptForStack(state: GameState, me: PlayerId): boolean {
  const side = state.players[me];
  if (side.bench.length !== side.benchLimit - 1) return false;
  const plan = stackPlan(state, me);
  if (!plan) return false;
  const meowth = meowthRoute(state, me, plan.target);
  return !!meowth && JSON.stringify(meowth) === JSON.stringify(plan.move);
}

/** Meowth ex is what this turn's stack fetches first (`meowthRoute`), from the deck or the discard pile. */
function meowthWanted(
  state: GameState,
  me: PlayerId,
  source: 'Ultra Ball' | 'Night Stretcher',
): boolean {
  if (!canSeek(state, me) || !catchReady(state, me)) return false;
  // (With Academy at Night, Ultra Ball takes the copy target itself, and so does a Poké Pad or Ultra Ball in hand.)
  const viaAcademy = academy(state, me);
  if (
    viaAcademy &&
    (source === 'Ultra Ball' || inHand(state, me, 'Poké Pad') || inHand(state, me, 'Ultra Ball'))
  )
    return false;
  return targets(state, me, ['deck']).some((t) => t.outcome.prizes >= 1);
}

/** What Secret Box takes for the stack: by kind, the cards wanted first (the rest as the search offers). */
function boxWants(state: GameState, me: PlayerId, target: Target): Record<string, string[]> {
  return {
    Stadium: academy(state, me) ? [] : [ACADEMY],
    Item: target.zone === 'discard' ? ['Night Stretcher'] : ['Poké Pad', 'Ultra Ball'],
    Supporter: target.zone === 'deck' && !state.turnFlags.supporterPlayed ? [CIPHER] : [],
    Tool: [],
  };
}

/**
 * The user: Secret Box when it finds the pieces this turn's stack needs. Played when the stack works with what it
 * would fetch (a target in the hand is never risked to its discards).
 */
function boxRoute(state: GameState, me: PlayerId, target: Target): Action | null {
  const box = inHand(state, me, 'Secret Box');
  if (!box || target.zone === 'hand') return null;
  const side = state.players[me];
  const fetched = Object.values(boxWants(state, me, target)).flatMap((names) => {
    const id = side.deck.find((c) => names.includes(CARD_DB[c].name) && c !== target.cardId);
    return id ? [id] : [];
  });
  const hand = side.hand.slice();
  hand.splice(hand.indexOf(box), 1);
  hand.push(...fetched);
  const after = { ...state, players: { ...state.players, [me]: { ...side, hand } } };
  // (Secret Box's own route is not tried again: one Secret Box a turn is enough to look at.)
  const viaAcademy = academy(after, me);
  const has = (name: string) => hand.some((id) => CARD_DB[id].name === name);
  const works =
    (viaAcademy &&
      (target.zone === 'discard'
        ? has('Night Stretcher')
        : has('Poké Pad') || has('Ultra Ball'))) ||
    (target.zone === 'deck' && !state.turnFlags.supporterPlayed && has(CIPHER));
  return works ? { type: 'UseTrainer', player: me, cardId: box } : null;
}

/** The target this turn is stacking for, and its first move. */
function stackPlan(state: GameState, me: PlayerId): { target: Target; move: Action } | null {
  if (!canSeek(state, me)) return null;
  for (const target of targets(state, me, ['hand', 'discard', 'deck'])) {
    const move = route(state, me, target);
    if (move) return { target, move };
  }
  return null;
}

const seekIndex = (state: GameState, me: PlayerId) =>
  usableAttacks(state, me).find((entry) => entry.attack.name === SEEK && !entry.benchSource);

/**
 * Slowking is Active and can Seek Inspiration this turn, counting an Energy from the hand still to be attached.
 * Otherwise there is nothing to stack for, and searches and discards go by the general rules.
 */
function canSeek(state: GameState, me: PlayerId): boolean {
  if (!isSlowkingActive(state, me)) return false;
  const free = { ...state, pendingSearch: null, pendingChoice: null };
  if (seekIndex(free, me)) return true;
  const side = state.players[me];
  const energy = side.hand.find((id) => CARD_DB[id].supertype === 'Energy');
  if (state.turnFlags.energyAttached || !energy) return false;
  const active = { ...side.active!, energyCards: [...side.active!.energyCards, energy] };
  return !!seekIndex({ ...free, players: { ...state.players, [me]: { ...side, active } } }, me);
}

export const isTarget = (cardId: string): boolean => TARGETS.includes(CARD_DB[cardId].name);

/**
 * The Prizes the Active Slowking's Seek Inspiration takes this turn with a stack that needs no more searching: a copy
 * target already on top, one in hand with Academy at Night, or one in the deck with Ciphermaniac's. Null when it can't.
 */
export function stackReady(state: GameState, me: PlayerId): number | null {
  if (!isSlowkingActive(state, me) || !seekIndex(state, me)) return null;
  const top = knownTop(state, me);
  const stacked = top && isTarget(top) ? valueOf(state, me, top) : null;
  if (stacked) return stacked.prizes;
  const zones: Zone[] = [];
  if (academy(state, me)) zones.push('hand');
  if (inHand(state, me, CIPHER)) zones.push('deck');
  return targets(state, me, zones)[0]?.outcome.prizes ?? null;
}

/** This state with the Benched Pokemon at `slot` swapped into the Active Spot (Surfer, a free retreat). */
function swapIn(state: GameState, me: PlayerId, slot: number): GameState {
  const side = state.players[me];
  const bench = side.bench.slice();
  bench[slot] = side.active!;
  return {
    ...state,
    players: { ...state.players, [me]: { ...side, active: side.bench[slot], bench } },
  };
}

/** The Energy cards in hand that attach without touching the deck (Telepathic's search shuffles it), best first. */
function quietEnergy(state: GameState, me: PlayerId): string[] {
  // Boomerang first: when it pays for Seek Inspiration it comes back after a copied Trifrost, and the Psychic Energy
  // stays in hand for the next turn (game 53 attached the Psychic and lost both).
  const order = ['Boomerang Energy', 'Psychic Energy'];
  const rank = (id: string) => (order.indexOf(CARD_DB[id].name) + 3) % 3;
  return state.players[me].hand
    .filter(
      (id) =>
        CARD_DB[id].supertype === 'Energy' && CARD_DB[id].name !== 'Telepathic Psychic Energy',
    )
    .sort((a, b) => rank(a) - rank(b));
}

/** The Active Pokemon retreats for nothing (Skyliner on a Basic, or no Retreat Cost). */
const freeRetreat = (state: GameState, me: PlayerId) => {
  const active = state.players[me].active;
  return !!active && retreatCostOf(state, me, active).cost === 0;
};

/**
 * Seek Inspiration once a copy target is on top: before anything else, so nothing draws or shuffles it away (the
 * user: nothing draws or shuffles after the stack). A target stacked last turn (Ciphermaniac's) gets the Slowking
 * ready first: this turn's Energy from the hand, then a free retreat into a Benched Slowking.
 */
export function seekStacked(state: GameState, me: PlayerId): Action | null {
  const side = state.players[me];
  if (state.turnFlags.attacked || !side.active) return null;
  const top = knownTop(state, me);
  // (Zeraora on top with no Benched ex left to Knock Out is no stack: game 1 of slk22-drg-base, turn 4, copied it for
  // nothing over a Tackle that Knocked Out Budew, with Lillie's in hand.)
  if (!top || !isTarget(top) || valueOf(state, me, top) === null) return null;
  const spots: ('active' | number)[] = ['Slowking', 'Slowpoke'].includes(side.active.card.name)
    ? ['active']
    : freeRetreat(state, me) && retreatUnavailableReason(state, me, 0) !== 'no-bench'
      ? side.bench.map((_, slot) => slot)
      : [];
  for (const spot of spots) {
    const pokemon = spot === 'active' ? side.active : side.bench[spot];
    if (pokemon.card.name === 'Slowpoke') {
      // A Slowking from the hand first, when it then Seeks (with this turn's Energy).
      const king = side.hand.find(
        (id) => CARD_DB[id].name === 'Slowking' && canEvolve(state, me, id, spot),
      );
      if (!king) continue;
      const evolve: Action = { type: 'Evolve', player: me, cardId: king, target: spot };
      const after = applyAction(state, evolve);
      const at = spot === 'active' ? after : swapIn(after, me, spot);
      if (seekIndex(at, me) || readyAttach(after, me, spot)) return evolve;
      continue;
    }
    if (pokemon.card.name !== 'Slowking') continue;
    if (spot === 'active') {
      const seek = seekIndex(state, me);
      if (seek)
        return (
          glassFirst(state, me) ??
          benchLineAttach(state, me) ?? { type: 'Attack', player: me, attackIndex: seek.index }
        );
      return readyAttach(state, me, 'active');
    }
    if (seekIndex(swapIn(state, me, spot), me)) {
      return retreatUnavailableReason(state, me, spot) === null
        ? { type: 'Retreat', player: me, benchIndex: spot }
        : null;
    }
    const attach = readyAttach(state, me, spot);
    if (attach) return attach;
  }
  return null;
}

/**
 * The turn's attachment, before a stacked Seek Inspiration that doesn't need it: a Psychic (then Boomerang) Energy onto
 * a Benched Slowking, else a Slowpoke, short of Seek's 2 Energy. It doesn't touch the deck (Telepathic's search would
 * shuffle the stack away). Game 21 of slk-exc0 copied Thunder Raid with a Psychic in hand and two bare Benched Slowpoke.
 */
function benchLineAttach(state: GameState, me: PlayerId): Action | null {
  if (state.turnFlags.energyAttached) return null;
  const side = state.players[me];
  const energy = quietEnergy(state, me).sort(
    (a, b) =>
      Number(CARD_DB[b].name === 'Psychic Energy') - Number(CARD_DB[a].name === 'Psychic Energy'),
  );
  const line = side.bench
    .map((p, slot) => ({ p, slot }))
    .filter(({ p }) => ['Slowking', 'Slowpoke'].includes(p.card.name) && p.energyCards.length < 2)
    .sort(
      (a, b) =>
        Number(b.p.card.name === 'Slowking') - Number(a.p.card.name === 'Slowking') ||
        b.p.energyCards.length - a.p.energyCards.length,
    );
  for (const cardId of energy)
    for (const { slot } of line) {
      const attach: Action = { type: 'AttachEnergy', player: me, cardId, target: slot };
      if (applyAction(state, attach) !== state) return attach;
    }
  return null;
}

/**
 * Powerglass onto the Active Slowking before it Seeks: after a copied Trifrost or Thunder Raid it attaches a Basic
 * Psychic Energy back at the end of the turn, which with Boomerang Energy pays for the next Seek (the user: the two
 * let Slowking attack twice in a row; games 93 and 94 attacked with it in hand).
 */
export function glassFirst(state: GameState, me: PlayerId): Action | null {
  const active = state.players[me].active;
  if (!active || active.tools.length > 0) return null;
  // (Tools aren't played with UseTrainer, so not `inHand`: the attachment itself says whether it is allowed.)
  const glass = state.players[me].hand.find((id) => CARD_DB[id].name === 'Powerglass');
  if (!glass) return null;
  const attach: Action = { type: 'AttachTool', player: me, cardId: glass, target: 'active' };
  return applyAction(state, attach) === state ? null : attach;
}

/**
 * The Active Slowking can already Seek Inspiration this turn into a stack that beats what this Energy would add
 * (Super Psy Bolt): the Energy isn't attached to it for that attack, since a copied Trifrost discards it (game 14
 * attached a Psychic for Super Psy Bolt, then stacked Kyurem, while the Benched Slowpoke had none).
 */
export function stackBeatsAttach(state: GameState, me: PlayerId, cardId: string): boolean {
  if (!isSlowkingActive(state, me) || !seekIndex(state, me)) return false;
  const top = knownTop(state, me);
  const outcome =
    top && isTarget(top) ? valueOf(state, me, top) : (stackPlan(state, me)?.target.outcome ?? null);
  if (!outcome) return false;
  const after = applyAction(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' });
  return compareOutcomes(outcome, otherBest(after, me)) > 0;
}

/**
 * The turn's attachment while the Active Slowking can already Seek Inspiration into a stack (the copy discards its
 * Energy): Boomerang onto it (it comes back), else the Energy goes to a Benched Slowking or Slowpoke, else it waits
 * in hand. `undefined` leaves the attachment as it was. Game 6 put a third Energy (Telepathic) onto a Slowking that
 * could Seek, lost it to Thunder Raid with the Boomerang still in hand, and was one Seek short of the last Prize.
 */
export function seekAttach(
  state: GameState,
  me: PlayerId,
  made: Action | null,
): Action | null | undefined {
  if (made?.type === 'AttachEnergy') {
    const ready = seekReady(state, me, made);
    if (ready) return ready;
  }
  if (made?.type !== 'AttachEnergy' || made.target !== 'active') return undefined;
  if (!isSlowkingActive(state, me) || !seekIndex(state, me)) return undefined;
  const top = knownTop(state, me);
  if (!(top && isTarget(top)) && !stackPlan(state, me)) return undefined;
  const side = state.players[me];
  const name = (id: string) => CARD_DB[id].name;
  if (name(made.cardId) === 'Boomerang Energy') return undefined;
  // Telepathic that still benches Slowpokes is worth its search.
  if (
    name(made.cardId) === 'Telepathic Psychic Energy' &&
    side.bench.length < side.benchLimit &&
    side.deck.some((id) => name(id) === 'Slowpoke')
  )
    return undefined;
  const boomerang = side.hand.find((id) => name(id) === 'Boomerang Energy');
  if (boomerang && !side.active!.energyCards.some((id) => name(id) === 'Boomerang Energy'))
    return { type: 'AttachEnergy', player: me, cardId: boomerang, target: 'active' };
  const line = side.bench
    .map((p, slot) => ({ p, slot }))
    .filter(({ p }) => p.card.name === 'Slowking' || p.card.name === 'Slowpoke')
    .sort((a, b) => Number(b.p.card.name === 'Slowking') - Number(a.p.card.name === 'Slowking'));
  for (const { slot } of line) {
    const attach: Action = { type: 'AttachEnergy', player: me, cardId: made.cardId, target: slot };
    if (applyAction(state, attach) !== state) return attach;
  }
  return null;
}

/**
 * The Energy that lets the Active Slowking Seek Inspiration into this turn's stack, instead of one that doesn't. Game
 * 241 of slk-exc-c had a Slowking with a Boomerang Energy, Psychic and Boomerang in hand and Kyurem to stack: the
 * plan's Boomerang (2 Colorless, no Seek) was moved to the Bench as the Active was doomed, and nothing attacked.
 */
function seekReady(
  state: GameState,
  me: PlayerId,
  made: Action & { type: 'AttachEnergy' },
): Action | null {
  if (!isSlowkingActive(state, me) || seekIndex(state, me)) return null;
  if (made.target === 'active' && seekIndex(applyAction(state, made), me)) return null;
  const attach = readyAttach(state, me, 'active');
  if (!attach) return null;
  const after = applyAction(state, attach);
  const top = knownTop(after, me);
  return (top && isTarget(top)) || stackPlan(after, me) ? attach : null;
}

/** An Energy from the hand that lets the Slowking at this spot Seek Inspiration (from the Active Spot). */
function readyAttach(state: GameState, me: PlayerId, spot: 'active' | number): Action | null {
  if (state.turnFlags.energyAttached) return null;
  for (const cardId of quietEnergy(state, me)) {
    const attach: Action = { type: 'AttachEnergy', player: me, cardId, target: spot };
    const after = applyAction(state, attach);
    if (after === state) continue;
    if (seekIndex(spot === 'active' ? after : swapIn(after, me, spot), me)) return attach;
  }
  return null;
}

/**
 * Ciphermaniac's played to stack next turn's Seek Inspiration (it can't attack this turn): the card drawn next turn
 * on top (the Energy Slowking is still short of, or what the board misses), the copy target under it. For a
 * Slowking that is Active next turn: Active now, or Benched behind an Active that retreats for free.
 */
interface Setup {
  target: Target;
  /** The name of the card that goes on top, drawn next turn. */
  draw: string[];
}

const isSlowkingIn = (side: GameState['players'][PlayerId]): boolean =>
  [side.active, ...side.bench].some((p) => p?.card.name === 'Slowking');

function setupPlan(state: GameState, me: PlayerId, played = false): Setup | null {
  const side = state.players[me];
  if (state.turn !== me || state.turnFlags.attacked || !side.active || side.deck.length < 4)
    return null;
  if (!played && (state.turnFlags.supporterPlayed || !inHand(state, me, CIPHER))) return null;
  // A target under the card drawn next turn is already set up. One on top, with no Seek this turn, is only drawn
  // next turn: stacked again (game 201: Ciphermaniac's held while the top Kyurem went to the hand).
  if (canSeek(state, me) || knownTopCards(state, me).slice(1).some(isTarget)) return null;
  const energyCard = side.deck.find((id) => CARD_DB[id].name === 'Psychic Energy');
  // (Not Telepathic: its search shuffles the stack away next turn, game 132.)
  const handEnergy = quietEnergy(state, me).length > 0;
  // A Slowking in play, or a Slowpoke with a Slowking in hand to evolve next turn: Active, or Benched behind an
  // Active that retreats for free.
  // With none in hand, a Slowking from the deck is the card drawn next turn (Slowpoke on turn 1 going second, game 0),
  // but not over a Lillie's in hand (its 8 cards won 13 of those 23 games, the stack 10).
  const held = side.hand.find((id) => CARD_DB[id].name === 'Slowking');
  const drawKing = !held && !isSlowkingIn(side) && !inHand(state, me, "Lillie's Determination");
  const king =
    held ?? (drawKing ? side.deck.find((id) => CARD_DB[id].name === 'Slowking') : undefined);
  const asKing = (p: PokemonInPlay): PokemonInPlay | null =>
    p.card.name === 'Slowking'
      ? p
      : p.card.name === 'Slowpoke' && king
        ? { ...p, card: CARD_DB[king] }
        : null;
  const slots: GameState[] = [];
  const kingActive = asKing(side.active);
  if (kingActive) {
    slots.push({ ...state, players: { ...state.players, [me]: { ...side, active: kingActive } } });
  } else if (freeRetreat(state, me)) {
    side.bench.forEach((p, slot) => {
      const as = asKing(p);
      if (!as) return;
      const bench = side.bench.slice();
      bench[slot] = as;
      slots.push(
        swapIn({ ...state, players: { ...state.players, [me]: { ...side, bench } } }, me, slot),
      );
    });
  }
  let short: number | null = null;
  for (const at of slots) {
    const free = {
      ...at,
      pendingSearch: null,
      turnFlags: { ...at.turnFlags, energyAttached: false },
    };
    if (seekIndex(free, me)) short = 0;
    else if (short === null && energyCard) {
      const mine = free.players[me];
      const active = { ...mine.active!, energyCards: [...mine.active!.energyCards, energyCard] };
      if (seekIndex({ ...free, players: { ...free.players, [me]: { ...mine, active } } }, me))
        short = 1;
    }
  }
  if (short === null) return null;
  if (drawKing && short === 1 && !handEnergy) return null;
  const [target] = targets({ ...state, pendingSearch: null }, me, ['deck'], {
    prizes: 0,
    damage: 0,
  });
  if (!target) return null;
  const draw = drawKing
    ? ['Slowking']
    : short === 1 && !handEnergy
      ? ['Psychic Energy', 'Boomerang Energy']
      : missing(state, me);
  return { target, draw };
}

/**
 * Ciphermaniac's stacked for next turn (`setupPlan`): nothing may draw or shuffle the deck before the turn ends.
 * The turn goes straight to its attack, or ends.
 */
export function stackGuard(state: GameState, me: PlayerId): boolean {
  if (state.turn !== me || state.turnFlags.attacked) return false;
  const known = knownTopCards(state, me);
  return known.length >= 2 && !isTarget(known[0]) && known.slice(1).some(isTarget);
}

/** Wondrous Patch played onto that Benched Pokemon (Psychic Energy from the discard pile), or null. */
function patched(state: GameState, me: PlayerId, slot: number): GameState | null {
  const patch = inHand(state, me, 'Wondrous Patch');
  if (!patch || !canPlayTrainer(state, me, patch)) return null;
  const asked = applyAction(state, { type: 'UseTrainer', player: me, cardId: patch });
  // (With one Psychic Energy in the discard pile the Energy isn't asked for: game 93 of slk-drg-on.)
  const chosen =
    asked.pendingChoice?.handler === 'wondrousPatchEnergy'
      ? applyAction(asked, { type: 'ResolveChoice', player: me, picks: [0] })
      : asked;
  const target =
    chosen.pendingChoice?.options.findIndex((o) => o.kind === 'pokemon' && o.slot === slot) ?? -1;
  if (chosen.pendingChoice?.handler !== 'attachFromDiscard' || target < 0) return null;
  const done = applyAction(chosen, { type: 'ResolveChoice', player: me, picks: [target] });
  return done.pendingChoice || done.pendingSearch ? null : done;
}

interface SurferPlan {
  slot: number;
  /** What readies the Benched Slowking first (Wondrous Patch, then the turn's attachment), or null: Surfer now. */
  prep: Action | null;
}

/**
 * Surfer (switch, then draw to 5) brings a Benched Slowking in to Seek Inspiration with this turn's stack, from an
 * Active that can't: another Pokemon, or a Slowking without the Energy (the turn's attachment can't ready it either).
 * The Benched Slowking may be readied first with Wondrous Patch and the turn's attachment (a stuck Slowking took the
 * attachment for nothing while Patch, Psychic Energy and Surfer readied the Benched one for a Trifrost).
 */
function surferPlan(state: GameState, me: PlayerId, played = false): SurferPlan | null {
  const side = state.players[me];
  if (!side.active || state.turnFlags.attacked) return null;
  if (!played && !inHand(state, me, 'Surfer')) return null;
  if (
    side.active.card.name === 'Slowking' &&
    (seekIndex(state, me) || readyAttach(state, me, 'active'))
  )
    return null;
  const works = (at: GameState, slot: number) => {
    const swapped = swapIn(at, me, slot);
    const asPlayed = { ...swapped, turnFlags: { ...swapped.turnFlags, supporterPlayed: true } };
    return !!seekIndex(asPlayed, me) && !!stackPlan(asPlayed, me);
  };
  for (const [slot, pokemon] of side.bench.entries()) {
    if (pokemon.card.name !== 'Slowking') continue;
    if (works(state, slot)) return { slot, prep: null };
    const attach = readyAttach(state, me, slot);
    if (attach && works(applyAction(state, attach), slot)) return { slot, prep: attach };
    const withPatch = patched(state, me, slot);
    if (!withPatch) continue;
    const patch: Action = {
      type: 'UseTrainer',
      player: me,
      cardId: inHand(state, me, 'Wondrous Patch')!,
    };
    if (works(withPatch, slot)) return { slot, prep: patch };
    const then = readyAttach(withPatch, me, slot);
    if (then && works(applyAction(withPatch, then), slot)) return { slot, prep: patch };
  }
  return null;
}

/** The Benched Slowking Surfer brings in now (it is ready), or null. */
function surferSlot(state: GameState, me: PlayerId, played = false): number | null {
  const plan = surferPlan(state, me, played);
  return plan && !plan.prep ? plan.slot : null;
}

/**
 * The step that readies a Benched Slowking for Surfer (see `surferPlan`), taken before anything else spends the
 * attachment or Wondrous Patch, when its stack takes more Prizes than the turn's Knock Out line.
 */
export function surferPrep(state: GameState, me: PlayerId, linePrizes: number): Action | null {
  const plan = surferPlan(state, me);
  if (!plan?.prep) return null;
  const at =
    plan.prep.type === 'AttachEnergy'
      ? applyAction(state, plan.prep)
      : patched(state, me, plan.slot)!;
  const swapped = swapIn(at, me, plan.slot);
  const stack = stackPlan(
    { ...swapped, turnFlags: { ...swapped.turnFlags, supporterPlayed: true } },
    me,
  );
  return stack && stack.target.outcome.prizes > linePrizes ? plan.prep : null;
}

/**
 * A stacked Seek Inspiration this turn that takes more Prizes than the turn's Knock Out line (a Tackle on Budew is
 * 1, a copied Trifrost 3): the line is set aside, and an Active Slowpoke evolves into the Slowking that Seeks (on a
 * Prize tie too).
 * Returns the evolution when one is needed, `true` when the stack already beats the line, else null.
 */
export function stackOverLine(
  state: GameState,
  me: PlayerId,
  linePrizes: number,
): Action | true | null {
  const side = state.players[me];
  if (state.turn !== me || state.turnFlags.attacked || !side.active) return null;
  const beats = (at: GameState, tie: boolean) => {
    const plan = stackPlan(at, me);
    return !!plan && plan.target.outcome.prizes + (tie ? 1 : 0) > linePrizes;
  };
  if (side.active.card.name === 'Slowking') return beats(state, false) ? true : null;
  if (side.active.card.name !== 'Slowpoke') return null;
  const king = side.hand.find(
    (id) => CARD_DB[id].name === 'Slowking' && canEvolve(state, me, id, 'active'),
  );
  if (!king) return null;
  const evolve: Action = { type: 'Evolve', player: me, cardId: king, target: 'active' };
  // From an Active Slowpoke a tie goes to the stack too: the Knock Out is the same, and a Slowking ready to Seek
  // again stays in front instead of a Slowpoke (game 7: Tackle on Budew left the Slowking on the Bench).
  return beats(applyAction(state, evolve), true) ? evolve : null;
}

/**
 * A Benched Slowking (or a Slowpoke with a Slowking in hand) that Seeks Inspiration into this turn's stack once it is
 * Active, behind an Active that retreats for free (Latias ex's Skyliner): Run Errand first while Kangaskhan is Active,
 * then the evolution, the Energy and the retreat, ahead of the Knock Out line when the stack takes as many Prizes or
 * more. Game 160 of slk-exc-c played Lillie's with a ready Benched Slowking, Academy at Night and Kyurem in hand.
 */
export function seekPivot(state: GameState, me: PlayerId, linePrizes: number): Action | null {
  const plan = pivotPlan(state, me, linePrizes);
  if (!plan) return null;
  const errand =
    state.players[me].active!.card.abilities?.findIndex((a) => a.name === 'Run Errand') ?? -1;
  if (errand >= 0) {
    const use: Action = { type: 'UseAbility', player: me, target: 'active', abilityIndex: errand };
    if (applyAction(state, use) !== state) return use;
  }
  return plan.steps[0] ?? { type: 'Retreat', player: me, benchIndex: plan.slot };
}

/** The Benched Slowking `seekPivot` brings up, and the steps before its retreat (evolution, Patch, Energy). */
function pivotPlan(
  state: GameState,
  me: PlayerId,
  linePrizes: number,
): { slot: number; steps: Action[] } | null {
  const side = state.players[me];
  if (state.turn !== me || state.turnFlags.attacked || state.turnFlags.retreated || !side.active)
    return null;
  if (state.pendingSearch || state.pendingChoice || state.pendingConfirm) return null;
  if (['Slowking', 'Slowpoke'].includes(side.active.card.name) || !freeRetreat(state, me))
    return null;
  const ready = (at: GameState, slot: number) => !!seekIndex(swapIn(at, me, slot), me);
  for (const [slot, pokemon] of side.bench.entries()) {
    const steps: Action[] = [];
    let at = state;
    if (pokemon.card.name === 'Slowpoke') {
      const king = side.hand.find(
        (id) => CARD_DB[id].name === 'Slowking' && canEvolve(state, me, id, slot),
      );
      if (!king) continue;
      const evolve: Action = { type: 'Evolve', player: me, cardId: king, target: slot };
      at = applyAction(state, evolve);
      if (at === state) continue;
      steps.push(evolve);
    } else if (pokemon.card.name !== 'Slowking') continue;
    if (!ready(at, slot)) {
      const attach = pivotEnergy(at, me, slot);
      // Wondrous Patch (a Psychic Energy from the discard pile) first, when the attachment alone isn't enough (game 93
      // of slk-drg-on: a Benched Slowking with a Boomerang, Patch, Academy at Night and Kyurem in hand).
      const withPatch = attach ? null : patched(at, me, slot);
      const then = withPatch && !ready(withPatch, slot) ? pivotEnergy(withPatch, me, slot) : null;
      if (attach) {
        at = applyAction(at, attach);
        steps.push(attach);
      } else if (withPatch && (ready(withPatch, slot) || then)) {
        steps.push({ type: 'UseTrainer', player: me, cardId: inHand(at, me, 'Wondrous Patch')! });
        at = then ? applyAction(withPatch, then) : withPatch;
        if (then) steps.push(then);
      } else continue;
    }
    const plan = stackPlan(swapIn(at, me, slot), me);
    if (!plan || plan.target.outcome.prizes + 1 <= linePrizes) continue;
    if (retreatUnavailableReason(state, me, slot) !== null) continue;
    return { slot, steps };
  }
  return null;
}

/**
 * The owner (2026-12-25): a Slowking never comes up from the Bench for a blind Seek Inspiration, only once a copy target
 * is on top or can be put there this turn. (In 32 games it came up blind 6 times for 0.03 to 0.24 Prizes, took none, and
 * usually fell next turn with its 2 Energy.) One with another attack (Super Psy Bolt) comes up as before, and one that is
 * already Active still Seeks.
 */
export function blindSeekUp(state: GameState, me: PlayerId, slot: number): boolean {
  if (state.players[me].bench[slot]?.card.name !== 'Slowking') return false;
  const up = swapIn({ ...state, pendingSearch: null, pendingChoice: null }, me, slot);
  if (!seekIndex(up, me) || usableAttacks(up, me).some((entry) => entry.attack.name !== SEEK))
    return false;
  const top = knownTop(up, me);
  if (top && isTarget(top) && valueOf(up, me, top)) return false;
  return stackPlan(up, me) === null;
}

/** The Energy from the hand that lets the Benched Slowking at this slot Seek once Active (Telepathic last). */
function pivotEnergy(state: GameState, me: PlayerId, slot: number): Action | null {
  const quiet = readyAttach(state, me, slot);
  if (quiet || state.turnFlags.energyAttached) return quiet;
  // (Telepathic's search shuffles the deck, but before the stack is made.)
  const telepathic = state.players[me].hand.find(
    (id) => CARD_DB[id].name === 'Telepathic Psychic Energy',
  );
  if (!telepathic) return null;
  const attach: Action = { type: 'AttachEnergy', player: me, cardId: telepathic, target: slot };
  const after = applyAction(state, attach);
  if (after === state) return null;
  const done = { ...after, pendingSearch: null };
  return seekIndex(swapIn(done, me, slot), me) ? attach : null;
}

/**
 * Surfer out of a stuck Active Slowking (it can't Seek Inspiration this turn, nor pay its retreat: Trifrost took its
 * Energy) into Kangaskhan, which then draws with Run Errand and retreats for free into the next attacker. Not with
 * Lillie's to play instead.
 */
function surferUnstick(state: GameState, me: PlayerId, played = false): number | null {
  const side = state.players[me];
  const active = side.active;
  if (!active || active.card.name !== 'Slowking' || state.turnFlags.attacked) return null;
  if (state.turnFlags.abilitiesUsed.includes('name:Run Errand')) return null;
  if (!played && (!inHand(state, me, 'Surfer') || inHand(state, me, "Lillie's Determination")))
    return null;
  if (canSeek({ ...state, pendingChoice: null }, me)) return null;
  if (retreatCostOf(state, me, active).cost <= active.energyCards.length) return null;
  const slot = side.bench.findIndex((p) => p.card.name === 'Mega Kangaskhan ex');
  return slot >= 0 ? slot : null;
}

/**
 * Switch out of a stuck Active Slowking into Kangaskhan, as Surfer does (`surferUnstick`): Kangaskhan draws with Run
 * Errand, the Benched Slowking can take Wondrous Patch, and Kangaskhan retreats for free (game 9: a Slowking sat
 * three turns on 1 Energy with Switch in hand). Lillie's can still be played after the draw.
 */
export function switchUnstick(state: GameState, me: PlayerId): number | null {
  const side = state.players[me];
  const active = side.active;
  if (!active || active.card.name !== 'Slowking' || state.turnFlags.attacked) return null;
  if (state.turnFlags.abilitiesUsed.includes('name:Run Errand')) return null;
  if (canSeek({ ...state, pendingChoice: null }, me)) return null;
  if (retreatCostOf(state, me, active).cost <= active.energyCards.length) return null;
  const slot = side.bench.findIndex((p) => p.card.name === 'Mega Kangaskhan ex');
  return slot >= 0 ? slot : null;
}

/** Mega Kangaskhan ex is Active with Run Errand unused, and the turn's retreat still to make. */
const errandLeft = (state: GameState, me: PlayerId): boolean =>
  state.players[me].active?.card.name === 'Mega Kangaskhan ex' &&
  !state.turnFlags.retreated &&
  !state.turnFlags.abilitiesUsed.includes('name:Run Errand');

/**
 * Surfer ahead of Run Errand: it draws up to 5 cards, so with a small hand it goes first, and Kangaskhan comes back in for
 * free (Latias ex) for its 2. After Run Errand the hand was too big for Surfer, and the turn ended with it unplayed
 * (Slowking vs Mega Excadrill games 1 and 2). Not with Lillie's to play instead, nor a Seek to make.
 */
export function surferBeforeErrand(state: GameState, me: PlayerId): Action | null {
  if (!errandLeft(state, me) || inHand(state, me, "Lillie's Determination")) return null;
  if (!state.players[me].bench.some((p) => p.card.name === 'Latias ex')) return null;
  if (setupPlan(state, me) || idleSurfer(state, me) === null) return null;
  return { type: 'UseTrainer', player: me, cardId: inHand(state, me, 'Surfer')! };
}

/**
 * Surfer as the turn's draw: no other Supporter played, the Active can't attack, and the hand is down to 4 cards or
 * fewer (it draws 2 or more). It brings in Kangaskhan while Run Errand is unused, else a Pokemon that attacks from
 * the Active Spot (Slowking first), else the one that gives up the fewest Prizes, most HP first. Held, it went unplayed
 * on 36 of 300 games' turns that ended with no attack (30 of them lost).
 */
export function idleSurfer(state: GameState, me: PlayerId, played = false): number | null {
  const side = state.players[me];
  if (state.turn !== me || state.turnFlags.attacked || !side.active || side.bench.length === 0)
    return null;
  if (!played) {
    const surfer = inHand(state, me, 'Surfer');
    if (state.turnFlags.supporterPlayed || !surfer || !canPlayTrainer(state, me, surfer))
      return null;
    if (side.hand.length > 4 || side.deck.length < 6) return null;
  }
  const free = { ...state, pendingChoice: null, pendingSearch: null };
  const latiasAt = side.bench.findIndex((p) => p.card.name === 'Latias ex');
  if (latiasAt >= 0 && errandLeft(state, me)) return latiasAt;
  // (Slowpoke's own attacks don't count: game 4 of slk22-luc-base, turn 3, used Dangle Tail on an empty discard pile and
  // kept the Surfer that draws 3. Nor a blind Seek Inspiration from behind a free retreat: the Pokemon Surfer brings up
  // steps back into the same Slowking, with the cards drawn.)
  const attacks = usableAttacks(free, me);
  const poke = side.active.card.name === 'Slowpoke';
  if (attacks.some((entry) => attackOutcome(free, me, entry).prizes >= 1)) return null;
  if (side.active.card.name === 'Slowking' && attacks.length > 0) {
    if (state.turnFlags.retreated || knownTopCards(state, me).some(isTarget)) return null;
    const at = (name: string) => side.bench.findIndex((p) => p.card.name === name);
    const latias = at('Latias ex');
    const slot =
      latias < 0 ? -1 : at('Mega Kangaskhan ex') >= 0 ? at('Mega Kangaskhan ex') : latias;
    return slot >= 0 ? slot : null;
  }
  if (attacks.length > 0 && !poke) return null;
  const seats = side.bench.map((p, slot) => ({ p, slot }));
  const blindUp = seats.filter(({ slot }) => blindSeekUp(free, me, slot)).map(({ slot }) => slot);
  const stays = state.turnFlags.retreated || !side.bench.some((p) => p.card.name === 'Latias ex');
  const pick = (blind: number[]): number => {
    // (A Slowking ready to Seek comes up itself when Kangaskhan couldn't step back out for it: game 35 of slk22-drg-base,
    // turn 10, brought Kangaskhan in with no Latias ex, drew Metagross and had to end the turn.)
    const king = seats.find(
      ({ p, slot }) =>
        p.card.name === 'Slowking' &&
        !!seekIndex(swapIn(free, me, slot), me) &&
        !blind.includes(slot),
    );
    if (stays && king) return king.slot;
    if (!state.turnFlags.abilitiesUsed.includes('name:Run Errand')) {
      const drawer = seats.find(({ p }) => p.card.name === 'Mega Kangaskhan ex');
      if (drawer) return drawer.slot;
    }
    const ready = seats
      .filter(
        ({ slot }) =>
          usableAttacks(swapIn(free, me, slot), me).length > 0 && !blind.includes(slot),
      )
      .sort((a, b) => Number(b.p.card.name === 'Slowking') - Number(a.p.card.name === 'Slowking'));
    if (ready.length > 0) return ready[0].slot;
    return [...seats].sort(
      (a, b) =>
        Number(blind.includes(a.slot)) - Number(blind.includes(b.slot)) ||
        (a.p.card.prizeValue ?? 1) - (b.p.card.prizeValue ?? 1) ||
        remainingHp(b.p) - remainingHp(a.p),
    )[0].slot;
  };
  const instead = pick(blindUp);
  // With Academy at Night at hand Surfer's draw can still find what to stack. The owner (2026-12-25): a Slowking comes up
  // on that chance only when desperate, when they would win on the board otherwise: their attack takes their last Prizes
  // from whoever Surfer brings instead, and with a free retreat (Latias ex) from every other Pokemon that could stand there.
  if (blindUp.length === 0 || blindUp.includes(instead) || !academy(free, me)) return instead;
  const fronts = stays
    ? [side.bench[instead]]
    : [side.active, ...seats.filter(({ slot }) => !blindUp.includes(slot)).map(({ p }) => p)];
  const theirs = state.players[other(me)].prizes.length;
  const loses = (p: PokemonInPlay) =>
    knockOutPrizes(free, p) >= theirs && threatTo(free, me, p) >= remainingHp(p, free);
  return fronts.every(loses) ? blindUp[0] : instead;
}

/**
 * The spot of a Slowpoke that a Slowking fetched now (Poké Pad, Ultra Ball) turns into a Seek Inspiration into a stack
 * this turn: evolved, with this turn's Energy, Active or Benched behind an Active that retreats for free. Null when
 * there is none, or a Slowking is already in hand or play. `played` is the search card already played (its search
 * pending). Game 9 of slk-exc0 held Ultra Ball with a charged Benched Slowpoke and Ciphermaniac's in hand, and stacked a
 * Slowking for next turn instead of Trifrost now.
 */
function kingSpot(
  state: GameState,
  me: PlayerId,
  played: string | null,
  linePrizes = -1,
): 'active' | number | null {
  const side = state.players[me];
  if (state.turn !== me || state.turnFlags.attacked || !side.active) return null;
  if (isSlowkingIn(side) || side.hand.some((id) => CARD_DB[id].name === 'Slowking')) return null;
  // (The search shuffles the deck: a known top card is lost.)
  if (knownTopCards(state, me).length > 0) return null;
  const king = side.deck.find((id) => CARD_DB[id].name === 'Slowking');
  if (!king) return null;
  // (One copy: the ids are the card's, so a second Poké Pad has the same one; game 79 of slk-exc-c lost it here.)
  const hand = side.hand.slice();
  if (played && hand.includes(played)) hand.splice(hand.indexOf(played), 1);
  hand.push(king);
  const deck = side.deck.slice();
  deck.splice(deck.indexOf(king), 1);
  const fetched = {
    ...state,
    pendingSearch: null,
    pendingChoice: null,
    players: { ...state.players, [me]: { ...side, hand, deck } },
  };
  const spots: ('active' | number)[] = [
    'active',
    ...(freeRetreat(state, me) && !state.turnFlags.retreated
      ? side.bench.map((_, slot) => slot)
      : []),
  ];
  for (const spot of spots) {
    const pokemon = spot === 'active' ? side.active : side.bench[spot];
    if (pokemon.card.name !== 'Slowpoke' || !canEvolve(fetched, me, king, spot)) continue;
    const evolved = applyAction(fetched, {
      type: 'Evolve',
      player: me,
      cardId: king,
      target: spot,
    });
    if (evolved === fetched) continue;
    const at = spot === 'active' ? evolved : swapIn(evolved, me, spot);
    const plan = canSeek(at, me) ? stackPlan(at, me) : null;
    if (plan && plan.target.outcome.prizes + 1 > linePrizes) return spot;
  }
  return null;
}

/**
 * Poké Pad (no discards), else Ultra Ball, for the Slowking that Seeks this turn (`kingSpot`). With `linePrizes` (the
 * turn's Knock Out line), only for a stack that takes as many Prizes or more: asked before the turn's retreat too, which
 * put Latias ex's free retreat into a bare Slowpoke before the Slowking came (game 79 of slk-exc-c).
 */
export function kingNow(state: GameState, me: PlayerId, linePrizes = -1): Action | null {
  if (state.pendingSearch || state.pendingChoice) return null;
  const side = state.players[me];
  // Ahead of the line (`linePrizes` given), not before Run Errand's draw: it may draw the Slowking.
  const errand = side.active?.card.abilities?.findIndex((a) => a.name === 'Run Errand') ?? -1;
  if (
    linePrizes >= 0 &&
    errand >= 0 &&
    applyAction(state, {
      type: 'UseAbility',
      player: me,
      target: 'active',
      abilityIndex: errand,
    }) !== state
  )
    return null;
  const pad = inHand(state, me, 'Poké Pad');
  const ball = inHand(state, me, 'Ultra Ball');
  const card = pad ?? (ball && side.hand.length >= 3 ? ball : undefined);
  if (!card || kingSpot(state, me, card, linePrizes) === null) return null;
  return { type: 'UseTrainer', player: me, cardId: card };
}

/**
 * The stack's first move when it is a Secret Box or an Ultra Ball: played at once, while the hand still pays their
 * discards (game 171 of slk-luc-d benched Kangaskhan and attached an Energy first, and Secret Box, short of 3 cards to
 * discard, couldn't be played). Not when its discards would take the Energy the Seek still needs: the attachment goes
 * first then. Nothing goes on top of the deck yet: Academy at Night and Ciphermaniac's wait.
 */
export function stackFetch(state: GameState, me: PlayerId): Action | null {
  if (knownTopCards(state, me).some(isTarget)) return null;
  const move = stackPlan(state, me)?.move;
  if (
    move?.type !== 'UseTrainer' ||
    !['Secret Box', 'Ultra Ball'].includes(CARD_DB[move.cardId].name)
  )
    return null;
  return keepsEnergy(state, me, move.cardId) ? move : null;
}

/** The next move toward a stacked Seek Inspiration, as the last moves before the attack. */
export function stackMove(state: GameState, me: PlayerId): Action | null {
  if (surferSlot(state, me) !== null || surferUnstick(state, me) !== null) {
    return { type: 'UseTrainer', player: me, cardId: inHand(state, me, 'Surfer')! };
  }
  const setup = setupPlan(state, me);
  if (setup) return { type: 'UseTrainer', player: me, cardId: inHand(state, me, CIPHER)! };
  // (Only a copy target already known on top is kept: any other known card goes with the stack's search. Game 167 of
  // slk-hon-b Seeked blind with Ciphermaniac's in hand and Kyurem worth 3 Prizes, over a Lillie's it had put on top.)
  const kept = (id: string) => isTarget(id) && valueOf(state, me, id) !== null;
  if (!seekIndex(state, me) || knownTopCards(state, me).some(kept)) return null;
  return stackPlan(state, me)?.move ?? null;
}

/**
 * A Supporter held back for the turn's stack: Lillie's would shuffle its pieces away, or take Ciphermaniac's place.
 */
export function heldForStack(state: GameState, me: PlayerId, cardId: string): boolean {
  const card = CARD_DB[cardId];
  // Sacred Ash shuffles the discard pile's Pokemon into the deck: not while Night Stretcher is to take one for the
  // stack (game 265 of slk-luc-d shuffled the Meowth ex that fetches Ciphermaniac's).
  if (card.name === 'Sacred Ash') {
    const move = stackPlan(state, me)?.move;
    return move?.type === 'UseTrainer' && CARD_DB[move.cardId].name === 'Night Stretcher';
  }
  if (!card.subtypes?.includes('Supporter') || card.name === CIPHER) return false;
  if (card.name !== 'Surfer' && surferPlan(state, me) !== null) return true;
  if (setupPlan(state, me)) return true;
  // Any stack this turn: its pieces are in hand (Academy at Night and Metagross went into the deck with Lillie's,
  // and Seek Inspiration copied nothing), or the stack needs Ciphermaniac's as the turn's Supporter.
  return stackPlan(state, me) !== null;
}

/**
 * The Basic Psychic Energy in the discard pile that Night Stretcher takes back instead of a copy target: the one Energy a
 * Slowking in play is still missing to Seek Inspiration this turn or next. The owner (2026-12-25), over their rule that
 * Night Stretcher is for copy targets, which stands otherwise. Against Mega Lucario (seed 1019, turn 6) the Active Slowking
 * had only a Telepathic Psychic Energy to come, Night Stretcher took a Kyurem, and the next turn had no second Energy.
 * Null when no Slowking that lasts until then is short, or the hand, a Wondrous Patch (from the Bench) or Powerglass (Active) brings it.
 */
export function seekEnergyBack(state: GameState, me: PlayerId): string | null {
  const { active, bench, hand, discard } = state.players[me];
  const psychics = discard.filter((id) => CARD_DB[id].name === 'Psychic Energy');
  const held = hand.filter((id) => CARD_DB[id].supertype === 'Energy');
  const patches = hand.filter((id) => CARD_DB[id].name === 'Wondrous Patch').length;
  let missing = false;
  for (const [index, king] of [active, ...bench].entries()) {
    if (king?.card.name !== 'Slowking') continue;
    const glass = king.tools.some((id) => CARD_DB[id].name === 'Powerglass') ? 1 : 0;
    const back = psychics.slice(0, index === 0 ? glass : patches);
    const seeks = (energy: string[]) =>
      hasEnergyToAttack(state, { ...king, energyCards: [...king.energyCards, ...back, ...energy] });
    if (seeks(held)) return null;
    // (One Energy a turn: this turn's from the hand, and this one next turn.)
    const now = state.turnFlags.energyAttached ? [] : held.slice(0, 1);
    if (psychics.length <= back.length || !seeks([...now, psychics[0]])) continue;
    // (An Active that falls first has no next turn: the attachment goes on the Bench then too.)
    const thisTurn = !state.turnFlags.energyAttached && seeks([psychics[0]]);
    if (index === 0 && !thisTurn && threatTo(state, me, king) >= remainingHp(king, state)) continue;
    missing = true;
  }
  return missing ? psychics[0] : null;
}

/** Surfer's Slowking, Academy at Night's card, Night Stretcher's card or the copied attack, for the stack. */
export function stackChoice(state: GameState, me: PlayerId, choice: PendingChoice): Action | null {
  const before = { ...state, pendingChoice: null };
  const pick = (index: number): Action | null =>
    index >= 0 ? { type: 'ResolveChoice', player: me, picks: [index] } : null;
  if (choice.handler === 'attachFromDiscard' && choice.source === 'Wondrous Patch') {
    // The Benched Slowking that Surfer brings in next (see `surferPlan`), or that retreats in (`seekPivot`).
    const slots = choice.options.flatMap((o, index) =>
      o.kind === 'pokemon' ? [{ o, index }] : [],
    );
    for (const { o, index } of slots) {
      if (o.kind !== 'pokemon' || o.slot === 'active') continue;
      const done = applyAction(state, { type: 'ResolveChoice', player: me, picks: [index] });
      const next = surferPlan(done, me);
      if (next && next.slot === o.slot && next.prep?.type !== 'UseTrainer') return pick(index);
      const pivot = pivotPlan(done, me, -1);
      if (pivot && pivot.slot === o.slot && !pivot.steps.some((s) => s.type === 'UseTrainer'))
        return pick(index);
    }
  }
  if (choice.handler === 'surferSwitch') {
    // (Surfer has been played: the slot is read as before it.)
    const unplayed = { ...before, turnFlags: { ...state.turnFlags, supporterPlayed: false } };
    const slot =
      surferSlot(unplayed, me, true) ??
      surferUnstick(unplayed, me, true) ??
      idleSurfer(unplayed, me, true);
    return slot === null
      ? null
      : pick(choice.options.findIndex((o) => o.kind === 'pokemon' && o.slot === slot));
  }
  if (choice.source === 'Night Stretcher') {
    const energy = seekEnergyBack(before, me);
    if (energy) return pick(choice.options.findIndex((o) => o.kind === 'discard' && o.cardId === energy));
  }
  if (!isSlowkingActive(state, me) && choice.handler !== 'copyAttack') return null;
  if (choice.handler === 'academyAtNight') {
    const [best] = targets(before, me, ['hand']);
    return best
      ? pick(choice.options.findIndex((o) => o.kind === 'hand' && o.cardId === best.cardId))
      : null;
  }
  if (choice.source === 'Night Stretcher') {
    const [best] = targets(before, me, ['discard']);
    if (best)
      return pick(
        choice.options.findIndex((o) => o.kind === 'discard' && o.cardId === best.cardId),
      );
    if (!meowthWanted(before, me, 'Night Stretcher')) return null;
    return pick(
      choice.options.findIndex(
        (o) => o.kind === 'discard' && CARD_DB[o.cardId].name === 'Meowth ex',
      ),
    );
  }
  if (choice.handler === 'copyAttack' && state.players[me].active?.card.name === 'Slowking') {
    const index = choice.options.findIndex(
      (o) =>
        o.kind === 'attack' &&
        CARD_DB[o.cardId].attacks?.[o.attackIndex]?.name === 'Destined Fight',
    );
    if (index < 0) return null;
    const destined = destinedOutcome(before, me);
    const plain = copyOutcome(before, me, (choice.options[index] as { cardId: string }).cardId);
    return destined && compareOutcomes(destined, plain) > 0 ? pick(index) : null;
  }
  return null;
}

/**
 * What a search played for the stack takes: the copy target (Poké Pad, Ultra Ball), and for Ciphermaniac's a
 * second card under it, drawn next turn.
 */
export function stackSearch(
  state: GameState,
  me: PlayerId,
  search: PendingSearch,
  choices: { index: number; cardId: string; valid: boolean }[],
): Action | null {
  if (search.source === CIPHER && !canSeek(state, me))
    return setupSearch(state, me, choices) ?? idleSearch(state, me, choices);
  // The Slowking that Seeks this turn (`kingNow`).
  if (['Poké Pad', 'Ultra Ball'].includes(search.source) && kingSpot(state, me, null) !== null) {
    const king = choices.find((c) => c.valid && CARD_DB[c.cardId].name === 'Slowking');
    if (king) return { type: 'ResolveSearch', player: me, picks: [king.index] };
  }
  if (!canSeek(state, me)) return null;
  if (search.source === 'Secret Box') return boxSearch(state, me, choices);
  const before = { ...state, pendingSearch: null };
  // Meowth ex's Ciphermaniac's (`meowthRoute`): played for it, or Ultra Ball fetching it with no Academy at Night.
  if (
    search.source === 'Last-Ditch Catch' &&
    !state.turnFlags.supporterPlayed &&
    targets(before, me, ['deck']).some((t) => t.outcome.prizes >= 1)
  ) {
    const cipher = choices.find((c) => c.valid && CARD_DB[c.cardId].name === CIPHER);
    if (cipher) return { type: 'ResolveSearch', player: me, picks: [cipher.index] };
  }
  if (search.source === 'Ultra Ball' && meowthWanted(before, me, 'Ultra Ball')) {
    const meowth = choices.find((c) => c.valid && CARD_DB[c.cardId].name === 'Meowth ex');
    if (meowth) return { type: 'ResolveSearch', player: me, picks: [meowth.index] };
  }
  if (![CIPHER, 'Poké Pad', 'Ultra Ball'].includes(search.source)) return null;
  // Into the hand it needs Academy at Night to stack it this turn; without, the general order picks (a Slowking for the
  // Bench: sk0-lop game 26, turn 9 held Poke Pad because it would take Kyurem).
  if (search.source !== CIPHER && !academy(before, me)) return null;
  const [best] = targets(before, me, ['deck']);
  const first = best && choices.find((c) => c.valid && c.cardId === best.cardId);
  if (!first) return null;
  if (search.source !== CIPHER) return { type: 'ResolveSearch', player: me, picks: [first.index] };
  const second =
    missing(state, me)
      .map((name) =>
        choices.find((c) => c.valid && c.index !== first.index && CARD_DB[c.cardId].name === name),
      )
      .find(Boolean) ?? choices.find((c) => c.valid && c.index !== first.index);
  return second ? { type: 'ResolveSearch', player: me, picks: [first.index, second.index] } : null;
}

/**
 * What an idle Ciphermaniac's puts on top (`idleCipher`), drawn next turn first: an Energy when the hand has none,
 * the Slowking line's next piece, then Lillie's.
 */
function idleWants(state: GameState, me: PlayerId): string[] {
  const side = state.players[me];
  const hand = side.hand.map((id) => CARD_DB[id]);
  const inPlay = [side.active, ...side.bench].filter(Boolean).map((p) => p!.card.name);
  const wants: string[] = [];
  // With 2 cards or fewer in hand, Lillie's (8 cards) on top first.
  if (side.hand.length <= 2) wants.push("Lillie's Determination");
  if (!hand.some((card) => card.supertype === 'Energy'))
    wants.push('Psychic Energy', 'Boomerang Energy');
  // A Slowpoke first with none in play, even with a Slowking in hand (game 1 of seed 8001 put Lillie's on top there).
  if (!inPlay.includes('Slowking') && !inPlay.includes('Slowpoke')) wants.push('Slowpoke');
  else if (!inPlay.includes('Slowking') && !hand.some((card) => card.name === 'Slowking'))
    wants.push('Slowking');
  wants.push("Lillie's Determination");
  return [...new Set(wants)];
}

/** A deck with Slowking in it: the idle plays want the Slowking line's cards. */
const slowkingDeck = (side: GameState['players'][PlayerId]): boolean =>
  isSlowkingIn(side) ||
  [...side.deck, ...side.hand, ...side.discard, ...side.prizes].some(
    (id) => CARD_DB[id].name === 'Slowking',
  );

/**
 * Ciphermaniac's on a turn that plays no other Supporter and can't Seek Inspiration, with no stack or setup to make
 * (`setupPlan`): the cards the board misses go on top for next turn. Holding it lost: 76 of the 99 turns that ended
 * with Ciphermaniac's the only Supporter in hand, unplayed and with no attack, were in lost games (300 games).
 */
export function idleCipher(state: GameState, me: PlayerId): Action | null {
  const side = state.players[me];
  if (state.turn !== me || state.turnFlags.attacked || state.turnFlags.supporterPlayed) return null;
  if (state.turnNumber === 1 || side.deck.length < 6) return null;
  if (!slowkingDeck(side)) return null;
  const cipher = inHand(state, me, CIPHER);
  if (!cipher || !canPlayTrainer(state, me, cipher)) return null;
  // Seek Inspiration would discard the top card; a known top card is kept.
  // (A single known card is drawn next turn anyway.)
  if (seekIndex(state, me) || knownTopCards(state, me).length > 1) return null;
  return { type: 'UseTrainer', player: me, cardId: cipher };
}

/**
 * Ultra Ball for Mega Kangaskhan ex (the plan's first pick while none is in play) when the Active retreats into it for
 * free and Run Errand is unused this turn, whatever it discards: the plan keeps Powerglass, Boomerang and Telepathic
 * from Ultra Ball, so it was held with only those to discard (games 85 and 239 of the tuning set, turn 1 going second,
 * with a Meowth ex or a Zeraora Active and Latias ex on the Bench).
 */
export function errandBall(state: GameState, me: PlayerId): Action | null {
  const side = state.players[me];
  if (state.turn !== me || state.turnFlags.attacked || state.turnFlags.retreated || !side.active)
    return null;
  if (!slowkingDeck(side) || state.turnFlags.abilitiesUsed.includes('name:Run Errand')) return null;
  const kanga = (id: string) => CARD_DB[id].name === 'Mega Kangaskhan ex';
  if ([side.active, ...side.bench].some((p) => kanga(p.card.id)) || side.hand.some(kanga))
    return null;
  if (!side.deck.some(kanga) || side.bench.length >= side.benchLimit || !freeRetreat(state, me))
    return null;
  // Not when the plan keeps it off the Bench now (`benchOnly`).
  const plan = planFor(state, me);
  const rule = plan?.benchOnly?.find((entry) => entry.card === 'Mega Kangaskhan ex');
  if (plan && rule?.when && !holds(state, me, plan, rule.when)) return null;
  // Not off an Active that attacks this turn, nor over a known top card (Ultra Ball shuffles the deck).
  if (usableAttacks(state, me).length > 0 || knownTopCards(state, me).length > 0) return null;
  const ball = inHand(state, me, 'Ultra Ball');
  if (!ball || !canPlayTrainer(state, me, ball) || side.hand.length < 3) return null;
  return { type: 'UseTrainer', player: me, cardId: ball };
}

/** Ciphermaniac's played idle (`idleCipher`): the board's wants on top, then a copy target under them. */
function idleSearch(
  state: GameState,
  me: PlayerId,
  choices: { index: number; cardId: string; valid: boolean }[],
): Action | null {
  if (!slowkingDeck(state.players[me])) return null;
  const picks: number[] = [];
  const take = (found: { index: number } | undefined) => {
    if (found && picks.length < 2 && !picks.includes(found.index)) picks.push(found.index);
  };
  for (const name of idleWants({ ...state, pendingSearch: null }, me)) {
    if (picks.length === 2) break;
    const already = picks.map((i) => CARD_DB[choices.find((c) => c.index === i)!.cardId].name);
    // One Energy is enough.
    if (name === 'Boomerang Energy' && already.includes('Psychic Energy')) continue;
    take(
      choices.find((c) => c.valid && !picks.includes(c.index) && CARD_DB[c.cardId].name === name),
    );
  }
  take(choices.find((c) => c.valid && !picks.includes(c.index) && isTarget(c.cardId)));
  // Then any cards, up to the 2 Ciphermaniac's takes (seed 1064 had none of the wants or targets left in the deck).
  for (const c of choices) if (c.valid) take(c);
  return picks.length > 0 ? { type: 'ResolveSearch', player: me, picks } : null;
}

/** Ciphermaniac's for next turn (`setupPlan`): the card drawn next turn on top, the copy target under it. */
function setupSearch(
  state: GameState,
  me: PlayerId,
  choices: { index: number; cardId: string; valid: boolean }[],
): Action | null {
  const setup = setupPlan({ ...state, pendingSearch: null }, me, true);
  if (!setup) return null;
  const under = choices.find((c) => c.valid && c.cardId === setup.target.cardId);
  if (!under) return null;
  const top =
    setup.draw
      .map((name) =>
        choices.find((c) => c.valid && c.index !== under.index && CARD_DB[c.cardId].name === name),
      )
      .find(Boolean) ??
    choices.find((c) => c.valid && c.index !== under.index && !isTarget(c.cardId));
  return top ? { type: 'ResolveSearch', player: me, picks: [top.index, under.index] } : null;
}

/**
 * The user: Ciphermaniac's second card is whatever the board is missing.
 * shortcut: a fixed order (Academy, Slowking, Psychic Energy, Lillie's); upgrade to the board's wants if it misjudges.
 */
function missing(state: GameState, me: PlayerId): string[] {
  const side = state.players[me];
  const has = (name: string) => side.hand.some((id) => CARD_DB[id].name === name);
  const inPlay = [side.active, ...side.bench].filter(Boolean).map((p) => p!.card.name);
  const wants: string[] = [];
  if (!(state.stadium && CARD_DB[state.stadium].name === ACADEMY) && !has(ACADEMY))
    wants.push(ACADEMY);
  if (inPlay.includes('Slowpoke') && !has('Slowking')) wants.push('Slowking');
  if (!has('Psychic Energy')) wants.push('Psychic Energy');
  wants.push("Lillie's Determination");
  return [...new Set(wants)];
}

/** Secret Box for the stack: one of each kind, the stack's pieces first, then the first the search offers. */
function boxSearch(
  state: GameState,
  me: PlayerId,
  choices: { index: number; cardId: string; valid: boolean }[],
): Action | null {
  const before = { ...state, pendingSearch: null };
  const [best] = targets(before, me, ['discard', 'deck']);
  if (!best) return null;
  const wants = boxWants(before, me, best);
  const picks = Object.entries(wants).flatMap(([kind, names]) => {
    const ofKind = choices.filter(
      (c) => c.valid && c.cardId !== best.cardId && trainerKind(CARD_DB[c.cardId]) === kind,
    );
    const pick =
      names.map((name) => ofKind.find((c) => CARD_DB[c.cardId].name === name)).find(Boolean) ??
      ofKind[0];
    return pick ? [pick.index] : [];
  });
  return picks.length > 0 ? { type: 'ResolveSearch', player: me, picks } : null;
}

/** How much an opponent's Pokemon matters to their plan: a main attacker, then the nearest stage below it. */
function importance(state: GameState, me: PlayerId, name: string): number {
  const plan = planFor(state, other(me));
  const line = plan && growsInto(plan, name);
  if (!line) return 99;
  return line.rank * 10 + (line.name === name ? 0 : preEvolutions(line.name).indexOf(name) + 1);
}

/**
 * How much an opponent's Pokemon's Ability still does (the user: Fezandipiti > Latias > Clefairy > Meowth): one
 * used each turn, then a lasting one for their side, then one against ours, then one used only when played, or none.
 */
function abilityRank(card: CardDef): number {
  const text = card.abilities?.map((ability) => ability.effect ?? '').join(' ') ?? '';
  if (!text || /when you play this Pokémon/i.test(text)) return 3;
  if (/once during your turn|as often as you like/i.test(text)) return 0;
  return /your opponent's/i.test(text) ? 2 : 1;
}

/** The copied attacks whose targets the user tie-breaks: Trifrost (3) and Thunder Raid (1 Benched ex). */
export const TIE_BROKEN = ['Trifrost', 'Thunder Raid'];

/**
 * Trifrost's and Thunder Raid's targets: Knock Outs (most Prizes first), then the rest; within each, the user's
 * tie-break: the opponent's important pieces (Drakloak in Dragapult, Riolu in Mega Lucario), then Abilities still
 * at work before dead ones, then the least HP left.
 */
export function copyTargetPicks(state: GameState, me: PlayerId, choice: PendingChoice): number[] {
  const slots = choice.options.flatMap((o) => (o.kind === 'pokemon' ? [o.slot] : []));
  const tier = (hit: { knockOut: boolean; damage: number; pokemon: PokemonInPlay }) =>
    hit.knockOut ? -(hit.pokemon.card.prizeValue ?? 1) : hit.damage === 0 ? 1 : 0;
  const worth = (pokemon: PokemonInPlay) =>
    importance(state, me, pokemon.card.name) * 10 + abilityRank(pokemon.card);
  return rankTargets(
    state,
    me,
    slots,
    Number(choice.data?.damage ?? 0),
    Boolean(choice.data?.noWeakness),
  )
    .sort((a, b) => tier(a) - tier(b) || worth(a.pokemon) - worth(b.pokemon))
    .slice(0, choice.min)
    .map((hit) => slots.indexOf(hit.slot));
}
