import { CARD_DB } from '../../cards/data';
import { DISCARD_FROM_PLAY, ITEM_POKEMON, log } from '../helpers';
import { onPutOnBench } from '../passives';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from '../types';
import type { AbilityImplementation } from '../abilities';
import type { EffectModule } from './registry';
import type { TrainerEffect } from '../effects';

/**
 * Batch B6: the Antique Fossils, Item cards played "as if it were a 60-HP Basic [C] Pokémon". Played from the hand
 * (an Item, so only during the player's turn and not during setup), the card goes onto the Bench as a Pokémon whose
 * in-play card is `fossilForm`: 60 HP, Basic, [C], no attacks, worth 1 Prize card, tagged ITEM_POKEMON. Its named
 * effect is an Ability (owner decision: Ability locks turn it off); the hooks live where the rules look at them
 * (passives.ts, damage.ts, effects.ts). "Can't be affected by any Special Conditions and can't retreat" is rules text
 * (status.ts, actions.ts). "At any time during your turn, you may discard this card from play" is offered as a button
 * (`DISCARD_FROM_PLAY`) that no lock stops. Stage 1 Pokémon evolve from it by its name.
 */

export const FOSSILS = [
  'Antique Armor Fossil',
  'Antique Cover Fossil',
  'Antique Jaw Fossil',
  'Antique Plume Fossil',
  'Antique Root Fossil',
  'Antique Sail Fossil',
  'Antique Skull Fossil',
];

const DISCARD_TEXT = 'At any time during your turn, you may discard this card from play.';

/** The card a fossil is in play: a 60-HP Basic [C] Pokémon with its named effect as an Ability. */
export function fossilForm(card: CardDef): CardDef {
  const [first] = (card.text ?? '').split('\n');
  const colon = first.indexOf(':');
  const named =
    colon > 0
      ? { name: first.slice(0, colon).trim(), effect: first.slice(colon + 1).trim() }
      : null;
  return {
    ...card,
    supertype: 'Pokemon',
    subtypes: ['Basic'],
    hp: 60,
    type: 'Colorless',
    weakness: undefined,
    resistance: undefined,
    retreat: 0,
    attacks: [],
    prizeValue: 1,
    abilities: [...(named ? [named] : []), { name: DISCARD_FROM_PLAY, effect: DISCARD_TEXT }],
    tags: [...(card.tags ?? []), ITEM_POKEMON],
  };
}

function benchFull(state: GameState, player: PlayerId): string | null {
  const side = state.players[player];
  return side.bench.length >= side.benchLimit ? 'Your Bench is full' : null;
}

const playFossil: TrainerEffect = {
  unavailable: benchFull,
  play: (state, player, source) => {
    const zone = state.playZone;
    if (!zone) return;
    // The card doesn't go to the discard pile: it stays in play as a Pokémon.
    state.playZone = null;
    const pokemon: PokemonInPlay = {
      instanceId: `mon-${state.instanceCounter}`,
      card: fossilForm(CARD_DB[zone.cardId]),
      damageCounters: 0,
      energyCards: [],
      evolvedFrom: [],
      status: [],
      turnPlayed: state.turnNumber,
      tools: [],
      effects: [],
    };
    state.instanceCounter += 1;
    state.players[player].bench.push(pokemon);
    log(state, `${player} put ${source} onto their Bench as a Pokémon.`);
    onPutOnBench(state, player, pokemon);
  },
};

/** "Discard this card from play": the card and everything attached go to the discard pile (no Prize cards). */
const discardFromPlay: AbilityImplementation = {
  use: (state, ctx) => {
    const side = state.players[ctx.player];
    const { pokemon } = ctx;
    side.discard.push(
      ...pokemon.evolvedFrom,
      pokemon.card.id,
      ...pokemon.energyCards,
      ...pokemon.tools,
    );
    if (ctx.target === 'active') {
      side.active = null;
      if (side.bench.length > 0 && !state.pendingPromotions.includes(ctx.player)) {
        state.pendingPromotions.push(ctx.player);
      }
    } else {
      side.bench.splice(ctx.target, 1);
    }
    log(state, `${ctx.player} discarded ${pokemon.card.name} from play.`);
  },
};

export const effects: EffectModule = {
  trainers: Object.fromEntries(FOSSILS.map((name) => [name, playFossil])),
  abilities: Object.fromEntries(
    FOSSILS.map((name) => [`${name}|${DISCARD_FROM_PLAY}`, discardFromPlay]),
  ),
};
