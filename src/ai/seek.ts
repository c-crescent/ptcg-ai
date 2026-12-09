import { CARD_DB } from '../cards/data';
import { stadiumEffectUnavailableReason } from '../engine/abilities';
import { canPlayTrainer, knockOutPrizes, other, trainerKind } from '../engine/actions';
import { remainingHp } from '../engine/damage';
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
import { attackOutcome, compareOutcomes, copyOutcome, knownTop, type Outcome } from './outcome';
import { growsInto, planFor, preEvolutions } from './plan';
import { usableAttacks } from './situation';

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
function targets(state: GameState, me: PlayerId, zones: Zone[]): Target[] {
  const side = state.players[me];
  const floor = otherBest(state, me);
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
  if (!canSeek(state, me)) return false;
  const name = CARD_DB[cardId].name;
  return [ACADEMY, 'Poké Pad', 'Ultra Ball', 'Night Stretcher', CIPHER, ...TARGETS].includes(name);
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
  return boxRoute(state, me, target);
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
  const hand = side.hand.filter((id) => id !== box).concat(fetched);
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

/**
 * Seek Inspiration once a copy target is on top: before anything else, so nothing draws or shuffles it away (the
 * user: nothing draws or shuffles after the stack).
 */
export function seekStacked(state: GameState, me: PlayerId): Action | null {
  if (!isSlowkingActive(state, me)) return null;
  const top = knownTop(state, me);
  if (!top || !TARGETS.includes(CARD_DB[top].name)) return null;
  const seek = seekIndex(state, me);
  return seek ? { type: 'Attack', player: me, attackIndex: seek.index } : null;
}

/**
 * The user: Surfer when Slowking has to come in from the Bench (not free: no Skyliner for a Stage 1). The Benched
 * Slowking that then stacks without a Supporter (Surfer is the turn's), ignoring what Surfer draws.
 */
function surferSlot(state: GameState, me: PlayerId, played = false): number | null {
  const side = state.players[me];
  if (!side.active || side.active.card.name === 'Slowking' || state.turnFlags.attacked) return null;
  if (!played && !inHand(state, me, 'Surfer')) return null;
  const slot = side.bench.findIndex((pokemon, index) => {
    if (pokemon.card.name !== 'Slowking') return false;
    const bench = side.bench.slice();
    bench[index] = side.active!;
    const swapped: GameState = {
      ...state,
      turnFlags: { ...state.turnFlags, supporterPlayed: true },
      players: { ...state.players, [me]: { ...side, active: pokemon, bench } },
    };
    return !!seekIndex(swapped, me) && !!stackPlan(swapped, me);
  });
  return slot >= 0 ? slot : null;
}

/** The next move toward a stacked Seek Inspiration, as the last moves before the attack. */
export function stackMove(state: GameState, me: PlayerId): Action | null {
  if (surferSlot(state, me) !== null) {
    return { type: 'UseTrainer', player: me, cardId: inHand(state, me, 'Surfer')! };
  }
  if (!seekIndex(state, me) || knownTop(state, me)) return null;
  return stackPlan(state, me)?.move ?? null;
}

/**
 * A Supporter held back because the turn's stack needs Ciphermaniac's (the user: Lillie's would take its place).
 */
export function heldForStack(state: GameState, me: PlayerId, cardId: string): boolean {
  const card = CARD_DB[cardId];
  if (!card.subtypes?.includes('Supporter') || card.name === CIPHER) return false;
  if (card.name !== 'Surfer' && surferSlot(state, me) !== null) return true;
  const plan = stackPlan(state, me);
  return plan?.move.type === 'UseTrainer' && CARD_DB[plan.move.cardId].name === CIPHER;
}

/** Surfer's Slowking, Academy at Night's card, Night Stretcher's card or the copied attack, for the stack. */
export function stackChoice(state: GameState, me: PlayerId, choice: PendingChoice): Action | null {
  const before = { ...state, pendingChoice: null };
  const pick = (index: number): Action | null =>
    index >= 0 ? { type: 'ResolveChoice', player: me, picks: [index] } : null;
  if (choice.handler === 'surferSwitch') {
    // (Surfer has been played: the slot is read as before it.)
    const unplayed = { ...before, turnFlags: { ...state.turnFlags, supporterPlayed: false } };
    const slot = surferSlot(unplayed, me, true);
    return slot === null
      ? null
      : pick(choice.options.findIndex((o) => o.kind === 'pokemon' && o.slot === slot));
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
    return best
      ? pick(choice.options.findIndex((o) => o.kind === 'discard' && o.cardId === best.cardId))
      : null;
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
  if (!canSeek(state, me)) return null;
  if (search.source === 'Secret Box') return boxSearch(state, me, choices);
  if (![CIPHER, 'Poké Pad', 'Ultra Ball'].includes(search.source)) return null;
  const [best] = targets({ ...state, pendingSearch: null }, me, ['deck']);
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
  return wants;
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
