import { optionPokemon, pokemonOptions } from '../choice';
import { type AttackContext, deckSearch, startChoice } from '../effects';
import { drawUpTo, flipCoinLogged, inPlay, log } from '../helpers';
import { beginSearch } from '../search';
import { inflictStatus } from '../status';
import { isFuture, isTera } from '../passives';
import type { AttachRule, CardFilter, GameState, PendingSearch, PlayerId } from '../types';
import type { EffectModule } from './registry';

/**
 * Batch K1: attacks that draw cards, or search the deck ("Draw 2 cards", "Search your deck for up to 2 Basic Energy
 * cards, reveal them, and put them into your hand", "put them onto your Bench", "attach them to your Pokémon").
 */

// ---- drawing ----

/** "Draw N cards." */
const draw =
  (count: number) =>
  ({ state, player, attack }: AttackContext): void => {
    const before = state.players[player].hand.length;
    drawUpTo(state, player, count);
    log(
      state,
      `${player} drew ${state.players[player].hand.length - before} card(s) (${attack.name}).`,
    );
  };

/** "Draw cards until you have N cards in your hand." */
const drawUntil =
  (size: number) =>
  ({ state, player, attack }: AttackContext): void => {
    const missing = size - state.players[player].hand.length;
    if (missing <= 0) return;
    draw(missing)({ state, player, attack } as AttackContext);
  };

/** "You may draw cards until you have N cards in your hand": asked before the attack, answered yes or no. */
const mayDrawUntil = (size: number) => ({
  addon: {
    prompt: `Draw cards until you have ${size} cards in your hand?`,
    available: () => true,
    pay: () => undefined,
    free: () => true,
  },
  after: (ctx: AttackContext) => {
    if (ctx.addon === true) drawUntil(size)(ctx);
  },
});

/** "Discard your hand and draw N cards." */
const discardHandAndDraw =
  (count: number) =>
  (ctx: AttackContext): void => {
    const side = ctx.state.players[ctx.player];
    side.discard.push(...side.hand.splice(0));
    log(ctx.state, `${ctx.player} discarded their hand (${ctx.attack.name}).`);
    draw(count)(ctx);
  };

// ---- searching ----

const POKEMON: CardFilter = { supertype: 'Pokemon' };
const BASIC_ENERGY: CardFilter = { supertype: 'Energy', subtype: 'Basic' };
const BASIC_POKEMON: CardFilter = { supertype: 'Pokemon', subtype: 'Basic' };

type SearchOptions = Partial<Omit<PendingSearch, 'player' | 'source' | 'scope' | 'filter'>> & {
  filter: CardFilter;
  max: number;
  destination: PendingSearch['destination'];
};

/** Begin a search of the attacker's player's deck. */
const search =
  (options: SearchOptions | ((ctx: AttackContext) => SearchOptions | null)) =>
  (ctx: AttackContext): void => {
    const resolved = typeof options === 'function' ? options(ctx) : options;
    if (!resolved) return;
    beginSearch(ctx.state, deckSearch(ctx.player, ctx.attack.name, resolved));
  };

/** "Search your deck for <cards>, reveal them, and put them into your hand." */
const toHand = (filter: CardFilter, max: number, reveal = true) =>
  search({ filter, max, destination: 'hand', reveal });

/** "Search your deck for up to N <name> and put them onto your Bench." */
const toBench = (filter: CardFilter, max: number) => search({ filter, max, destination: 'bench' });

/** "Search your deck for a card that evolves from this Pokémon and put it onto this Pokémon to evolve it." */
const evolveSelf = search(({ attacker }) => ({
  filter: { supertype: 'Pokemon', evolvesFrom: attacker.card.name },
  max: 1,
  destination: 'evolve',
  attachTo: 'active',
}));

/** "Search your deck for <Energy> and attach it to this Pokémon." */
const attachToSelf = (filter: CardFilter, max: number, hook?: string) =>
  search({ filter, max, destination: 'attach', attachTo: 'active', ...(hook ? { hook } : {}) });

