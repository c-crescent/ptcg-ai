import { CARD_DB } from '../cards/data';
import { canEvolve } from '../engine/actions';
import { isBasicPokemon } from '../engine/helpers';
import { retreatCostOf } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { canFetch } from './canFetch';
import { attackerRank, boardSlots, energyGoal, growsInto, planFor } from './plan';
import { DISCARD_COST, purposesOf, usableAttacks } from './situation';
import type { DeckStrategy } from './strategy/types';

/** The cards a Judge draws. */
const NEW_HAND = 4;

/** Something the board still lacks for its attacks, and which cards bring it. */
interface Job {
  weight: number;
  does: (cardId: string) => boolean;
}

const nameOf = (cardId: string) => CARD_DB[cardId].name;
const isSupporter = (cardId: string) => !!CARD_DB[cardId].subtypes?.includes('Supporter');

/** A Supporter that draws: it may bring anything. */
const drawsAnything = (cardId: string) =>
  isSupporter(cardId) &&
  nameOf(cardId) !== 'Judge' &&
  purposesOf(cardId).some((x) => x === 'draw' || x === 'shuffleDraw');

/**
 * What the board still lacks: Energy for an attacker, the evolution of one in play, a missing Basic, or the way in for
 * a Benched attacker that is ready behind an Active that isn't one.
 */
function openJobs(state: GameState, me: PlayerId, plan: DeckStrategy): Job[] {
  const side = state.players[me];
  const inPlay = [side.active, ...side.bench].filter((p): p is PokemonInPlay => p !== null);
  const pool = [...side.deck, ...side.hand];
  const jobs: Job[] = [];
  /** The card itself, or a card that searches the deck for it. */
  const brings = (wanted: (id: string) => boolean) => {
    const targets = [...new Set(side.deck.filter(wanted))];
    return (id: string) => wanted(id) || targets.some((target) => canFetch(id, target));
  };

  const mains = inPlay.filter((p) => attackerRank(plan, p.card.name) === 0);
  const goals = inPlay.flatMap((p) => energyGoal(state, plan, p) ?? []).filter((g) => g.rank === 0);
  if (goals.some((goal) => goal.short > 0)) {
    const basic = (id: string) =>
      CARD_DB[id].supertype === 'Energy' && !!CARD_DB[id].subtypes?.includes('Basic');
    const energy = brings((id) => CARD_DB[id].supertype === 'Energy');
    jobs.push({
      weight: goals.some((goal) => goal.evolved && goal.short === 0) ? 0.5 : 1,
      does: (id) =>
        energy(id) ||
        (purposesOf(id).includes('energy') &&
          (/from your discard pile/i.test(CARD_DB[id].text ?? '')
            ? side.discard.some(basic)
            : side.deck.some(basic))),
    });
  }
  const ready = (p: PokemonInPlay) =>
    attackerRank(plan, p.card.name) === 0 && energyGoal(state, plan, p)?.short === 0;
  if (side.active && !ready(side.active) && side.bench.some(ready)) {
    // (Next turn's Energy on the Active pays the retreat: zv-ray-new game 223, turn 4, a Munkidori in front.)
    const short = retreatCostOf(state, me, side.active).cost - side.active.energyCards.length;
    if (short > 0)
      jobs.push({
        weight: 1,
        does: (id) =>
          (short === 1 && CARD_DB[id].supertype === 'Energy') || purposesOf(id).includes('switch'),
      });
  }
  const slots = boardSlots(plan, state, me);
  const evolutions = new Set(
    slots.filter((s) => s.occupant !== null && s.occupant !== s.card).map((s) => s.card),
  );
  for (const name of evolutions) {
    const next = pool.find(
      (id) =>
        nameOf(id) === name ||
        (CARD_DB[id].evolvesFrom && growsInto(plan, nameOf(id))?.name === name),
    );
    if (!next) continue;
    const does = brings(
      (id) =>
        !!CARD_DB[id].evolvesFrom && inPlay.some((p) => p.card.name === CARD_DB[id].evolvesFrom),
    );
    jobs.push({ weight: mains.length > 0 ? 0.5 : 1, does });
  }
  if (side.bench.length < side.benchLimit) {
    const missing = new Set(slots.filter((s) => s.occupant === null).map((s) => s.card));
    for (const name of missing) {
      // (The place of an evolution is filled by the Basic of its line.)
      const line = (id: string) =>
        isBasicPokemon(CARD_DB[id]) &&
        (nameOf(id) === name || growsInto(plan, nameOf(id))?.name === name);
      if (pool.some(line)) jobs.push({ weight: 0.5, does: brings(line) });
    }
  }
  return jobs;
}

