import { spareStadiums } from './nZoroark';
import type { Condition, DeckStrategy } from './types';

const ZORUA = "N's Zorua";
const ZOROARK = "N's Zoroark ex";
const ZEKROM = "N's Zekrom";
const PECHARUNT = 'Pecharunt ex';
const MUNKIDORI = 'Munkidori';
const LILLIES = "Lillie's Determination";
const PP_UP = "N's PP Up";
const DARKNESS = 'Darkness Energy';

const inPlay = (card: string, min = 1): Condition => ({ count: card, in: 'play', min });
const none = (card: string, zone: 'play' | 'hand'): Condition => ({
  count: card,
  in: zone,
  max: 0,
});
/** A Zorua that can evolve now, and no Zoroark ex in hand for it. */
const zoruaWaits: Condition = {
  all: [{ count: ZORUA, in: 'settled' }, none(ZOROARK, 'hand')],
};
/** A Zoroark ex is out and has nothing to copy. */
const nothingToCopy: Condition = { all: [inPlay(ZOROARK), none(ZEKROM, 'play')] };
/** No Zoroark ex holds the 2 Energy Night Joker costs. */
const noneReady: Condition = { not: { energyOn: ZOROARK, min: 2 } };
const lines = (max: number): Condition => ({ count: [ZORUA, ZOROARK], in: 'play', max });

/**
 * N's Zoroark, an alternative plan worked out by Claude from the card list at the owner's request (2026-12-23), without
 * reading the current plan's code (nZoroark.ts). Played only with the `zoroAltPlan` switch on (decks.ts). What was tried
 * and how the two compare: docs/ai/n-zoroark-alt.md.
 */
