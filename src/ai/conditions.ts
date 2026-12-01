import { CARD_DB } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import { other } from '../engine/actions';
import type { CardDef, GameState, PlayerId } from '../engine/types';
import { benchNeedsEnergy, isLateGame } from './plan';
import { savedByHealing } from './threat';
import { GENERAL_STRATEGY } from './strategy/general';
import type { CardKind, CardSelector, Condition, DeckStrategy, Range } from './strategy/types';

/** Whether a card is one a selector means, and whether a condition of a strategy holds. */

const KINDS: Record<CardKind, (card: CardDef) => boolean> = {
  Pokemon: (c) => c.supertype === 'Pokemon',
  'Basic Pokemon': (c) => c.supertype === 'Pokemon' && !c.evolvesFrom,
  'Evolution Pokemon': (c) => c.supertype === 'Pokemon' && !!c.evolvesFrom,
  'Stage 2 Pokemon': (c) => c.supertype === 'Pokemon' && !!c.subtypes?.includes('Stage 2'),
  Trainer: (c) => c.supertype === 'Trainer',
  Item: (c) => !!c.subtypes?.includes('Item'),
  Supporter: (c) => !!c.subtypes?.includes('Supporter'),
  Stadium: (c) => !!c.subtypes?.includes('Stadium'),
  Tool: (c) => !!c.subtypes?.includes('Tool'),
  Energy: (c) => c.supertype === 'Energy',
  'Basic Energy': (c) => c.supertype === 'Energy' && !!c.subtypes?.includes('Basic'),
  'Special Energy': (c) => c.supertype === 'Energy' && !c.subtypes?.includes('Basic'),
};

export function matches(plan: DeckStrategy, selector: CardSelector, cardId: string): boolean {
  const card = CARD_DB[cardId];
  if (typeof selector === 'string') return card.name === selector;
  if (Array.isArray(selector)) return selector.includes(card.name);
  if ('role' in selector) return !!plan.roles?.[selector.role]?.includes(card.name);
  if ('purpose' in selector) {
    return !!GENERAL_STRATEGY.purposes[card.name]?.includes(selector.purpose);
  }
  const type = card.provides ?? card.type;
  return (
    (!selector.kind || KINDS[selector.kind](card)) &&
    (!selector.type || type === selector.type) &&
    (selector.ex === undefined || !!card.tags?.includes('ex') === selector.ex)
  );
}

const within = (value: number, { min, max }: Range): boolean =>
  (min === undefined || value >= min) && (max === undefined || value <= max);

/** The conditions `holds` can work out (`validate.ts` rejects the others). */
export const SUPPORTED = [
  'all',
  'any',
  'not',
  'count',
  'turn',
  'late',
  'benchNeedsEnergy',
  'handSize',
  'abilityReady',
  'healWouldSave',
];

/** Whether a Pokemon of this name can use its activated Ability now. */
function abilityReady(state: GameState, me: PlayerId, name: string): boolean {
  const { active, bench } = state.players[me];
  return [active, ...bench].some((pokemon, index) => {
    if (pokemon?.card.name !== name) return false;
    const target = index === 0 ? 'active' : index - 1;
    return (pokemon.card.abilities ?? []).some(
      (_, ability) => abilityUnavailableReason(state, me, target, ability) === null,
    );
  });
}

export function holds(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  when: Condition | undefined,
): boolean {
  if (!when) return true;
  if ('all' in when) return when.all.every((part) => holds(state, me, plan, part));
  if ('any' in when) return when.any.some((part) => holds(state, me, plan, part));
  if ('not' in when) return !holds(state, me, plan, when.not);
  if ('turn' in when) return within(Math.ceil(state.turnNumber / 2), when.turn);
  if ('late' in when) return isLateGame(state) === when.late;
  if ('benchNeedsEnergy' in when) {
    return benchNeedsEnergy(state, me, plan) === when.benchNeedsEnergy;
  }
  if ('handSize' in when) {
    const side = when.of === 'opponent' ? other(me) : me;
    return within(state.players[side].hand.length, when.handSize);
  }
  if ('abilityReady' in when) return abilityReady(state, me, when.abilityReady);
  if ('healWouldSave' in when) return (savedByHealing(state, me) !== null) === when.healWouldSave;
  if ('count' in when) {
    const side = state.players[when.of === 'opponent' ? other(me) : me];
    const inPlay = [side.active, ...side.bench].flatMap((p) => (p ? [p.card.id] : []));
    const zones = {
      hand: side.hand,
      discard: side.discard,
      deck: side.deck,
      play: inPlay,
      active: side.active ? [side.active.card.id] : [],
      bench: side.bench.map((p) => p.card.id),
    };
    const count = zones[when.in].filter((id) => matches(plan, when.count, id)).length;
    return within(count, { min: when.min ?? (when.max === undefined ? 1 : 0), max: when.max });
  }
  return false;
}
