import { CARD_DB } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { isBasicEnergy, isBasicPokemon } from '../engine/helpers';
import { attackCostOf, energyFrom, energyOn } from '../engine/passives';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { holds } from './conditions';
import { bestLine } from './koPlan';
import { attackOutcome } from './outcome';
import { prizeValue } from './prizeMap';
import { hasEnergyToAttack, isDamaged, shortfall } from './plan';
import { isTrapped, wantedSwap } from './moves';
import { seekEnergyBack } from './seek';
import { usableAttacks } from './situation';
import { threatTo } from './threat';
import type { DeckStrategy } from './strategy/types';

/**
 * Basic Box's two tricks: Chien-Pao's Snow Sink on our own Area Zero to shed liabilities (`trimOwnStadium`), and
 * Iron Leaves ex coming down for a Knock Out with the board's Energy (`vernier`).
 */

const ZERO = 'Area Zero Underdepths';
const PAO = 'Chien-Pao';
const LEAVES = 'Iron Leaves ex';
const NORMAL_BENCH = 5;

/** A Benched Pokemon better gone: its on-play or draw Ability is done with, or it is a damaged multi-Prize one. */
const spent = (state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean =>
  pokemon.card.name === 'Meowth ex' ||
  (pokemon.card.name === 'Fezandipiti ex' &&
    (state.knockedOutTurn[me] !== state.turnNumber - 1 ||
      state.turnFlags.abilitiesUsed.includes('name:Flip the Script'))) ||
  ((pokemon.card.prizeValue ?? 1) >= 2 && isDamaged(state, pokemon));

/**
 * The Benched Pokemon that may go with the liabilities: all but one healthy Kangaskhan, one Latias ex, one Teal Mask,
 * Clefairy, and any with Energy or a Tool (the user: the rest are only there when called for).
 */
function spares(state: GameState, me: PlayerId): Set<PokemonInPlay> {
  const { active, bench } = state.players[me];
  const kept = new Set<string>();
  const covered = (pokemon: PokemonInPlay) => {
    const { name } = pokemon.card;
    if (!['Mega Kangaskhan ex', 'Latias ex', 'Teal Mask Ogerpon ex'].includes(name)) return false;
    if (kept.has(name) || spent(state, me, pokemon)) return false;
    kept.add(name);
    return true;
  };
  if (active) covered(active);
  // (The ones with Energy are counted first: they are the ones to keep.)
  const ordered = [...bench].sort((a, b) => b.energyCards.length - a.energyCards.length);
  return new Set(
    ordered.filter(
      (p) =>
        !covered(p) &&
        !spent(state, me, p) &&
        p.energyCards.length === 0 &&
        p.tools.length === 0 &&
        p.card.name !== "Lillie's Clefairy ex",
    ),
  );
}

/** Their last Prizes, Benched: those they could take with a gust and an attack, ending the game. */
function losers(state: GameState, me: PlayerId): PokemonInPlay[] {
  const left = state.players[me === 'player' ? 'bot' : 'player'].prizes.length;
  return state.players[me].bench.filter(
    (p) => prizeValue(state, p) >= left && threatTo(state, me, p) >= remainingHp(p, state),
  );
}

/**
 * Whether discarding our Area Zero now is worth Chien-Pao (the user): it sheds liabilities worth 3 Prizes or more,
 * or every Benched Pokemon that would lose us the game; nothing else goes but `spares`. `extra` is 1 while Chien-Pao
 * (itself spare) is still in hand.
 */
export function trimWorthIt(state: GameState, me: PlayerId, extra = 0): boolean {
  if (!state.stadium || state.stadiumOwner !== me || CARD_DB[state.stadium].name !== ZERO) {
    return false;
  }
  const { active, bench } = state.players[me];
  const over = bench.length + extra - NORMAL_BENCH;
  if (over <= 0) return false;
  const spare = spares(state, me);
  const fits = (shed: PokemonInPlay[]) => {
    const others = [...spare].filter((p) => !shed.includes(p)).length;
    return over <= shed.length + others + extra;
  };
  const junk = bench.filter((p) => spent(state, me, p));
  const shed = junk
    .map((p) => prizeValue(state, p))
    .sort((a, b) => b - a)
    .slice(0, over)
    .reduce((sum, value) => sum + value, 0);
  if (shed >= 3 && fits(junk)) return true;
  const lost = losers(state, me);
  const left = state.players[me === 'player' ? 'bot' : 'player'].prizes.length;
  // (With the Active worth the game too, it saves nothing.)
  const activeLoses = !!active && prizeValue(state, active) >= left;
  return lost.length > 0 && lost.length <= over && !activeLoses && fits(lost);
}

/** The Bench discards when Area Zero goes: what would lose the game, liabilities, spares, then the least Energy. */
export function trimPicks(state: GameState, me: PlayerId, choice: PendingChoice): number[] {
  const { bench } = state.players[me];
  const spare = spares(state, me);
  const lost = new Set(losers(state, me));
  const score = (index: number) => {
    const option = choice.options[index];
    const pokemon =
      option.kind === 'pokemon' && option.slot !== 'active' ? bench[option.slot] : null;
    if (!pokemon) return 1000;
    if (lost.has(pokemon)) return -10;
    if (spent(state, me, pokemon)) return -prizeValue(state, pokemon);
    if (spare.has(pokemon)) return pokemon.card.name === PAO ? 1 : 2;
    return 10 + pokemon.energyCards.length * 10;
  };
  return choice.options
    .map((_, index) => index)
    .sort((a, b) => score(a) - score(b))
    .slice(0, choice.min);
}

const prizesNow = (state: GameState, me: PlayerId): number =>
  Math.max(0, ...usableAttacks(state, me).map((entry) => attackOutcome(state, me, entry).prizes));

/**
 * The Prizes Iron Leaves ex (played this turn) takes as the Active with all the Energy in play: as it stands, or by a
 * Knock Out line from there (the attachment, Crispin...) that keeps it Active.
 */
function vernierPrizes(state: GameState, me: PlayerId): number {
  const side = state.players[me];
  const fresh = (p: PokemonInPlay | null) =>
    p?.card.name === LEAVES && p.turnPlayed === state.turnNumber;
  const all = [side.active, ...side.bench].flatMap((p) => (p ? [p] : []));
  const leaves = all.find(fresh);
  if (!leaves) return 0;
  const others = all.filter((p) => p !== leaves);
  const active = { ...leaves, energyCards: all.flatMap((p) => p.energyCards) };
  const bench = others.map((p) => ({ ...p, energyCards: [] }));
  const at = {
    ...state,
    pendingChoice: null,
    pendingConfirm: null,
    players: { ...state.players, [me]: { ...side, active, bench } },
  };
  const line = bestLine(at, me);
  const stays = line && !line.steps.some((step) => step.type === 'Retreat');
  return Math.max(prizesNow(at, me), stays ? line.prizes : 0);
}

/**
 * Whether the switch alone is wanted (the user): out of a retreat lock, or to clear a Confused attacker's condition
 * and retreat straight back into it.
 */
function switchWanted(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const { active, bench } = state.players[me];
  if (!active || state.turnFlags.retreated) return false;
  if (isTrapped(state, me)) return wantedSwap(state, me, plan, { trapped: true }) !== null;
  if (!active.status.includes('Confused') || !hasEnergyToAttack(state, active)) return false;
  // (Iron Leaves ex then retreats for free under Skyliner, or with the Energy it takes along.)
  return bench.some((p) => p.card.name === 'Latias ex');
}

const koWanted = (state: GameState, me: PlayerId): boolean =>
  vernierPrizes(state, me) > prizesNow({ ...state, pendingConfirm: null }, me);

/** Whether to use Rapid Vernier: it takes more Prizes than the Active does, or the switch is wanted. */
export const vernierWorthIt = (state: GameState, me: PlayerId, plan: DeckStrategy): boolean =>
  koWanted(state, me) || switchWanted({ ...state, pendingConfirm: null }, me, plan);

/** Benching Iron Leaves ex: for more Prizes than the turn's best line (`linePrizes`) takes, or for the switch. */
export function vernierPlay(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  linePrizes: () => number,
): Action | null {
  const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === LEAVES);
  if (!plan?.vernier || !cardId) return null;
  const play: Action = { type: 'PlayBasicToBench', player: me, cardId };
  const after = applyAction(state, play);
  if (after === state) return null;
  const prizes = vernierPrizes(after, me);
  if (prizes > 0 && prizes > prizesNow(state, me) && prizes > linePrizes()) return play;
  return switchWanted(state, me, plan) ? play : null;
}

