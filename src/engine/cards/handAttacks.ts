import type { ChoiceOption } from '../types';
import { CARD_DB } from '../../cards/data';
import { discardOptions, energyOptions, handOptions, optionPokemon } from '../choice';
import { computeAttackDamage, remainingHp } from '../damage';
import {
  type AttackContext,
  type AttackEffect,
  type AttackQuestion,
  onEnergyAttachedFromHand,
  returnActiveToHand,
  startChoice,
} from '../effects';
import { log } from '../helpers';
import { energyFrom, energyOn, handReturnBlocked, isEnergyType } from '../passives';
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

/** Cards discarded before the damage (Shooting Moons, Rocket Feathers): read by `damage`. */
const discardedCount = new WeakMap<PokemonInPlay, number>();

/**
 * The bot's picks among `options`: the fewest that Knock Out the Defending Pokémon (by `damageWith`, before Weakness
 * and Resistance); if none do, none.
 */
function fewestToKnockOut(
  ctx: AttackContext,
  max: number,
  damageWith: (count: number) => number,
): number[] {
  const { state, attacker, defender, attack } = ctx;
  const left = remainingHp(defender, state);
  const dealt = (count: number) =>
    computeAttackDamage({ ...attack, damage: damageWith(count) }, attacker, defender, state);
  let count = 0;
  while (count <= max && dealt(count) < left) count += 1;
  const n = count <= max ? count : 0;
  return Array.from({ length: n }, (_, index) => index);
}

/**
 * Rocket Feathers, as the deck's owner plays it: discard what Knocks Out; else what Knocks Out in two attacks (else
 * nothing, except against a Pokemon worth 2+ Prizes: see `spare` below). More than 3 on a 1-Prize Pokemon only to
 * win. Given up first: Proton, Petrel, Archer, then Giovanni before
 * Ariana (Ariana before Giovanni once either player has 3 Prizes or fewer), keeping the last Ariana / Giovanni when
 * the deck holds no other. Without a Knock Out one Ariana stays for next turn (the owner, 2026-12-25), unless a
 * Transceiver or Miracle Headset in hand gets her back, or the Supporters left Knock Out next turn without her.
 */
function featherPicks(
  ctx: AttackContext,
  options: ChoiceOption[],
  damageWith: (count: number) => number,
): number[] {
  const { state, player, attacker, defender, attack } = ctx;
  const left = remainingHp(defender, state);
  const dealt = (count: number) =>
    computeAttackDamage({ ...attack, damage: damageWith(count) }, attacker, defender, state);
  const counts = Array.from({ length: options.length + 1 }, (_, count) => count);
  const side = state.players[player];
  const prizes = defender.card.prizeValue ?? 1;
  const wins = prizes >= side.prizes.length || state.players[ctx.opponent].bench.length === 0;
  const knockOut = counts.find((count) => dealt(count) >= left);
  const hits =
    knockOut !== undefined && (knockOut <= 3 || prizes > 1 || wins)
      ? knockOut
      : counts.find((count) => 2 * dealt(count) >= left);
  const late = Object.values(state.players).some((found) => found.prizes.length <= 3);
  const order = [
    'Proton',
    'Petrel',
    'Archer',
    ...(late ? ['Ariana', 'Giovanni'] : ['Giovanni', 'Ariana']),
  ];
  const seen = new Set<string>();
  const rank = (option: ChoiceOption) => {
    const name = option.kind === 'hand' ? nameOf(option.cardId) : '';
    const short = name.replace("Team Rocket's ", '');
    const last =
      (short === 'Ariana' || short === 'Giovanni') &&
      !seen.has(name) &&
      !side.deck.some((id) => nameOf(id) === name);
    seen.add(name);
    return order.indexOf(short) + (last ? order.length : 0);
  };
  const ranked = options
    .map((option, index) => ({ index, rank: rank(option), option }))
    .sort((a, b) => a.rank - b.rank);
  const has = (ids: string[], name: string) => ids.some((id) => nameOf(id) === name);
  const ariana = "Team Rocket's Ariana";
  const isAriana = ({ option }: { option: ChoiceOption }) =>
    option.kind === 'hand' && nameOf(option.cardId) === ariana;
  if (hits !== undefined) {
    const taken = ranked.slice(0, hits);
    const rest = ranked.slice(hits);
    if (
      dealt(hits) >= left ||
      !taken.some(isAriana) ||
      rest.some(isAriana) ||
      has(side.hand, 'Miracle Headset') ||
      (has(side.hand, "Team Rocket's Transceiver") && has(side.deck, ariana)) ||
      dealt(hits) + dealt(rest.length) >= left
    )
      return taken.map((entry) => entry.index);
    // (Near our last Prizes one Giovanni stays as well, for the gust that takes them: +11 and +18 points in playouts.)
    const giovanni = "Team Rocket's Giovanni";
    const stays = new Set(side.prizes.length <= 3 ? [ariana, giovanni] : [ariana]);
    const others = ranked.filter(
      ({ option }) => !(option.kind === 'hand' && stays.delete(nameOf(option.cardId))),
    );
    if (others.length >= hits || prizes > 1)
      return others.slice(0, hits).map((entry) => entry.index);
    return [];
  }
  // No Knock Out in two against a multi-Prize Pokemon: while an Ariana is in hand or still in the deck, the other
  // Supporters are dumped so that she draws more. One Ariana stays, and one Giovanni when it is
  // late or the deck holds no other.
  const drawing = has(side.hand, ariana) || has(side.deck, ariana);
  if (prizes < 2 || !drawing) return [];
  const kept = new Set([ariana]);
  if (late || !has(side.deck, "Team Rocket's Giovanni")) kept.add("Team Rocket's Giovanni");
  return ranked
    .filter(({ option }) => !(option.kind === 'hand' && kept.delete(nameOf(option.cardId))))
    .map((entry) => entry.index);
}

