import type { Action } from '../engine/actions';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';

/**
 * Punk Up (Marnie's Grimmsnarl ex, only in the ASC deck Grimmsnarl Froslass): up to 5 Darkness Energy from the deck, for
 * Marnie's Pokémon only. Shadow Bullet costs 2, so each of them gets up to 2 and the rest stays in the deck, for the next
 * Punk Up and for Munkidori. All 5 went on one Grimmsnarl ex, and the next one came with no Energy left in the deck
 * (seed 7101, turns 12 and 16, and seed 7302, turns 5 and 9).
 */
const PAID = 2;
const STAGES = ["Marnie's Grimmsnarl ex", "Marnie's Morgrem", "Marnie's Impidimp"];

type Slot = 'active' | number;
const short = (pokemon: PokemonInPlay): number =>
  STAGES.includes(pokemon.card.name) ? Math.max(0, PAID - pokemon.energyCards.length) : 0;

/** How many Energy cards the Marnie's Pokémon in play are short of. */
export const punkUpWants = (state: GameState, me: PlayerId): number => {
  const { active, bench } = state.players[me];
  return [active, ...bench].reduce((sum, pokemon) => sum + (pokemon ? short(pokemon) : 0), 0);
};

/**
 * The next held Energy: the furthest evolved that is short of Energy first, then the one closest to paid. With more taken
 * than they need (a search line, a random move in training), the rest still has to go on one of them.
 */
export function punkUpAttach(state: GameState, me: PlayerId, card: number): Action {
  const { active, bench } = state.players[me];
  const spots: { pokemon: PokemonInPlay; target: Slot }[] = [
    ...(active ? [{ pokemon: active, target: 'active' as const }] : []),
    ...bench.map((pokemon, target) => ({ pokemon, target })),
  ].filter(({ pokemon }) => STAGES.includes(pokemon.card.name));
  spots.sort(
    (a, b) =>
      Number(short(b.pokemon) > 0) - Number(short(a.pokemon) > 0) ||
      STAGES.indexOf(a.pokemon.card.name) - STAGES.indexOf(b.pokemon.card.name) ||
      short(a.pokemon) - short(b.pokemon),
  );
  return spots.length > 0
    ? { type: 'ResolveAttach', player: me, card, target: spots[0].target }
    : { type: 'FinishAttach', player: me };
}
