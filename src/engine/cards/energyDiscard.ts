import { CARD_DB } from '../../cards/data';
import { energyOptions, optionPokemon } from '../choice';
import { computeAttackDamage, remainingHp } from '../damage';
import {
  type AttackContext,
  type AttackEffect,
  type AttackQuestion,
  discardAllEnergy,
  noteAttackDiscard,
  startChoice,
} from '../effects';
import { flipCoinLogged, hasTag, inPlay, isBasicEnergy, log, takePrizes } from '../helpers';
import { attackEffectsPreventedReason, energyFrom, isEnergyType } from '../passives';
import { inflictStatus } from '../status';
import type { ChoiceOption, EnergyType, GameState, PlayerId, PokemonInPlay } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch M: attacks that discard Energy, from the attacker ("Discard 2 Energy from this Pokémon"), from the
 * Defending Pokémon ("discard an Energy from your opponent's Active Pokémon"), or for damage ("Discard up to 2 [M]
 * Energy from this Pokémon. This attack does 120 damage for each card you discarded in this way").
 *
 * "Discard N Energy" discards N Energy cards: a card that provides 2 Energy counts once (see rulings.md). Where the
 * player chooses how many to discard for damage, the attack asks before it is carried out (AttackEffect.picks).
 */

const isSpecialEnergy = (id: string) => CARD_DB[id]?.supertype === 'Energy' && !isBasicEnergy(id);
/** The card provides this type of Energy on this Pokémon. */
const provides = (type: EnergyType) => (id: string, pokemon: PokemonInPlay, state: GameState) =>
  energyFrom(state, pokemon, id).some((energy) => isEnergyType(energy, type));

const DISCARD_ENERGY = 'discardEnergyCards';

/**
 * Discard the Energy cards at these options, the highest index of each Pokémon first. Boomerang Energy and Nitro Fire
 * Energy only care about cards discarded from the attacking Pokémon (`attacker`, its instance id).
 */
function discardEnergyPicks(state: GameState, picks: ChoiceOption[], attacker?: string): number {
  const order = picks
    .filter((pick) => pick.kind === 'energy')
    .sort((a, b) => (a.kind === 'energy' && b.kind === 'energy' ? b.index - a.index : 0));
  let count = 0;
  for (const pick of order) {
    if (pick.kind !== 'energy') continue;
    const pokemon = optionPokemon(state, pick);
    const [cardId] = pokemon?.energyCards.splice(pick.index, 1) ?? [];
    if (!pokemon || !cardId) continue;
    state.players[pick.owner].discard.push(cardId);
    if (pokemon.instanceId === attacker) noteAttackDiscard(state, pokemon, [cardId]);
    log(state, `${CARD_DB[cardId].name} was discarded from ${pokemon.card.name}.`);
    count += 1;
  }
  return count;
}

/** The Energy cards on this one Pokémon (of its owner) that pass `test`, as options. */
const energyOf = (
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  test: (id: string) => boolean = () => true,
) => energyOptions(state, owner, (id, holder) => holder === pokemon && test(id));

/** Ask `chooser` to discard `count` of these Energy cards (all of them, at once, when there are no more). */
function askDiscard(
  state: GameState,
  chooser: PlayerId,
  source: string,
  options: ChoiceOption[],
  count: number,
  prompt: string,
  attacker?: PokemonInPlay,
): void {
  const n = Math.min(count, options.length);
  if (n <= 0) return;
  startChoice(state, {
    player: chooser,
    source,
    prompt,
    options,
    min: n,
    max: n,
    handler: DISCARD_ENERGY,
    ...(attacker ? { data: { attacker: attacker.instanceId } } : {}),
  });
}

// ---- From this Pokémon ----

/** "Discard N Energy from this Pokémon" (of a type when given). Its player picks which. */
export const discardOwn = (count: number, type?: EnergyType) => (ctx: AttackContext) => {
  const { state, player, attacker, attack } = ctx;
  const test = type ? (id: string) => provides(type)(id, attacker, state) : undefined;
  const what = `${count === 1 ? 'an' : count} ${type ? `[${type}] ` : ''}Energy`;
  askDiscard(
    state,
    player,
    attack.name,
    energyOf(state, player, attacker, test),
    count,
    `Choose ${what} attached to this Pokémon to discard.`,
    attacker,
  );
};
export const discardAll = ({ state, player, attacker }: AttackContext) =>
  discardAllEnergy(state, player, attacker);

/** Run these steps one after another. */
const both =
  (...steps: ((ctx: AttackContext) => void)[]) =>
  (ctx: AttackContext) => {
    for (const step of steps) step(ctx);
  };

/** "Your opponent's Active Pokémon is now Paralyzed." */
const paralyze = ({ state, player, opponent }: AttackContext) => {
  if (inflictStatus(state, opponent, 'Paralyzed', player)) {
    log(state, `${state.players[opponent].active?.card.name} is now Paralyzed.`);
  }
};

// ---- From the opponent's Active Pokémon ----

/**
 * "Discard N Energy from your opponent's Active Pokémon" (Special Energy only, when said). The attacking player picks
 * which. Nothing happens when an effect prevents the attack's effects on it.
 */
export function discardDefenders(
  ctx: AttackContext,
  count: number,
  test?: (id: string) => boolean,
): void {
  const { state, player, opponent, attacker, defender, attack } = ctx;
  if (count <= 0) return;
  const prevented = attackEffectsPreventedReason(state, player, opponent, defender, attacker);
  if (prevented) {
    log(state, `${attack.name}: ${prevented}.`);
    return;
  }
  askDiscard(
    state,
    player,
    attack.name,
    energyOf(state, opponent, defender, test),
    count,
    `Choose ${count === 1 ? 'an Energy' : `${count} Energy`} attached to your opponent's Active Pokémon to discard.`,
  );
}
export const discardDefender = (ctx: AttackContext) => discardDefenders(ctx, 1);
const onHeads = (ctx: AttackContext) => {
  if (flipCoinLogged(ctx.state) === 'heads') discardDefender(ctx);
};

/** Discard every Tool and Special Energy (`tools`) or every Special Energy from a Pokémon of the opponent. */
function strip(ctx: AttackContext, pokemon: PokemonInPlay, tools: boolean): void {
  const { state, player, opponent, attacker } = ctx;
  if (attackEffectsPreventedReason(state, player, opponent, pokemon, attacker)) return;
  const specials = pokemon.energyCards.filter(isSpecialEnergy);
  const gone = [...specials, ...(tools ? pokemon.tools : [])];
  pokemon.energyCards = pokemon.energyCards.filter((id) => !isSpecialEnergy(id));
  if (tools) pokemon.tools = [];
  state.players[opponent].discard.push(...gone);
  for (const id of gone) log(state, `${CARD_DB[id].name} was discarded from ${pokemon.card.name}.`);
}

// ---- Discard for damage ----

const discardedCount = new WeakMap<PokemonInPlay, number>();

/**
 * The bot's picks: as few as Knock Out the Defending Pokémon (Weakness counted), or as many as it may. Cards on the
 * Bench go first, so the attacker keeps its Energy.
 */
function botPicks(ctx: AttackContext, options: ChoiceOption[], max: number, per: number): number[] {
  const { state, attacker, defender } = ctx;
  const weak = defender.card.weakness && defender.card.weakness === attacker.card.type ? 2 : 1;
  const needed = Math.ceil(remainingHp(defender, state) / (per * weak));
  const count = Math.min(max, options.length, Math.max(needed, 0));
  const order = options
    .map((option, index) => ({ option, index }))
    .sort(
      (a, b) =>
        Number(a.option.kind === 'energy' && a.option.slot === 'active') -
        Number(b.option.kind === 'energy' && b.option.slot === 'active'),
    );
  return order.slice(0, count).map(({ index }) => index);
}

/**
 * The bot's picks for "This attack does `per` more damage for each card you discarded": none unless the cards turn a
 * hit that wouldn't Knock Out the Defending Pokémon into one that does (then as few as do, Weakness counted).
 */
function botPicksMore(
  ctx: AttackContext,
  options: ChoiceOption[],
  max: number,
  per: number,
): number[] {
  const { state, attacker, defender, attack } = ctx;
  const hits = (cards: number): boolean =>
    computeAttackDamage(
      { ...attack, damage: attack.damage + per * cards },
      attacker,
      defender,
      state,
    ) >= remainingHp(defender, state);
  if (hits(0)) return [];
  for (let cards = 1; cards <= Math.min(max, options.length); cards += 1) {
    if (hits(cards)) return options.slice(0, cards).map((_, index) => index);
  }
  return [];
}

/**
 * "Discard up to `max` <Energy> from this Pokémon (`from: 'self'`), from your Pokémon (`'yours'`) or from your Benched
 * Pokémon (`'bench'`). This attack does `per` damage for each card you discarded in this way": with `more`, that much
 * more than its printed damage (Flashing Spear, Erasure Ball), and the bot discards only to Knock Out.
 */
export function discardForDamage(
  per: number,
  max: number,
  from: 'self' | 'yours' | 'bench',
  test: (id: string, pokemon: PokemonInPlay, state: GameState) => boolean,
  what: string,
  more = false,
): AttackEffect {
  const options = ({ state, player, attacker }: AttackContext) =>
    energyOptions(
      state,
      player,
      (id, holder) =>
        (from === 'yours' || (from === 'self' ? holder === attacker : holder !== attacker)) &&
        test(id, holder, state),
    );
  const question = (ctx: AttackContext): AttackQuestion | null => {
    const all = options(ctx);
    if (all.length === 0) return null;
    const limit = Math.min(max, all.length);
    return {
      prompt: `Choose up to ${max === Infinity ? 'any number of' : max} ${what} to discard: ${per} ${more ? 'more ' : ''}damage for each.`,
      options: all,
      min: 0,
      max: limit,
      bot: (more ? botPicksMore : botPicks)(ctx, all, limit, per),
    };
  };
  const base = (ctx: AttackContext): number => (more ? ctx.attack.damage : 0);
  return {
    picks: question,
    before: (ctx) => {
      const all = options(ctx);
      const picks = (ctx.picks ?? []).map((index) => all[index]).filter(Boolean);
      discardedCount.set(
        ctx.attacker,
        discardEnergyPicks(ctx.state, picks, ctx.attacker.instanceId),
      );
    },
    // While the bot only estimates the attack, it counts what it would discard.
    damage: (ctx) =>
      base(ctx) + per * (discardedCount.get(ctx.attacker) ?? question(ctx)?.bot.length ?? 0),
    after: ({ attacker }) => {
      discardedCount.delete(attacker);
    },
  };
}

/** "Discard all [M] Energy from this Pokémon. This attack does 50 damage for each card you discarded in this way." */
function discardAllForDamage(per: number, type: EnergyType): AttackEffect {
  const cards = ({ state, attacker }: AttackContext) =>
    attacker.energyCards.filter((id) => provides(type)(id, attacker, state));
  return {
    before: (ctx) => {
      const { state, player, attacker } = ctx;
      const gone = cards(ctx);
      attacker.energyCards = attacker.energyCards.filter((id) => !gone.includes(id));
      state.players[player].discard.push(...gone);
      noteAttackDiscard(state, attacker, gone);
      discardedCount.set(attacker, gone.length);
      log(
        state,
        `${player} discarded ${gone.map((id) => CARD_DB[id].name).join(', ')} from ${attacker.card.name}.`,
      );
    },
    damage: (ctx) => per * (discardedCount.get(ctx.attacker) ?? cards(ctx).length),
    after: ({ attacker }) => {
      discardedCount.delete(attacker);
    },
  };
}

const TOTAL_PRIZES = 6;
/** Dynamic Blaze hit an Evolution Pokémon: its Energy is discarded after the damage. */
const evolutionHit = new WeakSet<PokemonInPlay>();
const isEvolution = (pokemon: PokemonInPlay) =>
  (pokemon.card.subtypes ?? []).some((subtype) => subtype === 'Stage 1' || subtype === 'Stage 2');

/** The [L] Energy cards on this Pokémon, Basic ones first: what Disaster Shock discards. */
const lightningCards = (state: GameState, pokemon: PokemonInPlay): number[] =>
  pokemon.energyCards
    .map((id, index) => ({ id, index }))
    .filter(({ id }) => provides('Lightning')(id, pokemon, state))
    .sort((a, b) => Number(isSpecialEnergy(a.id)) - Number(isSpecialEnergy(b.id)))
    .map(({ index }) => index);

const ONE: string[] = [
  'Braixen|Flamethrower',
  'Charcadet|Flamethrower',
  'Charmander|Ember',
  'Galarian Obstagoon|Punk Smash',
  'Glalie|Crazy Headbutt',
  'Infernape|Scorching Fire',
  'Lampent|Fire Blast',
  'Monferno|Heat Blow',
  'Salandit|Ember',
  'Salazzle|Flamethrower',
  'Silvally|Air Slash',
  'Slaking ex|Great Swing',
  "Team Rocket's Houndoom|Scorching Fire",
];
const TWO: string[] = [
  'Bouffalant|Smashing Headbutt',
  'Iron Boulder ex|Power Stomp',
  'Kyogre|Swirling Waves',
  'Luxray|Strong Volt',
  'Mamoswine|Blizzard Edge',
  'Mega Camerupt ex|Volcanic Meteor',
  'Mega Dragonite ex|Ryuno Glide',
  'Salamence ex|Dragon Impact',
  'Slither Wing|Smashing Wing',
  'Tapu Koko|Thunder Blast',
];
const ALL: string[] = [
  'Ceruledge ex|Raging Amethyst',
  'Clawitzer|Aqua Launcher',
  "Cynthia's Garchomp ex|Draconic Buster",
  'Klinklang|Hyper Ray',
  'Luxray ex|Volt Strike',
  'Mega Latias ex|Illusory Impulse',
  'Zapdos|Thunderbolt',
];
const OPPONENT_ONE: string[] = [
  'Decidueye ex|Crushing Arrow',
  'Duraludon|Hyper Beam',
  'Scream Tail ex|Crunch',
  'Shieldon|Smithereen Smash',
  "Team Rocket's Tyranitar|Demolition Tackle",
];
const OPPONENT_ON_HEADS: string[] = [
  'Croconaw|Crunch',
  'Gastly|Mysterious Beam',
  'Goldeen|Whirlpool',
  'Larvitar|Crunch',
  'Yveltal|Destructive Beam',
];

const each = (keys: string[], effect: AttackEffect) =>
  Object.fromEntries(keys.map((key) => [key, effect]));

export const effects: EffectModule = {
  attacks: {
    ...each(ONE, { after: discardOwn(1) }),
    ...each(TWO, { after: discardOwn(2) }),
    ...each(ALL, { after: discardAll }),
    ...each(OPPONENT_ONE, { after: discardDefender }),
    ...each(OPPONENT_ON_HEADS, { after: onHeads }),

    'Deerling|Leaf Litter Tackle': { after: discardOwn(1, 'Grass') },
    'Pikachu ex|Topaz Bolt': { after: discardOwn(3) },
    'Regice ex|Ice Prison': { after: both(discardOwn(2), paralyze) },
    'Weavile|Hail Claw': { after: both(discardAll, paralyze) },
    'Umbreon ex|Onyx': {
      after: both(discardAll, ({ state, player }) => takePrizes(state, player, 1)),
    },
    'Reshiram ex|Blazing Burst': {
      damage: ({ state, opponent, attack }) =>
        attack.damage + 50 * (TOTAL_PRIZES - state.players[opponent].prizes.length),
      after: discardOwn(1),
    },
    'Hearthflame Mask Ogerpon ex|Dynamic Blaze': {
      // "If your opponent's Active Pokémon is an Evolution Pokémon, this attack does 140 more damage, and discard all
      // Energy from this Pokémon." Both halves hang on the Defending Pokémon as it was when the attack began.
      damage: ({ defender, attack }) => attack.damage + (isEvolution(defender) ? 140 : 0),
      before: (ctx) => {
        if (isEvolution(ctx.defender)) evolutionHit.add(ctx.attacker);
      },
      after: (ctx) => {
        if (evolutionHit.delete(ctx.attacker)) discardAll(ctx);
      },
    },

    'Hydreigon|Three-Headed Bite': {
      after: (ctx) => {
        let heads = 0;
        for (let i = 0; i < 3; i += 1) if (flipCoinLogged(ctx.state) === 'heads') heads += 1;
        discardDefenders(ctx, heads);
      },
    },
    'Lugia ex|Hyper Whirlpool': {
      after: (ctx) => {
        let heads = 0;
        while (flipCoinLogged(ctx.state) === 'heads') heads += 1;
        discardDefenders(ctx, heads);
      },
    },
    "Farfetch'd|Mach Cut": { after: (ctx) => discardDefenders(ctx, 1, isSpecialEnergy) },
    'Turtonator|Fully Singe': {
      after: (ctx) => {
        if (hasTag(ctx.defender.card, 'ex')) discardDefender(ctx);
      },
    },

    'Ceruledge|Cursed Edge': {
      after: (ctx) => {
        for (const pokemon of inPlay(ctx.state, ctx.opponent)) strip(ctx, pokemon, false);
      },
    },
    'Mega Dragalge ex|Corrosive Liquid': {
      after: (ctx) => {
        for (const pokemon of inPlay(ctx.state, ctx.opponent)) strip(ctx, pokemon, true);
      },
    },
    'Mow Rotom|Reaping Dash': { before: (ctx) => strip(ctx, ctx.defender, true) },

    'Heatran|Steel Burst': discardAllForDamage(50, 'Metal'),
    "Ethan's Magcargo|Lava Burst": discardForDamage(70, 5, 'self', provides('Fire'), '[R] Energy'),
    'Mega Diancie ex|Garland Ray': discardForDamage(120, 2, 'self', () => true, 'Energy cards'),
    'Scizor ex|Cross Breaker': discardForDamage(120, 2, 'self', provides('Metal'), '[M] Energy'),
    'Sinistcha|Spill the Tea': discardForDamage(
      70,
      3,
      'yours',
      (id) => CARD_DB[id]?.supertype === 'Energy' && CARD_DB[id]?.provides === 'Grass',
      '[G] Energy cards from your Pokémon',
    ),
    'Mega Charizard X ex|Inferno X': discardForDamage(
      90,
      Infinity,
      'yours',
      provides('Fire'),
      '[R] Energy from your Pokémon',
    ),
    // "You may discard up to 2 Basic Energy from your Benched Pokémon. This attack does 90 more damage for each."
    'Jolteon ex|Flashing Spear': discardForDamage(
      90,
      2,
      'bench',
      (id) => isBasicEnergy(id),
      'Basic Energy from your Benched Pokémon',
      true,
    ),
    // "You may discard up to 2 Energy from your Benched Pokémon. This attack does 60 more damage for each."
    "Team Rocket's Mewtwo ex|Erasure Ball": discardForDamage(
      60,
      2,
      'bench',
      () => true,
      'Energy from your Benched Pokémon',
      true,
    ),
    'Raging Bolt ex|Bellowing Thunder': discardForDamage(
      70,
      Infinity,
      'yours',
      (id) => isBasicEnergy(id),
      'Basic Energy from your Pokémon',
    ),

    'Mega Eelektross ex|Disaster Shock': {
      // "You may discard 2 [L] Energy from this Pokémon and make your opponent's Active Pokémon Paralyzed."
      addon: {
        prompt:
          "You may discard 2 [L] Energy from this Pokémon and make your opponent's Active Pokémon Paralyzed.",
        available: ({ state, attacker }) => lightningCards(state, attacker).length >= 2,
        pay: ({ state, player, attacker }) => {
          const at = lightningCards(state, attacker)
            .slice(0, 2)
            .sort((a, b) => b - a);
          const gone = at.map((index) => attacker.energyCards.splice(index, 1)[0]);
          state.players[player].discard.push(...gone);
          noteAttackDiscard(state, attacker, gone);
          log(
            state,
            `${player} discarded ${gone.map((id) => CARD_DB[id].name).join(', ')} from ${attacker.card.name}.`,
          );
        },
      },
      after: (ctx) => {
        if (ctx.addon) paralyze(ctx);
      },
    },
    'Mega Manectric ex|Riotous Blasting': {
      // "You may discard all Energy from this Pokémon and have this attack do 130 more damage."
      addon: {
        prompt:
          'You may discard all Energy from this Pokémon and have this attack do 130 more damage.',
        available: () => true,
        free: ({ attacker }) => attacker.energyCards.length === 0,
        pay: discardAll,
      },
      damage: ({ attack, addon }) => attack.damage + (addon ? 130 : 0),
    },
  },

  choices: {
    [DISCARD_ENERGY]: {
      resolve: (state, choice, picks) => {
        discardEnergyPicks(state, picks, choice.data?.attacker as string | undefined);
      },
      // The opponent's Special Energy first; its own Basic Energy first.
      bot: (_state, choice) => {
        const theirs = choice.options.some(
          (option) => option.kind === 'energy' && option.owner !== choice.player,
        );
        const rank = (option: ChoiceOption) =>
          option.kind === 'energy' && isSpecialEnergy(option.cardId) === theirs ? 0 : 1;
        return choice.options
          .map((option, index) => ({ index, rank: rank(option) }))
          .sort((a, b) => a.rank - b.rank)
          .slice(0, choice.min)
          .map(({ index }) => index);
      },
    },
  },
};
