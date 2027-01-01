import { CARD_DB } from '../cards/data';
import { isBasicPokemon, stadiumName } from './helpers';
import type { EnergyType, GameState, PlayerId, PokemonInPlay } from './types';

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

/** Bravery Charm: a Basic Pokemon gets +50 HP. */
export const braveryCharmBonus = (state: GameState, pokemon: PokemonInPlay): number =>
  isBasicPokemon(pokemon.card) ? 50 * countTool(state, pokemon, 'Bravery Charm') : 0;

/** "If this card is attached to 1 of your Pokémon, discard it at the end of your turn": the Technical Machines. */
export const isTechnicalMachine = (cardId: string): boolean =>
  !!CARD_DB[cardId]?.name.startsWith('Technical Machine: ');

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
export function prizeReduction(state: GameState, victim: PokemonInPlay, owner?: PlayerId): number {
  const pearl = victim.card.name.startsWith("Lillie's ")
    ? countTool(state, victim, "Lillie's Pearl")
    : 0;
  // Legendary Summit (a Stadium): 1 fewer for a [C] Pokemon, either player's.
  const summit =
    stadiumName(state) === 'Legendary Summit' && victim.card.type === 'Colorless' ? 1 : 0;
  return pearl + summit + legacyReduction(state, victim, owner);
}

/**
 * Legacy Energy: 1 fewer Prize card when the Pokemon it is attached to is Knocked Out by an attack, once per game for
 * each player. Reads only; `prizesFor` (actions.ts) records that it was used.
 */
export function legacyReduction(state: GameState, victim: PokemonInPlay, given?: PlayerId): number {
  const owner =
    given ??
    (state.players
      ? (['player', 'bot'] as const).find((id) =>
          [state.players[id].active, ...state.players[id].bench].some((p) => p === victim),
        )
      : undefined);
  if (!owner || state.legacyUsed?.[owner]) return 0;
  return victim.energyCards.some((id) => CARD_DB[id]?.name === 'Legacy Energy') ? 1 : 0;
}

/** "If you have more Prize cards remaining than your opponent", for this Pokémon's player. */
function behind(state: GameState, pokemon: PokemonInPlay): boolean {
  const owner = (['player', 'bot'] as const).find((id) =>
    [state.players[id].active, ...state.players[id].bench].some(
      (found) => found?.instanceId === pokemon.instanceId,
    ),
  );
  if (!owner) return false;
  return (
    state.players[owner].prizes.length >
    state.players[owner === 'player' ? 'bot' : 'player'].prizes.length
  );
}

/** Whether `defender` is an Active Pokémon ex (the tag the Tools below look at). */
const isEx = (pokemon: PokemonInPlay): boolean => (pokemon.card.tags ?? []).includes('ex');

/**
 * Extra damage from the Tools on an attacker, before Weakness and Resistance (the part of `damageBonus`):
 *  - Hop's Choice Band: +30 for a Hop's Pokémon.
 *  - Light Ball: +50 for a Pikachu ex against an ex.
 *  - Maximum Belt: +50 against an ex.
 *  - Vitality Band: +10.
 *  - Defiance Band: +30 while its player has more Prize cards remaining than the opponent.
 */
export function toolDamageBonus(
  state: GameState,
  attacker: PokemonInPlay,
  defender: PokemonInPlay,
): number {
  const hop = attacker.card.name.startsWith("Hop's ")
    ? 30 * countTool(state, attacker, "Hop's Choice Band")
    : 0;
  const ball =
    attacker.card.name === 'Pikachu ex' && isEx(defender)
      ? 50 * countTool(state, attacker, 'Light Ball')
      : 0;
  const belt = isEx(defender) ? 50 * countTool(state, attacker, 'Maximum Belt') : 0;
  const vitality = 10 * countTool(state, attacker, 'Vitality Band');
  const defiance = 30 * countTool(state, attacker, 'Defiance Band');
  return hop + ball + belt + vitality + (defiance > 0 && behind(state, attacker) ? defiance : 0);
}

/** Take one [C] out of an attack cost (nothing happens when there is none). */
function withoutColorless(cost: EnergyType[]): EnergyType[] {
  const index = cost.indexOf('Colorless');
  return index === -1 ? cost : cost.filter((_, i) => i !== index);
}

/**
 * What the Tools on an attacker do to the cost of its attacks:
 *  - Hop's Choice Band: [C] less for a Hop's Pokémon.
 *  - Counter Gain: [C] less while its player has more Prize cards remaining than the opponent.
 *  - Sparkling Crystal: 1 Energy less, of any type, for a Tera Pokémon. A typed requirement goes first (the one the
 *    Pokémon has the fewest Energy of), since a [C] is always at least as easy to pay.
 */