export const nZoroarkAlt: DeckStrategy = {
  deck: 'N Zoroark',
  plan: 'Two Zoroark ex take turns with a copied Rampaging Thunder while one Zekrom waits on the Bench.',
  goFirst: true,
  // Stepping back for a healthy copy measured -0.3 ± 0.6 (docs/ai/n-zoroark.md), and pays 2 Energy.
  swapWhenDamaged: [],
  board: [
    { card: ZOROARK },
    { card: ZEKROM, when: inPlay(ZOROARK) },
    { card: ZOROARK, count: 2 },
    { card: MUNKIDORI, when: { any: [inPlay(ZOROARK, 2), { late: true }] } },
    { card: PECHARUNT, when: inPlay(ZOROARK) },
  ],
  attackers: { main: [ZOROARK], secondary: [] },
  liabilities: ['Meowth ex', 'Fezandipiti ex', PECHARUNT, 'Budew'],
  energyForKnockOut: true,
  hitLine: true,
  spreadEnergy: true,
  benchForKnockOut: { cards: [ZEKROM], minPrizes: 1 },
  priorities: {
    setupActive: [
      { card: 'Budew' },
      { card: MUNKIDORI },
      { card: 'Fezandipiti ex' },
      { card: PECHARUNT },
      { card: ZORUA },
      { card: ZEKROM },
      { card: 'Meowth ex' },
    ],
    search: [
      {
        card: PECHARUNT,
        first: true,
        when: {
          all: [
            { count: ZOROARK, in: 'bench' },
            { count: ZOROARK, in: 'active', max: 0 },
            inPlay(ZEKROM),
            none(PECHARUNT, 'play'),
            none(PECHARUNT, 'hand'),
          ],
        },
      },
      { card: ZOROARK, first: true, when: zoruaWaits },
      { card: ZEKROM, first: true, when: { all: [nothingToCopy, none(ZEKROM, 'hand')] } },
      { card: ZORUA, first: true, when: lines(1) },
      { card: LILLIES, from: ['Last-Ditch Catch'], when: { settingUp: true } },
      { card: 'Cyrano', from: ['Last-Ditch Catch', 'Secret Box'], when: zoruaWaits },
      { card: 'Buddy-Buddy Poffin', from: ['Secret Box'], when: lines(1) },
      { card: PP_UP, from: ['Secret Box'], when: { count: DARKNESS, in: 'discard' } },
      { card: 'Ultra Ball', from: ['Secret Box'] },
      { card: 'Binding Mochi', from: ['Secret Box'] },
      { card: "N's Castle", from: ['Secret Box'] },
      { card: ZORUA, when: lines(2) },
    ],
    keep: [
      { card: ZOROARK, when: { count: ZORUA, in: 'play' } },
      { card: ZEKROM, when: none(ZEKROM, 'play') },
      { card: PP_UP, when: noneReady },
      { card: LILLIES, when: { settingUp: true } },
      { card: "Janine's Secret Art", when: noneReady },
      { card: ["Black Belt's Training", 'Binding Mochi', "Boss's Orders"], when: inPlay(ZOROARK) },
    ],
    discard: [
      { card: DARKNESS, when: { count: PP_UP, in: 'hand' } },
      { card: ZEKROM, when: inPlay(ZEKROM) },
      { card: 'Budew', when: { turn: { min: 3 } } },
      { card: DARKNESS, when: { count: DARKNESS, in: 'hand', min: 3 } },
      { card: 'Cyrano', when: inPlay(ZOROARK, 3) },
    ],
  },
  // The user: two Zoroark ex are crucial in every matchup (see nZoroark.ts).
  keepsLines: 2,
  burnBeforeShuffle: spareStadiums,
  attach: [
    {
      card: DARKNESS,
      to: ZORUA,
      spot: 'bench',
      upTo: 1,
      reserves: false,
      when: {
        all: [{ turn: { max: 2 } }, { count: ZORUA, in: 'active' }, { canAttack: false }],
      },
    },
    { card: 'Binding Mochi', to: ZOROARK, upTo: 1 },
    {
      card: DARKNESS,
      to: MUNKIDORI,
      upTo: 1,
      reserves: false,
      when: { damageOn: { kind: 'Pokemon' }, min: 30 },
    },
  ],
  uses: [
    { card: 'Secret Box', use: 'prefer', when: { settingUp: true } },
    {
      card: 'Judge',
      use: 'prefer',
      when: {
        all: [
          { prizesLeft: { max: 3 }, of: 'opponent' },
          { handSize: { min: 5 }, of: 'opponent' },
          { canAttack: true },
        ],
      },
    },
    {
      card: 'Ultra Ball',
      use: 'only',
      when: {
        any: [
          zoruaWaits,
          { all: [nothingToCopy, none(ZEKROM, 'hand')] },
          lines(1),
          { lineUses: 'Ultra Ball' },
          {
            all: [
              { count: ZOROARK, in: 'bench' },
              { count: ZOROARK, in: 'active', max: 0 },
              inPlay(ZEKROM),
              none(PECHARUNT, 'play'),
            ],
          },
          { all: [{ turn: { max: 2 } }, { not: { count: LILLIES, in: 'hand' } }] },
        ],
      },
    },
    { card: ZOROARK, use: 'only', when: { count: {}, in: 'deck', min: 5 } },
    {
      card: 'Buddy-Buddy Poffin',
      use: 'only',
      when: { all: [{ benchHasRoom: true }, lines(3), { count: ZORUA, in: 'deck' }] },
    },
    {
      card: "N's Castle",
      use: 'only',
      when: inPlay(ZOROARK),
    },
    {
      card: "Janine's Secret Art",
      use: 'only',
      when: { any: [{ lineUses: "Janine's Secret Art" }, { all: [inPlay(ZOROARK), noneReady] }] },
    },
    {
      card: "Janine's Secret Art",
      use: 'prefer',
      when: { all: [inPlay(ZOROARK), noneReady, inPlay(ZEKROM)] },
    },
    { card: "Black Belt's Training", use: 'forKnockOut' },
  ],
};
