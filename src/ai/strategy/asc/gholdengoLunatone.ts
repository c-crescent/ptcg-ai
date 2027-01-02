import type { DeckStrategy } from '../types';
import { heldBack, inPlay, lacking, noneInPlay } from './common';

const GHOLD = 'Gholdengo ex';

/**
 * ASC format. Energy is gathered in hand and thrown away with Make It Rain, 50 damage each. The owner's game plan (2027-01-01) is
 * in docs/ai/gholdengo-lunatone.md; the notes in quotes are from it.
 */
export const gholdengoLunatone: DeckStrategy = {
  deck: 'Gholdengo Lunatone',
  plan: 'Coin Bonus and Lunar Cycle draw; Make It Rain does 50 for each Basic Energy discarded from the hand.',
  goFirst: false,
  opening: ['Artazon', 'Nest Ball', 'Poké Pad'],
  board: [
    { card: GHOLD },
    { card: 'Lunatone' },
    { card: 'Solrock' },
    { card: GHOLD },
    { card: GHOLD },
  ],
  attackers: { main: [GHOLD], secondary: ['Solrock', 'Mega Lopunny ex'] },
  fuelAttack: 'Make It Rain',
  tries: ["Professor Turo's Scenario"],
  movedUpAttackers: ['Mega Lopunny ex'],
  findersForKnockOut: ['Superior Energy Retrieval', 'Earthen Vessel', 'Hilda'],
  benchOnly: heldBack([
    { card: 'Lunatone', when: noneInPlay('Lunatone') },
    { card: 'Solrock', when: noneInPlay('Solrock') },
    { card: 'Buneary', when: { any: [inPlay(GHOLD), { count: {}, in: 'play', max: 3 }] } },
  ]),
  attach: [
    { card: 'Metal Energy', to: [GHOLD, 'Gimmighoul'], upTo: 1 },
    { card: 'Legacy Energy', to: GHOLD, upTo: 1, note: '"Save Legacy energy to attach to an attack"' },
    // "Solrock and Lunatone as early attackers". Not once Gholdengo ex is there: the Energy is then worth 50 damage in hand
    // (our own rule, not the owner's).
    { card: 'Fighting Energy', to: 'Solrock', upTo: 1, when: noneInPlay(GHOLD), reserves: false },
    { card: 'Air Balloon', to: GHOLD, spot: 'active', upTo: 1, note: 'see coinPivot.ts' },
    { card: 'Air Balloon', to: GHOLD, upTo: 1 },
  ],
  noEnergy: ['Lunatone', 'Buneary'],
  uses: [
    {
      card: 'Superior Energy Retrieval',
      use: 'only',
      // (Before there is a Gholdengo ex to throw it, it cost the Hilda that would have found one.)
      when: { all: [{ count: { kind: 'Basic Energy' }, in: 'discard', min: 3 }, inPlay(GHOLD)] },
    },
    { card: 'Lunatone', use: 'only', when: { count: {}, in: 'deck', min: 8 } },
    { card: GHOLD, use: 'only', when: { count: {}, in: 'deck', min: 3 } },
    {
      card: 'Hilda',
      use: 'prefer',
      when: { all: [{ settingUp: true }, inPlay('Gimmighoul'), lacking(GHOLD)] },
    },
    { card: 'Picnic Basket', use: 'only', when: { healAllWorth: { min: 5 } } },
  ],
  priorities: {
    setupActive: [
      { card: 'Solrock' },
      { card: 'Gimmighoul' },
      { card: 'Lunatone' },
      { card: 'Buneary' },
    ],
    search: [
      {
        card: 'Gimmighoul',
        first: true,
        when: { count: ['Gimmighoul', GHOLD], in: 'play', max: 0 },
      },
      { card: 'Lunatone', first: true, when: lacking('Lunatone') },
      { card: 'Solrock', first: true, when: lacking('Solrock') },
      {
        card: 'Gimmighoul',
        first: true,
        when: { count: ['Gimmighoul', GHOLD], in: 'play', max: 1 },
      },
      {
        card: GHOLD,
        first: true,
        when: { all: [inPlay('Gimmighoul'), { count: GHOLD, in: 'hand', max: 0 }] },
      },
      {
        card: 'Metal Energy',
        first: true,
        from: ['Hilda', 'Earthen Vessel'],
        when: { count: ['Metal Energy', 'Legacy Energy'], in: 'hand', max: 0 },
      },
    ],
    keep: [
      { card: ['Metal Energy', 'Legacy Energy'] },
      { card: 'Hilda', when: { all: [inPlay('Gimmighoul'), lacking(GHOLD)] } },
      { card: GHOLD, when: { all: [inPlay('Gimmighoul'), noneInPlay(GHOLD)] } },
      {
        card: 'Superior Energy Retrieval',
        when: { count: { kind: 'Basic Energy' }, in: 'discard', min: 2 },
      },
      { card: "Boss's Orders", when: inPlay(GHOLD) },
      {
        card: 'Picnic Basket',
        when: { benchCountersComing: true },
        note: '"Against bench damage like Dragapult"',
      },
    ],
    discard: [
      { card: ['Nest Ball', 'Artazon'], when: { turn: { min: 4 } } },
      { card: ['Solrock', 'Lunatone', 'Buneary'], when: { turn: { min: 2 } } },
      { card: 'Picnic Basket', when: { not: { benchCountersComing: true } } },
      { card: 'Fighting Energy', when: { settingUp: true } },
    ],
    target: [{ card: { ex: true } }],
  },
};
