import { CARD_DB } from '../../cards/data';
import { handOptions, pokemonOptions } from '../choice';
import {
  type AttackContext,
  type AttackEffect,
  attackOptions,
  CHOICE_HANDLERS,
  deckSearch,
  discardAllEnergy,
  handValue,
  onDefenderNextTurn,
  startChoice,
  TRAINER_EFFECTS,
} from '../effects';
import { discardStadium, flipCoinLogged, inPlay, isBasicEnergy, log } from '../helpers';
import { addSideEffect } from '../lasting';
import { attackEffectsPreventedReason, handReturnBlocked, isFuture } from '../passives';
import { shuffle } from '../rng';
import { beginSearch } from '../search';
import type { HandLock, PendingAttach, PlayerId } from '../types';
import { devolve } from './devolve';
import { chooseFromHand, revealHand } from './opponentHand';
import type { EffectModule } from './registry';

/**
 * Batch N: attacks on the opponent's hand and deck (discard a random card, reveal the hand, discard the top of the
 * deck, "can't play Items next turn") and the attacks that look at the top of the attacker's own deck.
 *
 * "Next turn" locks are side effects on the opponent (`handLock`, see lasting.ts): they are on the player, not the
 * Defending Pokémon, so nothing that protects a Pokémon from attack effects stops them. Milling and hand effects aren't
 * effects on a Pokémon either.
 */

const card = (id: string) => CARD_DB[id];
export const isTrainer = (id: string) => card(id)?.supertype === 'Trainer';
const hasSubtype = (id: string, subtype: string) => (card(id)?.subtypes ?? []).includes(subtype);
const isSupporter = (id: string) => isTrainer(id) && hasSubtype(id, 'Supporter');
const isBasicPokemonCard = (id: string) =>
  card(id)?.supertype === 'Pokemon' && hasSubtype(id, 'Basic');

/**
 * The card data marks neither Ancient nor Future cards: the Ancient Supporters and Future Trainers in it, by name.
 * Future Pokémon are the "Iron ..." ones (`isFuture`).
 */
const ANCIENT_SUPPORTERS = new Set(["Explorer's Guidance", "Professor Sada's Vitality"]);
const FUTURE_TRAINERS = new Set(['Prime Catcher', 'Reboot Pod']);
const isFutureCard = (id: string) =>
  card(id)?.supertype === 'Pokemon' ? isFuture(card(id)) : FUTURE_TRAINERS.has(card(id)?.name);

// ---- The deck ----

/** Discard the top `count` cards of `whose` deck (fewer when it runs out). */
function mill(ctx: AttackContext, count: number, whose: 'theirs' | 'mine'): string[] {
  const { state, player, opponent } = ctx;
  const owner = whose === 'theirs' ? opponent : player;
  const side = state.players[owner];
  const gone = side.deck.splice(0, Math.max(count, 0));
  side.discard.push(...gone);
  if (gone.length > 0) {
    log(
      state,
      `${owner} discarded the top ${gone.length} card${gone.length === 1 ? '' : 's'} of their deck: ${gone
        .map((id) => card(id).name)
        .join(', ')}.`,
    );
  }
  return gone;
}
export const millTheirs = (count: number) => (ctx: AttackContext) => {
  mill(ctx, count, 'theirs');
};
const millMine = (count: number) => (ctx: AttackContext) => {
  mill(ctx, count, 'mine');
};

/** Flip coins (or until tails) and return the heads. */
export function heads(ctx: AttackContext, coins: number | 'untilTails'): number {
  let count = 0;
  if (coins === 'untilTails') {
    while (flipCoinLogged(ctx.state) === 'heads') count += 1;
    return count;
  }
  for (let i = 0; i < coins; i += 1) if (flipCoinLogged(ctx.state) === 'heads') count += 1;
  return count;
}

/** "Look at the top N cards of your deck. You may put any number of Pokémon you find there onto your Bench." */
const benchFromTop =
  (count: number) =>
  ({ state, player, attack }: AttackContext) => {
    if (state.players[player].deck.length === 0) return;
    beginSearch(state, {
      ...deckSearch(player, attack.name, {
        filter: { supertype: 'Pokemon', subtype: 'Basic' },
        max: count,
        destination: 'bench',
      }),
      scope: { kind: 'top', count },
    });
  };

