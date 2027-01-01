import { CARD_DB } from '../../cards/data';
import { type AttackContext, onDefenderNextTurn } from '../effects';
import { flipCoinLogged, inPlay, log, removeFromPlay } from '../helpers';
import { attackEffectsPreventedReason, energyOn, isEnergyType } from '../passives';
import { shuffle } from '../rng';
import type { EnergyType, GameState, PlayerId, PokemonInPlay } from '../types';
import { knockOutByAttack } from './coinFlips';
import type { EffectModule } from './registry';

/**
 * Batch L: attacks that count Energy ("40 damage for each Energy attached to this Pokémon", "80 more damage if this
 * Pokémon has any [L] Energy attached"), and the attacks that take a Pokémon out of play with its cards.
 *
 * "For each Energy" counts the Energy provided (`energyOn`: Double Turbo Energy counts 2, Team Rocket's Energy counts
 * as [P] and [D]); "for each Special Energy" and "Basic Energy" count cards.
 */

const isSpecialEnergyCard = (id: string) =>
  CARD_DB[id]?.supertype === 'Energy' && (CARD_DB[id]?.subtypes ?? []).includes('Special');
const isBasicEnergyCard = (id: string) =>
  CARD_DB[id]?.supertype === 'Energy' && (CARD_DB[id]?.subtypes ?? []).includes('Basic');
const named = (name: string) => (id: string) => CARD_DB[id]?.name === name;

/** Energy provided to one Pokémon, of a type when given. */
export const energyIn = (state: GameState, pokemon: PokemonInPlay, type?: EnergyType): number =>
  energyOn(state, pokemon).filter((energy) => type === undefined || isEnergyType(energy, type))
    .length;
/** Energy provided to all of a player's Pokémon that pass `test`. */
const energyOnSide = (
  state: GameState,
  player: PlayerId,
  type?: EnergyType,
  test: (pokemon: PokemonInPlay) => boolean = () => true,
): number =>
  inPlay(state, player)
    .filter(test)
    .reduce((sum, pokemon) => sum + energyIn(state, pokemon, type), 0);

type Count = (ctx: AttackContext) => number;
export const onSelf =
  (type?: EnergyType): Count =>
  ({ state, attacker }) =>
    energyIn(state, attacker, type);
const onDefender: Count = ({ state, defender }) => energyIn(state, defender);
const onYours =
  (type?: EnergyType): Count =>
  ({ state, player }) =>
    energyOnSide(state, player, type);
export const onTheirs: Count = ({ state, opponent }) => energyOnSide(state, opponent);

const perEach = (per: number, count: Count) => (ctx: AttackContext) => per * count(ctx);
const morePerEach = (per: number, count: Count) => (ctx: AttackContext) =>
  ctx.attack.damage + per * count(ctx);
const bonusIf = (amount: number, test: (ctx: AttackContext) => boolean) => (ctx: AttackContext) =>
  ctx.attack.damage + (test(ctx) ? amount : 0);
/** "If this Pokémon has at least 2 extra Energy attached (in addition to this attack's cost)". */
const twoExtra = ({ state, attacker, attack }: AttackContext) =>
  energyIn(state, attacker) - attack.cost.length >= 2;
const hasCard = (test: (id: string) => boolean) => (ctx: AttackContext) =>
  ctx.attacker.energyCards.some(test);

/** "Flip a coin for each <Energy> attached to this Pokémon. This attack does `per` damage for each heads." */
export const flipPerEnergy = (per: number, type?: EnergyType) => (ctx: AttackContext) => {
  let heads = 0;
  for (let i = 0; i < energyIn(ctx.state, ctx.attacker, type); i++)
    if (flipCoinLogged(ctx.state) === 'heads') heads += 1;
  return per * heads;
};

/** Take the attacking Pokémon out of play after the attack (shuffled into the deck, or discarded). */
const removeSelf =
  (to: 'deck' | 'discard') =>
  ({ state, player, attacker }: AttackContext): void => {
    if (state.players[player].active === attacker) removeFromPlay(state, player, attacker, to);
  };

/** "At the end of your opponent's next turn, discard the Defending Pokémon and all attached cards." */
const discardDefenderLater = (ctx: AttackContext): void => {
  onDefenderNextTurn(ctx, { kind: 'discardAtEndOfTurn' });
};

