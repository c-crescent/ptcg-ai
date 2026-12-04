import { CARD_DB } from '../../cards/data';
import { discardOptions, energyOptions, handOptions, optionPokemon } from '../choice';
import { type AttackContext, returnActiveToHand, startChoice } from '../effects';
import { log } from '../helpers';
import { energyFrom, energyOn, isEnergyType } from '../passives';
import type { EnergyType, GameState, PlayerId, PokemonInPlay } from '../types';
import { knockOutByAttack } from './coinFlips';
import type { EffectModule } from './registry';

/**
 * Batch K2: attacks that use the hand ("Discard 4 Basic [R] Energy cards from your hand. If you can't, this attack
 * does nothing", "10 damage for each card in your hand") or put cards back into it ("Put this Pokémon and all attached
 * cards into your hand").
 */

const hand = (state: GameState, player: PlayerId): string[] => state.players[player].hand;
const nameOf = (id: string): string => CARD_DB[id]?.name ?? id;
const isBasicEnergyOf = (type: EnergyType) => (id: string) => {
  const card = CARD_DB[id];
  return (
    card?.supertype === 'Energy' &&
    (card.subtypes ?? []).includes('Basic') &&
    card.provides === type
  );
};
const isBasicEnergy = (id: string) => {
  const card = CARD_DB[id];
  return card?.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic');
};
const isEnergyCard = (id: string) => CARD_DB[id]?.supertype === 'Energy';
const isTeamRocketSupporter = (id: string) => {
  const card = CARD_DB[id];
  return (card?.subtypes ?? []).includes('Supporter') && card!.name.includes('Team Rocket');
};

/** Move the cards at these hand positions to the discard pile. */
function discardHandCards(state: GameState, player: PlayerId, ids: string[], source: string): void {
  const side = state.players[player];
  for (const id of ids) {
    const at = side.hand.indexOf(id);
    if (at >= 0) side.discard.push(...side.hand.splice(at, 1));
  }
  if (ids.length > 0)
    log(state, `${player} discarded ${ids.map(nameOf).join(', ')} from their hand (${source}).`);
}

/**
 * "Discard N <cards> from your hand. If you can't, this attack does nothing." The cards are discarded before the
 * damage (`before`); `paid` says whether they were. Identical Basic Energy cards: the first ones found are taken.
 */
const paid = new WeakMap<PokemonInPlay, boolean>();
const discardOrNothing = (count: number, test: (id: string) => boolean) => ({
  before: ({ state, player, attacker, attack }: AttackContext): void => {
    const found = hand(state, player).filter(test);
    const ok = found.length >= count;
    paid.set(attacker, ok);
    if (ok) discardHandCards(state, player, found.slice(0, count), attack.name);
  },
  damage: ({ state, player, attacker, attack }: AttackContext): number =>
    (paid.get(attacker) ?? hand(state, player).filter(test).length >= count) ? attack.damage : 0,
});
const clearPaid = ({ attacker }: AttackContext) => {
  paid.delete(attacker);
};

/** Cards discarded by an add-on before the damage (Shooting Moons, Rocket Feathers): read by `damage`. */
const discardedCount = new WeakMap<PokemonInPlay, number>();

/** "You may discard any number of <cards> from your hand, and this attack does `per` (more) damage for each." */
const discardForDamage = (
  test: (id: string) => boolean,
  limit: number,
  per: number,
  more: boolean,
  prompt: string,
) => ({
  addon: {
    prompt,
    available: ({ state, player }: AttackContext) => hand(state, player).some(test),
    pay: ({ state, player, attacker, attack }: AttackContext) => {
      const cards = hand(state, player).filter(test).slice(0, limit);
      discardedCount.set(attacker, cards.length);
      discardHandCards(state, player, cards, attack.name);
    },
  },
  damage: ({ state, player, attacker, attack, addon }: AttackContext): number => {
    const count =
      discardedCount.get(attacker) ??
      (addon === true ? Math.min(limit, hand(state, player).filter(test).length) : 0);
    return (more ? attack.damage : 0) + per * count;
  },
  after: ({ attacker }: AttackContext) => {
    discardedCount.delete(attacker);
  },
});

/** Hold cards taken from the hand for the player to attach one by one ("in any way you like"). */
function holdFromHand(
  state: GameState,
  player: PlayerId,
  source: string,
  test: (id: string) => boolean,
  count: 'one' | 'any',
): void {
  const side = state.players[player];
  const cards = side.hand.filter(test);
  if (cards.length === 0) return;
  side.hand = side.hand.filter((id) => !test(id));
  state.pendingAttach = {
    player,
    source,
    cards,
    filter: {},
    count,
    leftover: 'hand',
    used: [],
    optional: true,
  };
}

const providesWater = (state: GameState, pokemon: PokemonInPlay, id: string) =>
  energyFrom(state, pokemon, id).some((energy) => isEnergyType(energy, 'Water'));
