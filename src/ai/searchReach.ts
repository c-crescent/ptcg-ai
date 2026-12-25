import { CARD_DB } from '../cards/data';
import { handAbilityName, handAbilityUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  canPlayBasicToBench,
  canPlayTrainer,
  type Action,
} from '../engine/actions';
import { isBasicPokemon } from '../engine/helpers';
import { abilitiesActive } from '../engine/passives';
import { searchChoices, searchLimits } from '../engine/search';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { heldBack } from './bot';
import { HIT, bestLine, hitLine } from './koPlan';
import { mayBench } from './needs';
import { attackOutcome } from './outcome';
import { planFor } from './plan';
import { usableAttacks } from './situation';

/**
 * The Pokemon Cyrano or Ultra Ball finds that make an attack this turn (`switchForKnockOut` decks: a Knock Out, or a big hit). With nothing to
 * attack with, Cyrano for Latias ex, Talonflame ex and Ethan's Ho-Oh ex was Talon Hunt on turn 2, by Golden Flame and Energy
 * Switch, but Ultra Ball had discarded Cyrano or the Energy Switch for one of them, or the turn's Energy went on Mega
 * Rayquaza ex first. (Mega Rayquaza, seeds 140005 vs Mega Lucario and N Zoroark, 140003 vs N Zoroark, 140001 vs Starmie
 * Froslass, all turn 2.) Ultra Ball the same: Crispin went on Mega Rayquaza ex, then Ultra Ball found the Talonflame ex it
 * could have paid for (vs N Zoroark seed 140005, turn 4).
 */

/** Cyrano first: three cards for no discard. */
const SEARCHERS = ['Cyrano', 'Ultra Ball'];
const known = new WeakMap<GameState, number[] | null>();

const quiet = (state: GameState) => !state.pendingSearch && !state.pendingChoice && !state.pendingConfirm;

/** The board once these cards from the hand are on the Bench (Excited Dive for the ones that aren't Basic). */
function put(state: GameState, me: PlayerId, cards: string[]): GameState {
  let at = state;
  const plan = planFor(state, me);
  // (The Mega first: Excited Dive needs one in play.)
  const mega = (id: string) => Number(!!CARD_DB[id].tags?.includes('Mega'));
  for (const cardId of [...cards].sort((a, b) => mega(b) - mega(a))) {
    let action: Action | null = null;
    if (plan && !mayBench(at, me, plan, CARD_DB[cardId])) continue;
    // (Basic Box waits with Talonflame ex for Crispin, and with Passimian: what was found stayed in the hand. Check game 5, turn 2.)
    if (plan && heldBack(at, me, plan, CARD_DB[cardId])) continue;
    if (isBasicPokemon(CARD_DB[cardId])) {
      if (canPlayBasicToBench(at, me, cardId)) action = { type: 'PlayBasicToBench', player: me, cardId };
    } else if (handAbilityUnavailableReason(at, me, cardId) === null) {
      action = { type: 'UseAbilityFromHand', player: me, cardId };
    }
    const next = action ? applyAction(at, action) : at;
    if (next !== at && quiet(next)) at = next;
  }
  return at;
}

/** (An Active that hits as hard as a line's least counts too: Ultra Ball and Crispin readied a second Talonflame ex beside a
 * charged one, whose Boss's Orders took a Prize. Mega Rayquaza vs Mega Lucario, check game 3, turn 6.) */
const attacks = (state: GameState, me: PlayerId) =>
  // (The cheap question first.)
  usableAttacks(state, me).some((entry) => attackOutcome(state, me, entry).damage >= HIT.least) ||
  !!bestLine(state, me) ||
  !!hitLine(state, me);

/** The same, once what is in the hand is down: Ultra Ball had discarded the Latias ex that Cyrano found, for another. */
const attacksFromHand = (state: GameState, me: PlayerId) => {
  const down = state.players[me].hand.filter((id) => isBasicPokemon(CARD_DB[id]) && CARD_DB[id].name !== 'Meowth ex');
  return attacks(put(state, me, [...new Set([...down, ...divers(state.players[me].hand)])]), me);
};

/** Every set of `size` of these, in their order. */
const sets = (from: number[], size: number): number[][] =>
  size === 0
    ? [[]]
    : from.flatMap((first, i) => sets(from.slice(i + 1), size - 1).map((rest) => [first, ...rest]));

/** The hand's Pokemon that come down by themselves (Talonflame ex, once a Colorless Mega is in play). */
const divers = (hand: string[]) => hand.filter((id) => handAbilityName(id));

