import { inRollout } from './rollout';
import { ABILITY_NAMES, CARD_DB } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import { searchChoices } from '../engine/search';
import type { GameState, PlayerId } from '../engine/types';
import { bestLine, type Line } from './koPlan';
import { holds, matches } from './conditions';
import { attackerRank, hasEnergyToAttack, planFor } from './plan';
import type { PokemonInPlay } from '../engine/types';

/**
 * Tutor lookahead: an Ability that searches the deck for one card to the hand (Thwackey's Boom Boom Groove) is a free
 * piece for this turn's Knock Out. The Knock Out search (koPlan.ts) only plays the hand it has; this tries the cards a
 * tutor (and a second one, when there is one) could find, and the Knock Out each leaves, so the tutor is used first and
 * finds what the line needs (Festival Lead: an Ultra Ball for the dead cards and a Basic for the Bench, so Gladion's Final
 * Battle is the last card; Mega Lucario game 28 turn 9 had Gladion's, two Grooves and no line).
 */

/** How much a line is worth: the game, then Prizes. */
const worth = (line: Line | null) => (line ? (line.wins ? 1000 : 0) + line.prizes * 10 : 0);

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
  Math.max(worth(bestLine(state, me)), attacks(state, me) ? 1 : 0);

/** Most picks looked at on top of each other (2 tutors: about 230 lines for a 20-name deck). */
const DEPTH = 2;

const isTutor = (state: GameState, me: PlayerId) => {
  const search = state.pendingSearch;
  return (
    !!search &&
    search.player === me &&
    ABILITY_NAMES.has(search.source) &&
    search.destination === 'hand' &&
    search.max === 1 &&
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
    return ![side.active, ...side.bench].some(
      (p) => !!p && p.card.name === card.evolvesFrom && p.turnPlayed < state.turnNumber,
    );
  }
  return false;
}

/** The choices of an open tutor search that can be played, one per card name, in name order. */
function picks(asked: GameState, me: PlayerId): { name: string; index: number }[] {
  const seen = new Set<string>();
  const out: { name: string; index: number }[] = [];
  for (const choice of searchChoices(asked, asked.pendingSearch!)) {
    const name = CARD_DB[choice.cardId].name;
    if (!choice.valid || seen.has(name) || dead(asked, me, choice.cardId)) continue;
    seen.add(name);
    out.push({ name, index: choice.index });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** The best this position reaches with up to `depth` more tutor finds (picks in name order: the same hand once). */
function reach(state: GameState, me: PlayerId, depth: number, floor: string): number {
  let best = value(state, me);
  if (depth === 0) return best;
  const [use] = tutors(state, me);
  if (!use) return best;
  const asked = applyAction(state, use);
  for (const { name, index } of picks(asked, me)) {
    if (name < floor) continue;
    const next = applyAction(asked, { type: 'ResolveSearch', player: me, picks: [index] });
    if (next === asked || next.pendingSearch || next.pendingChoice) continue;
    best = Math.max(best, reach(next, me, depth - 1, name));
  }
  return best;
}

/**
 * The tutor to use now, before anything else: its finds make a better Knock Out than the hand has (more Prizes, or the
 * game). Null when they don't (the plan's own order then decides when it is used, and what it takes).
 */
export function tutorStep(state: GameState, me: PlayerId): Action | null {
  if (inRollout()) return null;
  // (Not while the plan holds the tutor back, unless the hold gives way to a better Knock Out: Groove waited for a Gladion's
  // that dead cards in hand kept from being played, and then for Lillie's, Mega Lucario games 98 turn 11 and 140 turn 7.)
  const plan = planFor(state, me);
  const side = state.players[me];
  const list = tutors(state, me).filter((use) => {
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
  if (list.length === 0) return null;
  const now = value(state, me);
  if (now >= 1000) return null;
  const depth = Math.min(DEPTH, list.length);
  return reach(state, me, depth, '') > now ? list[0] : null;
}

/**
 * The pick of an open tutor search that makes the best Knock Out (with the tutors still to use), when it is better than
 * taking nothing: its index in the deck, or null (the plan's preferences pick).
 */
export function tutorPick(state: GameState, me: PlayerId): number | null {
  if (!isTutor(state, me)) return null;
  const none = applyAction(state, { type: 'ResolveSearch', player: me, picks: [] });
  // (A search that must take a card, Recon Directive's 1 of the top 2: the picks are weighed against each other. It
  // took Buddy-Buddy Poffin over the Brave Bangle that Knocked Out a Cynthia's Garchomp ex, Cynthia's Garchomp game
  // 284 turn 11.)
  const must = none === state;
  // (`reach` stops by itself when no tutor is left.)
  const more = inRollout() ? 0 : DEPTH - 1;
  const depth = must ? more : Math.min(more, tutors(none, me).length);
  let best = must ? -Infinity : reach(none, me, depth, '');
  let worst = Infinity;
  let pick: number | null = null;
  for (const { name, index } of picks(state, me)) {
    const next = applyAction(state, { type: 'ResolveSearch', player: me, picks: [index] });
    if (next === state || next.pendingSearch || next.pendingChoice) continue;
    const value = reach(next, me, depth, name);
    worst = Math.min(worst, value);
    if (value > best) {
      best = value;
      pick = index;
    }
  }
  // (When one must be taken, only a pick worth more than another is chosen: of picks worth the same, the plan's
  // preferences choose.)
  return must && best <= worst ? null : pick;
}