export function toolAttackCost(
  state: GameState,
  owner: PlayerId | null,
  pokemon: PokemonInPlay,
  cost: EnergyType[],
  held: readonly string[],
): EnergyType[] {
  let result = cost;
  if (pokemon.card.name.startsWith("Hop's ")) {
    for (let n = countTool(state, pokemon, "Hop's Choice Band"); n > 0; n--) {
      result = withoutColorless(result);
    }
  }
  if (owner && state.players) {
    const mine = state.players[owner].prizes.length;
    const theirs = state.players[owner === 'player' ? 'bot' : 'player'].prizes.length;
    if (mine > theirs) {
      for (let n = countTool(state, pokemon, 'Counter Gain'); n > 0; n--) {
        result = withoutColorless(result);
      }
    }
  }
  if ((pokemon.card.tags ?? []).includes('Tera')) {
    for (let n = countTool(state, pokemon, 'Sparkling Crystal'); n > 0 && result.length > 0; n--) {
      const typed = result.filter((type) => type !== 'Colorless');
      if (typed.length === 0) {
        result = withoutColorless(result);
        continue;
      }
      const fewest = typed.reduce((best, type) =>
        held.filter((e) => e === type).length < held.filter((e) => e === best).length ? type : best,
      );
      const index = result.indexOf(fewest);
      result = result.filter((_, i) => i !== index);
    }
  }
  return result;
}

/**
 * Less damage from the Tools on a defender, after Weakness and Resistance:
 *  - Sacred Charm: 30 less from attackers that have an Ability.
 *  - Custom Vest: 60 less from a Mega Evolution Pokémon ex, unless the holder is one itself.
 *  - Rock Chestplate: 30 less for a [F] Pokémon.
 *  - Thick Scale: 50 less for a [N] Pokémon from [G], [R], [W] and [L] attackers.
 */
export function toolReduction(
  state: GameState,
  attacker: PokemonInPlay | null,
  defender: PokemonInPlay,
): number {
  if (!attacker) return 0;
  const tags = attacker.card.tags ?? [];
  const charm = (attacker.card.abilities ?? []).length > 0 ? 30 : 0;
  const vest = tags.includes('Mega') && !(defender.card.tags ?? []).includes('Mega') ? 60 : 0;
  const scale =
    defender.card.type === 'Dragon' &&
    ['Grass', 'Fire', 'Water', 'Lightning'].includes(attacker.card.type ?? '')
      ? 50
      : 0;
  return (
    berryNames(state, attacker, defender).length * 60 +
    charm * countTool(state, defender, 'Sacred Charm') +
    (defender.card.type === 'Fighting' ? 30 * countTool(state, defender, 'Rock Chestplate') : 0) +
    vest * countTool(state, defender, 'Custom Vest') +
    scale * countTool(state, defender, 'Thick Scale')
  );
}

/** The Berries on `defender` that work against this attacker's type: each takes 60 less damage and is then discarded. */
const BERRIES: Record<string, string> = {
  'Babiri Berry': 'Metal',
  'Colbur Berry': 'Darkness',
  'Occa Berry': 'Fire',
  'Payapa Berry': 'Psychic',
};
export function berryNames(
  state: GameState,
  attacker: PokemonInPlay | null,
  defender: PokemonInPlay,
): string[] {
  if (!attacker) return [];
  return workingTools(state, defender).filter((tool) => BERRIES[tool] === attacker.card.type);
}

/** Discard one copy of each named Tool from a Pokémon (they go to its owner's discard pile). */
export function discardTools(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  names: string[],
): void {
  for (const name of names) {
    const index = pokemon.tools.findIndex((id) => CARD_DB[id]?.name === name);
    if (index < 0) continue;
    const [id] = pokemon.tools.splice(index, 1);
    state.players[owner].discard.push(id);
    state.log.push(`${name} was discarded from ${pokemon.card.name}.`);
  }
}

/** Cynthia's Power Weight: the Cynthia's Pokémon gets +70 HP. */
export const hpToolBonusCynthia = (state: GameState, pokemon: PokemonInPlay): number =>
  pokemon.card.name.startsWith("Cynthia's ")
    ? 70 * countTool(state, pokemon, "Cynthia's Power Weight")
    : 0;

/** Rescue Board: [C] less to retreat, and none while the Pokémon has 30 HP or less left. `remaining` is its HP left. */
export function rescueBoardReduction(
  state: GameState,
  pokemon: PokemonInPlay,
  remaining: number,
  printed: number,
): number {
  const boards = countTool(state, pokemon, 'Rescue Board');
  if (boards === 0) return 0;
  return remaining <= 30 ? printed : boards;
}

/** Gravity Gemstone: while its holder is the Active Pokémon, both Active Pokémon's Retreat Cost is [C] more. */
export function gravityGemstoneAddition(state: GameState): number {
  if (!state.players) return 0;
  return (['player', 'bot'] as const).reduce((total, id) => {
    const active = state.players[id].active;
    return total + (active ? countTool(state, active, 'Gravity Gemstone') : 0);
  }, 0);
}