/** While Cyrano or Ultra Ball searches: the picks that attack this turn, `usual` (what it otherwise takes) first. */
export function reachPicks(state: GameState, me: PlayerId, usual: () => number[]): number[] | null {
  const search = state.pendingSearch;
  if (!search || !SEARCHERS.includes(search.source) || !planFor(state, me)?.switchForKnockOut) return null;
  if (known.has(state)) return known.get(state)!;
  known.set(state, null);
  const { deck, hand, bench, benchLimit } = state.players[me];
  if (attacksFromHand({ ...state, pendingSearch: null, playZone: null }, me)) return null;
  const reaches = (picks: number[]) => {
    const next = applyAction(state, { type: 'ResolveSearch', player: me, picks });
    return (
      next !== state && quiet(next) && attacks(put(next, me, [...picks.map((i) => deck[i]), ...divers(hand)]), me)
    );
  };
  const seen = new Set(hand.map((id) => CARD_DB[id].name));
  const kinds = searchChoices(state, search).flatMap((c) => {
    const { name } = CARD_DB[c.cardId];
    if (!c.valid || seen.has(name) || name === 'Meowth ex' || name === 'Fezandipiti ex') return [];
    seen.add(name);
    return [c.index];
  });
  const size = Math.min(searchLimits(state, search).max, kinds.length, benchLimit - bench.length);
  if (size <= 0) return null;
  const found = [usual(), ...sets(kinds, size)].find((picks) => picks.length > 0 && reaches(picks)) ?? null;
  known.set(state, found);
  return found;
}

/**
 * Whether the Meowth ex in hand fetches a Cyrano that attacks this turn: three Pokemon for no discard, so Ultra Ball waits.
 * (It paid Energy Switch and Adventure Lantern for one Talonflame ex, with only Mega Rayquaza ex left on the Bench. Mega
 * Rayquaza vs Mega Lucario, check game 19, turn 2.)
 */
function cyranoByMeowth(
  state: GameState,
  me: PlayerId,
  ask: (cardId: string, from?: GameState) => GameState,
  usual: (at: GameState) => number[],
): boolean {
  const meowth = state.players[me].hand.find((id) => CARD_DB[id].name === 'Meowth ex');
  if (!meowth || state.turnFlags.supporterPlayed || !canPlayBasicToBench(state, me, meowth)) return false;
  if (!abilitiesActive(state, { card: CARD_DB[meowth] } as PokemonInPlay)) return false;
  const benched = applyAction(state, { type: 'PlayBasicToBench', player: me, cardId: meowth });
  const side = benched.players[me];
  const at = side.deck.findIndex((id) => CARD_DB[id].name === 'Cyrano');
  if (at < 0) return false;
  const cyrano = side.deck[at];
  const fetched: GameState = {
    ...benched,
    pendingConfirm: null,
    players: {
      ...benched.players,
      [me]: { ...side, deck: side.deck.filter((_, i) => i !== at), hand: [...side.hand, cyrano] },
    },
  };
  const asked = ask(cyrano, fetched);
  return asked !== fetched && !!reachPicks(asked, me, () => usual(asked));
}

/**
 * Ultra Ball or Cyrano in hand, when playing it attacks this turn and nothing else does. `ask` plays it and answers what it
 * asks before the search.
 */
export function searchReaches(
  state: GameState,
  me: PlayerId,
  ask: (cardId: string, from?: GameState) => GameState,
  usual: (at: GameState) => number[],
): string | null {
  const { hand, bench, benchLimit } = state.players[me];
  if (!planFor(state, me)?.switchForKnockOut || state.turnNumber === 1 || bench.length >= benchLimit) return null;
  const held = SEARCHERS.filter((name) => hand.some((id) => CARD_DB[id].name === name && canPlayTrainer(state, me, id)));
  if (held.length === 0 || attacksFromHand(state, me)) return null;
  if (held[0] !== 'Cyrano' && cyranoByMeowth(state, me, ask, usual)) return null;
  for (const name of held) {
    const cardId = hand.find((id) => CARD_DB[id].name === name);
    if (!cardId) continue;
    const asked = ask(cardId);
    if (asked !== state && reachPicks(asked, me, () => usual(asked))) return cardId;
  }
  return null;
}

/** What an attack of this turn is paid with. */
const PAYS = ['Crispin', 'Energy Switch', 'Switch', "Ethan's Ho-Oh ex"];

/**
 * Ultra Ball's discards out of the cards that attack this turn with its find (`reachPicks`), when that leaves enough to pay
 * with: `usual` threw away Crispin, and a second Ultra Ball and a Meowth ex went to fetch the other one.
 */
export function reachPay(
  asked: GameState,
  me: PlayerId,
  usual: (at: GameState) => Action | null,
  find: (at: GameState) => number[],
): Action | null {
  const choice = asked.pendingChoice;
  if (choice?.handler !== 'ultraBallDiscard' || !planFor(asked, me)?.switchForKnockOut) return null;
  const spare = choice.options.flatMap((o, i) => {
    const card = o.kind === 'hand' ? CARD_DB[o.cardId] : null;
    return card && card.supertype !== 'Energy' && !PAYS.includes(card.name) && !handAbilityName(card.id) ? [i] : [];
  });
  if (spare.length < choice.min || spare.length === choice.options.length) return null;
  const options = spare.map((i) => choice.options[i]);
  const paid = usual({ ...asked, pendingChoice: { ...choice, options } });
  if (paid?.type !== 'ResolveChoice') return null;
  const pay: Action = { ...paid, picks: paid.picks.map((i) => spare[i]) };
  const next = applyAction(asked, pay);
  return next !== asked && next.pendingSearch && reachPicks(next, me, () => find(next)) ? pay : null;
}