export const effects: EffectModule = {
  attacks: {
    // ---- this Pokémon's Energy ----
    'Cinccino ex|Energized Slap': { damage: perEach(40, onSelf()) },
    'Dewott|Energized Shell': { damage: perEach(30, onSelf()) },
    'Fezandipiti|Energy Feather': { damage: perEach(30, onSelf()) },
    'Lapras ex|Power Splash': { damage: perEach(40, onSelf()) },
    'Tyranitar ex|Grind': { damage: perEach(50, onSelf()) },
    'Samurott|Energized Slash': { damage: morePerEach(50, onSelf()) },
    'Azumarill ex|Energized Balloon': { damage: morePerEach(40, onSelf('Psychic')) },
    'Golduck|Hydro Pump': { damage: morePerEach(20, onSelf('Water')) },
    'Kingdra ex|Hydro Pump': { damage: morePerEach(50, onSelf('Water')) },
    'Wailord|Hydro Pump': { damage: morePerEach(50, onSelf('Water')) },
    "Marnie's Morpeko|Spiky Wheel": { damage: morePerEach(40, onSelf('Darkness')) },
    'Mega Meganium ex|Giant Bouquet': { damage: morePerEach(50, onSelf('Grass')) },
    'Mega Zeraora ex|Thunderous Fist': { damage: perEach(60, onSelf('Lightning')) },
    'Cinccino|Special Roll': {
      damage: perEach(
        70,
        ({ attacker }) => attacker.energyCards.filter(isSpecialEnergyCard).length,
      ),
    },
    'Palkia|Space Crash': {
      damage: perEach(40, ({ attacker }) => attacker.energyCards.filter(isBasicEnergyCard).length),
    },
    'Electivire ex|High-Voltage Press': { damage: bonusIf(100, twoExtra) },
    'Jellicent ex|Power Press': { damage: bonusIf(80, twoExtra) },
    'Galvantula|Shocking Web': {
      damage: bonusIf(80, ({ state, attacker }) => energyIn(state, attacker, 'Lightning') > 0),
    },
    'Reshiram|Laser Flame': {
      damage: bonusIf(80, ({ state, attacker }) => energyIn(state, attacker, 'Lightning') > 0),
    },
    "Team Rocket's Articuno|Dark Frost": {
      damage: bonusIf(60, hasCard(named("Team Rocket's Energy"))),
    },
    "Team Rocket's Zapdos|Wicked Thunder": {
      damage: bonusIf(60, hasCard(named("Team Rocket's Energy"))),
    },
    'Vikavolt|Giga Railgun': {
      damage: (ctx) => (hasCard(named('Voltaic Lightning Energy'))(ctx) ? ctx.attack.damage : 0),
    },
    'Brambleghast|Powerful Needles': { damage: flipPerEnergy(80) },
    'Volcanion|Powerful Steam': { damage: flipPerEnergy(90, 'Water') },

    // ---- Energy elsewhere ----
    'Delphox|Energized Storm': {
      damage: perEach(30, (ctx) => onYours()(ctx) + onTheirs(ctx)),
    },
    'Leafeon ex|Verdant Storm': { damage: perEach(60, onTheirs) },
    'Pincurchin|Energy Crush': { damage: perEach(20, onTheirs) },
    'Rotom|Energy Short': { damage: perEach(20, onDefender) },
    'Mega Audino ex|Ear Force': { damage: morePerEach(80, onDefender) },
    // "This attack does 60 less damage for each Energy attached to your opponent's Active Pokémon."
    'Tinkaton|Windup Swing': {
      damage: (ctx) => Math.max(0, ctx.attack.damage - 60 * onDefender(ctx)),
    },
    'Mega Gardevoir ex|Mega Symphonia': { damage: perEach(50, onYours('Psychic')) },
    'Xerneas|Geo Storm': { damage: perEach(30, onYours('Psychic')) },
    "Iono's Voltorb|Voltaic Chain": {
      damage: morePerEach(20, ({ state, player }) =>
        energyOnSide(state, player, 'Lightning', (p) => p.card.name.startsWith("Iono's ")),
      ),
    },
    'Diancie|Diffuse Reflection': {
      damage: perEach(40, ({ state, opponent }) =>
        inPlay(state, opponent).reduce(
          (sum, p) => sum + p.energyCards.filter(isSpecialEnergyCard).length,
          0,
        ),
      ),
    },
    // "50 damage for each type of Basic Energy attached to all of your Pokémon."
    'Sylveon ex|Colorful Harmony': {
      damage: perEach(50, ({ state, player }) => {
        const types = new Set(
          inPlay(state, player).flatMap((p) =>
            p.energyCards.filter(isBasicEnergyCard).map((id) => CARD_DB[id].provides),
          ),
        );
        return types.size;
      }),
    },
    'Mow Rotom|Gadget Show': {
      damage: perEach(30, ({ state, player }) =>
        inPlay(state, player).reduce((sum, p) => sum + p.tools.length, 0),
      ),
    },
    'Rotom|Gadget Show': {
      damage: perEach(30, ({ state, player }) =>
        inPlay(state, player).reduce((sum, p) => sum + p.tools.length, 0),
      ),
    },
    // "If your opponent's Active Pokémon has any Special Energy attached, it is Knocked Out."
    'Haxorus|Bring Down the Axe': {
      after: (ctx) => {
        if (ctx.defender.energyCards.some(isSpecialEnergyCard)) knockOutByAttack(ctx, ctx.defender);
      },
    },

    // ---- out of play ----
    'Lokix|Jumping Shot': { after: removeSelf('deck') },
    'Revavroom ex|Shattering Speed': { after: removeSelf('discard') },
    // "You may shuffle this Pokémon and all attached cards into your deck."
    'Gholdengo|Surf Back': {
      addon: {
        prompt: 'Shuffle this Pokémon and all attached cards into your deck afterwards?',
        available: () => true,
        pay: () => undefined,
      },
      after: (ctx) => {
        if (ctx.addon === true) removeSelf('deck')(ctx);
      },
    },
    // "You may do 120 more damage. If you do, shuffle this Pokémon and all attached cards into your deck."
    'Poliwrath|Jumping Uppercut': {
      addon: {
        prompt:
          'Do 120 more damage, then shuffle this Pokémon and all attached cards into your deck?',
        available: () => true,
        pay: () => undefined,
      },
      damage: ({ attack, addon }) => attack.damage + (addon === true ? 120 : 0),
      after: (ctx) => {
        if (ctx.addon === true) removeSelf('deck')(ctx);
      },
    },
    // "You may shuffle all Energy attached to this Pokémon into your deck and have this attack do 80 more damage."
    'Dialga|Chrono Burst': {
      addon: {
        prompt: 'Shuffle all Energy attached to this Pokémon into your deck for 80 more damage?',
        available: ({ attacker }) => attacker.energyCards.length > 0,
        pay: ({ state, player, attacker }) => {
          const side = state.players[player];
          side.deck = shuffle([...side.deck, ...attacker.energyCards.splice(0)], state);
          log(
            state,
            `${player} shuffled the Energy attached to ${attacker.card.name} into their deck.`,
          );
        },
      },
      damage: ({ attack, addon }) => attack.damage + (addon === true ? 80 : 0),
    },
    'Jynx|Intense Kiss': { after: discardDefenderLater },
    "Team Rocket's Grimer|Corrosive Sludge": { after: discardDefenderLater },
    // "Discard a Team Rocket's Energy from this Pokémon. If you do, discard your opponent's Active Pokémon and all
    // attached cards."
    "Team Rocket's Moltres ex|Evil Incineration": {
      after: ({ state, player, opponent, attacker, defender, attack }) => {
        const at = attacker.energyCards.findIndex(named("Team Rocket's Energy"));
        if (at < 0) return;
        state.players[player].discard.push(...attacker.energyCards.splice(at, 1));
        log(state, `${player} discarded Team Rocket's Energy from ${attacker.card.name}.`);
        if (state.players[opponent].active !== defender) return;
        if (attackEffectsPreventedReason(state, player, opponent, defender, attacker) !== null) {
          log(state, `${attack.name}: its effect on ${defender.card.name} was prevented.`);
          return;
        }
        removeFromPlay(state, opponent, defender, 'discard');
      },
    },
  },
};