/** "... and attach them to your Pokémon in any way you like": the cards are held and placed one by one. */
const attachAnyWay = (
  filter: CardFilter,
  max: number | ((ctx: AttackContext) => number),
  options: { distinct?: 'type'; rule?: AttachRule } = {},
) =>
  search((ctx) => {
    const count = typeof max === 'function' ? max(ctx) : max;
    const { rule } = options;
    // Nothing to place them on (no Future or Tera Pokémon in play): no search.
    if (
      rule &&
      !inPlay(ctx.state, ctx.player).some((p) =>
        rule === 'future' ? isFuture(p.card) : isTera(p.card),
      )
    )
      return null;
    if (count <= 0) return null;
    return {
      filter,
      max: count,
      destination: 'attach',
      ...(options.distinct ? { distinct: options.distinct } : {}),
      ...(rule ? { attachRule: rule } : {}),
    };
  });

/**
 * "... and attach them to 1 of your Pokémon": the Pokémon is chosen first, then the search puts the cards on it (the
 * search is looked at only when there is a Pokémon to take them).
 */
const chooseThenSearch =
  (kind: 'flareon' | 'shaymin') =>
  ({ state, player, attack }: AttackContext): void => {
    const options = pokemonOptions(
      state,
      player,
      kind === 'shaymin'
        ? (pokemon, slot) => slot !== 'active' && pokemon.card.type === 'Grass'
        : () => true,
    );
    startChoice(state, {
      player,
      source: attack.name,
      prompt:
        kind === 'shaymin'
          ? 'Choose 1 of your Benched [G] Pokémon to attach an Energy card to.'
          : 'Choose 1 of your Pokémon to attach Energy cards to.',
      options,
      min: 1,
      max: 1,
      handler: 'searchThenAttach',
      data: { kind },
    });
  };

const draws: [string, number][] = [
  ['Binacle|Double Draw', 2],
  ['Bisharp|Rapid Draw', 2],
  ['Chi-Yu|Allure', 2],
  ["Hop's Pincurchin ex|Spiky Thunder", 2],
  ['Latias|Allure', 2],
  ['Magearna|Spike Draw', 2],
  ['Mega Sharpedo ex|Greedy Fang', 2],
  ['Seaking|Rapid Draw', 2],
  ['Cottonee|Collect', 1],
  ['Electabuzz|Collect', 1],
  ['Electrike|Collect', 1],
  ['Froakie|Collect', 1],
  ['Ralts|Collect', 1],
  ['Rellor|Collect', 1],
  ['Torchic|Collect', 1],
  ['Yungoos|Collect', 1],
  ['Galarian Meowth|Pay Day', 1],
  ["Marnie's Impidimp|Filch", 1],
  ['Rowlet|Add On', 1],
];

const findAFriend = toHand(POKEMON, 1);
const gatherStrength = toHand(BASIC_ENERGY, 2);
const anyCard = (max: number) => toHand({}, max, false);