/** The chance that 4 cards drawn from the pool hold at least one that does it. */
function chance(pool: string[], does: (id: string) => boolean): number {
  const blanks = pool.filter((id) => !does(id)).length;
  let none = 1;
  for (let i = 0; i < Math.min(NEW_HAND, pool.length); i += 1)
    none *= Math.max(0, blanks - i) / (pool.length - i);
  return 1 - none;
}

/** What the hand and 4 new cards do for the board: the weight of the open jobs each covers, and of all of them. */
export function handAgainstNew(state: GameState, me: PlayerId) {
  const plan = planFor(state, me);
  const side = state.players[me];
  if (!plan?.attackers || !side.active) return null;
  const jobs = openJobs(state, me, plan);
  const judge = side.hand.findIndex((id) => nameOf(id) === 'Judge');
  const hand = side.hand.filter((_, index) => index !== judge);
  const usable = (id: string) => (DISCARD_COST[nameOf(id)] ?? 0) < hand.length;
  const held = jobs.reduce(
    (sum, job) =>
      sum + (hand.some((id) => usable(id) && (job.does(id) || drawsAnything(id))) ? job.weight : 0),
    0,
  );
  const pool = [...side.deck, ...hand];
  const fresh = jobs.reduce(
    (sum, job) => sum + job.weight * chance(pool, (id) => job.does(id) || drawsAnything(id)),
    0,
  );
  return { held, fresh, open: jobs.reduce((sum, job) => sum + job.weight, 0) };
}

/**
 * Whether Judge's 4 new cards do more for the board than the hand it shuffles away: a dead hand. (The owner,
 * 2026-12-22: Judge may always be played to undead a hand, when that is judged correctly.) Only without a main attacker
 * attacking this turn, and once the hand's own moves are made: the turn's Energy, the evolutions, the Basics the
 * board wants. The opponent draws 4 as well, so a small hand of theirs counts against it and a big one for it.
 */
export function newHandBetter(state: GameState, me: PlayerId): boolean {
  const plan = planFor(state, me);
  const side = state.players[me];
  if (!plan || !side.active || state.turnFlags.supporterPlayed) return false;
  if (attackerRank(plan, side.active.card.name) === 0 && usableAttacks(state, me).length > 0)
    return false;
  const spots: ('active' | number)[] = ['active', ...side.bench.keys()];
  if (side.hand.some((id) => spots.some((spot) => canEvolve(state, me, id, spot)))) return false;
  // (Nor one that evolves the first main attacker next turn: zv-bb-new game 242, turn 3, N's Zoroark ex for a fresh Zorua.)
  const inPlay = [side.active, ...side.bench].map((p) => p.card.name);
  if (
    !inPlay.some((name) => attackerRank(plan, name) === 0) &&
    side.hand.some(
      (id) =>
        attackerRank(plan, nameOf(id)) === 0 && inPlay.includes(CARD_DB[id].evolvesFrom ?? ''),
    )
  )
    return false;
  const compared = handAgainstNew(state, me);
  if (!compared) return false;
  const theirs = state.players[me === 'bot' ? 'player' : 'bot'].hand.length;
  const theirGain = Math.max(-0.1, Math.min(0.45, (NEW_HAND - theirs) * 0.15));
  // (A hand that covers half of what is open isn't dead.)
  return compared.held < compared.open / 2 && compared.fresh > compared.held + 0.25 + theirGain;
}
