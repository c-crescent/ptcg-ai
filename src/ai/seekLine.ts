import { CARD_DB } from '../cards/data';
import {
  applyAction,
  canEvolve,
  canPlayTrainer,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { retreatCostOf } from '../engine/passives';
import { searchChoices } from '../engine/search';
import type { GameState, PlayerId } from '../engine/types';
import { bestLine } from './koPlan';
import { inRollout } from './rollout';
import { isTarget, seekStacked, stackMove, stackReady } from './seek';
import { because } from './why';

/**
 * Slowking: the turn's line to a stacked Seek Inspiration, found by playing the moves that can lead there (fetch, evolve,
 * Wondrous Patch, attach, switch) on the real engine. The rules in seek.ts each know one route; this finds the turns that
 * need two of them together (game 30 of slk22-exc-base, turn 3: Ultra Ball discards the spare Psychic Energy for Kyurem,
 * Wondrous Patch puts that Psychic on the Benched Slowking, and Academy at Night stacks a 3-Prize Trifrost).
 */

export interface SeekLine {
  steps: Action[];
  prizes: number;
}

/** States looked at per decision, so a full hand stays cheap. */
const BUDGET = 800;
/** Searches and Night Stretchers in one line. */
const MAX_FETCHES = 3;

const nameOf = (id: string) => CARD_DB[id].name;
const isEnergy = (id: string) => CARD_DB[id].supertype === 'Energy';

/** What a discard costs the deck, cheapest first (a line that needs the card just isn't found with it gone). */
const DISCARD_ORDER = [
  'Psychic Energy',
  'Wondrous Patch',
  'Mega Kangaskhan ex',
  "Lillie's Clefairy ex",
  'Annihilape',
  'Zeraora',
  'Fezandipiti ex',
  'Sacred Ash',
  'Switch',
  'Latias ex',
  'Kyurem',
  'Metagross',
  'Academy at Night',
  'Meowth ex',
  "Lillie's Determination",
  'Night Stretcher',
  'Poké Pad',
  'Surfer',
  "Ciphermaniac's Codebreaking",
  'Ultra Ball',
  'Powerglass',
  'Boomerang Energy',
  'Telepathic Psychic Energy',
  'Secret Box',
  'Slowpoke',
  'Slowking',
];
const discardCost = (id: string) => {
  const at = DISCARD_ORDER.indexOf(nameOf(id));
  return at < 0 ? DISCARD_ORDER.length : at;
};

/** Sets of `count` options to discard, cheapest first, no two sets with the same card names. */
function discardSets(cards: string[], count: number, limit: number): number[][] {
  const order = cards
    .map((_, i) => i)
    .sort((a, b) => discardCost(cards[a]) - discardCost(cards[b]));
  const sets: number[][] = [];
  const build = (from: number, picked: number[]) => {
    if (picked.length === count) {
      sets.push(picked);
      return;
    }
    for (let i = from; i < order.length; i += 1) build(i + 1, [...picked, order[i]]);
  };
  build(0, []);
  const seen = new Set<string>();
  const cost = (set: number[]) => set.reduce((sum, i) => sum + discardCost(cards[i]), 0);
  return sets
    .sort((a, b) => cost(a) - cost(b))
    .filter((set) => {
      const key = set
        .map((i) => cards[i])
        .sort()
        .join();
      return !seen.has(key) && seen.add(key);
    })
    .slice(0, limit);
}

/** The line that takes the most Prizes (fewest moves on a tie), or null when none takes more than `floor`. */
export function seekLine(state: GameState, me: PlayerId, floor = 0): SeekLine | null {
  if (state.turn !== me || state.turnFlags.attacked || state.pendingConfirm || state.pendingAttach)
    return null;
  let left = BUDGET;
  let best: SeekLine | null = null;
  let seen = new Set<string>();
  let deepest = 0;

  const step = (at: GameState, action: Action): GameState | null => {
    left -= 1;
    const next = applyAction(at, action);
    return next === at ? null : next;
  };
  const offer = (at: GameState, steps: Action[]) => {
    // (More Prizes than are left take the game all the same.)
    // (A Confused Slowking's attack fails on Tails: half.)
    const shaky = at.players[me].active?.status.includes('Confused') ? 0.5 : 1;
    const prizes = Math.min(stackReady(at, me) ?? 0, state.players[me].prizes.length) * shaky;
    if (prizes <= floor) return;
    if (
      !best ||
      prizes > best.prizes ||
      (prizes === best.prizes && steps.length < best.steps.length)
    )
      best = { steps, prizes };
  };

  /** Slowking (or the Slowpoke it evolves from) at `spot` made ready with what is in hand, and brought up. */
  const finish = (start: GameState, spot: 'active' | number, before: Action[]): void => {
    let at = start;
    const steps = [...before];
    const pokemon = () =>
      spot === 'active' ? at.players[me].active! : at.players[me].bench[spot as number];
    if (pokemon().card.name === 'Slowpoke') {
      const king = at.players[me].hand.find((id) => nameOf(id) === 'Slowking');
      if (!king || !canEvolve(at, me, king, spot)) return;
      const evolve: Action = { type: 'Evolve', player: me, cardId: king, target: spot };
      const next = step(at, evolve);
      if (!next) return;
      at = next;
      steps.push(evolve);
    }
    const come = (from: GameState, made: Action[]) => {
      if (spot === 'active') {
        offer(from, made);
        return cured(from, made);
      }
      for (const move of movesUp(from, spot)) {
        let next: GameState | null = from;
        for (const action of move) next = next && step(next, action);
        if (next && !next.pendingChoice && !next.pendingSearch) offer(next, [...made, ...move]);
      }
    };
    const attach = (from: GameState, made: Action[]) => {
      come(from, made);
      if (from.turnFlags.energyAttached) return;
      for (const cardId of new Set(from.players[me].hand.filter(isEnergy))) {
        const action: Action = { type: 'AttachEnergy', player: me, cardId, target: spot };
        const next = step(from, action);
        // (Telepathic's search is answered by the plan when it is played: it only adds to the Bench.)
        if (next) come({ ...next, pendingSearch: null }, [...made, action]);
      }
    };
    attach(at, steps);
    if (spot === 'active') return;
    for (let patches = 0; patches < 2; patches += 1) {
      const patch = playPatch(at, spot);
      if (!patch) return;
      at = patch.state;
      steps.push(...patch.steps);
      attach(at, [...steps]);
    }
  };

  /**
   * The Confused Active Slowking out (Switch, Surfer) behind a Pokemon that retreats for free, and back in cured. Of 32
   * Confused Seeks in slk22-drg-base (Munkidori's Mind Bend), 7 had the Switch or Surfer in hand.
   */
  const cured = (from: GameState, made: Action[]) => {
    const side = from.players[me];
    if (!side.active?.status.includes('Confused') || from.turnFlags.retreated) return;
    side.bench.forEach((p, slot) => {
      if (['Slowking', 'Slowpoke'].includes(p.card.name)) return;
      for (const move of movesUp(from, slot)) {
        let next: GameState | null = from;
        for (const action of move) next = next && step(next, action);
        const front = next?.players[me].active;
        if (!next || !front || next.pendingChoice || next.pendingSearch) continue;
        if (retreatCostOf(next, me, front).cost > 0) continue;
        const back = next.players[me].bench.findIndex(
          (b) => b.instanceId === side.active!.instanceId,
        );
        if (back < 0 || retreatUnavailableReason(next, me, back) !== null) continue;
        const retreat: Action = { type: 'Retreat', player: me, benchIndex: back };
        const home = step(next, retreat);
        if (home) offer(home, [...made, ...move, retreat]);
      }
    });
  };

  const playPatch = (at: GameState, spot: number): { state: GameState; steps: Action[] } | null => {
    const card = at.players[me].hand.find((id) => nameOf(id) === 'Wondrous Patch');
    if (!card || !canPlayTrainer(at, me, card)) return null;
    const steps: Action[] = [{ type: 'UseTrainer', player: me, cardId: card }];
    let next = step(at, steps[0]);
    while (next?.pendingChoice) {
      const index = next.pendingChoice.options.findIndex(
        (o) => o.kind !== 'pokemon' || o.slot === spot,
      );
      if (index < 0) return null;
      const pick: Action = { type: 'ResolveChoice', player: me, picks: [index] };
      steps.push(pick);
      next = step(next, pick);
    }
    return next ? { state: next, steps } : null;
  };

  /** The ways to bring the Benched Pokemon at `spot` up: a free retreat, Switch, a paid retreat, Surfer. */
  const movesUp = (at: GameState, spot: number): Action[][] => {
    const side = at.players[me];
    const ways: Action[][] = [];
    if (
      side.active &&
      retreatUnavailableReason(at, me, spot) === null &&
      retreatCostOf(at, me, side.active).cost === 0
    )
      ways.push([{ type: 'Retreat', player: me, benchIndex: spot }]);
    for (const name of ['Switch', 'Surfer']) {
      const card = side.hand.find((id) => nameOf(id) === name);
      if (!card || !canPlayTrainer(at, me, card)) continue;
      const use: Action = { type: 'UseTrainer', player: me, cardId: card };
      const asked = step(at, use);
      if (!asked) continue;
      const index =
        asked.pendingChoice?.options.findIndex((o) => o.kind === 'pokemon' && o.slot === spot) ??
        -1;
      if (asked.pendingChoice && index < 0) continue;
      ways.push(
        asked.pendingChoice ? [use, { type: 'ResolveChoice', player: me, picks: [index] }] : [use],
      );
    }
    return ways;
  };

  const visit = (at: GameState, steps: Action[], fetches: number): void => {
    if (left <= 0) return;
    if (at.pendingChoice || at.pendingSearch) {
      for (const action of answers(at, me)) {
        const next = step(at, action);
        if (next) visit(next, [...steps, action], fetches);
      }
      return;
    }
    const side = at.players[me];
    const key = `${side.hand.slice().sort().join()}|${side.discard.slice().sort().join()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const spots: ('active' | number)[] = ['active', ...side.bench.map((_, i) => i)];
    // (Each pass goes one fetch deeper: the shallower states were tried in the pass before.)
    if (fetches === deepest)
      for (const spot of spots) if (reaches(at, me, spot)) finish(at, spot, steps);
    if (fetches >= deepest || !possible(at, me)) return;
    const names = new Set<string>();
    for (const cardId of side.hand) {
      const name = nameOf(cardId);
      if (!FETCHES.includes(name) || names.has(name) || !canPlayTrainer(at, me, cardId)) continue;
      names.add(name);
      const use: Action = { type: 'UseTrainer', player: me, cardId };
      const next = step(at, use);
      if (next) visit(next, [...steps, use], fetches + 1);
    }
  };
  // (Not asked with a search open: the Secret Box that brings the Wondrous Patch has left the hand by then.)
  if (!state.pendingChoice && !state.pendingSearch && !possible(state, me)) return null;
  // Fewest fetches first; a deeper line only for more Prizes than a Trifrost's usual 3.
  for (; deepest <= MAX_FETCHES && left > 0; deepest += 1) {
    seen = new Set();
    visit(state, [], 0);
    const found = best as SeekLine | null;
    if (found && found.prizes >= Math.min(3, state.players[me].prizes.length)) break;
  }
  return best;
}

/**
 * The usual move, or the line's when the usual one would lose Prizes the line takes this turn (Lillie's shuffling the
 * pieces away, Ultra Ball discarding the copy target for a Mega Kangaskhan ex, the turn's Energy on another Pokemon). A
 * move that leaves the line as good (Run Errand, benching a Basic) is still made first.
 */
export function keepSeekLine(state: GameState, me: PlayerId, usual: Action): Action {
  if (inRollout() || state.turn !== me || state.phase !== 'main') return usual;
  const { pendingSearch, pendingChoice } = state;
  const asked = pendingSearch?.source ?? pendingChoice?.source;
  if (asked && ![...FETCHES, ...MOVERS].includes(asked)) return usual;
  const line = seekLine(state, me);
  if (!line) return usual;
  const after = applyAction(state, usual);
  const won = state.players[me].prizes.length - after.players[me].prizes.length;
  if (after === state || after.winner === me || won >= line.prizes) return usual;
  // The stack itself, and the copy of a target already on top.
  if (usual.type === 'UseStadium' && !line.steps.length) return usual;
  if (usual.type === 'UseTrainer' && STACKERS.includes(nameOf(usual.cardId)) && !line.steps.length)
    return usual;
  if (usual.type === 'Attack' && !line.steps.length && seekStacked(state, me)?.type === 'Attack')
    return usual;
  if (after.turn === me && !after.turnFlags.attacked) {
    const other = after.pendingSearch && !FETCHES.includes(after.pendingSearch.source);
    const settled = { ...after, pendingConfirm: null };
    const free = other ? { ...settled, pendingSearch: null } : settled;
    const kept = seekLine(free, me);
    if (kept && kept.prizes >= line.prizes) return usual;
    // Or a plain attack takes as many now (games 216 and 241 of slk22-exc-base: the Energy for Super Psy Bolt).
    if (!free.pendingSearch && !free.pendingChoice && plainPrizes(free, me) >= line.prizes)
      return usual;
  }
  // A Knock Out line already worth as much stands.
  if (!asked && plainPrizes(state, me) >= line.prizes) return usual;
  const move = line.steps[0] ?? stackMove(state, me);
  return move
    ? because(`instead: the line to a stacked Seek for ${line.prizes} (keepSeekLine)`, move)
    : usual;
}

/** Prizes of the best line without a stack, half for one from a Confused attacker (as `seekLine` counts its own). */
function plainPrizes(state: GameState, me: PlayerId): number {
  const line = bestLine(state, me);
  return line ? line.prizes / (line.shaky ? 2 : 1) : 0;
}

const STACKERS = ['Academy at Night', "Ciphermaniac's Codebreaking"];
/** Cards of the line whose choice (which Pokemon) is answered for the line too. */
const MOVERS = ['Switch', 'Surfer', 'Wondrous Patch'];
const FETCHES = ['Poké Pad', 'Night Stretcher', 'Ultra Ball', 'Secret Box'];

/** The Slowking (or the Slowpoke, with a Slowking in hand) at `spot` can have 2 Energy with what is in hand. */
function reaches(state: GameState, me: PlayerId, spot: 'active' | number): boolean {
  const side = state.players[me];
  const pokemon = spot === 'active' ? side.active : side.bench[spot];
  if (!pokemon || !['Slowking', 'Slowpoke'].includes(pokemon.card.name)) return false;
  const hand = side.hand.map(nameOf);
  if (pokemon.card.name === 'Slowpoke' && !hand.includes('Slowking')) return false;
  const attach = !state.turnFlags.energyAttached && side.hand.some(isEnergy) ? 1 : 0;
  const patches =
    spot === 'active' || !side.discard.some((id) => nameOf(id) === 'Psychic Energy')
      ? 0
      : hand.filter((n) => n === 'Wondrous Patch').length;
  return pokemon.energyCards.length + attach + patches >= 2;
}

/** Seek Inspiration's 2 Energy can still be reached this turn by some Slowking or Slowpoke in play. */
function possible(state: GameState, me: PlayerId): boolean {
  const side = state.players[me];
  const line = [side.active, ...side.bench].filter(
    (p) => p && ['Slowking', 'Slowpoke'].includes(p.card.name),
  );
  if (line.length === 0) return false;
  const most = Math.max(...line.map((p) => p!.energyCards.length));
  const hand = side.hand.map(nameOf);
  const attach = state.turnFlags.energyAttached ? 0 : 1;
  const patches = hand.filter((n) => n === 'Wondrous Patch').length;
  return most + attach + patches + (hand.includes('Secret Box') ? 1 : 0) >= 2;
}

/** The answers worth trying to a search or a choice one of the line's cards opened. */
function answers(state: GameState, me: PlayerId): Action[] {
  const side = state.players[me];
  const choice = state.pendingChoice;
  if (choice) {
    if (choice.player !== me) return [];
    // (Game 117 of slk22-drg-base, turn 12: Switch played for the ready Slowking took Kangaskhan.)
    if (choice.source && MOVERS.includes(choice.source))
      return choice.options.map((_, index) => ({
        type: 'ResolveChoice',
        player: me,
        picks: [index],
      }));
    const cards = choice.options.map((o) => ('cardId' in o && o.cardId ? o.cardId : ''));
    if (choice.handler === 'ultraBallDiscard' || choice.handler === 'secretBoxDiscard')
      return discardSets(cards, choice.min, choice.min === 2 ? 12 : 8).map((picks) => ({
        type: 'ResolveChoice',
        player: me,
        picks,
      }));
    if (choice.source === 'Night Stretcher') {
      const seen = new Set<string>();
      return cards.flatMap((id, index) => {
        if (!id || seen.has(id)) return [];
        seen.add(id);
        return isTarget(id) || ['Slowking', 'Psychic Energy'].includes(nameOf(id))
          ? [{ type: 'ResolveChoice', player: me, picks: [index] } as Action]
          : [];
      });
    }
    return [];
  }
  const search = state.pendingSearch;
  if (!search || search.player !== me) return [];
  const found = new Map<string, number>();
  for (const c of searchChoices(state, search))
    if (c.valid && !found.has(nameOf(c.cardId))) found.set(nameOf(c.cardId), c.index);
  if (search.source === 'Poké Pad' || search.source === 'Ultra Ball') {
    const held = new Set(side.hand.map(nameOf));
    return [...found].flatMap(([name, index]) =>
      name === 'Slowking' || (isTarget(side.deck[index]) && !held.has(name))
        ? [{ type: 'ResolveSearch', player: me, picks: [index] } as Action]
        : [],
    );
  }
  if (search.source === 'Secret Box') {
    const items = ['Poké Pad', 'Ultra Ball', 'Wondrous Patch', 'Night Stretcher', 'Switch'];
    const supporters = ["Ciphermaniac's Codebreaking", 'Surfer'];
    const rest = ['Academy at Night', 'Powerglass'].flatMap((n) => found.get(n) ?? []);
    const some = (names: string[]) => {
      const has = names.flatMap((n) => found.get(n) ?? []);
      return has.length ? has.map((i) => [i]) : [[]];
    };
    return some(items).flatMap((item) =>
      some(supporters).map(
        (supporter) =>
          ({
            type: 'ResolveSearch',
            player: me,
            picks: [...item, ...supporter, ...rest],
          }) as Action,
      ),
    );
  }
  return [];
}