export const effects: EffectModule = {
  attacks: {
    ...Object.fromEntries(draws.map(([key, count]) => [key, { after: draw(count) }])),
    'Comfey|Flower Shower': {
      after: (ctx) => {
        draw(3)(ctx);
        draw(3)({ ...ctx, player: ctx.opponent });
      },
    },
    'Decidueye|Stock Up on Feathers': { after: drawUntil(7) },
    'Jirachi ex|Wish Granter': { after: drawUntil(7) },
    'Blissey ex|Return': mayDrawUntil(6),
    "Cynthia's Garchomp ex|Corkscrew Dive": mayDrawUntil(6),
    'Tornadus|Corkscrew Dive': mayDrawUntil(6),
    'Mismagius ex|Hexa-Magic': mayDrawUntil(6),
    'Deoxys|Psyspeed': mayDrawUntil(5),
    'Raging Bolt ex|Burst Roar': { after: discardHandAndDraw(6) },
    'Tapu Koko|Fast Flight': { firstTurn: true, after: discardHandAndDraw(5) },

    // ---- into the hand ----
    'Applin|Find a Friend': { after: findAFriend },
    'Rowlet|Find a Friend': { after: findAFriend },
    'Togedemaru|Find a Friend': { after: findAFriend },
    'Axew|Gather Strength': { after: gatherStrength },
    'Charcadet|Gather Strength': { after: gatherStrength },
    'Gimmighoul|Minor Errand-Running': { after: gatherStrength },
    'Eevee|Colorful Catch': {
      after: search({
        filter: BASIC_ENERGY,
        max: 3,
        destination: 'hand',
        reveal: true,
        distinct: 'type',
      }),
    },
    'Fletchling|Chirp': {
      after: toHand({ supertype: 'Pokemon', resistance: 'Fighting' }, 2),
    },
    'Frogadier|Summoning Jutsu': { after: toHand(POKEMON, 3) },
    'Kirlia|Call Sign': { after: toHand(POKEMON, 3) },
    'Purrloin|Invite Evil': { after: toHand({ supertype: 'Pokemon', type: 'Darkness' }, 3) },
    'Heatmor|Licking Catch': {
      after: toHand(
        {
          anyOf: [
            { supertype: 'Pokemon', type: 'Fire' },
            { supertype: 'Energy', subtype: 'Basic', type: 'Fire' },
          ],
        },
        3,
      ),
    },
    "Team Rocket's Mareep|Procurement": {
      after: toHand({ supertype: 'Trainer', subtype: 'Item' }, 1),
    },
    'Wiglett|Lucky Find': { after: toHand({ supertype: 'Trainer', subtype: 'Item' }, 1) },
    "Team Rocket's Murkrow|Deceit": {
      after: toHand({ supertype: 'Trainer', subtype: 'Supporter' }, 1),
    },
    'Banette|Puppet Pull': { after: anyCard(1) },
    'Greninja ex|Shinobi Blade': { after: anyCard(1) },
    'Salazzle ex|Nasty Plot': { after: anyCard(2) },
    'Serperior ex|Command the Grass': { after: anyCard(3) },
    'Delibird|Quick Gift': { firstTurn: true, after: anyCard(1) },

    // ---- onto the Bench ----
    'Charjabug|Parallel Placement': {
      after: toBench({ supertype: 'Pokemon', name: 'Charjabug' }, 3),
    },
    'Froakie|Flock': { after: toBench({ supertype: 'Pokemon', name: 'Froakie' }, 2) },
    'Grubbin|Flock': { after: toBench({ supertype: 'Pokemon', name: 'Grubbin' }, 2) },
    'Lampent|Spreading Light': { after: toBench({ supertype: 'Pokemon', name: 'Lampent' }, 3) },
    'Surskit|Multiply': { after: toBench({ supertype: 'Pokemon', name: 'Surskit' }, 2) },
    'Fidough|Pleasant Aroma': { after: toBench(BASIC_POKEMON, 1) },
    'Volbeat|Quick Sign': { firstTurn: true, after: toBench(BASIC_POKEMON, 2) },
    'Rotom|Roto Call': { after: toBench({ supertype: 'Pokemon', nameIncludes: 'Rotom' }, 99) },

    // ---- evolving this Pokémon ----
    'Dwebble|Ascension': { after: evolveSelf },
    'Misdreavus|Ascension': { after: evolveSelf },
    "Team Rocket's Pupitar|Explosive Ascension": { after: evolveSelf },
    'Exeggcute|Precocious Evolution': { firstTurn: true, after: evolveSelf },

    // ---- Energy from the deck ----
    'Exeggcute|Jam-Packed': {
      after: attachToSelf({ supertype: 'Energy', subtype: 'Basic', type: 'Grass' }, 1),
    },
    'Quilladin|Leafy Charge': {
      after: attachToSelf({ supertype: 'Energy', subtype: 'Basic', type: 'Grass' }, 1),
    },
    'Zacian ex|Steel Armament': {
      after: attachToSelf({ supertype: 'Energy', subtype: 'Basic', type: 'Metal' }, 1),
    },
    'Raikou ex|Thunder-Clad': {
      firstTurn: true,
      after: attachToSelf({ supertype: 'Energy' }, 1),
    },
    // "If you attached Energy to a Pokémon in this way, this Pokémon is now Poisoned."
    'Okidogi ex|Poisonous Musculature': {
      after: attachToSelf(
        { supertype: 'Energy', subtype: 'Basic', type: 'Darkness' },
        2,
        'poisonOkidogi',
      ),
    },
    'Flareon ex|Burning Charge': { after: chooseThenSearch('flareon') },
    'Shaymin|Send Flowers': { after: chooseThenSearch('shaymin') },
    'Whimsicott ex|Energy Gift': { after: attachAnyWay(BASIC_ENERGY, 3) },
    'Miraidon|Peak Acceleration': { after: attachAnyWay(BASIC_ENERGY, 2, { rule: 'future' }) },
    'Terapagos|Prism Charge': {
      after: attachAnyWay(BASIC_ENERGY, 3, { distinct: 'type', rule: 'tera' }),
    },
    // "Flip 3 coins. For each heads, search your deck for up to 2 Basic Energy cards and attach them to your Pokémon in
    // any way you like."
    'Mega Audino ex|Kaleidowaltz': {
      after: (ctx) => {
        let heads = 0;
        for (let i = 0; i < 3; i++) if (flipCoinLogged(ctx.state) === 'heads') heads += 1;
        attachAnyWay(BASIC_ENERGY, 2 * heads)(ctx);
      },
    },
    // "Search your deck for up to 2 Basic [G] Energy cards and up to 2 Basic [L] Energy cards and attach them to your
    // Pokémon in any way you like": one search for each, the second after the first cards are placed.
    'Joltik|Jolting Charge': {
      after: (ctx) => {
        const lightning = deckSearch(ctx.player, ctx.attack.name, {
          filter: { supertype: 'Energy', subtype: 'Basic', type: 'Lightning' },
          max: 2,
          destination: 'attach',
        });
        beginSearch(
          ctx.state,
          deckSearch(ctx.player, ctx.attack.name, {
            filter: { supertype: 'Energy', subtype: 'Basic', type: 'Grass' },
            max: 2,
            destination: 'attach',
            then: { kind: 'search', search: lightning },
          }),
        );
      },
    },
  },

  searchHooks: {
    poisonOkidogi: (state: GameState, player: PlayerId) => {
      if (inflictStatus(state, player, 'Poisoned', player)) {
        log(state, `${state.players[player].active?.card.name} is now Poisoned.`);
      }
    },
  },

  choices: {
    searchThenAttach: {
      resolve: (state, choice, [pick]) => {
        const target = optionPokemon(state, pick);
        if (!target || pick.kind !== 'pokemon') return;
        const filter: CardFilter =
          choice.data?.kind === 'shaymin'
            ? { supertype: 'Energy' }
            : { supertype: 'Energy', subtype: 'Basic' };
        beginSearch(
          state,
          deckSearch(choice.player, choice.source, {
            filter,
            max: choice.data?.kind === 'shaymin' ? 1 : 2,
            destination: 'attach',
            attachTo: pick.slot,
          }),
        );
      },
      // The Pokémon that has the most Energy already (the one closest to attacking).
      bot: (state, choice) => {
        const energy = choice.options.map((option) =>
          option.kind === 'pokemon' ? (optionPokemon(state, option)?.energyCards.length ?? 0) : 0,
        );
        return [energy.indexOf(Math.max(...energy))];
      },
    },
  },
};
