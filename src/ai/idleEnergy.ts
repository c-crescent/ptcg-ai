import { CARD_DB, CARD_LIST } from '../cards/data';
import { canAttachEnergy, canPayCost } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { inPlay, isBasicEnergy } from '../engine/helpers';
import { attackCostOf, energyFrom, energyOn, retreatCostOf } from '../engine/passives';
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { growsInto, planFor, shortfall } from './plan';
import { threatTo } from './threat';

/**
 * Energy that would do nothing where it goes (a tester's report, 2026-12-24: a second Fire on a Dragapult ex, whose
 * Phantom Dive wants a Fire and a Psychic). It stays in hand for a Pokemon that needs it.
 */

const SYMBOLS: Record<string, EnergyType> = {
  G: 'Grass',
  R: 'Fire',
  W: 'Water',
  L: 'Lightning',
  P: 'Psychic',
  F: 'Fighting',
  D: 'Darkness',
  M: 'Metal',
};

/** More Energy on the Pokemon itself does more: "for each Energy attached to this Pokemon", "discard 3 Energy from it". */
const OWN_ENERGY =
  /Energy attached to (?:this|both)|extra Energy attached|(?:discard|move) (?!all )[^.]*Energy[^.]* from this Pokémon/i;
/** More Energy anywhere on the player's side does more (Syrup Storm, Bellowing Thunder, Solar Transfer). */
const SIDE_ENERGY =
  /Energy attached to all of your Pokémon|(?:discard|move) (?!all )[^.]*Energy[^.]* from (?:1 of )?your (?:Benched |other |\[\w\] )?Pokémon/i;
/** An Ability that is on while such an Energy is attached (Adrena-Brain): the first one turns it on. */
const ANY_ATTACHED = /has any \[(\w)\] Energy attached/;

const textsOf = (card: CardDef): string[] => [
  ...(card.attacks ?? []).map((attack) => attack.text ?? ''),
  ...(card.abilities ?? []).map((ability) => ability.effect ?? ''),
];

/** Whether the sentence that asks for Energy asks for some type this Energy gives (any type when it names none). */
function asksFor(text: string, provided: string[]): boolean {
  const types = [...text.matchAll(/\[(\w)\] Energy/g)].map((found) => SYMBOLS[found[1]]);
  return (
    types.length === 0 || types.some((type) => provided.includes(type) || provided.includes('Any'))
  );
}

/** What a deck's own list says about its Energy: worked out once per list. */
interface Own {
  cards: CardDef[];
  energy: string[];
  /** The Energy can be moved off again, or counts wherever it is attached: the texts that say so. */
  side: string[];
  mover: boolean;
}
const known = new WeakMap<readonly string[], Own>();

function ownOf(state: GameState, me: PlayerId): Own {
  const list = state.deckLists?.[me];
  const found = list && known.get(list);
  if (found) return found;
  const player = state.players[me];
  const ids = new Set([
    ...(list ?? [...player.deck, ...player.prizes]),
    ...player.hand,
    ...player.discard,
    ...inPlay(state, me).map((pokemon) => pokemon.card.id),
  ]);
  const all = [...ids].map((id) => CARD_DB[id]);
  const cards = all.filter((card) => card.supertype === 'Pokemon');
  const own: Own = {
    cards,
    energy: all.filter((card) => card.supertype === 'Energy').map((card) => card.id),
    side: cards.flatMap(textsOf).filter((text) => SIDE_ENERGY.test(text)),
    mover: all.some((card) => card.name === 'Energy Switch'),
  };
  if (list) known.set(list, own);
  return own;
}

/** The Pokemon as it is, then as each card of the deck it can still evolve into. */
function formsOf(pokemon: PokemonInPlay, own: Own): PokemonInPlay[] {
  const forms = [pokemon];
  for (const form of forms) {
    for (const card of own.cards) {
      // (A Stage 2 is reached through a Stage 1 the deck may not play: Rare Candy.)
      const through = CARD_LIST.find((other) => other.name === card.evolvesFrom)?.evolvesFrom;
      if (!card.evolvesFrom || ![card.evolvesFrom, through].includes(form.card.name)) continue;
      if (!forms.some((other) => other.card.name === card.name)) forms.push({ ...pokemon, card });
    }
  }
  return forms;
}

