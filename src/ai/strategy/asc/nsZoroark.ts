import type { Condition, DeckStrategy, Preference } from '../types';
import { heldBack, inPlay, lacking, noneInPlay } from './common';

const ZOROARK = "N's Zoroark ex";
const inPlayAtMost = (card: string, max: number): Condition => ({ count: card, in: 'play', max });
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
const basicEnergyInHand: Condition = { count: { kind: 'Basic Energy' }, in: 'hand' };

// The rules below were measured for the Delta Reign deck (nZoroark.ts) and are written again here for this list: that file's
// plan doesn't change with this one.

/** One Bench space left, and nothing to copy out yet: the space is N's Zekrom's. */
const lastSpaceForZekrom: Condition = {
  all: [
    noneInPlay(COPIERS),
    { count: {}, in: 'bench', min: 4 },
    {
      any: [
        { count: "N's Zekrom", in: 'deck' },
        { count: "N's Zekrom", in: 'hand' },
      ],
    },
  ],
};
/** The Active can't attack, and Pecharunt ex in hand can bring a Zoroark ex in: its space, and the copier's, stay free. */
const spacesForAttack: Condition = {
  all: [
    { canAttack: false },
    inPlay(["N's Zorua", ZOROARK]),
    { any: [inPlay(ZOROARK), { count: ZOROARK, in: 'hand' }] },
    { count: 'Pecharunt ex', in: 'hand' },
    noneInPlay('Pecharunt ex'),
    {
      any: [
        { all: [inPlay(COPIERS), { count: {}, in: 'bench', min: 4 }] },
        {
          all: [
            noneInPlay(COPIERS),
            { count: "N's Zekrom", in: 'hand' },
            { count: {}, in: 'bench', min: 3 },
          ],
        },
      ],
    },
  ],
};
/** Cyrano in hand with Zoroark ex still to fetch: it takes one for every Zorua, so the Zorua come first. */
const cyranoWaiting: Condition = {
  all: [
    { settingUp: true },
    { count: 'Cyrano', in: 'hand' },
    inPlayAtMost(ZOROARK, 2),
    { count: ZOROARK, in: 'deck' },
  ],
};
/** A Zorua with the Energy for Night Joker, or one short with an Energy in hand. */
const zoruaCharged: Condition = {
  any: [
    { energyOn: "N's Zorua", min: 2 },
    { all: [{ energyOn: "N's Zorua", min: 1 }, basicEnergyInHand] },
  ],
};
/** No Zoroark ex out and none that can come down with this hand: it is worth little, whatever its size. */
const stuck: Condition = {
  all: [
    noneInPlay(ZOROARK),
    { not: { all: [inPlay("N's Zorua"), { count: ZOROARK, in: 'hand' }] } },
    { count: ['Cyrano', "Lillie's Determination"], in: 'hand', max: 0 },
  ],
};
/** What still finds the Zekrom while there is none: thrown away by Trade, a ready Zoroark ex had nothing to copy. */
const copierFinders: Preference[] = (['Ultra Ball', 'Poké Pad', 'Night Stretcher'] as const).map(
  (card) => ({
    card,
    when: {
      all: [
        inPlay(["N's Zorua", ZOROARK]),
        noCopier,
        { count: "N's Zekrom", in: card === 'Night Stretcher' ? 'discard' : 'deck' },
      ],
    },
  }),
);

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
    {
      card: 'Munkidori',
      when: { all: [inPlay(ZOROARK, 2), { not: noCopier }, { not: spacesForAttack }] },
    },
    { card: 'Budew', when: { turn: { max: 1 } } },
    { card: 'Tatsugiri', when: { count: {}, in: 'play', max: 1 } },
    { card: 'Pecharunt ex', when: { any: [{ late: true }, pecharuntWanted] } },
    { card: "N's Zorua", when: { all: [{ not: lastSpaceForZekrom }, { not: spacesForAttack }] } },
  ]).map((rule) =>
    // A Poffin brings the lone Active better company than a Zekrom that gets dragged up and can't retreat.
    rule.card === "N's Zekrom"
      ? {
          ...rule,
          when: {
            any: [
              inPlay(ZOROARK),
              {
                all: [
                  { count: {}, in: 'play' as const, max: 1 },
                  { count: 'Buddy-Buddy Poffin', in: 'hand' as const, max: 0 },
                ],
              },
            ],
          },
        }
      : rule,
  ),
  shield: { guard: ["N's Zekrom", ZOROARK], fodder: "N's Zorua" },
  keepsLines: 2,
  burnBeforeShuffle: [{ card: "N's Castle", when: { not: { stadium: "N's Castle" } } }],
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
      card: 'Cyrano',
      use: 'only',
      when: {
        not: {
          all: [
            { count: ['Buddy-Buddy Poffin', 'Poké Pad', 'Nest Ball'], in: 'hand' },
            { count: "N's Zorua", in: 'deck' },
            inPlayAtMost("N's Zorua", 2),
            { benchHasRoom: true },
            { itemsLocked: false },
          ],
        },
      },
    },
    {
      card: 'Night Stretcher',
      use: 'only',
      when: {
        any: [
          { recoveryBuilds: true },
          {
            all: [
              { not: { energyOn: ZOROARK, min: 2 } },
              { energyOn: ZOROARK, min: 0, max: 1 },
              { not: basicEnergyInHand },
              { count: 'Darkness Energy', in: 'discard' },
            ],
          },
        ],
      },
    },
    { card: 'Iono', use: 'prefer', when: stuck },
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
      // Cyrano's three: a charged Zorua's Zoroark ex attacks this turn when Pecharunt ex brings it in.
      {
        card: 'Pecharunt ex',
        from: ['Cyrano'],
        first: true,
        upTo: 1,
        when: {
          all: [
            zoruaCharged,
            { canAttack: false },
            { benchHasRoom: true },
            lacking('Pecharunt ex'),
            { not: noCopier },
          ],
        },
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
      {
        card: "N's Zekrom",
        when: { all: [noneInPlay("N's Zekrom"), { count: "N's Zekrom", in: 'hand', max: 1 }] },
      },
      ...copierFinders,
      { card: 'Pecharunt ex', when: noneInPlay('Pecharunt ex') },
      {
        card: "Lillie's Determination",
        when: {
          all: [{ settingUp: true }, { count: "Lillie's Determination", in: 'hand', max: 1 }],
        },
      },
      { card: 'Cyrano', when: cyranoWaiting },
      {
        card: "N's PP Up",
        when: {
          all: [
            { count: 'Darkness Energy', in: 'discard' },
            { count: ZOROARK, in: 'bench' },
            { energyOn: ZOROARK, min: 0, max: 1 },
          ],
        },
      },
      { card: "Black Belt's Training", when: ready },
      { card: 'Binding Mochi' },
      { card: 'Counter Catcher' },
      { card: 'Darkness Energy', when: { count: 'Darkness Energy', in: 'hand', max: 1 } },
    ],
    discard: [
      { card: 'Darkness Energy', when: { count: "N's PP Up", in: 'hand' } },
      { card: "N's Castle", when: { stadium: "N's Castle" } },
      { card: 'Budew' },
      { card: 'Tatsugiri' },
      { card: ["N's Darumaka", "N's Darmanitan"] },
      { card: 'Pal Pad' },
      { card: 'Buddy-Buddy Poffin', when: { turn: { min: 3 } } },
    ],
    target: [{ card: { ex: true } }],
  },
};