/** Rapid Vernier's Energy: just what Prism Edge still needs, one at a time. */
export function vernierPicks(state: GameState, me: PlayerId, choice: PendingChoice): number[] {
  const side = state.players[me];
  const active = side.active!;
  // (A switch for its own sake takes nothing off the others.)
  if (vernierPrizes(state, me) === 0) return [];
  const cost = attackCostOf(state, active, active.card.attacks![0]);
  const now = energyOn(state, active);
  let best: number[] = [];
  let short = shortfall(now, cost);
  choice.options.forEach((option, index) => {
    if (option.kind !== 'energy') return;
    const from = option.slot === 'active' ? active : side.bench[option.slot];
    const left = shortfall(
      [...now, ...energyFrom(state, active, from.energyCards[option.index])],
      cost,
    );
    if (left < short) [best, short] = [[index], left];
  });
  return best;
}

/** Torrential Pump takes two Prizes' worth: their Active falls to its 100, and a Benched Pokemon to its 120. */
export function pumpDoubleKnockOut(state: GameState, me: PlayerId): boolean {
  const them = state.players[me === 'player' ? 'bot' : 'player'];
  if (!them.active) return false;
  const hit = them.active.card.weakness === 'Water' ? 200 : 100;
  return (
    remainingHp(them.active, state) <= hit &&
    them.bench.some((p) => !p.card.tags?.includes('Tera') && remainingHp(p, state) <= 120)
  );
}

