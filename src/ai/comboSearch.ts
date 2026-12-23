import { CARD_DB } from '../cards/data';
import { stadiumName } from '../engine/helpers';
import { searchChoices, searchLimits } from '../engine/search';
import type { GameState, PlayerId } from '../engine/types';
import { planFor, preEvolutions } from './plan';
import { holds } from './conditions';

const FOREST = 'Forest of Vitality';

/**
 * The cards still missing for `final` to be in play next turn, given what is held: every Stage above what is in play, and
 * Forest of Vitality when more than one of them has to come down that turn. Null when it is in play already.
 */
function missingFor(
  state: GameState,
  me: PlayerId,
  final: string,
  held: string[],
): string[] | null {
  const side = state.players[me];
  const inPlay = [side.active, ...side.bench].flatMap((p) => (p ? [p.card.name] : []));
  const line = [...preEvolutions(final), final];
  // (From the Basic up: how far the furthest one in play has come.)
  line.sort((a, b) => preEvolutions(a).length - preEvolutions(b).length);
  const reached = line.reduce((most, name, i) => (inPlay.includes(name) ? i : most), -1);
  if (reached === line.length - 1) return null;
  const pieces = line.slice(reached + 1);
  // (One Stage a turn without Forest, and none on the turn the Basic comes down.)
  if (pieces.length > 1 && stadiumName(state) !== FOREST) pieces.push(FOREST);
  return pieces.filter((name) => !held.includes(name));
}

/**
 * The owner (2026-12-23): Celebi's Traverse Time takes the cards that finish a combo, not the best cards one at a time.
 * The deck indices that put an evolution of the plan's board into play next turn, with the hand: the board's order
 * decides between two, and a second one is finished too when the picks reach. Null when none can be finished.
 */
export function comboPicks(state: GameState, me: PlayerId): number[] | null {
  const search = state.pendingSearch;
  const plan = planFor(state, me);
  if (!search || search.player !== me || search.source !== 'Traverse Time' || !plan) return null;
  const side = state.players[me];
  const choices = searchChoices(state, search).filter((choice) => choice.valid);
  const { max } = searchLimits(state, search);
  const held = side.hand.map((id) => CARD_DB[id].name);
  const picks: number[] = [];
  let room = side.benchLimit - side.bench.length;
  const finals = (plan.board ?? [])
    .filter((piece) => holds(state, me, plan, piece.when))
    .map((piece) => piece.card);
  for (const final of new Set(finals)) {
    const basic = preEvolutions(final).find((name) => preEvolutions(name).length === 0);
    if (!basic) continue;
    const missing = missingFor(state, me, final, held);
    if (!missing || missing.length === 0 || picks.length + missing.length > max) continue;
    const started = [side.active, ...side.bench].some(
      (p) => p && [final, ...preEvolutions(final)].includes(p.card.name),
    );
    if (!started && room <= 0) continue;
    const found = missing.map((name) =>
      choices.find((choice) => CARD_DB[choice.cardId].name === name),
    );
    if (!found.every((choice) => choice !== undefined)) continue;
    picks.push(...found.map((choice) => choice.index));
    held.push(...missing);
    if (!started) room -= 1;
  }
  return picks.length > 0 ? picks : null;
}