/** Cards removed from the deck by Destructo-Press and Hammer-lanche, read by `damage`. */
const counted = new WeakMap<object, number>();

// ---- The hand ----

/** "Discard a random card from your opponent's hand." */
function discardRandom(ctx: AttackContext, count = 1): void {
  const { state, opponent } = ctx;
  const side = state.players[opponent];
  for (let i = 0; i < count && side.hand.length > 0; i += 1) {
    const [id] = shuffle(side.hand, state);
    side.hand.splice(side.hand.indexOf(id), 1);
    side.discard.push(id);
    log(state, `${opponent} discarded ${card(id).name}, chosen at random from their hand.`);
  }
}

/** "Choose a random card from your opponent's hand. Your opponent reveals that card and shuffles it into their deck." */
export function randomIntoDeck({ state, opponent }: AttackContext): void {
  const side = state.players[opponent];
  if (side.hand.length === 0) return;
  const [id] = shuffle(side.hand, state);
  side.hand.splice(side.hand.indexOf(id), 1);
  side.deck = shuffle([...side.deck, id], state);
  log(
    state,
    `${opponent} revealed ${card(id).name} (chosen at random) and shuffled it into their deck.`,
  );
}

/** The owner of the hand picks `count` cards of it, which go to the discard pile or are shuffled into the deck. */
function ownerPicks(
  ctx: AttackContext,
  chooser: PlayerId,
  count: number,
  to: 'discard' | 'shuffle',
  prompt: string,
): void {
  const options = handOptions(ctx.state, chooser);
  if (options.length === 0 || count <= 0) return;
  const n = Math.min(count, options.length);
  startChoice(ctx.state, {
    player: chooser,
    source: ctx.attack.name,
    prompt,
    options,
    min: n,
    max: n,
    handler: 'handAway',
    data: { to },
  });
}

const reveal = ({ state, opponent }: AttackContext) => revealHand(state, opponent);

// ---- Next turn ----

/** "During your opponent's next turn, they can't play any <cards> from their hand." */
export const lock =
  (kind: HandLock) =>
  ({ state, opponent, attack }: AttackContext) => {
    addSideEffect(state, {
      kind: 'handLock',
      lock: kind,
      player: opponent,
      source: attack.name,
      inTurns: 1,
    });
    log(state, `${attack.name}: ${opponent} is locked out (${kind}) during their next turn.`);
  };

const both =
  (...steps: ((ctx: AttackContext) => void)[]) =>
  (ctx: AttackContext) => {
    for (const step of steps) step(ctx);
  };

/** Dragon Pulse and the like: one effect for several keys. */
const each = (keys: string[], effect: AttackEffect) =>
  Object.fromEntries(keys.map((key) => [key, effect]));

