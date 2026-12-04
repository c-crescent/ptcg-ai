import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  cardNamed as named,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';
import { eachRow } from '../eachRow';

/** Batch I: self-damage, healing and "switch out the Defending Pokémon" attacks. */

const wall = (): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type: 'Water',
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 900,
});

function attackWith(
  key: string,
  tweak?: (state: GameState) => void,
  options: { bench?: string[] } = {},
): GameState {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
  );
  state = withBench(
    state,
    'player',
    (options.bench ?? []).map((n) => makeMon(named(n))),
  );
  state = withActive(state, 'bot', makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  // (Mega Golurk ex can't attack with fewer than 10 cards in hand.)
  state.players.player.hand = state.players.player.deck.slice(0, 10);
  tweak?.(state);
  return applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
}

describe('This Pokémon also does N damage to itself', () => {
  const rows: [string, number][] = [
    ['Aron|Double-Edge', 10],
    ['Azumarill|Double-Edge', 50],
    ['Bagon|Reckless Charge', 10],
    ['Black Kyurem ex|Black Frost', 30],
    ['Carvanha|Reckless Charge', 10],
    ['Eevee|Reckless Charge', 10],
    ['Electrike|Thunder Jolt', 10],
    ["Erika's Oddish|Reckless Charge", 10],
    ['Fomantis|Reckless Charge', 10],
    ['Hisuian Growlithe|Take Down', 10],
    ["Hop's Snorlax|Dynamic Press", 80],
    ['Kingambit|Double-Edged Slash', 50],
    ['Lairon|Steel Tackle', 20],
    ['Mega Emboar ex|Crimson Blast', 60],
    ["Mega Golurk ex|Goliath's Punch", 30],
    ['Minccino|Take Down', 10],
    ['Noivern ex|Sonic Blast', 30],
    ['Pupitar|Take Down', 20],
    ['Rattata|Take Down', 10],
    ['Rellor|Slight Intrusion', 10],
    ['Reshiram|Burning Flare', 60],
    ['Rillaboom|Wood Hammer', 50],
    ['Sizzlipede|Heat Dive', 10],
    ["Team Rocket's Tarountula|Take Down", 10],
    ['Totodile|Slight Intrusion', 10],
    ['Wiglett|Aqua Bomb', 20],
    ['Zorua|Take Down', 10],
  ];
  it('does the stated damage to itself', () =>
    eachRow(rows, (key, amount) => {
      const state = attackWith(key);
      expect(state.players.player.active?.damageCounters).toBe(amount / 10);
      expect(state.players.bot.active?.damageCounters).toBeGreaterThan(0);
    }));
});

describe('Heal N damage from this Pokémon', () => {
  const rows: [string, number][] = [
    ['Alolan Exeggutor|Mega Drain', 50],
    ['Aromatisse|Draining Kiss', 30],
    ['Beheeyem|Calm Mind', 40],
    ['Espathra|Spiral Drain', 30],
    ["Lillie's Cutiefly|Hold Still", 10],
    ['Lombre|Mega Drain', 30],
    ['Mega Venusaur ex|Jungle Dump', 30],
    ['Togetic|Draining Kiss', 30],
    ['Tynamo|Hold Still', 10],
    ['Walking Wake|Aurora Gain', 20],
    ['Zarude|Leaf Drain', 20],
  ];
  it('heals the stated damage', () =>
    eachRow(rows, (key, amount) => {
      const hp = named(key.split('|')[0], key.split('|')[1]).hp!;
      const start = Math.min(6, hp / 10 - 1);
      const state = attackWith(key, (s) => (s.players.player.active!.damageCounters = start));
      expect(state.players.player.active?.damageCounters).toBe(Math.max(0, start - amount / 10));
      expect(state.players.player.active?.healedTurn).toBe(state.turnNumber - 1);
    }));
  it('heals nothing, and no error, when there is no damage', () => {
    expect(attackWith('Lombre|Mega Drain').players.player.active?.damageCounters).toBe(0);
  });
});

describe('Heal from your other Pokémon', () => {
  it('Sinistcha ex: 30 from each of your Pokémon', () => {
    const state = attackWith(
      'Sinistcha ex|Matcha Splash',
      (s) => {
        s.players.player.active!.damageCounters = 5;
        s.players.player.bench[0].damageCounters = 2;
        s.players.player.bench[1].damageCounters = 0;
      },
      { bench: ['Solrock', 'Lunatone'] },
    );
    expect(state.players.player.active?.damageCounters).toBe(2);
    expect(state.players.player.bench[0].damageCounters).toBe(0);
  });

  it('Dolliv and Spritzee heal the one damaged Pokémon', () =>
    eachRow(
      [
        ['Dolliv|Nutrients', 40],
        ['Spritzee|Sweet Scent', 30],
      ],
      (key, amount) => {
        const state = attackWith(
          key,
          (s) => {
            s.players.player.bench[0].damageCounters = 7;
          },
          { bench: ['Solrock'] },
        );
        expect(state.players.player.bench[0].damageCounters).toBe(7 - amount / 10);
      },
    ));

  it('asks which Pokémon when two are damaged', () => {
    const state = attackWith(
      'Spritzee|Sweet Scent',
      (s) => {
        s.players.player.active!.damageCounters = 5;
        s.players.player.bench[0].damageCounters = 7;
      },
      { bench: ['Solrock'] },
    );
    expect(state.pendingChoice?.source).toBe('Sweet Scent');
    expect(state.pendingChoice?.options).toHaveLength(2);
  });
});

describe("Switch out your opponent's Active Pokémon", () => {
  it('Push Down and Whirlwind: the Defending Pokémon goes to the Bench, its owner picks', () =>
    eachRow(['Cranidos|Push Down', 'Hippopotas|Push Down', 'Yanma|Whirlwind'], (key) => {
      const state = attackWith(key);
      expect(state.players.bot.active?.card.name).toBe('Solrock');
      expect(state.players.bot.bench[0]?.card.id).toBe(wall().id);
    }));
  it('with an empty Bench nothing happens', () => {
    const state = attackWith('Yanma|Whirlwind', (s) => (s.players.bot.bench = []));
    expect(state.players.bot.active?.card.id).toBe(wall().id);
  });
});
