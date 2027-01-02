import type { Condition, DeckStrategy } from '../types';
import { findLatias, heldBack, inPlay, lacking, noneInPlay, latiasFrees } from './common';

const ABSOL = 'Mega Absol ex';
const KANG = 'Mega Kangaskhan ex';
const TURBO = 'Technical Machine: Turbo Energize';
/** A Knock Out on a Mega wouldn't end the game. */
const megaSafe: Condition = { prizesLeft: { min: 4 }, of: 'opponent' };

/** Turbo Energize in hand, its Energy still to come, and an Absol two short: the turn's Energy pays for its attack. */
const turboReady: Condition = {
  all: [
    { openingTurn: false },
    { count: TURBO, in: 'hand' },
    { count: 'Darkness Energy', in: 'deck', min: 2 },
    { benchShort: ABSOL, min: 2 },
  ],
};
const CARRIERS = [
  KANG,
  'Munkidori',
  'Yveltal',
  'Pecharunt ex',
  'Psyduck',
  'Fezandipiti ex',
  'Latias ex',
  'Bloodmoon Ursaluna ex',
];

/** ASC format. Mega Absol ex sets up its own 6 counters with Munkidori, or hits for 200 and takes a card. */
const base: DeckStrategy = {
  deck: 'Mega Absol Box',
  plan: 'Kangaskhan draws and Mega Absol ex attacks; Munkidori makes the 6 counters Terminal Period needs; Penny saves Megas.',
  goFirst: true,
  opening: ['Precious Trolley', 'Nest Ball'],
  board: [
    { card: ABSOL },
    { card: 'Munkidori' },
    { card: KANG, when: megaSafe },
    { card: 'Yveltal' },
    { card: 'Munkidori' },
    { card: ABSOL, when: megaSafe },
  ],
  attackers: {
    main: [ABSOL],
    secondary: ['Yveltal', KANG, 'Bloodmoon Ursaluna ex', 'Pecharunt ex'],
  },
  drawer: KANG,
  drawerDespiteThreat: true,
  energySwitch: true,
  switchForKnockOut: true,
  hitLine: true,
  switchOnto: [ABSOL],
  tries: [
    'Counter Catcher',
    'Penny',
    'Technical Machine: Turbo Energize',
    'Technical Machine: Devolution',
  ],
  benchOnly: heldBack([
    { card: 'Bloodmoon Ursaluna ex', when: { prizesLeft: { max: 3 }, of: 'opponent' } },
    { card: 'Latias ex', when: { attackerWaiting: true } },
    { card: 'Pecharunt ex', when: { all: [{ attackerWaiting: true }, noneInPlay('Latias ex')] } },
    { card: 'Psyduck', when: { count: ['Dusclops', 'Dusknoir'], in: 'remaining', of: 'opponent' } },
    { card: KANG, when: { all: [noneInPlay(KANG), megaSafe] } },
    { card: 'Yveltal', when: inPlay([ABSOL, KANG]) },
  ]),
  noEnergy: ['Latias ex', 'Psyduck'],
  attach: [
    {
      card: 'Mist Energy',
      to: CARRIERS,
      spot: 'active',
      upTo: 1,
      when: turboReady,
      reserves: false,
    },
    {
      card: 'Darkness Energy',
      to: CARRIERS,
      spot: 'active',
      upTo: 1,
      when: turboReady,
      reserves: false,
    },
    {
      card: 'Darkness Energy',
      to: 'Munkidori',
      upTo: 1,
      when: { any: [{ energyOn: ABSOL, min: 2 }, noneInPlay(ABSOL)] },
    },
    { card: 'Mist Energy', to: [ABSOL, KANG], upTo: 1 },
    { card: 'Bravery Charm', to: ABSOL, upTo: 1 },
  ],
  uses: [
    { card: 'Nest Ball', use: 'prefer', when: latiasFrees },
    {
      card: 'Arven',
      use: 'prefer',
      when: { all: [{ settingUp: true }, { handSize: { min: 4 } }] },
    },
    { card: 'Eri', use: 'fallback' },
    {
      // Terminal Period counts as an attack though it does nothing without 6 counters: the bot passed 6 turns with Lillie's
      // Determination in hand and an Absol one Energy short of Claw of Darkness.
      card: ["Lillie's Determination", 'Iono'],
      use: 'prefer',
      when: { all: [{ settingUp: false }, { not: { hitsFor: { min: 90 } } }] },
    },
    {
      card: 'Lively Stadium',
      use: 'only',
      when: { any: [{ stadiumOwner: 'opponent' }, inPlay([ABSOL, KANG])] },
    },
  ],
  priorities: {
    promote: [
      {
        card: ['Yveltal', 'Munkidori', 'Psyduck'],
        when: {
          all: [{ prizesLeft: { max: 3 }, of: 'opponent' }, { not: { energyOn: ABSOL, min: 2 } }],
        },
        note: 'a Mega in front would be their last Prizes',
      },
    ],
    setupActive: [
      { card: KANG },
      { card: ABSOL },
      { card: 'Yveltal' },
      { card: 'Munkidori' },
      { card: 'Psyduck' },
    ],
    search: [
      findLatias,
      { card: ABSOL, first: true, when: lacking(ABSOL) },
      { card: KANG, first: true, when: { all: [{ turn: { max: 2 } }, lacking(KANG)] } },
      {
        card: 'Precious Trolley',
        from: ['Arven'],
        when: { all: [{ turn: { max: 2 } }, { benchSpace: { min: 2 } }] },
      },
      {
        card: 'Earthen Vessel',
        from: ['Arven'],
        when: { count: 'Darkness Energy', in: 'hand', max: 0 },
      },
      {
        card: 'Technical Machine: Turbo Energize',
        from: ['Arven'],
        when: {
          all: [{ turn: { max: 3 } }, { settingUp: true }, { count: TURBO, in: 'hand', max: 0 }],
        },
      },
      { card: 'Bravery Charm', from: ['Arven'] },
    ],
    keep: [
      { card: TURBO, when: { benchShort: ABSOL, min: 2 } },
      { card: 'Penny', when: inPlay([ABSOL, KANG]) },
      { card: 'Darkness Energy', when: { count: 'Darkness Energy', in: 'hand', max: 2 } },
      { card: 'Counter Catcher' },
      { card: "Boss's Orders", when: { energyOn: ABSOL, min: 2 } },
    ],
    discard: [
      { card: 'Psyduck' },
      { card: 'Nest Ball', when: { turn: { min: 4 } } },
      { card: 'Town Store' },
      { card: 'Eri' },
      { card: 'Technical Machine: Turbo Energize', when: { turn: { min: 4 } } },
    ],
    target: [{ card: { ex: true } }],
  },
};

export const megaAbsolBox: DeckStrategy = {
  ...base,
  // With 3 Prizes left to them, Kangaskhan isn't brought up to draw where they can Knock it Out.
  later: {
    when: { prizesLeft: { max: 3 }, of: 'opponent' },
    plan: { ...base, drawerDespiteThreat: false },
  },
};