export const effects: EffectModule = {
  attacks: {
    // ---- Discard the top of the opponent's deck ----
    ...each(
      [
        'Deino|Stomp Off',
        'Drilbur|Burrow',
        'Gurdurr|Hammer Arm',
        'Sizzlipede|Controlled Burn',
        'Spiritomb|Mountain Breaker',
        "Team Rocket's Larvitar|Mountain Munch",
      ],
      { after: millTheirs(1) },
    ),
    ...each(
      ['Mega Heracross ex|Mountain Ramming', 'Tyranitar|Cracking Stomp', 'Zweilous|Stomp Off'],
      { after: millTheirs(2) },
    ),
    'Hydreigon ex|Crashing Headbutt': { after: millTheirs(3) },
    'Great Tusk|Land Collapse': {
      // "If you played an Ancient Supporter card from your hand during this turn, discard 3 more cards."
      after: (ctx) =>
        mill(
          ctx,
          ANCIENT_SUPPORTERS.has(ctx.state.turnFlags.supporterName ?? '') ? 4 : 1,
          'theirs',
        ),
    },
    'Maushold|Gnaw Together': {
      // A coin for each Maushold you have in play; 2 cards for each heads.
      after: (ctx) => {
        const mausholds = inPlay(ctx.state, ctx.player).filter((p) => p.card.name === 'Maushold');
        mill(ctx, 2 * heads(ctx, mausholds.length), 'theirs');
      },
    },
    'Tyrantrum|Wreak Havoc': { after: (ctx) => mill(ctx, heads(ctx, 'untilTails'), 'theirs') },

    // ---- Discard the top of your own deck ----
    ...each(['Haxorus|Dragon Pulse', 'Wo-Chien|Entangling Whip'], { after: millMine(3) }),
    'Salamence ex|Dragon Pulse': { after: millMine(2) },
    'Gible|Dragon Pulse': { after: millMine(1) },
    'Gabite|Dragon Pulse': { after: millMine(2) },
    'Mega Abomasnow ex|Hammer-lanche': {
      // Discard the top 6 first: 100 for each Basic [W] Energy card among them.
      before: (ctx) => {
        const gone = mill(ctx, 6, 'mine');
        counted.set(
          ctx.attacker,
          gone.filter((id) => isBasicEnergy(id) && card(id).provides === 'Water').length,
        );
      },
      // While the bot estimates, nothing is known about the deck: count none.
      damage: (ctx) => 100 * (counted.get(ctx.attacker) ?? 0),
      after: ({ attacker }) => {
        counted.delete(attacker);
      },
    },
    'Iron Thorns|Destructo-Press': {
      // Reveal the top 5: 70 for each Future card; those are discarded, the others shuffled back.
      before: (ctx) => {
        const side = ctx.state.players[ctx.player];
        const top = side.deck.splice(0, 5);
        const future = top.filter(isFutureCard);
        log(
          ctx.state,
          `${ctx.player} revealed ${top.map((id) => card(id).name).join(', ') || 'no cards'}.`,
        );
        side.discard.push(...future);
        side.deck = shuffle([...side.deck, ...top.filter((id) => !isFutureCard(id))], ctx.state);
        counted.set(ctx.attacker, future.length);
      },
      damage: (ctx) => 70 * (counted.get(ctx.attacker) ?? 0),
      after: ({ attacker }) => {
        counted.delete(attacker);
      },
    },
    'Rockruff|Dig It Up': {
      // "Look at the top card of your deck. You may discard that card."
      after: ({ state, player, attack }) => {
        if (state.players[player].deck.length === 0) return;
        beginSearch(state, {
          ...deckSearch(player, attack.name, {
            filter: {},
            max: 1,
            destination: 'discard',
            rest: 'keep',
          }),
          scope: { kind: 'top', count: 1 },
        });
      },
    },
    'Mega Delphox ex|Trick Portal': { after: benchFromTop(9) },
    'Reuniclus|Summoning Gate': { after: benchFromTop(8) },
    'Tatsugiri ex|Cinnabar Lure': { after: benchFromTop(10) },
    'Lapras ex|Larimar Rain': {
      // The top 20: any number of Energy cards attached to your Pokémon in any way you like; the rest shuffled back.
      after: ({ state, player, attack }) => {
        const looked = state.players[player].deck.splice(0, 20);
        if (looked.length === 0) return;
        log(state, `${player} looked at the top ${looked.length} cards of their deck.`);
        const held: PendingAttach = {
          player,
          source: attack.name,
          cards: looked,
          filter: { supertype: 'Energy' },
          count: 'any',
          leftover: 'shuffle',
          used: [],
          optional: true,
        };
        state.pendingAttach = held;
      },
    },

    // ---- The opponent's top cards ----
    'Gothorita|Fortunate Eye': {
      // "Look at the top 5 cards of your opponent's deck and put them back in any order."
      after: ({ state, player, opponent, attack }) => {
        const count = Math.min(5, state.players[opponent].deck.length);
        if (count === 0) return;
        beginSearch(state, {
          ...deckSearch(player, attack.name, {
            filter: {},
            min: count,
            max: count,
            destination: 'top',
            rest: 'keep',
          }),
          scope: { kind: 'top', count },
          deckOwner: opponent,
        });
      },
    },
    "Team Rocket's Persian ex|Haughty Order": {
      // Reveal the top 10 of the opponent's deck; you may use an attack of a Pokémon there as this attack. The deck is
      // shuffled first (the revealed cards go back into it), then the chosen attack is used.
      after: ({ state, player, opponent, attack }) => {
        const side = state.players[opponent];
        const top = side.deck.slice(0, 10);
        log(
          state,
          `${opponent} revealed ${top.map((id) => card(id).name).join(', ') || 'no cards'}.`,
        );
        side.deck = shuffle(side.deck, state);
        const options = attackOptions(top.filter((id) => card(id)?.supertype === 'Pokemon'));
        startChoice(state, {
          player,
          source: attack.name,
          prompt: 'You may choose an attack to use as this attack.',
          options,
          min: 0,
          max: 1,
          handler: 'mayCopyAttack',
        });
      },
    },

    // ---- The opponent's hand: at random ----
    ...each(
      [
        'Espeon ex|Psych Out',
        'Gourgeist ex|Ghostly Touch',
        'Scraggy|Knock Off',
        "Team Rocket's Chingling|Chiming Commotion",
        'Tyranitar ex|Tyrannical Crush',
      ],
      { after: (ctx) => discardRandom(ctx) },
    ),
    ...each(['Mega Scrafty ex|Outlaw Leg', 'Scovillain ex|Two-Headed Crushing'], {
      after: both((ctx) => discardRandom(ctx), millTheirs(1)),
    }),
    ...each(['Aipom|Astonish', 'Snorunt|Astonish', "Team Rocket's Meowth|Paw-cket Pilfer"], {
      after: randomIntoDeck,
    }),

    // ---- The opponent's hand: revealed ----
    ...each(['Hoothoot|Silent Wing', 'Shinx|Curiosity'], { after: reveal }),
    ...each(['Luxray ex|Piercing Gaze', 'Mega Absol ex|Claw of Darkness'], {
      after: ({ state, player, opponent, attack }) => {
        if (state.players[opponent].hand.length === 0)
          return reveal({ state, opponent } as AttackContext);
        chooseFromHand(state, player, attack.name, opponent, () => true, {
          max: 1,
          to: 'discard',
          prompt: "Choose a card in your opponent's hand to discard.",
        });
      },
    }),
    "N's Purrloin|Thieving Swipe": {
      after: ({ state, player, opponent, attack }) => {
        if (state.players[opponent].hand.length === 0)
          return reveal({ state, opponent } as AttackContext);
        chooseFromHand(state, player, attack.name, opponent, () => true, {
          max: 1,
          to: 'bottom',
          prompt: "Choose a card in your opponent's hand to put on the bottom of their deck.",
        });
      },
    },
    'Lickitung|Tongue Pull': {
      // "Put up to 2 Basic Pokémon you find there onto your opponent's Bench."
      after: ({ state, player, opponent, attack }) => {
        const side = state.players[opponent];
        const room = side.benchLimit - side.bench.length;
        if (!side.hand.some(isBasicPokemonCard) || room <= 0) {
          revealHand(state, opponent);
          return;
        }
        chooseFromHand(state, player, attack.name, opponent, isBasicPokemonCard, {
          max: Math.min(2, room),
          min: 0,
          to: 'bench',
          prompt: "Choose up to 2 Basic Pokémon in your opponent's hand to put onto their Bench.",
        });
      },
    },
    'Rotom|Crushing Pulse': {
      // Discard all Items and Tools found there.
      after: ({ state, opponent }) => {
        revealHand(state, opponent);
        const side = state.players[opponent];
        const gone = side.hand.filter(
          (id) =>
            isTrainer(id) &&
            (hasSubtype(id, 'Item') || hasSubtype(id, 'Pokémon Tool') || hasSubtype(id, 'Tool')),
        );
        side.hand = side.hand.filter((id) => !gone.includes(id));
        side.discard.push(...gone);
        if (gone.length > 0)
          log(state, `${opponent} discarded ${gone.map((id) => card(id).name).join(', ')}.`);
      },
    },
    'Whimsicott ex|Wondrous Cotton': {
      // 50 for each Trainer card in the revealed hand.
      before: reveal,
      damage: ({ state, opponent }) => 50 * state.players[opponent].hand.filter(isTrainer).length,
    },
    'Chandelure|Mind Ruler': {
      damage: ({ state, opponent }) => 30 * state.players[opponent].hand.length,
    },
    'Mr. Mime|Look-Alike Show': {
      // "You may use the effect of a Supporter card you find there as the effect of this attack." Only a Supporter
      // whose conditions the attacking player meets can be chosen; the card stays in the opponent's hand.
      after: ({ state, player, opponent, attack }) => {
        revealHand(state, opponent);
        const names = [
          ...new Set(state.players[opponent].hand.filter(isSupporter).map((id) => card(id).name)),
        ].filter((name) => {
          const effect = TRAINER_EFFECTS[name];
          return effect && (effect.unavailable?.(state, player) ?? null) === null;
        });
        startChoice(state, {
          player,
          source: attack.name,
          prompt:
            "You may choose a Supporter in your opponent's hand: its effect is this attack's effect.",
          options: names.map((label) => ({ kind: 'mode' as const, label })),
          min: 0,
          max: 1,
          handler: 'lookAlike',
        });
      },
    },

    // ---- The opponent's hand: they choose ----
    'Banette|Cursed Words': {
      after: (ctx) =>
        ownerPicks(
          ctx,
          ctx.opponent,
          3,
          'shuffle',
          'Choose 3 cards from your hand to shuffle into your deck.',
        ),
    },
    'Salazzle|Sudden Scorching': {
      // 3 in all if this Pokémon evolved from Salandit during this turn.
      after: (ctx) => {
        const { state, attacker } = ctx;
        const fromSalandit =
          attacker.turnPlayed === state.turnNumber &&
          card(attacker.evolvedFrom[attacker.evolvedFrom.length - 1] ?? '')?.name === 'Salandit';
        const count = fromSalandit ? 3 : 1;
        ownerPicks(
          ctx,
          ctx.opponent,
          count,
          'discard',
          `Choose ${count} card${count === 1 ? '' : 's'} from your hand to discard.`,
        );
      },
    },
    "Team Rocket's Porygon|Hacking": {
      // "Discard a card from your hand. If you do, your opponent discards a card from their hand."
      after: (ctx) => {
        const { state, player, attack } = ctx;
        const options = handOptions(state, player);
        if (options.length === 0) return;
        startChoice(state, {
          player,
          source: attack.name,
          prompt:
            'Choose a card from your hand to discard. Then your opponent discards a card from their hand.',
          options,
          min: 1,
          max: 1,
          handler: 'handAway',
          data: { to: 'discard', then: 'opponentDiscards' },
        });
      },
    },

    // ---- Energy and Pokémon of the opponent ----
    'Paldean Tauros|Upthrusting Horns': {
      // "You may put 2 Energy attached to your opponent's Active Stage 2 Pokémon into their hand."
      after: ({ state, player, opponent, attacker, defender, attack }) => {
        if (
          !(defender.card.subtypes ?? []).includes('Stage 2') ||
          defender.energyCards.length === 0
        )
          return;
        if (attackEffectsPreventedReason(state, player, opponent, defender, attacker)) return;
        const options = defender.energyCards.map((cardId, index) => ({
          kind: 'energy' as const,
          owner: opponent,
          slot: 'active' as const,
          index,
          cardId,
        }));
        startChoice(state, {
          player,
          source: attack.name,
          prompt:
            "You may choose 2 Energy attached to your opponent's Active Pokémon to put into their hand.",
          options,
          min: 0,
          max: Math.min(2, options.length),
          energyCost: Math.min(2, options.length),
          handler: 'energiesToOwnersHand',
          doneLabel: 'Skip',
        });
      },
    },
    'Espathra|Mystical Eyes': {
      // Devolve 1 of the opponent's evolved Pokémon: its highest Stage card goes into their hand. The attacking player
      // picks which. Effect prevention protects the Pokémon.
      after: ({ state, player, opponent, attacker, attack }) => {
        const options = pokemonOptions(
          state,
          opponent,
          (pokemon) =>
            pokemon.evolvedFrom.length > 0 &&
            !attackEffectsPreventedReason(state, player, opponent, pokemon, attacker),
        );
        startChoice(state, {
          player,
          source: attack.name,
          prompt: "Choose 1 of your opponent's evolved Pokémon to devolve.",
          options,
          min: 1,
          max: 1,
          handler: 'devolveOpponent',
        });
      },
    },

    // ---- Next turn ----
    'Frillish|Oceanic Gloom': { after: lock('Item') },
    'Galvantula ex|Fulgurite': {
      after: both(
        ({ state, player, attacker }) => discardAllEnergy(state, player, attacker),
        lock('Item'),
      ),
    },
    'Bronzong|Evolution Jammer': { after: lock('evolve') },
    'Seismitoad|Quaking Fist': { after: lock('trainerFlip') },
    'Scream Tail ex|Scream': {
      // "You can use this attack only if you go second, and only during your first turn": turn 2.
      unavailable: (state) =>
        state.turnNumber === 2 ? null : 'Only during your first turn, going second',
      after: lock('Supporter'),
    },
    'Chi-Yu|Scorching Earth': {
      // "If your opponent has a Stadium in play, discard it. If you do, your opponent can't play any Stadium cards from
      // their hand during their next turn." Their Stadium is one they played.
      after: (ctx) => {
        const { state, opponent } = ctx;
        if (!state.stadium || state.stadiumOwner !== opponent) return;
        log(state, `${ctx.attack.name} discarded ${card(state.stadium).name}.`);
        discardStadium(state);
        lock('Stadium')(ctx);
      },
    },
    'Trevenant|Cursed Roots': {
      // "Energy can't be attached from your opponent's hand to the Defending Pokémon."
      after: (ctx) => onDefenderNextTurn(ctx, { kind: 'noEnergyFromHand' }),
    },
  },

  choices: {
    handAway: {
      // Cards a player chose from their own hand: discarded or shuffled into the deck. Hacking: then the opponent
      // discards one.
      resolve: (state, choice, picks) => {
        const side = state.players[choice.player];
        const at = picks.flatMap((pick) => (pick.kind === 'hand' ? [pick.index] : []));
        const cards = at.map((index) => side.hand[index]);
        side.hand = side.hand.filter((_, index) => !at.includes(index));
        if (choice.data?.to === 'shuffle') side.deck = shuffle([...side.deck, ...cards], state);
        else side.discard.push(...cards);
        log(
          state,
          `${choice.player} ${choice.data?.to === 'shuffle' ? 'shuffled into their deck' : 'discarded'} ${cards
            .map((id) => card(id).name)
            .join(', ')}.`,
        );
        if (choice.data?.then === 'opponentDiscards' && cards.length > 0) {
          const opponent: PlayerId = choice.player === 'player' ? 'bot' : 'player';
          const options = handOptions(state, opponent);
          if (options.length === 0) return;
          startChoice(state, {
            player: opponent,
            source: choice.source,
            prompt: 'Choose a card from your hand to discard.',
            options,
            min: 1,
            max: 1,
            handler: 'handAway',
            data: { to: 'discard' },
          });
        }
      },
      // The least useful cards: Energy, then Trainers, then Pokémon.
      bot: (_state, choice) =>
        choice.options
          .map((option, index) => ({
            index,
            value: option.kind === 'hand' ? handValue(option.cardId) : 9,
          }))
          .sort((a, b) => a.value - b.value)
          .slice(0, choice.min)
          .map(({ index }) => index),
    },

    mayCopyAttack: {
      // Haughty Order: "you may": no pick uses nothing.
      resolve: (state, choice, picks) => {
        if (picks.length > 0) CHOICE_HANDLERS.copyAttack.resolve(state, choice, picks);
      },
      bot: (state, choice) => CHOICE_HANDLERS.copyAttack.bot?.(state, choice) ?? [0],
    },

    lookAlike: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'mode') return;
        log(state, `${choice.player} used the effect of ${pick.label} (${choice.source}).`);
        TRAINER_EFFECTS[pick.label]?.play(state, choice.player, pick.label);
      },
      // The bot takes the first one offered.
      bot: (_state, choice) => (choice.options.length > 0 ? [0] : []),
    },

    energiesToOwnersHand: {
      resolve: (state, _choice, picks) => {
        const order = picks
          .flatMap((pick) => (pick.kind === 'energy' ? [pick] : []))
          .sort((a, b) => b.index - a.index);
        for (const pick of order) {
          const side = state.players[pick.owner];
          const pokemon = pick.slot === 'active' ? side.active : side.bench[pick.slot];
          if (pokemon && handReturnBlocked(state, pokemon)) continue;
          const [id] = pokemon?.energyCards.splice(pick.index, 1) ?? [];
          if (!id) continue;
          side.hand.push(id);
          log(state, `${card(id).name} was put into ${pick.owner}'s hand.`);
        }
      },
      // Always: it costs nothing.
      bot: (_state, choice) =>
        choice.options.slice(0, choice.energyCost ?? 0).map((_, index) => index),
    },

    devolveOpponent: {
      resolve: (state, choice, [pick]) => {
        if (pick?.kind !== 'pokemon') return;
        const side = state.players[pick.owner];
        const pokemon = pick.slot === 'active' ? side.active : side.bench[pick.slot];
        if (pokemon) devolve(state, pick.owner, pokemon, 1, choice.source);
      },
    },
  },
};