/** The costs of this form's attacks that the deck's Energy can pay at all (Tatsugiri's Fire has none in some decks). */
function payableCosts(state: GameState, form: PokemonInPlay, own: Own): EnergyType[][] {
  const makes = own.energy.flatMap((id) => energyFrom(state, form, id));
  return (form.card.attacks ?? [])
    .map((attack) => attackCostOf(state, form, attack))
    .filter((cost) => cost.every((type) => type === 'Colorless' || canPayCost(makes, [type])));
}

/** The furthest form an attack of which this Energy pays toward, and what is left to pay after it; null for none. */
function broughtCloser(state: GameState, pokemon: PokemonInPlay, own: Own, cardId: string) {
  let best: { form: PokemonInPlay; left: number } | null = null;
  for (const form of formsOf(pokemon, own)) {
    const now = energyOn(state, form);
    const then = [...now, ...energyFrom(state, form, cardId)];
    const costs = payableCosts(state, form, own);
    if (costs.some((cost) => shortfall(then, cost) < shortfall(now, cost)))
      best = { form, left: Math.max(...costs.map((cost) => shortfall(then, cost))) };
  }
  return best;
}

/**
 * Whether this Energy does nothing on this Pokemon: no attack of it, or of what it evolves into in this deck, gets
 * closer, no attack or Ability makes use of more, and it doesn't go toward the Active's retreat. (A Special Energy has
 * its own effect and isn't judged, but for Ignition and Neo Upper, which only pay.)
 */
export function idleEnergy(
  state: GameState,
  me: PlayerId,
  target: 'active' | number,
  cardId: string,
): boolean {
  const { active, bench } = state.players[me];
  const pokemon = target === 'active' ? active : bench[target];
  const plain =
    isBasicEnergy(cardId) || ['Ignition Energy', 'Neo Upper Energy'].includes(CARD_DB[cardId].name);
  if (!pokemon || !plain) return false;
  // (A hand-attack deck has its own rule, with a spare against a deck that discards Energy: `idleOnLine`.)
  if (planFor(state, me)?.handAttack) return false;
  // (Mew ex uses the attacks of the Benched Pokemon: Water for a borrowed Jetting Blow.)
  if (pokemon.card.abilities?.some((ability) => ability.name === 'Memory Helix')) return false;
  const own = ownOf(state, me);
  const provided = energyFrom(state, pokemon, cardId);
  if (own.mover || own.side.some((text) => asksFor(text, provided))) return false;
  const leaves = target === 'active' && bench.length > 0;
  const cost = leaves ? retreatCostOf(state, me, pokemon).cost : 0;
  const count = energyOn(state, pokemon).length;
  if (cost > count) return false;
  // Ignition Energy is gone at the end of the turn, and gives a Basic only 1.
  if (
    CARD_DB[cardId].name === 'Ignition Energy' &&
    (target !== 'active' || !pokemon.card.evolvesFrom)
  )
    return true;
  if (broughtCloser(state, pokemon, own, cardId)) return false;
  return !formsOf(pokemon, own).some((form) =>
    textsOf(form.card).some((text) => {
      const turnsOn = text.match(ANY_ATTACHED);
      if (turnsOn) {
        const type = SYMBOLS[turnsOn[1]];
        // (Or keeps it on when the retreat would take the only one: Darkness on an Active Munkidori.)
        const on = canPayCost(energyOn(state, form), [type]) && cost < count;
        return canPayCost(provided, [type]) && !on;
      }
      return OWN_ENERGY.test(text) && asksFor(text, provided);
    }),
  );
}

