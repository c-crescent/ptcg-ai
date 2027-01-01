import { CARD_DB } from '../../cards/data';
import { energyOptions, optionPokemon, pokemonOptions } from '../choice';
import {
  type AttackContext,
  dealChosenDamage,
  newActiveScore,
  placeDamageCounters,
  startChoice,
  swapWithActive,
  weakestFirst,
} from '../effects';
import { flipCoinLogged, log, other, pokemonAt } from '../helpers';
import {
  attackEffectsPreventedReason,
  energyFrom,
  handReturnBlocked,
  isEnergyType,
} from '../passives';
import { inflictStatus } from '../status';
import type {
  ChoiceOption,
  EnergyType,
  GameState,
  PendingChoice,
  PlayerId,
  PokemonInPlay,
  StatusCondition,
} from '../types';
import type { EffectModule } from './registry';

/**
 * Batch B4: Trainers that switch Pokémon, move Energy between them or give Special Conditions (the Catchers, Repel,
 * Scramble Switch, Scoop Up Cyclone, Dangerous Laser, Dark Bell, ...).
 */

const isBench = (_: PokemonInPlay, slot: 'active' | number) => slot !== 'active';
const isRocket = (pokemon: PokemonInPlay) => pokemon.card.name.startsWith("Team Rocket's ");
const isBasic = (pokemon: PokemonInPlay) => (pokemon.card.subtypes ?? []).includes('Basic');
const benchOf = (state: GameState, player: PlayerId) => state.players[player].bench;
const noBench = (who: string) => `${who} no Benched Pokémon`;

/** The best of the player's Benched Pokémon to bring up (the bot's answer to its own switch). */
const bestNewActive = (state: GameState, choice: PendingChoice): number[] => {
  const scores = choice.options.map((option) =>
    option.kind === 'pokemon' ? newActiveScore(state, optionPokemon(state, option)!) : -Infinity,
  );
  return [scores.indexOf(Math.max(...scores))];
};

/** "Switch in 1 of your opponent's Benched Pokémon": a choice for `player`, answered by `handler`. */
function chooseGust(
  state: GameState,
  player: PlayerId,
  source: string,
  handler: string,
  test: (pokemon: PokemonInPlay) => boolean = () => true,
): void {
  startChoice(state, {
    player,
    source,
    prompt: "Choose one of your opponent's Benched Pokémon to switch in to the Active Spot.",
    options: pokemonOptions(
      state,
      other(player),
      (pokemon, slot) => isBench(pokemon, slot) && test(pokemon),
    ),
    min: 1,
    max: 1,
    handler,
  });
}

/** "Switch your Active Pokémon with 1 of your Benched Pokémon": a choice among those that pass `test`. */
function chooseOwnSwitch(
  state: GameState,
  player: PlayerId,
  source: string,
  handler: string,
  test: (pokemon: PokemonInPlay) => boolean = () => true,
): void {
  startChoice(state, {
    player,
    source,
    prompt: 'Choose a Benched Pokémon to switch with your Active Pokémon.',
    options: pokemonOptions(
      state,
      player,
      (pokemon, slot) => isBench(pokemon, slot) && test(pokemon),
    ),
    min: 1,
    max: 1,
    handler,
  });
}

/** The Energy attached to `pokemon`, as options for a choice about moving it to the new Active Pokémon. */
function chooseEnergyMove(
  state: GameState,
  player: PlayerId,
  source: string,
  options: ChoiceOption[],
  { min, max, prompt }: { min: number; max: number; prompt: string },
): void {
  if (options.length === 0) return;
  startChoice(state, {
    player,
    source,
    prompt,
    options,
    min,
    max,
    handler: 'moveEnergyToActive',
    doneLabel: 'Done',
  });
}

/** Put a Special Condition on `player`'s Active Pokémon and say so. */
function condition(state: GameState, player: PlayerId, status: StatusCondition): boolean {
  const active = state.players[player].active;
  if (!inflictStatus(state, player, status)) return false;
  log(state, `${active?.card.name} is now ${status}.`);
  return true;
}

