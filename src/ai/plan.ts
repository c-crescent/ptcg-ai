import { CARD_DB, CARD_LIST } from '../cards/data';
import { energyFrom, attackCostOf, energyOn } from '../engine/passives';
import { canPayCost } from '../engine/actions';
import type {
  CardDef,
  EnergyType,
  GameState,
  PlayerId,
  PokemonInPlay,
  ProvidedEnergy,
} from '../engine/types';
import { strategyFor } from './strategy/decks';
import { LATE_GAME_PRIZES } from './strategy/general';
import type { DeckStrategy } from './strategy/types';

/**
 * What every deck is after, worked out from its strategy: build its ideal board, attack with its attackers,
 * and keep liabilities out of reach late in the game. All questions here, no moves (see bot.ts).
 */

/** The bot's strategy, or null when its deck has no board and no attackers written down (it then plays plainly). */
export function planFor(state: GameState, me: PlayerId): DeckStrategy | null {
  const strategy = strategyFor(state.deckNames?.[me] ?? '');
  if (!strategy) return null;
  const written = (strategy.board?.length ?? 0) + (strategy.attackers?.main.length ?? 0);
  return written > 0 ? strategy : null;
}

/** Late in the game: either player is close enough to winning. */
export const isLateGame = (state: GameState): boolean =>
  state.phase !== 'setup' &&
  Object.values(state.players).some((player) => player.prizes.length <= LATE_GAME_PRIZES);

const EVOLVES_FROM = new Map(
  CARD_LIST.flatMap((card) =>
    card.evolvesFrom ? [[card.name, card.evolvesFrom] as const] : ([] as const),
  ),
);

/** The names below this one in its evolution line, nearest first (Alakazam: Kadabra, Abra). */
export function preEvolutions(name: string): string[] {
  const below: string[] = [];
  for (let from = EVOLVES_FROM.get(name); from; from = EVOLVES_FROM.get(from)) below.push(from);
  return below;
}

/** 0 for a main attacker, 1 for a secondary one, null for neither. */
export function attackerRank(plan: DeckStrategy, name: string): 0 | 1 | null {
  if (plan.attackers?.main.includes(name)) return 0;
  return plan.attackers?.secondary?.includes(name) ? 1 : null;
}

/** The attacker this Pokemon is, or is on the way to being: the best one in its line. */
export function growsInto(plan: DeckStrategy, name: string): { name: string; rank: 0 | 1 } | null {
  const attackers = [...(plan.attackers?.main ?? []), ...(plan.attackers?.secondary ?? [])];
  const found = attackers.find(
    (attacker) => attacker === name || preEvolutions(attacker).includes(name),
  );
  return found ? { name: found, rank: attackerRank(plan, found)! } : null;
}

/**
 * A Pokemon that is easy to take, or worth a lot, for what it does. The deck may list them; otherwise it is
 * one that neither is nor becomes an attacker and gives up 2 or more Prizes or has 80 HP or less. They are
 * played early all the same, as they help set up (Fezandipiti ex draws) or protect the plan (Shaymin).
 */
export function isLiability(plan: DeckStrategy, card: CardDef): boolean {
  if (card.supertype !== 'Pokemon') return false;
  if (plan.liabilities) return plan.liabilities.includes(card.name);
  if (growsInto(plan, card.name)) return false;
  return (card.prizeValue ?? 1) >= 2 || (card.hp ?? 0) <= 80;
}

/** One Pokemon of the ideal board, and what of its line is in play for it now. */
export interface Slot {
  card: string;
  /** Its place in the board list: lower matters more. */
  rank: number;
  occupant: string | null;
}

/** The ideal board against the Pokemon in play: each is counted for one slot, final forms first. */
export function boardSlots(plan: DeckStrategy, state: GameState, me: PlayerId): Slot[] {
  const player = state.players[me];
  const free = [player.active, ...player.bench].flatMap((p) => (p ? [p.card.name] : []));
  const slots: Slot[] = (plan.board ?? []).flatMap((piece, rank) =>
    Array.from({ length: piece.count ?? 1 }, () => ({ card: piece.card, rank, occupant: null })),
  );
  const claim = (slot: Slot, name: string) => {
    const index = free.indexOf(name);
    if (slot.occupant || index < 0) return;
    slot.occupant = free.splice(index, 1)[0];
  };
  for (const slot of slots) claim(slot, slot.card);
  for (const slot of slots) for (const name of preEvolutions(slot.card)) claim(slot, name);
  return slots;
}