/**
 * "You may discard up to `limit` <cards> from your hand, and this attack does `per` (more) damage for each." The
 * player picks the cards before the attack (AttackEffect.picks).
 */
export const discardForDamage = (
  test: (id: string) => boolean,
  limit: number,
  per: number,
  more: boolean,
  what: string,
  botPicks?: typeof featherPicks,
): AttackEffect => {
  const damageWith = (ctx: AttackContext, count: number) =>
    (more ? ctx.attack.damage : 0) + per * count;
  const question = (ctx: AttackContext): AttackQuestion | null => {
    const options = handOptions(ctx.state, ctx.player, test);
    if (options.length === 0) return null;
    const max = Math.min(limit, options.length);
    return {
      prompt: `Choose up to ${max} ${what} from your hand to discard: ${per} ${more ? 'more ' : ''}damage for each.`,
      options,
      min: 0,
      max,
      // Without a Knock Out, Shooting Moons keeps its cards; Rocket Feathers has its own picks.
      bot:
        botPicks?.(ctx, options, (count) => damageWith(ctx, count)) ??
        fewestToKnockOut(ctx, max, (count) => damageWith(ctx, count)),
    };
  };
  return {
    readsHand: true,
    picks: question,
    before: (ctx) => {
      const options = handOptions(ctx.state, ctx.player, test);
      const ids = (ctx.picks ?? []).flatMap((index) => {
        const option = options[index];
        return option?.kind === 'hand' ? [option.cardId] : [];
      });
      discardedCount.set(ctx.attacker, ids.length);
      discardHandCards(ctx.state, ctx.player, ids, ctx.attack.name);
    },
    // While the bot only estimates the attack, it counts what it would discard.
    damage: (ctx) =>
      damageWith(ctx, discardedCount.get(ctx.attacker) ?? question(ctx)?.bot.length ?? 0),
    after: ({ attacker }) => {
      discardedCount.delete(attacker);
    },
  };
};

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
    fromHand: true,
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
      readsHand: true,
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
    'Mega Clefable ex|Shooting Moons': discardForDamage(isEnergyCard, 4, 40, true, 'Energy cards'),
    "Team Rocket's Honchkrow|Rocket Feathers": discardForDamage(
      isTeamRocketSupporter,
      99,
      60,
      false,
      '"Team Rocket" Supporter cards',
      featherPicks,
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
      readsHand: true,
      // "You may attach any number of Basic [W] Energy cards from your hand to this Pokémon. This attack does 30
      // damage for each [W] Energy attached to this Pokémon." Chosen before the attack; the bot attaches them all.
      picks: ({ state, player }) => {
        const options = handOptions(state, player, isBasicEnergyOf('Water'));
        return options.length === 0
          ? null
          : {
              prompt:
                'Choose any number of Basic [W] Energy cards from your hand to attach to this Pokémon.',
              options,
              min: 0,
              max: options.length,
              bot: options.map((_, index) => index),
            };
      },
      before: ({ state, player, attacker, picks }) => {
        const side = state.players[player];
        const options = handOptions(state, player, isBasicEnergyOf('Water'));
        const at = (picks ?? []).flatMap((index) => {
          const option = options[index];
          return option?.kind === 'hand' ? [option.index] : [];
        });
        const water = at.map((index) => side.hand[index]);
        side.hand = side.hand.filter((_, index) => !at.includes(index));
        for (const id of water) {
          attacker.energyCards.push(id);
          onEnergyAttachedFromHand(state, player, attacker, id);
        }
        if (water.length > 0) {
          log(
            state,
            `${player} attached ${water.length} Basic [W] Energy to ${attacker.card.name}.`,
          );
        }
      },
      damage: ({ state, player, attacker, picks }) => {
        // Estimating (no picks yet): as if every Basic [W] Energy in the hand were attached.
        const pending =
          picks === undefined ? hand(state, player).filter(isBasicEnergyOf('Water')).length : 0;
        return (
          30 *
          (energyOn(state, attacker).filter((energy) => isEnergyType(energy, 'Water')).length +
            pending)
        );
      },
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
        // Mentally Calm keeps it in play, so it keeps its cards too.
        if (!handReturnBlocked(state, attacker))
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
          !handReturnBlocked(state, attacker) &&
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
        available: ({ state, attacker }) =>
          !handReturnBlocked(state, attacker) && attacker.energyCards.length > 0,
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
          if (pokemon && handReturnBlocked(state, pokemon)) continue;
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