/** Whether a Special Condition would change anything on this Active Pokémon. */
const lacks = (pokemon: PokemonInPlay | null, status: StatusCondition) =>
  !!pokemon && !pokemon.status.includes(status);

/** Put a Pokémon into its owner's hand, with everything attached to it or (`attached: 'discard'`) discarding that. */
export function scoopUp(
  state: GameState,
  player: PlayerId,
  slot: 'active' | number,
  attached: 'hand' | 'discard' = 'hand',
): void {
  const owner = state.players[player];
  const pokemon = pokemonAt(state, player, slot);
  if (!pokemon) return;
  if (handReturnBlocked(state, pokemon)) {
    log(state, `${pokemon.card.name} can't be put into ${player}'s hand (Mentally Calm).`);
    return;
  }
  owner.hand.push(pokemon.card.id, ...pokemon.evolvedFrom);
  owner[attached].push(...pokemon.energyCards, ...pokemon.tools);
  if (slot === 'active') {
    owner.active = null;
    // The owner chooses a new Active from the Bench (with none left, the game is lost).
    if (owner.bench.length > 0 && !state.pendingPromotions.includes(player)) {
      state.pendingPromotions.push(player);
    }
  } else {
    owner.bench.splice(slot, 1);
  }
  log(
    state,
    attached === 'hand'
      ? `${player} put ${pokemon.card.name} and all attached cards into their hand.`
      : `${player} put ${pokemon.card.name} into their hand and discarded all cards attached to it.`,
  );
}

// ---- Attacks that switch in the opponent's Benched Pokémon (Follow Me, Drag Off) ----

/**
 * "Switch in 1 of your opponent's Benched Pokémon to the Active Spot" by an attack's effect (the attacker's player
 * picks; a Benched Pokémon an effect stops attack effects on can't be picked). With `damage`: "This attack does N
 * damage to the new Active Pokémon" (Weakness and Resistance apply to it, as it is the Active Pokémon).
 */
export const gustByAttack =
  (damage = 0) =>
  ({ state, player, opponent, attacker, attack }: AttackContext): void =>
    startChoice(state, {
      player,
      source: attack.name,
      prompt: "Choose one of your opponent's Benched Pokémon to switch in to the Active Spot.",
      options: pokemonOptions(
        state,
        opponent,
        (pokemon, slot) =>
          isBench(pokemon, slot) &&
          attackEffectsPreventedReason(state, player, opponent, pokemon, attacker) === null,
      ),
      min: 1,
      max: 1,
      handler: 'gustByAttack',
      data: { damage },
    });

// ---- Moving Energy between a player's Pokémon (Cold Cyclone, Jet Cyclone, Tricky Steps, Inviting Kiss, ...) ----

interface MoveEnergyOptions {
  /** How many Energy cards (fewer when the Pokémon has fewer). */
  count: number;
  /** Only Energy that provides this type. */
  type?: EnergyType;
  /** "You may move": picking none is allowed (the bot moves one). */
  optional?: boolean;
  /** Move them to this Benched Pokémon instead of asking which. */
  to?: PokemonInPlay;
}

/**
 * "Move N Energy from <this Pokémon / the Defending Pokémon> to 1 of <its player's> Benched Pokémon": `chooser`
 * picks the cards, then the Benched Pokémon (asked only when more than one can get them). `owner` is whose Pokémon
 * `from` is. On the opponent's Pokémon, an effect that stops an attack's effects on `from` or on the Benched Pokémon
 * stops it.
 */