/**
 * What Night Stretcher is for (the user), or null to keep it: the one Energy a Slowking is missing (`seekEnergyBack`), the
 * matchup's attacker back (`recover`) with none left
 * in hand or play, else the Basic Energy that this turn's attachment completes a main attack with.
 */
export function recoverCard(state: GameState, me: PlayerId, plan: DeckStrategy): string | null {
  const { active, bench, hand, discard, benchLimit } = state.players[me];
  const mine = [active, ...bench].flatMap((p) => (p ? [p] : []));
  // How many of the card are in play or in hand.
  const have = (name: string) =>
    mine.filter((p) => p.card.name === name).length +
    hand.filter((id) => CARD_DB[id].name === name).length;
  const seeking = plan.recover ? seekEnergyBack(state, me) : null;
  if (seeking) return seeking;
  for (const entry of plan.recover ?? []) {
    const found = discard.find((id) => CARD_DB[id].name === entry.card);
    // (A card that isn't a Basic Pokemon needs no room on the Bench: an evolution goes onto one in play. Mega Lucario game
    // 221 turn 12: a full Bench passed over the Dipplin for the settled Applin, which won the game.)
    const room = !found || !isBasicPokemon(CARD_DB[found]) || bench.length < benchLimit;
    if (!room || have(entry.card) >= (entry.copies ?? 1)) continue;
    if (found && holds(state, me, plan, entry.when)) return found;
  }
  if (state.turnFlags.energyAttached) return null;
  const held = hand.filter((id) => CARD_DB[id].supertype === 'Energy');
  for (const pokemon of mine) {
    if (!plan.switchOnto?.includes(pokemon.card.name) || hasEnergyToAttack(state, pokemon))
      continue;
    const completes = (id: string) =>
      hasEnergyToAttack(state, { ...pokemon, energyCards: [...pokemon.energyCards, id] });
    if (held.some(completes)) continue;
    const found = discard.find((id) => isBasicEnergy(id) && completes(id));
    if (found) return found;
  }
  return null;
}
