import { CARD_DB } from '../../cards/data';
import { handOptions } from '../choice';
import { evolveInPlay, placeDamageCounters, startChoice, darkestImpulse } from '../effects';
import { log } from '../helpers';
import { handLockReason } from '../lasting';
import { playLockReason } from '../passives';
import type { GameState, PlayerId, PokemonInPlay } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch W: Abilities that are passive modifiers. They are rules computed in `passives.ts` (HP, Retreat Cost, attack
 * costs, damage, attack and play locks, Memory Dive's attacks and the Weakness multiplier); only the two that are
 * used (Torrential Heart and Spiteful Evolution) have code here.
 */

const evolvesFromIt = (pokemon: PokemonInPlay) => (cardId: string) =>
  CARD_DB[cardId]?.supertype === 'Pokemon' && CARD_DB[cardId].evolvesFrom === pokemon.card.name;

const pokemonIn = (state: GameState, player: PlayerId, slot: number): PokemonInPlay | undefined =>
  slot < 0 ? (state.players[player].active ?? undefined) : state.players[player].bench[slot];

export const effects: EffectModule = {
  abilities: {
    // "put 5 damage counters on this Pokémon. If you do, during this turn, attacks used by this Pokémon do 120 more damage"
    'Feraligatr|Torrential Heart': {
      use: (state, ctx) => {
        const slot = ctx.target;
        if (
          !placeDamageCounters(
            state,
            ctx.player,
            ctx.player,
            slot,
            ctx.pokemon,
            5,
            null,
            'Torrential Heart',
          )
        ) {
          return;
        }
        (state.turnFlags.torrentialHeart ??= []).push(ctx.pokemon.instanceId);
        log(
          state,
          `${ctx.pokemon.card.name} puts 5 damage counters on itself: its attacks do 120 more damage this turn.`,
        );
      },
    },

    // "Choose a card in your hand that evolves from this Pokémon and put it onto this Pokémon to evolve it. If you do, place 2
    // damage counters on the Pokémon you evolved in this way. You can't use this Ability during your first turn."
    'Phantump|Spiteful Evolution': {
      unavailable: (state, ctx) => {
        if (state.turnNumber <= 2) return "Can't be used during your first turn";
        if (ctx.pokemon.turnPlayed >= state.turnNumber) {
          return 'This Pokémon was played this turn';
        }
        const lock = handLockReason(state, ctx.player, 'evolve');
        if (lock) return lock;
        const cards = state.players[ctx.player].hand.filter(evolvesFromIt(ctx.pokemon));
        if (cards.length === 0) return 'No card in your hand evolves from this Pokémon';
        return cards.every((id) => playLockReason(state, ctx.player, CARD_DB[id]))
          ? "You can't play those Pokémon right now"
          : null;
      },
      use: (state, ctx) =>
        startChoice(state, {
          player: ctx.player,
          source: 'Spiteful Evolution',
          prompt: 'Choose a card in your hand that evolves from this Pokémon.',
          options: handOptions(
            state,
            ctx.player,
            (id) =>
              evolvesFromIt(ctx.pokemon)(id) && !playLockReason(state, ctx.player, CARD_DB[id]),
          ),
          min: 1,
          max: 1,
          handler: 'spitefulEvolution',
          data: { slot: ctx.target === 'active' ? -1 : ctx.target },
        }),
    },
  },

  choices: {
    spitefulEvolution: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'hand') return;
        const owner = state.players[choice.player];
        const at = owner.hand.indexOf(pick.cardId);
        const slot = Number(choice.data?.slot);
        const pokemon = pokemonIn(state, choice.player, slot);
        if (at < 0 || !pokemon) return;
        owner.hand.splice(at, 1);
        const where = slot < 0 ? 'active' : slot;
        evolveInPlay(state, choice.player, where, pick.cardId, 'Spiteful Evolution');
        const evolved = pokemonIn(state, choice.player, slot);
        if (evolved) {
          darkestImpulse(state, choice.player, evolved);
          placeDamageCounters(
            state,
            choice.player,
            choice.player,
            where,
            evolved,
            2,
            null,
            'Spiteful Evolution',
          );
        }
      },
    },
  },
};