export function moveEnergy(
  ctx:
    | AttackContext
    | { state: GameState; player: PlayerId; attacker: PokemonInPlay; attack: { name: string } },
  owner: PlayerId,
  from: PokemonInPlay,
  { count, type, optional, to }: MoveEnergyOptions,
): void {
  const { state, player, attacker, attack } = ctx;
  const foe = owner !== player;
  const free = (pokemon: PokemonInPlay) =>
    !foe || attackEffectsPreventedReason(state, player, owner, pokemon, attacker) === null;
  if (!free(from)) {
    log(state, `${attack.name}: its effect on ${from.card.name} was prevented.`);
    return;
  }
  const targets = benchOf(state, owner).filter((pokemon) => (to ? pokemon === to : free(pokemon)));
  const cards = energyOptions(
    state,
    owner,
    (id, holder) =>
      holder === from &&
      (!type || energyFrom(state, from, id).some((energy) => isEnergyType(energy, type))),
  );
  if (targets.length === 0 || cards.length === 0) return;
  const n = Math.min(count, cards.length);
  startChoice(state, {
    player,
    source: attack.name,
    prompt: `Choose ${n === 1 ? 'an Energy' : `${n} Energy`} attached to ${foe ? "your opponent's" : 'this'} ${from.card.name} to move to ${foe ? 'one of their' : 'one of your'} Benched Pokémon.`,
    options: cards,
    min: optional ? 0 : n,
    max: n,
    handler: 'moveEnergyCards',
    data: {
      owner,
      targets: targets.map((pokemon) => benchOf(state, owner).indexOf(pokemon)).join(','),
    },
  });
}

/** The Energy cards at these options, in order (highest index first so that taking them keeps the others in place). */
const energyIndices = (picks: ChoiceOption[]): number[] =>
  picks.flatMap((pick) => (pick.kind === 'energy' ? [pick.index] : [])).sort((a, b) => b - a);

