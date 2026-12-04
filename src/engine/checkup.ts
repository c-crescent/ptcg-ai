import { placeDamageCounters } from './effects';
import { inPlay, isBasicPokemon, other } from './helpers';
import { abilityWorking } from './passives';
import type { GameState, PlayerId, PokemonInPlay } from './types';

/**
 * Batch U: Abilities that act "during Pokémon Checkup". `actions.ts` calls `poisonBonus` and `burnBonus` as each
 * Special Condition's damage is dealt, and `checkupCounters` once the conditions are done; Knock Outs come after all of
 * it. The counters are an Ability's effect (no attacker), so effect prevention on the Pokémon applies.
 */

/** Place `counters` on `pokemon` (owned by `owner`) with an Ability of `source`'s owner. */
function place(
  state: GameState,
  source: PlayerId,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  counters: number,
  name: string,
): void {
  const side = state.players[owner];
  const slot = side.active === pokemon ? 'active' : side.bench.indexOf(pokemon);
  if (slot === -1) return;
  placeDamageCounters(state, source, owner, slot, pokemon, counters, null, name);
}

/** Toxic Subjugation (Pecharunt, Active Spot): 5 more counters on the opponent's Poisoned Pokémon. */
export function poisonBonus(state: GameState, owner: PlayerId, pokemon: PokemonInPlay): void {
  const pecharunt = state.players[other(owner)].active;
  if (pecharunt && abilityWorking(state, pecharunt, 'Toxic Subjugation')) {
    place(state, other(owner), owner, pokemon, 5, 'Toxic Subjugation');
  }
}

/** Magma Surge (Magmortar, anywhere in play): 3 more counters on the opponent's Burned Pokémon, for each Magmortar. */
export function burnBonus(state: GameState, owner: PlayerId, pokemon: PokemonInPlay): void {
  for (const magmortar of inPlay(state, other(owner))) {
    if (abilityWorking(state, magmortar, 'Magma Surge')) {
      place(state, other(owner), owner, pokemon, 3, 'Magma Surge');
    }
  }
}

/**
 * Freezing Shroud (Froslass): 1 counter on each Pokémon with an Ability, both players', except Froslass. Sand Stream
 * (Team Rocket's Tyranitar, Active Spot): 2 counters on each of the opponent's Basic Pokémon. One for each such Pokémon.
 */
export function checkupCounters(state: GameState): void {
  for (const id of ['player', 'bot'] as const) {
    for (const froslass of inPlay(state, id)) {
      if (!abilityWorking(state, froslass, 'Freezing Shroud')) continue;
      for (const owner of ['player', 'bot'] as const) {
        for (const pokemon of inPlay(state, owner)) {
          if (pokemon.card.name === 'Froslass' || (pokemon.card.abilities ?? []).length === 0)
            continue;
          place(state, id, owner, pokemon, 1, 'Freezing Shroud');
        }
      }
    }
    const tyranitar = state.players[id].active;
    if (tyranitar && abilityWorking(state, tyranitar, 'Sand Stream')) {
      for (const pokemon of inPlay(state, other(id))) {
        if (isBasicPokemon(pokemon.card)) place(state, id, other(id), pokemon, 2, 'Sand Stream');
      }
    }
  }
}