/**
 * How much the board wants this Pokemon card now (lower is more), or null if it doesn't: it starts an empty
 * slot's line, or is the next stage for a slot's occupant.
 */
export function boardWant(slots: Slot[], card: CardDef): number | null {
  const wanted = slots.filter((slot) => {
    const line = [slot.card, ...preEvolutions(slot.card)];
    if (!line.includes(card.name)) return false;
    return card.evolvesFrom ? slot.occupant === card.evolvesFrom : slot.occupant === null;
  });
  return wanted.length > 0 ? Math.min(...wanted.map((slot) => slot.rank)) : null;
}

/** How much of an attack's cost these Energy leave unpaid. */
export function shortfall(energy: ProvidedEnergy[], cost: EnergyType[]): number {
  const pool = energy.slice();
  let missing = 0;
  for (const type of cost.filter((t) => t !== 'Colorless')) {
    const exact = pool.indexOf(type);
    const index = exact >= 0 ? exact : pool.indexOf('Any');
    if (index < 0) missing += 1;
    else pool.splice(index, 1);
  }
  const colorless = cost.filter((t) => t === 'Colorless').length;
  return missing + Math.max(0, colorless - pool.length);
}

/** Whether this Pokemon has the Energy for one of its attacks. */
export const hasEnergyToAttack = (state: GameState, pokemon: PokemonInPlay): boolean =>
  (pokemon.card.attacks ?? []).some((attack) =>
    canPayCost(energyOn(state, pokemon), attackCostOf(state, pokemon, attack)),
  );

/**
 * The Energy to attach this turn and where: toward an attacker's attacks. First one that lets the Active
 * attacker attack, then main attackers before secondary ones, evolved before not, the Active first, and the
 * one closest to ready. Null when no Energy in hand helps any attacker.
 */
export function attackerEnergy(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
): { cardId: string; target: 'active' | number } | null {
  const player = state.players[me];
  const energyCards = player.hand.filter((id) => CARD_DB[id].supertype === 'Energy');
  const spots = [
    ...(player.active ? [{ pokemon: player.active, target: 'active' as const }] : []),
    ...player.bench.map((pokemon, target) => ({ pokemon, target })),
  ];
  const options = spots.flatMap(({ pokemon, target }) => {
    const goal = growsInto(plan, pokemon.card.name);
    if (!goal || (isLateGame(state) && isLiability(plan, pokemon.card))) return [];
    const evolved = goal.name === pokemon.card.name;
    const attacks = evolved
      ? (pokemon.card.attacks ?? [])
      : (CARD_LIST.find((card) => card.name === goal.name)?.attacks ?? []);
    const costs = attacks.map((attack) => attackCostOf(state, pokemon, attack));
    const now = energyOn(state, pokemon);
    return energyCards.flatMap((cardId) => {
      const then = [...now, ...energyFrom(state, pokemon, cardId)];
      const helped = costs.filter((cost) => shortfall(then, cost) < shortfall(now, cost));
      if (helped.length === 0) return [];
      const enables =
        target === 'active' &&
        evolved &&
        !hasEnergyToAttack(state, pokemon) &&
        helped.some((cost) => shortfall(then, cost) === 0);
      const order = [
        enables ? 0 : 1,
        goal.rank,
        evolved ? 0 : 1,
        target === 'active' ? 0 : 1,
        Math.min(...helped.map((cost) => shortfall(then, cost))),
      ];
      return [{ cardId, target, order }];
    });
  });
  options.sort((a, b) => {
    const differs = a.order.findIndex((value, i) => value !== b.order[i]);
    return differs < 0 ? 0 : a.order[differs] - b.order[differs];
  });
  return options.length > 0 ? { cardId: options[0].cardId, target: options[0].target } : null;
}
