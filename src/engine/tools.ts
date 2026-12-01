import { CARD_DB } from '../cards/data';
import { stadiumName } from './helpers';
import type { GameState, PokemonInPlay } from './types';

/**
 * Pokemon Tool effects that are simply "in effect" while the Tool is attached (Hero's Cape, Air Balloon,
 * Lillie's Pearl). Like the other passives they are worked out from the state when needed. The Tools
 * that trigger when something happens (Handheld Fan, Lucky Helmet) live in effects.ts
 * (`onActivePokemonDamaged`), because they can ask the player to choose.
 *
 * Jamming Tower: Pokemon Tools attached to every Pokemon (both players') have no effect.
 */

/** Whether Pokemon Tools have any effect right now (Jamming Tower switches them all off). */
export const toolsActive = (state: GameState): boolean => stadiumName(state) !== 'Jamming Tower';

/** The names of the Tools attached to this Pokemon that are working. */
export function workingTools(state: GameState, pokemon: PokemonInPlay): string[] {
  if (!toolsActive(state)) return [];
  return pokemon.tools.map((id) => CARD_DB[id]?.name ?? id);
}

const countTool = (state: GameState, pokemon: PokemonInPlay, name: string): number =>
  workingTools(state, pokemon).filter((tool) => tool === name).length;

/** Hero's Cape: the Pokemon gets +100 HP. */
export const hpToolBonus = (state: GameState, pokemon: PokemonInPlay): number =>
  100 * countTool(state, pokemon, "Hero's Cape");

/** Air Balloon: the Retreat Cost is [C][C] less (2 Energy). */
export const retreatToolReduction = (state: GameState, pokemon: PokemonInPlay): number =>
  2 * countTool(state, pokemon, 'Air Balloon');

/**
 * Lillie's Pearl: if the Lillie's Pokemon it is attached to is Knocked Out by damage from an attack, the
 * opponent takes 1 fewer Prize card. How many fewer Prize cards the opponent takes for this Pokemon.
 */
export function prizeReduction(state: GameState, victim: PokemonInPlay): number {
  return victim.card.name.startsWith("Lillie's ") ? countTool(state, victim, "Lillie's Pearl") : 0;
}
