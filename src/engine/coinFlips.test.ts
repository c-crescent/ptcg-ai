import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { mulberry32Step } from './rng';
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

/** Batch G: attacks that flip coins. The seed fixes the flips, so the expected damage is worked out from it. */

const wall = (overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type: 'Water',
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});

/** The first `n` coin flips a seed gives, as the engine flips them. */
function flipsOf(seed: number, n: number): ('heads' | 'tails')[] {
  const flips: ('heads' | 'tails')[] = [];
  let state = seed;
  for (let i = 0; i < n; i++) {
    const [value, next] = mulberry32Step(state);
    state = next;
    flips.push(value < 0.5 ? 'heads' : 'tails');
  }
  return flips;
}
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

function attackWith(key: string, seed: number, defender = makeMon(wall())): GameState {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
  );
  state = withActive(state, 'bot', defender);
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  state.rngState = seed;
  return applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
}
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;
const headsOf = (flips: string[]) => flips.filter((f) => f === 'heads').length;

describe('N coins, damage for each heads', () => {
  const rows: [string, number, number][] = [
    ['Combusken|Double Kick', 2, 40],
    ['Cottonee|Triple Spin', 3, 10],
    ['Duosion|Double Trick', 2, 30],
    ['Hakamo-o|Double Smash', 2, 70],
    ['Hoothoot|Triple Stab', 3, 10],
    ['Palafin|Double Hit', 2, 90],
    ['Pikipek|Double Stab', 2, 10],
    ['Shinx|Double Scratch', 2, 10],
    ['Spoink|Triple Spin', 3, 10],
    ["Team Rocket's Kangaskhan ex|Comet Punch", 4, 30],
    ["Team Rocket's Meowth|Fury Swipes", 3, 20],
    ['Zorua|Double Scratch', 2, 20],
  ];
  it('N coins, damage for each heads', () =>
    eachRow(rows, (key, coins, per) => {
      for (const seed of SEEDS) {
        const state = attackWith(key, seed);
        expect(state.coinFlips).toHaveLength(coins);
        expect(dealt(state)).toBe(per * headsOf(flipsOf(seed, coins)));
      }
    }));

  it('Archen: 30 and 30 more for each heads of 2 coins', () => {
    for (const seed of SEEDS) {
      expect(dealt(attackWith('Archen|Acrobatics', seed))).toBe(
        30 + 30 * headsOf(flipsOf(seed, 2)),
      );
    }
  });
});

describe('one coin: more damage on heads', () => {
  const rows: [string, number][] = [
    ['Chimchar|Firebreathing', 20],
    ['Comfey|Play Rough', 20],
    ['Crocalor|Heat Breath', 50],
    ["Iono's Wattrel|Quick Attack", 20],
    ['Riolu|Quick Attack', 20],
    ['Scorbunny|Quick Attack', 10],
    ['Sprigatito|Play Rough', 20],
    ['Tandemaus|Play Rough', 10],
    ['Yamask|Focused Wish', 20],
  ];
  it('more damage on heads', () =>
    eachRow(rows, (key, more) => {
      const [cardName, attackName] = key.split('|');
      const printed = named(cardName, attackName).attacks!.find(
        (a) => a.name === attackName,
      )!.damage;
      for (const seed of SEEDS) {
        const heads = flipsOf(seed, 1)[0] === 'heads';
        expect(dealt(attackWith(key, seed))).toBe(printed + (heads ? more : 0));
      }
    }));
});

describe('one coin: tails does nothing', () => {
  it('nothing on tails', () =>
    eachRow(
      [
        'Alolan Diglett|Surprise Attack',
        'Fletchling|Surprise Attack',
        'Gastly|Surprise Attack',
        'Mankey|Wild Kick',
        'Solosis|Surprise Attack',
        'Timburr|Best Punch',
        'Weedle|Surprise Attack',
      ],
      (key) => {
        const [cardName, attackName] = key.split('|');
        const printed = named(cardName, attackName).attacks!.find(
          (a) => a.name === attackName,
        )!.damage;
        for (const seed of SEEDS) {
          const heads = flipsOf(seed, 1)[0] === 'heads';
          expect(dealt(attackWith(key, seed))).toBe(heads ? printed : 0);
        }
      },
    ));
});

describe('the rest', () => {
  const seedFor = (flip: 'heads' | 'tails') => SEEDS.find((s) => flipsOf(s, 1)[0] === flip)!;

  it("Ethan's Sudowoodo: heads lets it use one of the Defending Pokémon's attacks, tails does not", () => {
    const two = named('Mega Zygarde ex'); // two attacks, so the choice is not forced
    const heads = attackWith("Ethan's Sudowoodo|Try to Imitate", seedFor('heads'), makeMon(two));
    expect(heads.pendingChoice?.handler).toBe('copyAttack');
    expect(heads.pendingChoice!.options.length).toBe(2);
    const tails = attackWith("Ethan's Sudowoodo|Try to Imitate", seedFor('tails'), makeMon(two));
    expect(tails.pendingChoice).toBeNull();
  });

  it("Iono's Electrode: 100 damage to itself (it has 100 HP), and heads Knocks Out the Defending Pokémon too", () => {
    const heads = attackWith("Iono's Electrode|Thump-Thump Boom", seedFor('heads'));
    expect(heads.players.bot.discard).toContain(wall().id);
    expect(heads.players.player.active).toBeNull();
    expect(heads.players.player.prizes.length).toBe(5);
    expect(heads.players.bot.prizes.length).toBe(5);
    const tails = attackWith("Iono's Electrode|Thump-Thump Boom", seedFor('tails'));
    expect(tails.players.bot.active?.card.id).toBe(wall().id);
    expect(tails.players.player.active).toBeNull();
    expect(tails.players.bot.prizes.length).toBe(5);
  });

  it('Alolan Exeggutor ex: heads Knocks Out the Active Basic, not a Stage 1', () => {
    const heads = attackWith('Alolan Exeggutor ex|Swinging Sphene', seedFor('heads'));
    expect(heads.players.bot.discard).toContain(wall().id);
    const evolved = attackWith(
      'Alolan Exeggutor ex|Swinging Sphene',
      seedFor('heads'),
      makeMon(wall({ subtypes: ['Stage 1'] })),
    );
    expect(evolved.players.bot.active?.card.id).toBe(wall().id);
  });

  it('Alolan Exeggutor ex: tails Knocks Out a Benched Basic', () => {
    const tails = attackWith('Alolan Exeggutor ex|Swinging Sphene', seedFor('tails'));
    expect(tails.players.bot.bench).toEqual([]);
    expect(tails.players.bot.discard).toContain(named('Solrock').id);
    expect(tails.players.player.prizes.length).toBe(5);
  });
});
