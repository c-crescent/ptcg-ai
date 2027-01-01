import type { Condition, DeckStrategy } from '../types';
import { heldBack, inPlay, lacking, noneInPlay } from './common';

const ZOROARK = "N's Zoroark ex";
const COPIERS = ["N's Zekrom", "N's Darmanitan"];

const ready: Condition = {
  any: [
    { energyOn: ZOROARK, min: 2 },
    {
      all: [
        { energyOn: ZOROARK, min: 1 },
        { count: { kind: 'Basic Energy' }, in: 'hand' },
      ],
    },
  ],
};
/** One of the Pokémon Night Joker copies is out, or in hand with room for it. */
const noCopier: Condition = {
  all: [noneInPlay(COPIERS), { count: "N's Zekrom", in: 'hand', max: 0 }],
};
const pecharuntWanted: Condition = { all: [inPlay(ZOROARK), { canAttack: false }] };

/** ASC format. The same Night Joker plan as the Delta Reign deck's (nZoroark.ts), with Iono, Turo and Counter Catcher. */
export const nsZoroark: DeckStrategy = {
  deck: "N's Zoroark",
  plan: "Zoroark ex draws with Trade and copies a Benched N's Zekrom or N's Darmanitan with Night Joker.",
  goFirst: true,
  opening: ['Buddy-Buddy Poffin', 'Ultra Ball', 'Poké Pad'],
  swapWhenDamaged: [],
  board: [
    { card: ZOROARK },
    { card: ZOROARK },
    { card: "N's Zekrom", when: inPlay(ZOROARK) },
    { card: 'Pecharunt ex', when: pecharuntWanted },
    { card: ZOROARK },
    { card: 'Munkidori', when: inPlay(ZOROARK, 2) },
  ],
  attackers: { main: [ZOROARK], secondary: ['Pecharunt ex'] },
  buildMainFirst: true,
  tries: ['Counter Catcher', "Professor Turo's Scenario"],
  promoteNearlyReady: { all: [inPlay("N's Zekrom"), noneInPlay('Pecharunt ex')] },
  earlyLead: { card: 'Budew', turns: 2, maxRetreat: 1 },
  benchOnly: heldBack([
    { card: "N's Zekrom", when: inPlay(ZOROARK) },
    { card: "N's Darumaka", when: { all: [inPlay(ZOROARK, 2), inPlay("N's Zekrom")] } },
    { card: 'Munkidori', when: { all: [inPlay(ZOROARK, 2), { not: noCopier }] } },
    { card: 'Budew', when: { turn: { max: 1 } } },
    { card: 'Tatsugiri', when: { count: {}, in: 'play', max: 1 } },
    { card: 'Pecharunt ex', when: { any: [{ late: true }, pecharuntWanted] } },
  ]),
  shield: { guard: ["N's Zekrom", ZOROARK], fodder: "N's Zorua" },
  keepsLines: 2,
  energyBenchmarks: [{ pokemon: ZOROARK, total: 2 }],
  attach: [
    { card: 'Binding Mochi', to: ZOROARK, upTo: 1 },
    { card: { kind: 'Basic Energy' }, to: ZOROARK, upTo: 2, when: { canAttack: false } },
    {
      card: { kind: 'Basic Energy' },
      to: 'Munkidori',
      upTo: 1,
      when: { damageOn: { kind: 'Pokemon' } },
    },
    { card: { kind: 'Basic Energy' }, to: ZOROARK, upTo: 2 },
  ],
  uses: [
    {
      card: ZOROARK,
      use: 'only',
      when: { count: {}, in: 'deck', min: 5 },
      note: 'Trade until the deck runs low',
    },
    {
      card: 'Buddy-Buddy Poffin',
      use: 'only',
      when: {
        all: [
          { benchHasRoom: true },
          { count: "N's Zorua", in: 'deck' },
          { count: ["N's Zorua", ZOROARK], in: 'play', max: 2 },
        ],
      },
    },
    {
      card: "N's Castle",
      use: 'only',
      when: { all: [{ not: { stadium: "N's Castle" } }, inPlay(ZOROARK)] },
    },
    { card: "Black Belt's Training", use: 'forKnockOut' },
    { card: 'Cyrano', use: 'prefer', when: { settingUp: true } },
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: { all: [ready, { benchHasRoom: true }, noCopier, { count: "N's Zekrom", in: 'deck' }] },
    },
    { card: 'Secret Box', use: 'prefer', when: { settingUp: true } },
  ],
  attacks: [
    { pokemon: ZOROARK, attack: 'Night Joker', use: 'only', when: { count: COPIERS, in: 'bench' } },
  ],
  priorities: {
    setupActive: [
      { card: 'Budew' },
      { card: 'Tatsugiri' },
      { card: 'Pecharunt ex' },
      { card: "N's Zorua" },
      { card: 'Munkidori' },
    ],
    search: [
      {
        card: "N's Zekrom",
        first: true,
        when: { all: [ready, noCopier] },
      },
      {
        card: "N's Zorua",
        first: true,
        when: {
          all: [{ turn: { max: 2 } }, { count: ["N's Zorua", ZOROARK], in: 'play', max: 1 }],
        },
      },
      {
        card: ZOROARK,
        first: true,
        when: { all: [inPlay("N's Zorua"), { count: ZOROARK, in: 'hand', max: 0 }] },
      },
      {
        card: 'Pecharunt ex',
        first: true,
        when: { all: [{ count: "N's Zekrom", in: 'active' }, ready, lacking('Pecharunt ex')] },
      },
      {
        card: ZOROARK,
        from: ['Cyrano'],
        first: true,
        when: { count: ZOROARK, in: 'play', max: 2 },
      },
      { card: 'Budew', upTo: 0 },
    ],
    keep: [
      { card: ZOROARK, when: inPlay("N's Zorua") },
      { card: "N's Zekrom", when: noneInPlay("N's Zekrom") },
      { card: 'Binding Mochi' },
      { card: 'Counter Catcher' },
      { card: 'Darkness Energy', when: { count: 'Darkness Energy', in: 'hand', max: 1 } },
    ],
    discard: [
      { card: 'Darkness Energy', when: { count: "N's PP Up", in: 'hand' } },
      { card: 'Budew' },
      { card: 'Tatsugiri' },
      { card: ["N's Darumaka", "N's Darmanitan"] },
      { card: 'Pal Pad' },
      { card: 'Buddy-Buddy Poffin', when: { turn: { min: 3 } } },
    ],
    target: [{ card: { ex: true } }],
  },
};