export const effects: EffectModule = {
  attacks: {
    // ---- B: switch in 1 of the opponent's Benched Pokémon ----
    'Clefairy|Follow Me': { after: gustByAttack() },
    'Primeape|Drag Off': { after: gustByAttack(30) },

    // ---- P: move Energy ----
    // "Move a [W] Energy from this Pokémon to 1 of your Benched Pokémon."
    'Frosmoth|Cold Cyclone': {
      after: (ctx) => moveEnergy(ctx, ctx.player, ctx.attacker, { count: 1, type: 'Water' }),
    },
    // "Move an Energy from this Pokémon to 1 of your Benched Pokémon."
    'Volcanion ex|Scorching Cyclone': {
      after: (ctx) => moveEnergy(ctx, ctx.player, ctx.attacker, { count: 1 }),
    },
    'Mega Gengar ex|Void Gale': {
      after: (ctx) => moveEnergy(ctx, ctx.player, ctx.attacker, { count: 1 }),
    },
    // "Move 3 Energy from this Pokémon to 1 of your Benched Pokémon."
    'Yanmega ex|Jet Cyclone': {
      after: (ctx) => moveEnergy(ctx, ctx.player, ctx.attacker, { count: 3 }),
    },
    // "You may move an Energy from your opponent's Active Pokémon to 1 of their Benched Pokémon."
    'Gengar ex|Tricky Steps': {
      after: (ctx) => moveEnergy(ctx, ctx.opponent, ctx.defender, { count: 1, optional: true }),
    },
    "Team Rocket's Zapdos|Jamming Wing": {
      after: (ctx) => moveEnergy(ctx, ctx.opponent, ctx.defender, { count: 1, optional: true }),
    },
  },

  trainers: {
    // "Flip a coin. If heads, switch in 1 of your opponent's Benched Pokémon."
    'Pokémon Catcher': {
      unavailable: (state, player) =>
        benchOf(state, other(player)).length > 0 ? null : noBench('Your opponent has'),
      play: (state, player, source) => {
        if (flipCoinLogged(state) === 'heads') chooseGust(state, player, source, 'bossOrders');
      },
    },

    // "Switch in 1 of your opponent's Benched Pokémon. If you do, switch your Active Pokémon with 1 of yours."
    'Prime Catcher': {
      unavailable: (state, player) =>
        benchOf(state, other(player)).length > 0 ? null : noBench('Your opponent has'),
      play: (state, player, source) => chooseGust(state, player, source, 'primeCatcherTarget'),
    },

    // The opponent chooses.
    Repel: {
      unavailable: (state, player) =>
        benchOf(state, other(player)).length > 0 ? null : noBench('Your opponent has'),
      play: (state, player, source) => chooseOwnSwitch(state, other(player), source, 'repelSwitch'),
    },

    // "... Then, you may move as many Energy attached to the old Active Pokémon to the new Active Pokémon."
    'Scramble Switch': {
      unavailable: (state, player) =>
        benchOf(state, player).length > 0 ? null : noBench('You have'),
      play: (state, player, source) => chooseOwnSwitch(state, player, source, 'scrambleSwitch'),
    },

    // Any of your Pokémon, even the only one (then you have none in play and lose).
    'Scoop Up Cyclone': {
      unavailable: (state, player) =>
        pokemonOptions(state, player).length > 0 ? null : 'You have no Pokémon in play',
      play: (state, player, source) =>
        startChoice(state, {
          player,
          source,
          prompt: 'Choose 1 of your Pokémon to put into your hand with all cards attached to it.',
          options: pokemonOptions(state, player),
          min: 1,
          max: 1,
          handler: 'scoopUp',
        }),
    },

    'Dangerous Laser': {
      unavailable: (state, player) => {
        const active = state.players[other(player)].active;
        return lacks(active, 'Burned') || lacks(active, 'Confused')
          ? null
          : "Your opponent's Active Pokémon is already Burned and Confused";
      },
      play: (state, player) => {
        condition(state, other(player), 'Burned');
        condition(state, other(player), 'Confused');
      },
    },

    // "Both Active non-[D] Pokémon are now Confused."
    'Dark Bell': {
      unavailable: (state) =>
        (['player', 'bot'] as const).some((id) => {
          const active = state.players[id].active;
          return active && active.card.type !== 'Darkness' && lacks(active, 'Confused');
        })
          ? null
          : 'No Active Pokémon would become Confused',
      play: (state, player) => {
        for (const id of [player, other(player)]) {
          if (state.players[id].active?.card.type !== 'Darkness') condition(state, id, 'Confused');
        }
      },
    },

    // Heads: 2 counters on 1 of the opponent's Pokémon; tails: on your own Active Pokémon.
    "Team Rocket's Venture Bomb": {
      unavailable: () => null,
      play: (state, player, source) => {
        if (flipCoinLogged(state) === 'tails') {
          const active = state.players[player].active;
          if (active) placeDamageCounters(state, player, player, 'active', active, 2, null, source);
          return;
        }
        startChoice(state, {
          player,
          source,
          prompt: "Choose 1 of your opponent's Pokémon to put 2 damage counters on.",
          options: pokemonOptions(state, other(player)),
          min: 1,
          max: 1,
          handler: 'ventureBombTarget',
        });
      },
    },

    // "Switch your Active Team Rocket's Pokémon with 1 of your Benched ones. If you do, switch in 1 of your
    // opponent's Benched Pokémon."
    "Team Rocket's Giovanni": {
      unavailable: (state, player) =>
        state.players[player].active && isRocket(state.players[player].active!)
          ? pokemonOptions(state, player, (p, slot) => isBench(p, slot) && isRocket(p)).length > 0
            ? null
            : "You have no Benched Team Rocket's Pokémon"
          : "Your Active Pokémon is not a Team Rocket's Pokémon",
      play: (state, player, source) =>
        chooseOwnSwitch(state, player, source, 'giovanniSwitch', isRocket),
    },

    // The new Active Pokémon is Confused.
    "Lisia's Appeal": {
      unavailable: (state, player) =>
        pokemonOptions(state, other(player), (p, slot) => isBench(p, slot) && isBasic(p)).length > 0
          ? null
          : 'Your opponent has no Benched Basic Pokémon',
      play: (state, player, source) => chooseGust(state, player, source, 'lisiaTarget', isBasic),
    },

    "N's Plan": {
      unavailable: (state, player) =>
        state.players[player].active &&
        energyOptions(state, player, () => true).some(
          (option) => option.kind === 'energy' && option.slot !== 'active',
        )
          ? null
          : 'You have no Energy on your Benched Pokémon',
      play: (state, player, source) =>
        chooseEnergyMove(
          state,
          player,
          source,
          energyOptions(state, player).filter((o) => o.kind === 'energy' && o.slot !== 'active'),
          {
            min: 1,
            max: 2,
            prompt: 'Choose up to 2 Energy on your Benched Pokémon to move to your Active Pokémon.',
          },
        ),
    },

    // "Switch ... If you do, move an Energy from the Pokémon you moved to your Bench to the new Active Pokémon."
    "Zinnia's Trust": {
      unavailable: (state, player) =>
        benchOf(state, player).length > 0 ? null : noBench('You have'),
      play: (state, player, source) => chooseOwnSwitch(state, player, source, 'zinniaSwitch'),
    },
  },

  choices: {
    gustByAttack: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        const opponent = other(choice.player);
        swapWithActive(state, opponent, pick.slot);
        const damage = Number(choice.data?.damage ?? 0);
        const active = state.players[opponent].active;
        if (damage > 0 && active) {
          dealChosenDamage(state, choice.player, opponent, 'active', active, {
            damage,
            attack: choice.source,
            source: choice.source,
          });
        }
      },
      bot: weakestFirst,
    },

    // The cards (picked from the Pokémon's Energy), then which Benched Pokémon gets them.
    moveEnergyCards: {
      resolve: (state, choice, picks) => {
        const first = picks.find((pick) => pick.kind === 'energy');
        if (!first || first.kind !== 'energy') return;
        const owner = choice.data?.owner as PlayerId;
        const slots = String(choice.data?.targets).split(',').map(Number);
        startChoice(state, {
          player: choice.player,
          source: choice.source,
          prompt: 'Choose which Benched Pokémon gets the Energy.',
          options: slots.map((slot) => ({ kind: 'pokemon' as const, owner, slot })),
          min: 1,
          max: 1,
          handler: 'moveEnergyTo',
          data: { owner, from: String(first.slot), cards: energyIndices(picks).join(',') },
          then: choice.then,
        });
      },
      // The first Energy cards; moving one when it is optional.
      bot: (_state, choice) =>
        choice.options
          .slice(0, Math.max(choice.min, Math.min(choice.max, 1)))
          .map((_, index) => index),
    },

    moveEnergyTo: {
      resolve: (state, choice, [pick]) => {
        const owner = choice.data?.owner as PlayerId;
        const raw = String(choice.data?.from);
        const from = pokemonAt(state, owner, raw === 'active' ? 'active' : Number(raw));
        const to = optionPokemon(state, pick);
        if (!from || !to) return;
        const moved = String(choice.data?.cards)
          .split(',')
          .map(Number)
          .flatMap((index) => from.energyCards.splice(index, 1));
        to.energyCards.push(...moved);
        log(
          state,
          `${choice.source} moved ${moved.map((id) => CARD_DB[id].name).join(', ')} from ${from.card.name} to ${to.card.name}.`,
        );
      },
      // Your own Pokémon: the one best placed to attack. The opponent's: the one that matters least.
      bot: (state, choice) => {
        const owner = choice.data?.owner as PlayerId;
        const scores = choice.options.map((option) =>
          option.kind === 'pokemon' ? newActiveScore(state, optionPokemon(state, option)!) : 0,
        );
        const best = owner === choice.player ? Math.max(...scores) : Math.min(...scores);
        return [scores.indexOf(best)];
      },
    },

    // The energy of a Pokémon that was just moved to the Bench goes (up to `max`) to the new Active Pokémon.
    moveEnergyToActive: {
      resolve: (state, choice, picks) => {
        const to = state.players[choice.player].active;
        if (!to) return;
        const bySlot = new Map<string | number, number[]>();
        for (const pick of picks) {
          if (pick.kind === 'energy')
            bySlot.set(pick.slot, [...(bySlot.get(pick.slot) ?? []), pick.index]);
        }
        for (const [slot, indices] of bySlot) {
          const from = pokemonAt(state, choice.player, slot as 'active' | number);
          if (!from) continue;
          const moved = from.energyCards.filter((_, index) => indices.includes(index));
          from.energyCards = from.energyCards.filter((_, index) => !indices.includes(index));
          to.energyCards.push(...moved);
          log(
            state,
            `${choice.player} moved ${moved.length} Energy from ${from.card.name} to ${to.card.name}.`,
          );
        }
      },
      // The first ones offered (up to the limit).
      bot: (_state, choice) =>
        choice.options.slice(0, Math.max(choice.min, choice.max)).map((_, index) => index),
    },

    primeCatcherTarget: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        swapWithActive(state, other(choice.player), pick.slot);
        if (benchOf(state, choice.player).length > 0) {
          chooseOwnSwitch(state, choice.player, choice.source, 'repelSwitch');
        }
      },
      bot: weakestFirst,
    },

    repelSwitch: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind === 'pokemon' && typeof pick.slot === 'number') {
          swapWithActive(state, choice.player, pick.slot);
        }
      },
      bot: bestNewActive,
    },

    scrambleSwitch: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        swapWithActive(state, choice.player, pick.slot);
        // The old Active Pokémon now sits in the slot the new one came from.
        const old = benchOf(state, choice.player)[pick.slot];
        chooseEnergyMove(
          state,
          choice.player,
          choice.source,
          energyOptions(state, choice.player, (_, pokemon) => pokemon === old),
          {
            min: 0,
            max: old?.energyCards.length ?? 0,
            prompt: `Choose any Energy to move from ${old?.card.name} to your new Active Pokémon.`,
          },
        );
      },
      bot: bestNewActive,
    },

    zinniaSwitch: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        swapWithActive(state, choice.player, pick.slot);
        const old = benchOf(state, choice.player)[pick.slot];
        chooseEnergyMove(
          state,
          choice.player,
          choice.source,
          energyOptions(state, choice.player, (_, pokemon) => pokemon === old),
          {
            min: 1,
            max: 1,
            prompt: `Choose an Energy to move from ${old?.card.name} to your new Active Pokémon.`,
          },
        );
      },
      bot: bestNewActive,
    },

    giovanniSwitch: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        swapWithActive(state, choice.player, pick.slot);
        if (benchOf(state, other(choice.player)).length > 0) {
          chooseGust(state, choice.player, choice.source, 'bossOrders');
        }
      },
      bot: bestNewActive,
    },

    lisiaTarget: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind !== 'pokemon' || typeof pick.slot !== 'number') return;
        swapWithActive(state, other(choice.player), pick.slot);
        condition(state, other(choice.player), 'Confused');
      },
      bot: weakestFirst,
    },

    scoopUp: {
      resolve: (state, choice, [pick]) => {
        if (pick.kind === 'pokemon') scoopUp(state, choice.player, pick.slot);
      },
      // The Pokémon worth the least to keep in play (lowest score).
      bot: (state, choice) => {
        const scores = choice.options.map((option) =>
          option.kind === 'pokemon'
            ? newActiveScore(state, optionPokemon(state, option)!)
            : Infinity,
        );
        return [scores.indexOf(Math.min(...scores))];
      },
    },

    ventureBombTarget: {
      resolve: (state, choice, [pick]) => {
        const target = optionPokemon(state, pick);
        if (!target || pick.kind !== 'pokemon') return;
        placeDamageCounters(
          state,
          choice.player,
          other(choice.player),
          pick.slot,
          target,
          2,
          null,
          choice.source,
          false, // an Item's counters, not an Ability's
        );
      },
      bot: weakestFirst,
    },
  },
};