const providesFire = (state: GameState, pokemon: PokemonInPlay, id: string) =>
  energyFrom(state, pokemon, id).some((energy) => isEnergyType(energy, 'Fire'));

export const effects: EffectModule = {
  attacks: {
    // ---- the size of the hands ----
    'Galarian Meowth|Treasure Rush': {
      damage: ({ state, player }) => 10 * hand(state, player).length,
    },
    'Alolan Dugtrio|Trio-Cheehoo': {
      damage: ({ state, player, attack }) => (hand(state, player).length === 3 ? attack.damage : 0),
    },
    'Gothitelle|Synchro Shot': {
      damage: ({ state, player, opponent, attack }) =>
        attack.damage + (hand(state, player).length === hand(state, opponent).length ? 90 : 0),
    },
    'Iron Boulder|Adjusted Horn': {
      damage: ({ state, player, opponent, attack }) =>
        hand(state, player).length === hand(state, opponent).length ? attack.damage : 0,
    },
    'Slowbro|All Out': {
      damage: ({ state, player, attack }) =>
        attack.damage + (hand(state, player).length === 0 ? 160 : 0),
    },
    // "Reveal any number of Honedge, Doublade, and Aegislash from your hand": all of them (revealing costs nothing).
    'Doublade|Weaponized Swords': {
      damage: ({ state, player }) =>
        60 *
        hand(state, player).filter((id) =>
          ['Honedge', 'Doublade', 'Aegislash'].includes(nameOf(id)),
        ).length,
    },
    "Team Rocket's Kangaskhan ex|Wicked Impact": {
      damage: ({ state, attack }) =>
        attack.damage + ((state.turnFlags.supporterName ?? '').includes('Team Rocket') ? 100 : 0),
    },

    // ---- discarding from the hand ----
    'Ceruledge|Infernal Slash': {
      ...discardOrNothing(4, isBasicEnergyOf('Fire')),
      after: clearPaid,
    },
    'Decidueye|Power Shot': { ...discardOrNothing(1, isBasicEnergyOf('Grass')), after: clearPaid },
    // "Discard 6 Basic [G] Energy cards from your hand, and Knock Out your opponent's Active Pokémon."
    'Hydrapple|Hydra Breath': {
      before: discardOrNothing(6, isBasicEnergyOf('Grass')).before,
      after: (ctx) => {
        if (paid.get(ctx.attacker)) knockOutByAttack(ctx, ctx.defender);
        clearPaid(ctx);
      },
    },
    'Mega Clefable ex|Shooting Moons': discardForDamage(
      isEnergyCard,
      4,
      40,
      true,
      'Discard up to 4 Energy cards from your hand for 40 more damage each?',
    ),
    "Team Rocket's Honchkrow|Rocket Feathers": discardForDamage(
      isTeamRocketSupporter,
      99,
      60,
      false,
      'Discard your "Team Rocket" Supporter cards for 60 damage each?',
    ),
    // "You may discard any number of cards from your hand."
    'Slowpoke|All-You-Can-Yeet': {
      after: ({ state, player, attack }) =>
        startChoice(state, {
          player,
          source: attack.name,
          prompt: 'Choose any number of cards from your hand to discard.',
          options: handOptions(state, player),
          min: 0,
          max: hand(state, player).length,
          handler: 'yeet',
        }),
    },

    // ---- Energy from the hand ----
    'Alolan Exeggutor ex|Tropical Frenzy': {
      after: ({ state, player, attack }) =>
        holdFromHand(state, player, attack.name, isBasicEnergy, 'any'),
    },
    'Chansey|Lucky Attachment': {
      after: ({ state, player, attack }) =>
        holdFromHand(state, player, attack.name, isBasicEnergy, 'one'),
    },
    // "Before doing damage, you may attach any number of Basic [W] Energy cards from your hand to this Pokémon."
    // Yes attaches all of them.
    'Gorebyss|Crescendo Wave': {
      addon: {
        prompt: 'Attach all the Basic [W] Energy cards in your hand to this Pokémon first?',
        available: ({ state, player }) => hand(state, player).some(isBasicEnergyOf('Water')),
        pay: ({ state, player, attacker }) => {
          const side = state.players[player];
          const water = side.hand.filter(isBasicEnergyOf('Water'));
          side.hand = side.hand.filter((id) => !isBasicEnergyOf('Water')(id));
          attacker.energyCards.push(...water);
          log(
            state,
            `${player} attached ${water.length} Basic [W] Energy to ${attacker.card.name}.`,
          );
        },
        free: () => true,
      },
      damage: ({ state, attacker }) =>
        30 * energyOn(state, attacker).filter((energy) => isEnergyType(energy, 'Water')).length,
    },

    // ---- back into the hand ----
    'Combee|Fade Out': { after: ({ state, player }) => returnActiveToHand(state, player) },
    // "You may put this Pokémon into your hand. (Discard all cards attached to this Pokémon.)"
    "Team Rocket's Crobat ex|Assassin's Return": {
      addon: {
        prompt: 'Put this Pokémon into your hand afterwards (discarding the cards attached to it)?',
        available: () => true,
        pay: () => undefined,
      },
      after: ({ state, player, attacker, addon }) => {
        if (addon !== true || state.players[player].active !== attacker) return;
        const side = state.players[player];
        side.discard.push(...attacker.energyCards.splice(0), ...attacker.tools.splice(0));
        returnActiveToHand(state, player);
      },
    },
    'Shiftry|Energy Loop': {
      after: ({ state, player, attacker, attack }) =>
        startChoice(state, {
          player,
          source: attack.name,
          prompt: 'Choose an Energy attached to this Pokémon to put into your hand.',
          options: energyOptions(state, player, (_, holder) => holder === attacker),
          min: 1,
          max: 1,
          handler: 'energyToHand',
        }),
    },
    'Volcanion|Backfire': {
      after: ({ state, player, attacker, attack }) => {
        const options = energyOptions(
          state,
          player,
          (id, holder) => holder === attacker && providesFire(state, holder, id),
        );
        const count = Math.min(2, options.length);
        startChoice(state, {
          player,
          source: attack.name,
          prompt: `Choose ${count} [R] Energy attached to this Pokémon to put into your hand.`,
          options,
          min: count,
          max: count,
          handler: 'energiesToHand',
        });
      },
    },
    // "You may put a [W] Energy attached to this Pokémon into your hand and have this attack do 80 more damage."
    'Mega Greninja ex|Ninja Spinner': {
      addon: {
        prompt: 'Put a [W] Energy attached to this Pokémon into your hand for 80 more damage?',
        available: ({ state, attacker }) =>
          attacker.energyCards.some((id) => providesWater(state, attacker, id)),
        pay: ({ state, player, attacker }) => {
          const at = attacker.energyCards.findIndex((id) => providesWater(state, attacker, id));
          if (at < 0) return;
          const [id] = attacker.energyCards.splice(at, 1);
          state.players[player].hand.push(id);
          log(state, `${player} put ${nameOf(id)} from ${attacker.card.name} into their hand.`);
        },
      },
      damage: ({ attack, addon }) => attack.damage + (addon === true ? 80 : 0),
    },
    // "You may put all Energy attached to this Pokémon into your hand to have this attack do 80 more damage."
    'Zarude|Jungle Whip': {
      addon: {
        prompt: 'Put all Energy attached to this Pokémon into your hand for 80 more damage?',
        available: ({ attacker }) => attacker.energyCards.length > 0,
        pay: ({ state, player, attacker }) => {
          state.players[player].hand.push(...attacker.energyCards.splice(0));
          log(state, `${player} put all Energy from ${attacker.card.name} into their hand.`);
        },
      },
      damage: ({ attack, addon }) => attack.damage + (addon === true ? 80 : 0),
    },

    // ---- from the discard pile ----
    'Dedenne|Electromagnetic Sonar': {
      after: ({ state, player, attack }) =>
        startChoice(state, {
          player,
          source: attack.name,
          prompt: 'Choose a Trainer card from your discard pile to put into your hand.',
          options: discardOptions(state, player, (id) => CARD_DB[id]?.supertype === 'Trainer'),
          min: 1,
          max: 1,
          handler: 'recoverToHand',
        }),
    },
    'Iron Leaves|Recovery Net': {
      after: ({ state, player, attack }) =>
        startChoice(state, {
          player,
          source: attack.name,
          prompt: 'Choose up to 2 Pokémon from your discard pile to put into your hand.',
          options: discardOptions(state, player, (id) => CARD_DB[id]?.supertype === 'Pokemon'),
          min: 1,
          max: 2,
          handler: 'recoverToHand',
        }),
    },
  },

  choices: {
    yeet: {
      resolve: (state, choice, picks) => {
        const ids = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.cardId] : []));
        discardHandCards(state, choice.player, ids, choice.source);
      },
      bot: () => [],
    },
    energiesToHand: {
      resolve: (state, choice, picks) => {
        // Highest index first, so the positions stay right.
        const energy = picks
          .flatMap((pick) => (pick.kind === 'energy' ? [pick] : []))
          .sort((a, b) => b.index - a.index);
        for (const pick of energy) {
          const pokemon = optionPokemon(state, pick);
          const [id] = pokemon?.energyCards.splice(pick.index, 1) ?? [];
          if (!pokemon || !id) continue;
          state.players[choice.player].hand.push(id);
          log(
            state,
            `${choice.player} put ${nameOf(id)} from ${pokemon.card.name} into their hand.`,
          );
        }
      },
    },
  },
};
