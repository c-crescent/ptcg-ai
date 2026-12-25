import { CARD_DB, CARD_LIST } from '../cards/data';
import { isBasicEnergy } from '../engine/helpers';
import { abilitiesActive } from '../engine/passives';
import type { CardDef, PokemonInPlay } from '../engine/types';
import {
  applyAction,
  canAttachEnergy,
  canEvolve,
  canPlayBasicToBench,
  canPlayTrainer,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { attackBlock } from '../engine/lasting';
import type { GameState, PlayerId } from '../engine/types';
import { attackOutcome, compareOutcomes, type Outcome } from './outcome';
import { attackerRank, preEvolutions } from './plan';
import { usableAttacks } from './situation';
import { remainingHp } from '../engine/damage';
import { threatTo } from './threat';
import type { DeckStrategy } from './strategy/types';

/**
 * A main attacker that can attack this turn while the Active can't hit for much. The Knock Out search only sees turns
 * that take a Prize, and the plan's board holds an evolution back while its Basic has a place there, so a Mega Froslass
 * ex stayed in hand over an Active Snorunt with Water to attach (Starmie Froslass vs Mega Excadrill seed 1038 turn 7),
 * and a Mega in the deck stayed there with Ultra Ball in hand (seed 1014 turn 3).
 *
 * The steps tried: the turn's Energy, an evolution from the hand (or the one Ultra Ball finds), and a retreat.
 */

const ULTRA_BALL = 'Ultra Ball';
const HILDA = 'Hilda';
const CRISPIN = 'Crispin';
const CATCH = 'Last-Ditch Catch';
const NOTHING: Outcome = { prizes: 0, damage: 0 };
/** Less than this isn't worth a turn's cards; an Active that does it has no need of them. */
export const WORTH = 100;

type Slot = 'active' | number;

interface Strike {
  outcome: Outcome;
  steps: Action[];
  /** The cards a search has to find for it. */
  finds?: string[];
}

/** What the Active gets with the board as it is. */
function hitNow(state: GameState, me: PlayerId): Outcome {
  const { active } = state.players[me];
  if (!active || attackBlock(state, active) !== null) return NOTHING;
  return usableAttacks(state, me)
    .map((entry) => attackOutcome(state, me, entry))
    .reduce((top, next) => (compareOutcomes(next, top) > 0 ? next : top), NOTHING);
}

/**
 * A Mega Evolution among the plan's main attackers. (Other main attackers have turns of their own, which their plans'
 * tests hold: N's Zoroark ex comes up by Subjugating Chains, Honchkrow keeps Ignition Energy for a Knock Out.)
 */
const isMain = (plan: DeckStrategy, card: CardDef) =>
  attackerRank(plan, card.name) === 0 && !!card.tags?.includes('Mega');

const enough = (outcome: Outcome) => outcome.prizes > 0 || outcome.damage >= WORTH;

const energies = (state: GameState, me: PlayerId) =>
  state.turnFlags.energyAttached
    ? []
    : [...new Set(state.players[me].hand)].filter((id) => CARD_DB[id].supertype === 'Energy');

/** The Active hits hard enough this turn, with the turn's Energy from the hand if need be. */
export function activeHits(state: GameState, me: PlayerId): boolean {
  if (enough(hitNow(state, me))) return true;
  return energies(state, me).some((cardId) => {
    if (!canAttachEnergy(state, me, cardId, 'active')) return false;
    return enough(
      hitNow(
        applyAction(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' }),
        me,
      ),
    );
  });
}

/** The ways to a main attacker's attack from this board, evolving only with what is in hand. */
function strikes(state: GameState, me: PlayerId, plan: DeckStrategy, only?: string): Strike[] {
  const { active, bench, hand } = state.players[me];
  const found: Strike[] = [];
  const mains = [...new Set(hand)].filter((id) => isMain(plan, CARD_DB[id]));
  const slots: Slot[] = ['active', ...bench.map((_, index) => index)];
  for (const slot of slots) {
    const pokemon = slot === 'active' ? active : bench[slot];
    if (!pokemon) continue;
    const evolutions = mains.filter(
      (id) => (!only || CARD_DB[id].name === only) && canEvolve(state, me, id, slot),
    );
    const ways: (string | null)[] =
      !only && isMain(plan, pokemon.card) ? [null, ...evolutions] : evolutions;
    for (const evolution of ways) {
      for (const cardId of [null, ...energies(state, me)]) {
        const steps: Action[] = [];
        // (The Energy first: what pays for Ultra Ball or is shuffled away must not be it.)
        if (cardId) steps.push({ type: 'AttachEnergy', player: me, cardId, target: slot });
        if (evolution) steps.push({ type: 'Evolve', player: me, cardId: evolution, target: slot });
        let view = state;
        let legal = true;
        for (const step of steps) {
          if (step.type === 'AttachEnergy' && !canAttachEnergy(view, me, step.cardId, step.target))
            legal = false;
          const next = legal ? applyAction(view, step) : view;
          if (next === view || next.pendingChoice || next.pendingSearch) legal = false;
          if (!legal) break;
          view = next;
        }
        if (!legal) continue;
        if (slot !== 'active') {
          if (retreatUnavailableReason(view, me, slot) !== null) continue;
          const retreat: Action = { type: 'Retreat', player: me, benchIndex: slot };
          const up = applyAction(view, retreat);
          if (up === view || up.players[me].active?.instanceId !== pokemon.instanceId) continue;
          steps.push(retreat);
          view = up;
        }
        const outcome = hitNow(view, me);
        if (enough(outcome)) found.push({ outcome, steps });
      }
    }
  }
  return found;
}

/** (The better attack, then the fewer cards, then an Energy that stays on.) */
const better = (a: Strike, b: Strike) =>
  compareOutcomes(b.outcome, a.outcome) ||
  a.steps.length - b.steps.length ||
  passing(a) - passing(b);
const passing = (strike: Strike) =>
  Number(
    strike.steps.some(
      (step) => step.type === 'AttachEnergy' && CARD_DB[step.cardId].name === 'Ignition Energy',
    ),
  );

/** The board as if these cards had been found. */
const holding = (state: GameState, me: PlayerId, ids: string[], hand: string[]): GameState => ({
  ...state,
  pendingSearch: null,
  playZone: null,
  players: { ...state.players, [me]: { ...state.players[me], hand: [...hand, ...ids] } },
});

/** The main attackers in the deck that evolve from a Pokemon in play. */
function fetchable(state: GameState, me: PlayerId, plan: DeckStrategy): string[] {
  const { active, bench, deck } = state.players[me];
  const names = [active, ...bench].map((p) => p?.card.name);
  const seen = new Set<string>();
  return deck.filter((id) => {
    const card = CARD_DB[id];
    if (seen.has(card.name) || !isMain(plan, card)) return false;
    seen.add(card.name);
    return !!card.evolvesFrom && names.includes(card.evolvesFrom);
  });
}

/** What Hilda finds (an Evolution and an Energy) for an attack this turn. */
function hildaStrike(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  hand: string[],
): Strike | null {
  const energy = [
    ...new Set(state.players[me].deck.filter((id) => CARD_DB[id].supertype === 'Energy')),
  ];
  const [found] = fetchable(state, me, plan)
    .flatMap((id) => energy.map((cardId) => [id, cardId]))
    .flatMap((ids) =>
      strikes(holding(state, me, ids, hand), me, plan, CARD_DB[ids[0]].name).map((strike) => {
        // (An Energy the hand has already isn't what the search is for.)
        const used = strike.steps.some(
          (step) =>
            step.type === 'AttachEnergy' && step.cardId === ids[1] && !hand.includes(ids[1]),
        );
        return { ...strike, finds: used ? ids : [ids[0]] };
      }),
    )
    .sort(better);
  return found ?? null;
}

const MEOWTH = CARD_LIST.find((c) => c.name === 'Meowth ex')!;

/**
 * For a `meowthForEnergy` deck, the Supporter Last-Ditch Catch finds so that a main attacker attacks this turn: Crispin or
 * Hilda. `asked`: Meowth ex is on the Bench already. Not with the opponent's last 2 Prizes left: Meowth ex gives those up.
 * (Starmie Froslass vs Mega Lucario seed 250003, turns 6 and 8: a Mega Starmie ex without Energy passed twice with Ultra
 * Ball in hand. +11.1 ± 3.2 points in 99 playouts of turn 8, and Lillie's Determination by the same way +5.9 ± 2.4.)
 */
export function meowthEnergy(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  hand = state.players[me].hand,
  asked = false,
): string | null {
  if (!plan.meowthForEnergy || plannedElsewhere(plan) || state.turnNumber === 1) return null;
  const { deck, bench, benchLimit } = state.players[me];
  if (state.turnFlags.supporterPlayed || state.players[other(me)].prizes.length <= 2) return null;
  if (!asked) {
    if (bench.length >= benchLimit || state.turnFlags.abilitiesUsed.includes('group:Last-Ditch')) return null;
    if (!abilitiesActive(state, { card: MEOWTH } as PokemonInPlay)) return null;
    // (One of them in hand does it without Meowth ex.)
    if (hand.some((id) => CARD_DB[id].name === HILDA || CARD_DB[id].name === CRISPIN)) return null;
  }
  const supporter = (name: string) => deck.find((id) => CARD_DB[id].name === name);
  const crispin = supporter(CRISPIN);
  if (crispin && canPlayTrainer(holding(state, me, [crispin], hand), me, crispin)) {
    // (Crispin attaches one himself: the turn's attachment may be made already.)
    const open = { ...state, turnFlags: { ...state.turnFlags, energyAttached: false } };
    const basic = [...new Set(deck)].filter((id) => isBasicEnergy(id));
    if (basic.some((id) => strikes(holding(open, me, [id], hand), me, plan).length > 0)) return crispin;
  }
  const hilda = supporter(HILDA);
  if (hilda && canPlayTrainer(holding(state, me, [hilda], hand), me, hilda) && hildaStrike(state, me, plan, hand))
    return hilda;
  return null;
}

/** What Ultra Ball finds for an attack this turn; `spare`: the cards that pay for it are still to be discarded. */
function ballStrike(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  hand: string[],
  spare: number,
): Strike | null {
  const [found] = fetchable(state, me, plan)
    .flatMap((id) =>
      strikes(holding(state, me, [id], hand), me, plan, CARD_DB[id].name).map((strike) => ({
        ...strike,
        finds: [id],
      })),
    )
    // (Two cards besides the Energy that goes on pay for it.)
    .filter(
      ({ steps }) => hand.length - steps.filter((s) => s.type === 'AttachEnergy').length >= spare,
    )
    .sort(better);
  return found ?? null;
}

function bestStrike(state: GameState, me: PlayerId, plan: DeckStrategy): Strike | null {
  const [now] = strikes(state, me, plan).sort(better);
  if (now) return now;
  const { hand } = state.players[me];
  const without = (id: string) => hand.filter((_, index) => index !== hand.indexOf(id));
  const playable = (name: string) =>
    hand.find((id) => CARD_DB[id].name === name && canPlayTrainer(state, me, id));
  const ball = playable(ULTRA_BALL);
  const found = ball && ballStrike(state, me, plan, without(ball), 2);
  if (ball && found) {
    const at = found.steps.findIndex((step) => step.type === 'Evolve');
    const play: Action = { type: 'UseTrainer', player: me, cardId: ball };
    return { ...found, steps: [...found.steps.slice(0, at), play, ...found.steps.slice(at)] };
  }
  const hilda = playable(HILDA);
  const fetched = hilda && hildaStrike(state, me, plan, without(hilda));
  if (hilda && fetched)
    return {
      ...fetched,
      steps: [{ type: 'UseTrainer', player: me, cardId: hilda }, ...fetched.steps],
    };
  // Meowth ex, in hand or found with Ultra Ball, for the Supporter that has the Energy.
  const meowth = hand.find((id) => CARD_DB[id].name === MEOWTH.name);
  const outcome = { prizes: 0, damage: WORTH };
  if (meowth && canPlayBasicToBench(state, me, meowth) && meowthEnergy(state, me, plan))
    return { outcome, steps: [{ type: 'PlayBasicToBench', player: me, cardId: meowth }] };
  if (ball && !meowth && hand.length >= 3 && state.players[me].deck.some((id) => CARD_DB[id].name === MEOWTH.name)) {
    if (meowthEnergy(state, me, plan, without(ball)))
      return { outcome, steps: [{ type: 'UseTrainer', player: me, cardId: ball }] };
  }
  return null;
}

/**
 * Decks whose turns are planned elsewhere: a key attack (keyAttack.ts), a hand attacker, moved-up attackers (pivot.ts).
 */
const plannedElsewhere = (plan: DeckStrategy) =>
  !!(plan.keyAttack || plan.handAttack || plan.movedUpAttackers || plan.finderLoop);

/** The next step to a main attacker's attack this turn, when the Active can't hit for `WORTH`. */
export function strikeStep(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  if (state.turnNumber === 1 || plannedElsewhere(plan) || enough(hitNow(state, me))) return null;
  return bestStrike(state, me, plan)?.steps[0] ?? null;
}

/** The cards a search (Ultra Ball, Hilda) takes so that a main attacker attacks this turn, when nothing in hand does it. */
export function strikeFind(state: GameState, me: PlayerId, plan: DeckStrategy): string[] | null {
  const source = state.pendingSearch?.source;
  if (source !== ULTRA_BALL && source !== HILDA && source !== CATCH) return null;
  if (state.turnNumber === 1 || plannedElsewhere(plan)) return null;
  const board = { ...state, pendingSearch: null, playZone: null };
  if (enough(hitNow(board, me)) || strikes(board, me, plan).length > 0) return null;
  const { hand } = state.players[me];
  if (source === CATCH) {
    const supporter = meowthEnergy(board, me, plan, hand, true);
    return supporter ? [supporter] : null;
  }
  const found =
    source === HILDA ? hildaStrike(board, me, plan, hand) : ballStrike(board, me, plan, hand, 0);
  if (found?.finds) return found.finds;
  const meowth = state.players[me].deck.find((id) => CARD_DB[id].name === MEOWTH.name);
  return source === ULTRA_BALL && meowth && meowthEnergy(board, me, plan) ? [meowth] : null;
}

/**
 * For an `evolvesToSurvive` deck: the Active evolves into the main attacker in hand when their next attack Knocks it Out and
 * the Mega would live through it. The board's Snorunt kept Mega Froslass ex in hand, and Lillie's Determination shuffled it
 * away (Starmie Froslass vs Mega Lucario seed 250006, turn 7: +8.0 ± 6.3 points in 100 playouts).
 */
export function evolveToSurvive(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { active, hand } = state.players[me];
  if (!plan.evolvesToSurvive || !active || isMain(plan, active.card)) return null;
  if (threatTo(state, me, active) < remainingHp(active, state)) return null;
  for (const cardId of hand) {
    if (!isMain(plan, CARD_DB[cardId]) || !canEvolve(state, me, cardId, 'active')) continue;
    const evolve: Action = { type: 'Evolve', player: me, cardId, target: 'active' };
    const next = applyAction(state, evolve);
    const grown = next.players[me].active!;
    if (next !== state && threatTo(next, me, grown) < remainingHp(grown, next)) return evolve;
  }
  return null;
}

/**
 * An evolution that isn't an attacker (Froslass) onto a Basic a main attacker still grows from (Snorunt into Mega
 * Froslass ex), while no main attacker is in play: it waits when that Basic is the only one left, is Active, or has the
 * Energy. (Seed 1003 turn 4: Snorunt {Water} became Froslass, and the Mega Froslass ex drawn next had no Snorunt.)
 * A Stage 1 on the main attacker's own line isn't spent: it is the way there (Ivysaur to Mega Venusaur ex).
 */
export function spendsAttacker(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  target: Slot,
): boolean {
  const { name } = CARD_DB[cardId];
  if (plannedElsewhere(plan) || attackerRank(plan, name) !== null) return false;
  const { active, bench, hand, deck } = state.players[me];
  const all = [active, ...bench];
  const basic = target === 'active' ? active : bench[target];
  if (!basic || all.some((p) => p && isMain(plan, p.card))) return false;
  const grows = [...hand, ...deck].some((id) => {
    const line = isMain(plan, CARD_DB[id]) ? preEvolutions(CARD_DB[id].name) : [];
    return line.includes(basic.card.name) && !line.includes(name);
  });
  if (!grows) return false;
  return (
    target === 'active' ||
    basic.energyCards.length > 0 ||
    all.filter((p) => p?.card.name === basic.card.name).length === 1
  );
}

/**
 * The turn's attachment waits for the draw: a main attacker that is Active, or that a free retreat brings up, has no
 * attack for any Energy in hand, and the deck has one that gives it. (Seed 1030 turn 9: Darkness went on Mega Starmie ex,
 * then Lillie's Determination was played for the Water.)
 */
export function strikeAfterDraw(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  if (plannedElsewhere(plan) || state.turnNumber === 1 || state.turnFlags.energyAttached)
    return false;
  if (activeHits(state, me)) return false;
  const side = state.players[me];
  const lacks = (hand: string[]) => ({
    ...state,
    players: { ...state.players, [me]: { ...side, hand } },
  });
  if (strikes(state, me, plan).length > 0) return false;
  const kinds = [...new Set(side.deck)].filter((id) => CARD_DB[id].supertype === 'Energy');
  return kinds.some((id) => strikes(lacks([...side.hand, id]), me, plan).length > 0);
}
