import type { Condition, DeckStrategy } from '../types';
import { findLatias, heldBack, inPlay, lacking, noneInPlay, latiasFrees } from './common';

const PIKA = 'Pikachu ex';
const MIRAIDON = 'Miraidon ex';
const HANDS = 'Iron Hands ex';
const LIGHTNING = [PIKA, MIRAIDON, HANDS];

/** Nobody can attack yet: Jolting Charge is the best attack there is. */
const unloaded: Condition = {
  not: {
    any: [
      { energyOn: MIRAIDON, min: 3 },
      { energyOn: PIKA, min: 3 },
      { energyOn: HANDS, min: 3 },
    ],
  },
};

/** A bare Joltik stands in front on a turn it can attack: any Energy on it is worth four from the deck. */
const joltikFirst: Condition = {
  all: [
    { openingTurn: false },
    unloaded,
    { count: 'Joltik', in: 'active' },
    { canAttack: false },
    { count: ['Grass Energy', 'Lightning Energy'], in: 'deck', min: 2 },
  ],
};

/** A benched Joltik could attack if the Active got out of its way, and no Latias ex does that. */
const joltikStuck: Condition = {
  all: [
    unloaded,
    { count: 'Joltik', in: 'bench' },
    { count: 'Joltik', in: 'active', max: 0 },
    noneInPlay('Latias ex'),
  ],
};

/** Flip the Script is the deck's only draw: three cards after every Knock Out. */
const flipNow: Condition = {
  all: [{ knockedOutLastTurn: true }, { benchHasRoom: true }, lacking('Fezandipiti ex')],
};

const noEnergyInHand: Condition = { count: { kind: 'Energy' }, in: 'hand', max: 0 };

/** ASC format. Jolting Charge puts four Energy down on turn 1 or 2, and the Lightning Pokémon ex attack from there. */
export const joltikBox: DeckStrategy = {
  deck: 'Joltik Box',
  plan: 'Joltik loads 4 Energy; Miraidon ex, Pikachu ex and Iron Hands ex each answer a different board.',
  goFirst: false,
  opening: ['Nest Ball', 'Ultra Ball'],
  board: [
    { card: 'Joltik', when: unloaded },
    { card: MIRAIDON },
    { card: HANDS },
    { card: PIKA },
    {
      card: 'Galvantula',
      when: { count: { kind: 'Pokemon', ability: true }, in: 'play', of: 'opponent', min: 2 },
    },
  ],
  attackers: {
    main: [MIRAIDON, HANDS, PIKA],
    secondary: ['Galvantula', 'Iron Leaves ex', "Lillie's Clefairy ex", 'Bloodmoon Ursaluna ex'],
  },
  earlyLead: { card: 'Joltik', turns: 20, maxRetreat: 1, bench: true, needsEnergy: true },
  lead: {
    card: 'Joltik',
    when: {
      all: [
        unloaded,
        { count: 'Joltik', in: 'active' },
        { not: { energyOn: 'Joltik' } },
      ],
    },
  },
  vernier: true,
  hitLine: true,
  energyForKnockOut: true,
  benchForKnockOut: { cards: [MIRAIDON, PIKA, HANDS] },
  tries: ['Prime Catcher'],
  flipWithAnyHand: true,
  holdBenchEvolution: [{ card: 'Galvantula', when: unloaded, active: true }],
  benchOnly: heldBack([
    {
      card: 'Latias ex',
      when: { any: [{ attackerWaiting: true }, { all: [{ turn: { max: 2 } }, inPlay('Joltik')] }] },
    },
    { card: 'Mew ex', when: { handSize: { max: 2 } } },
    {
      card: "Lillie's Clefairy ex",
      when: { count: { type: 'Dragon' }, in: 'play', of: 'opponent' },
    },
    { card: 'Bloodmoon Ursaluna ex', when: { prizesLeft: { max: 3 }, of: 'opponent' } },
    {
      card: 'Joltik',
      when: {
        any: [
          unloaded,
          { count: { kind: 'Pokemon', ability: true }, in: 'play', of: 'opponent', min: 2 },
        ],
      },
    },
  ]),
  noEnergy: ['Latias ex', 'Mew ex'],
  attach: [
    ...['Psychic Energy', 'Grass Energy', 'Lightning Energy', 'Metal Energy'].map((card) => ({
      card,
      to: 'Joltik',
      spot: 'active' as const,
      upTo: 1,
      when: joltikFirst,
      reserves: false,
    })),
    { card: 'Air Balloon', to: LIGHTNING, spot: 'active', upTo: 1, when: joltikStuck },
    { card: 'Light Ball', to: PIKA, upTo: 1 },
    { card: 'Bravery Charm', to: LIGHTNING, upTo: 1 },
    { card: 'Metal Energy', to: PIKA, upTo: 1, reserves: false },
  ],
  uses: [
    { card: 'Ultra Ball', use: 'prefer', when: latiasFrees },
    { card: 'Crispin', use: 'prefer', when: { any: [unloaded, { benchNeedsEnergy: true }] } },
    { card: 'Arven', use: 'prefer', when: { all: [{ turn: { max: 2 } }, { settingUp: true }] } },
    {
      card: 'Switch',
      use: 'only',
      when: { any: [{ attackerWaiting: true }, { lineUses: 'Switch' }] },
    },
    { card: 'Tool Scrapper', use: 'never' },
  ],
  attacks: [
    {
      pokemon: 'Joltik',
      attack: 'Jolting Charge',
      use: 'prefer',
      when: { count: { kind: 'Basic Energy' }, in: 'deck', min: 2 },
    },
  ],
  priorities: {
    setupActive: [
      { card: 'Joltik' },
      { card: MIRAIDON },
      { card: PIKA },
      { card: HANDS },
      { card: 'Latias ex' },
    ],
    search: [
      findLatias,
      {
        card: 'Joltik',
        first: true,
        when: { all: [{ turn: { max: 2 } }, unloaded, lacking('Joltik')] },
      },
      { card: 'Fezandipiti ex', first: true, when: flipNow },
      { card: 'Earthen Vessel', from: ['Arven'], first: true, when: noEnergyInHand },
      { card: 'Air Balloon', from: ['Arven'], first: true, when: joltikStuck },
      { card: MIRAIDON, first: true, when: lacking(MIRAIDON) },
      { card: HANDS, when: lacking(HANDS) },
      { card: PIKA, when: lacking(PIKA) },
      { card: 'Nest Ball', from: ['Arven'], when: { turn: { max: 2 } } },
      { card: 'Prime Catcher', from: ['Arven'], when: { not: { settingUp: true } } },
      {
        card: 'Crispin',
        from: ['Pokégear 3.0'],
        first: true,
        when: { any: [unloaded, { benchNeedsEnergy: true }] },
      },
    ],
    keep: [
      { card: 'Crispin' },
      { card: 'Prime Catcher' },
      { card: 'Lightning Energy', when: { count: 'Lightning Energy', in: 'hand', max: 1 } },
    ],
    discard: [
      { card: 'Tool Scrapper' },
      { card: "Lillie's Clefairy ex", when: noneInPlay("Lillie's Clefairy ex") },
      { card: 'Nest Ball', when: { turn: { min: 4 } } },
      { card: 'Joltik', when: { not: unloaded } },
      { card: 'Powerglass' },
      { card: 'Metal Energy', when: { count: 'Metal Energy', in: 'hand', min: 2 } },
    ],
    target: [{ card: { ex: true } }],
  },
};
