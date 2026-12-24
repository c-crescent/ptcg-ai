import { abilityUnavailableReason } from '../../engine/abilities';
import { applyAction, canAttachEnergy, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { remainingHp } from '../../engine/damage';
import { countersPreventedReason } from '../../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { actingPlayer, greedyAction } from '../bot';
import { canFetch } from '../canFetch';
import { DISCARD_COST, purposesOf } from '../situation';
import { inPlayOf } from './gameReplay';

/**
 * Checks of `misplays.ts` for a Prize or an attack that was there and went, judged on the board (misplay review of N
 * Zoroark, 2026-12-24): a Knock Out by moved damage counters, and a turn without an attack that a card thrown away, or
 * the Bench space given to something else, would have made one.
 */

const opponentOf = (p: PlayerId): PlayerId => (p === 'player' ? 'bot' : 'player');
const isBasic = (id: string) =>
  CARD_DB[id].supertype === 'Pokemon' && !!CARD_DB[id].subtypes?.includes('Basic');

const MOVES_COUNTERS =
  /move up to 3 damage counters from 1 of your Pok.mon to 1 of your opponent's/i;

/**
 * An opposing Pokemon that an Ability moving 3 damage counters Knocks Out now, or after one Energy from the hand: the
 * Pokemon with the Ability and the one that falls. Not one that `spared` names (the Active an attack Knocks Out anyway).
 */
export function moverKnockOut(
  state: GameState,
  me: PlayerId,
): { mover: PokemonInPlay; falls: PokemonInPlay; energy: boolean } | null {
  const reach = 10 * Math.min(3, Math.max(0, ...inPlayOf(state, me).map((p) => p.damageCounters)));
  if (reach === 0) return null;
  const them = opponentOf(me);
  const foe = state.players[them];
  const falls = [foe.active, ...foe.bench].find((pokemon, index) => {
    if (!pokemon) return false;
    const left = remainingHp(pokemon, state);
    const slot = index === 0 ? ('active' as const) : index - 1;
    return (
      left > 0 &&
      left <= reach &&
      countersPreventedReason(state, me, them, slot, pokemon, null) === null
    );
  });
  if (!falls) return null;
  const side = state.players[me];
  for (const [index, mover] of [side.active, ...side.bench].entries()) {
    if (!mover) continue;
    const ability = mover.card.abilities?.findIndex((a) => MOVES_COUNTERS.test(a.effect)) ?? -1;
    if (ability < 0) continue;
    const target = index === 0 ? ('active' as const) : index - 1;
    const ready = (at: GameState) => abilityUnavailableReason(at, me, target, ability) === null;
    if (ready(state)) return { mover, falls, energy: false };
    const energy = side.hand.some((cardId) => {
      if (CARD_DB[cardId].supertype !== 'Energy') return false;
      if (!canAttachEnergy(state, me, cardId, target)) return false;
      const next = applyAction(state, { type: 'AttachEnergy', player: me, cardId, target });
      return next !== state && ready(next);
    });
    if (energy) return { mover, falls, energy: true };
  }
  return null;
}

/** Whether the bot, from here to the end of its turn, attacks and does something with it. */
function attacksFrom(state: GameState, me: PlayerId): boolean {
  let s = state;
  for (let i = 0; i < 60 && s.phase === 'main' && s.turn === me; i += 1) {
    const action: Action = greedyAction(s, actingPlayer(s));
    const next = applyAction(s, action);
    if (next === s) return false;
    // (What a new hand brings wasn't there to see: Lillie's Determination drew the Switch. Mega Lucario game 16, turn 9.)
    if (action.type === 'UseTrainer' && purposesOf(action.cardId).includes('shuffleDraw')) return false;
    if (action.type === 'Attack' && action.player === me) {
      const hurt = (at: GameState) =>
        inPlayOf(at, opponentOf(me)).reduce((sum, p) => sum + p.damageCounters, 0);
      // (An attack that asks something first, like Night Joker, is played to its end.)
      let done = next;
      for (let j = 0; j < 20 && (done.pendingChoice || done.pendingSearch); j += 1) {
        const more = applyAction(done, greedyAction(done, actingPlayer(done)));
        if (more === done) break;
        done = more;
      }
      const prizes = (at: GameState) => at.players[me].prizes.length;
      // (More than Budew's 10 damage: a real attack.)
      return prizes(done) < prizes(s) || hurt(done) > hurt(s) + 2;
    }
    s = next;
  }
  return false;
}

const withSide = (
  state: GameState,
  me: PlayerId,
  change: Partial<GameState['players'][PlayerId]>,
): GameState => ({
  ...state,
  players: { ...state.players, [me]: { ...state.players[me], ...change } },
});

/** The board with this Basic Pokemon on the Bench, as if just played from nowhere. */
function benched(state: GameState, me: PlayerId, cardId: string): GameState | null {
  const side = state.players[me];
  const next = applyAction(withSide(state, me, { hand: [...side.hand, cardId] }), {
    type: 'PlayBasicToBench',
    player: me,
    cardId,
  });
  return next.players[me].bench.length > side.bench.length ? next : null;
}

/**
 * At the end of a turn without an attack: a card paid as a cost this turn (Trade, Ultra Ball) that would have given one,
 * a Basic Pokemon or the search or recovery Item for it. The card, and the Pokemon it was the way to.
 */
export function thrownAway(
  state: GameState,
  me: PlayerId,
  paid: string[],
): { card: string; brings: string } | null {
  const side = state.players[me];
  if (side.bench.length >= side.benchLimit) return null;
  const inHand = new Set(side.hand.map((id) => CARD_DB[id].name));
  const tried = new Set<string>();
  for (const card of new Set(paid)) {
    const id = side.discard.find((held) => CARD_DB[held].name === card);
    if (!id) continue;
    const item = CARD_DB[id].subtypes?.includes('Item') && !(card in DISCARD_COST);
    const found = isBasic(id)
      ? [id]
      : card === 'Night Stretcher'
        ? side.discard.filter(isBasic)
        : item
          ? side.deck.filter((target) => isBasic(target) && canFetch(id, target))
          : [];
    for (const target of found) {
      const brings = CARD_DB[target].name;
      // (One it held anyway wasn't what was missing.)
      if (inHand.has(brings) || tried.has(brings)) continue;
      tried.add(brings);
      const next = benched(state, me, target);
      if (next && !next.pendingChoice && !next.pendingSearch && attacksFrom(next, me))
        return { card, brings };
    }
  }
  return null;
}

/**
 * At the end of a turn without an attack and with a full Bench: Basic Pokemon in hand (up to 2) that would have given
 * one from the spaces that Pokemon benched this turn took. What took them, and what they were for.
 */
export function crowdedOut(
  state: GameState,
  me: PlayerId,
  benchedNow: string[],
): { took: string[]; from: string[] } | null {
  const side = state.players[me];
  if (side.bench.length < side.benchLimit) return null;
  const basics = [
    ...new Map(side.hand.filter(isBasic).map((id) => [CARD_DB[id].name, id] as const)).values(),
  ];
  const news = side.bench.filter(
    (p) => benchedNow.includes(p.instanceId) && p.energyCards.length === 0,
  );
  const pairs = basics.flatMap((a, i) => basics.slice(i + 1).map((b) => [a, b]));
  for (const wanted of [...basics.map((id) => [id]), ...pairs]) {
    if (wanted.length > news.length) continue;
    // (The last benched make room.)
    const out = news.slice(-wanted.length);
    if (out.some((p) => wanted.some((id) => CARD_DB[id].name === p.card.name))) continue;
    let at: GameState | null = withSide(state, me, {
      bench: side.bench.filter((p) => !out.includes(p)),
    });
    for (const id of wanted) at = at && benched(at, me, id);
    if (!at || at.pendingChoice || at.pendingSearch) continue;
    if (attacksFrom(at, me))
      return {
        took: out.map((p) => p.card.name),
        from: wanted.map((id) => CARD_DB[id].name),
      };
  }
  return null;
}
