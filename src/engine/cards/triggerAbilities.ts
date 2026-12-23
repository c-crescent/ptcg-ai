import { CARD_DB } from '../../cards/data';
import { energyOptions } from '../choice';
import { startChoice } from '../effects';
import { log, other } from '../helpers';
import { flipCoinLogged } from '../helpers';
import { abilityShield } from '../passives';
import type { EffectModule } from './registry';
import { chooseFromHand } from './opponentHand';

/**
 * Batch R: Abilities that trigger when a Pokémon is played or evolves ("you may ..."). The ones that act when a
 * Pokémon is Knocked Out or damaged are rules in `actions.ts` / `effects.ts` (see `koAbilities.ts`).
 */
export const effects: EffectModule = {
  onPlayAbilities: {
    // "When you play this Pokémon from your hand onto your Bench during your turn, you may discard the top card of your
    // opponent's deck."
    'Durant ex|Sudden Shearing': {
      unavailable: (state, player) =>
        state.players[other(player)].deck.length > 0 ? null : "Your opponent's deck is empty",
      use: (state, player) => {
        const [id] = state.players[other(player)].deck.splice(0, 1);
        if (!id) return;
        state.players[other(player)].discard.push(id);
        log(
          state,
          `${player} discarded ${CARD_DB[id]?.name ?? 'a card'} from the top of their opponent's deck.`,
        );
      },
    },

    // "When you play this Pokémon from your hand to evolve 1 of your Pokémon during your turn, you may have your
    // opponent reveal their hand and you put any number of Basic Pokémon you find there onto their Bench."
    "Lillie's Ribombee|Inviting Wink": {
      trigger: 'evolve',
      unavailable: (state, player) => {
        const opponent = state.players[other(player)];
        if (opponent.bench.length >= opponent.benchLimit) return "Your opponent's Bench is full";
        return opponent.hand.some(
          (id) => CARD_DB[id]?.supertype === 'Pokemon' && CARD_DB[id].subtypes?.includes('Basic'),
        )
          ? null
          : 'Your opponent has no Basic Pokémon in their hand';
      },
      use: (state, player) => {
        const opponent = other(player);
        chooseFromHand(
          state,
          player,
          'Inviting Wink',
          opponent,
          (id) => CARD_DB[id]?.supertype === 'Pokemon' && !!CARD_DB[id].subtypes?.includes('Basic'),
          {
            max: state.players[opponent].benchLimit - state.players[opponent].bench.length,
            min: 0,
            to: 'bench',
            prompt:
              "Choose any number of Basic Pokémon in your opponent's hand to put onto their Bench.",
          },
        );
      },
    },

    // "Once during your turn, when you play this Pokémon from your hand to evolve 1 of your Pokémon, you may use this
    // Ability. Flip a coin. If heads, discard an Energy from your opponent's Active Pokémon."
    'Tinkatuff|Haphazard Hammer': {
      trigger: 'evolve',
      unavailable: (state, player) => {
        const active = state.players[other(player)].active;
        return active && active.energyCards.length > 0 && !abilityShield(state, active)
          ? null
          : "Your opponent's Active Pokémon has no Energy that can be discarded";
      },
      use: (state, player) => {
        if (flipCoinLogged(state) !== 'heads') return;
        const opponent = other(player);
        const active = state.players[opponent].active;
        startChoice(state, {
          player,
          source: 'Haphazard Hammer',
          prompt: "Choose an Energy attached to your opponent's Active Pokémon to discard.",
          options: energyOptions(state, opponent, (_, pokemon) => pokemon === active),
          min: 1,
          max: 1,
          handler: 'crushingHammer',
        });
      },
    },
  },
};