/**
 * For the misplay check `strayEnergy`: the attacker in play this Energy would have brought closer to an attack, when it
 * goes on a Pokemon no attack or Ability of which uses it (a fourth on a loaded Mega Kangaskhan ex, one on Meowth ex).
 * Null when there is none, or when it goes toward the Active's retreat. Unlike `idleEnergy` it also judges decks that
 * can move the Energy off again.
 */
export function betterHome(
  state: GameState,
  me: PlayerId,
  target: 'active' | number,
  cardId: string,
): string | null {
  const { active, bench } = state.players[me];
  const pokemon = target === 'active' ? active : bench[target];
  const plan = planFor(state, me);
  if (!pokemon || !plan || plan.handAttack || plan.wall || !isBasicEnergy(cardId)) return null;
  const own = ownOf(state, me);
  // (A Pokemon the plan never attacks with has no use for it, whatever its own attack costs: Meowth ex. Unless it can
  // attack with it now: Iron Leaves ex.)
  const closer = broughtCloser(state, pokemon, own, cardId);
  if (closer && (growsInto(plan, pokemon.card.name) || (target === 'active' && closer.left === 0)))
    return null;
  const count = energyOn(state, pokemon).length;
  if (target === 'active' && bench.length > 0 && retreatCostOf(state, me, pokemon).cost > count)
    return null;
  const uses = (text: string) =>
    ANY_ATTACHED.test(text) ||
    OWN_ENERGY.test(text) ||
    /attached to all of your Pokémon/i.test(text);
  if (formsOf(pokemon, own).some((form) => textsOf(form.card).some(uses))) return null;
  const wants = (other: PokemonInPlay | null) => {
    if (!other || other === pokemon || !growsInto(plan, other.card.name)) return false;
    if (plan.noEnergy?.includes(other.card.name)) return false;
    const gain = broughtCloser(state, other, own, cardId);
    // (Nor for an Active that falls before it attacks: a Kangaskhan ex with 40 HP left and no Energy.)
    const falls = other === active && threatTo(state, me, other) >= remainingHp(other, state);
    return !!gain && !(falls && gain.left > 0);
  };
  return [active, ...bench].find(wants)?.card.name ?? null;
}

/**
 * The turn's Energy for a deck with no plan written down, from these cards: to let the Active attack now, else onto the
 * Pokemon that grows into the biggest attacker it helps, the closest to ready first. Null when it helps nobody.
 */
export function plainAttachment(
  state: GameState,
  me: PlayerId,
  cards: string[],
): { cardId: string; target: 'active' | number } | null {
  const { active, bench } = state.players[me];
  const own = ownOf(state, me);
  const spots = [
    ...(active ? [{ pokemon: active, target: 'active' as const }] : []),
    ...bench.map((pokemon, target) => ({ pokemon, target })),
  ];
  const falls = !!active && threatTo(state, me, active) >= remainingHp(active, state);
  const options = spots.flatMap(({ pokemon, target }) =>
    [...new Set(cards)].flatMap((cardId) => {
      const closer = broughtCloser(state, pokemon, own, cardId);
      if (!closer || !canAttachEnergy(state, me, cardId, target)) return [];
      const now = energyOn(state, pokemon);
      const then = [...now, ...energyFrom(state, pokemon, cardId)];
      const costs = payableCosts(state, pokemon, own);
      const enables =
        target === 'active' &&
        !costs.some((cost) => canPayCost(now, cost)) &&
        costs.some((cost) => canPayCost(then, cost));
      const order = [
        enables ? 0 : 1,
        target === 'active' && falls ? 1 : 0,
        -(closer.form.card.hp ?? 0),
        closer.left,
        // (Of the same line, the one with fewer evolutions still to go.)
        -(pokemon.card.hp ?? 0),
        target === 'active' ? 0 : 1,
      ];
      return [{ cardId, target, order }];
    }),
  );
  options.sort((a, b) => {
    const differs = a.order.findIndex((value, i) => value !== b.order[i]);
    return differs < 0 ? 0 : a.order[differs] - b.order[differs];
  });
  return options[0] ? { cardId: options[0].cardId, target: options[0].target } : null;
}
