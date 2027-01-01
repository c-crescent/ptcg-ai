import type { Condition, DeckStrategy } from '../types';
import { findLatias, heldBack, inPlay, lacking, noneInPlay, latiasFrees } from './common';

const BOLT = 'Raging Bolt ex';
const TEAL = 'Teal Mask Ogerpon ex';
const KANG = 'Mega Kangaskhan ex';
const PUMP: Condition = { pumpDoubleKnockOut: true };

/** ASC format. Energy piles up on the board, and Bellowing Thunder throws it away for 70 damage each. */
export const ragingBoltOgerpon: DeckStrategy = {
  deck: 'Raging Bolt Ogerpon',
  plan: 'Teal Dance, Crispin and Sada load the board; Bellowing Thunder discards just enough Energy for each Knock Out.',
  goFirst: false,
  opening: ['Nest Ball', 'Ultra Ball'],
  board: [
    { card: BOLT },
    { card: TEAL },
    { card: 'Noctowl', note: 'Jewel Seeker finds 2 Trainers beside a Tera Pokémon' },
    { card: TEAL },
    { card: BOLT },
    { card: 'Noctowl' },
  ],
  attackers: {
    main: [BOLT],
    secondary: [TEAL, 'Raging Bolt', 'Wellspring Mask Ogerpon ex', 'Iron Leaves ex', KANG],
  },
  vernier: true,
  hitLine: true,
  energySwitch: true,
  energyForKnockOut: true,
  switchForKnockOut: true,
  playsHandDown: true,
  tries: ['Prime Catcher'],
  benchForKnockOut: { cards: [BOLT] },
  earlyLead: { card: 'Ditto', turns: 0, maxRetreat: 0 },
  benchOnly: heldBack([
    { card: 'Ditto', when: { count: {}, in: 'play', max: 1 } },
    { card: 'Fan Rotom', when: { turn: { max: 1 } } },
    { card: KANG, when: { all: [{ turn: { max: 2 } }, { count: KANG, in: 'active' }] } },
    { card: 'Wellspring Mask Ogerpon ex', when: PUMP },
    { card: 'Latias ex', when: { attackerWaiting: true } },
    { card: 'Mew ex', when: { all: [{ handSize: { max: 2 } }, inPlay(BOLT)] } },
    { card: 'Raging Bolt', when: { all: [inPlay(BOLT), inPlay(TEAL)] } },
  ]),
  noEnergy: ['Latias ex', 'Fan Rotom', 'Ditto', 'Mew ex', KANG],
  attach: [
    { card: ['Lightning Energy', 'Fighting Energy'], to: BOLT, upTo: 2 },
    { card: 'Grass Energy', to: TEAL, upTo: 3, reserves: false },
    {
      card: { kind: 'Basic Energy' },
      to: ['Noctowl', 'Hoothoot'],
      spot: 'active',
      upTo: 2,
      reserves: false,
      when: noneInPlay([BOLT, TEAL]),
    },
  ],
  uses: [
    { card: 'Ultra Ball', use: 'prefer', when: latiasFrees },
    {
      card: "Professor Sada's Vitality",
      use: 'prefer',
      first: true,
      when: { all: [inPlay(BOLT), { count: { kind: 'Basic Energy' }, in: 'discard', min: 2 }] },
    },
    {
      card: 'Crispin',
      use: 'prefer',
      when: { any: [{ benchNeedsEnergy: true }, { canAttack: false }] },
    },
    {
      card: 'Area Zero Underdepths',
      use: 'only',
      when: {
        any: [
          { stadiumOwner: 'opponent' },
          { all: [inPlay(TEAL), { count: {}, in: 'bench', min: 3 }] },
        ],
      },
    },
  ],
  attacks: [
    { pokemon: BOLT, attack: 'Bellowing Thunder', use: 'only', when: { attackTakes: { min: 1 } } },
    {
      pokemon: BOLT,
      attack: 'Burst Roar',
      use: 'prefer',
      when: { all: [{ turn: { max: 3 } }, { handSize: { max: 2 } }] },
    },
  ],
  priorities: {
    setupActive: [
      { card: 'Ditto' },
      { card: 'Fan Rotom' },
      { card: BOLT },
      { card: TEAL },
      { card: 'Hoothoot' },
      { card: KANG },
    ],
    search: [
      findLatias,
      { card: TEAL, first: true, when: lacking(TEAL) },
      { card: BOLT, first: true, when: lacking(BOLT) },
      { card: 'Hoothoot', from: ['Fan Call'], first: true, upTo: 2 },
      { card: 'Noctowl', from: ['Fan Call'], first: true, upTo: 2 },
      { card: 'Ditto', upTo: 0 },
      {
        card: 'Noctowl',
        when: { all: [inPlay('Hoothoot'), { count: 'Noctowl', in: 'hand', max: 0 }] },
      },
      { card: "Professor Sada's Vitality", from: ['Jewel Seeker'], first: true, upTo: 1 },
      {
        card: 'Energy Switch',
        from: ['Jewel Seeker'],
        first: true,
        upTo: 1,
        when: { energySetsUpKnockOut: 'Energy Switch' },
      },
      { card: 'Crispin', from: ['Jewel Seeker'], upTo: 1, when: { canAttack: false } },
      { card: 'Prime Catcher', from: ['Jewel Seeker'], upTo: 1, when: { energyOn: BOLT, min: 2 } },
    ],
    keep: [
      { card: "Professor Sada's Vitality", when: inPlay(BOLT) },
      { card: 'Noctowl', when: inPlay('Hoothoot') },
      { card: 'Prime Catcher' },
      { card: 'Crispin', when: noneInPlay('Noctowl') },
    ],
    discard: [
      { card: { kind: 'Basic Energy', type: 'Fighting' }, note: "Sada's Vitality takes it back" },
      { card: { kind: 'Basic Energy', type: 'Lightning' } },
      { card: ['Ditto', 'Fan Rotom'] },
      { card: KANG },
      { card: 'Water Energy' },
    ],
    target: [{ card: { ex: true } }],
  },
};
