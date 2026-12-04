import { CARD_DB } from '../../cards/data';
import { deckSearch, discardAllEnergy } from '../effects';
import { log } from '../helpers';
import { beginSearch } from '../search';
import type { PendingSearch } from '../types';
import type { EffectModule } from './registry';

const isCap = (id: string): boolean => CARD_DB[id]?.name === 'Mega Rayquaza Cap';

/** Attacks that come from a Pokémon Tool: keyed by the Tool's name, as `toolAttacks` in passives.ts reports. */
export const effects: EffectModule = {
  attacks: {
    // "Discard all Energy from this Pokémon."
    'Core Memory|Geobuster': {
      after: ({ state, player, attacker }) => discardAllEnergy(state, player, attacker),
    },

    // "For each of your Pokémon that has a Mega Rayquaza Cap attached, search your deck for a Basic Energy card and
    // attach it to that Pokémon. Then, shuffle your deck." One search per Pokémon, one after another.
    'Mega Rayquaza Cap|Delta Gift': {
      after: ({ state, player }) => {
        const side = state.players[player];
        const slots: ('active' | number)[] = [];
        if (side.active?.tools.some(isCap)) slots.push('active');
        side.bench.forEach((pokemon, slot) => {
          if (pokemon.tools.some(isCap)) slots.push(slot);
        });
        const searches = slots.map((slot): PendingSearch => ({
          ...deckSearch(player, 'Delta Gift', {
            filter: { supertype: 'Energy', subtype: 'Basic' },
            max: 1,
            destination: 'attach',
          }),
          attachTo: slot,
        }));
        if (searches.length === 0) return;
        log(state, `${player}: Delta Gift searches for ${searches.length} Energy.`);
        // Chain them: each search runs when the one before is answered.
        for (let i = searches.length - 1; i > 0; i--) {
          searches[i - 1].then = { kind: 'search', search: searches[i] };
        }
        beginSearch(state, searches[0]);
      },
    },
  },
};
