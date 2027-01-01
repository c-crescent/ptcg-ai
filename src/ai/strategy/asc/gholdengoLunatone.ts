import type { DeckStrategy } from '../types';
import { heldBack, inPlay, lacking, noneInPlay } from './common';

const GHOLD = 'Gholdengo ex';

/** ASC format. Energy is gathered in hand and thrown away with Make It Rain, 50 damage each. */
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
  tries: ["Professor Turo's Scenario"],
  movedUpAttackers: ['Mega Lopunny ex'],
  findersForKnockOut: ['Superior Energy Retrieval', 'Earthen Vessel', 'Hilda'],
  benchOnly: heldBack([
    { card: 'Lunatone', when: noneInPlay('Lunatone') },
    { card: 'Solrock', when: noneInPlay('Solrock') },
    { card: 'Buneary', when: inPlay(GHOLD) },
  ]),
  attach: [
    { card: 'Metal Energy', to: [GHOLD, 'Gimmighoul'], upTo: 1 },
    { card: 'Legacy Energy', to: [GHOLD, 'Gimmighoul'], upTo: 1 },
    { card: 'Fighting Energy', to: 'Solrock', upTo: 1 },
    { card: 'Air Balloon', to: GHOLD, upTo: 1 },
  ],
  noEnergy: ['Lunatone', 'Buneary'],
  uses: [
    {
      card: 'Superior Energy Retrieval',
      use: 'only',
      when: { count: { kind: 'Basic Energy' }, in: 'discard', min: 3 },
    },
    { card: 'Lunatone', use: 'only', when: { count: {}, in: 'deck', min: 8 } },
    { card: GHOLD, use: 'only', when: { count: {}, in: 'deck', min: 3 } },
    {
      card: 'Hilda',
      use: 'prefer',
      when: { all: [{ settingUp: true }, inPlay('Gimmighoul'), lacking(GHOLD)] },
    },
    { card: 'Picnic Basket', use: 'only', when: { damageOn: { kind: 'Pokemon' }, min: 60 } },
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
        when: { count: ['Gimmighoul', GHOLD], in: 'play', max: 1 },
      },
      {
        card: GHOLD,
        first: true,
        when: { all: [inPlay('Gimmighoul'), { count: GHOLD, in: 'hand', max: 0 }] },
      },
      { card: 'Lunatone', when: lacking('Lunatone') },
      { card: 'Solrock', when: lacking('Solrock') },
      {
        card: 'Metal Energy',
        first: true,
        from: ['Hilda', 'Earthen Vessel'],
        when: { count: ['Metal Energy', 'Legacy Energy'], in: 'hand', max: 0 },
      },
    ],
    keep: [
      { card: ['Metal Energy', 'Legacy Energy'] },
      {
        card: 'Superior Energy Retrieval',
        when: { count: { kind: 'Basic Energy' }, in: 'discard', min: 2 },
      },
      { card: "Boss's Orders", when: inPlay(GHOLD) },
    ],
    discard: [
      { card: ['Nest Ball', 'Artazon'], when: { turn: { min: 4 } } },
      { card: ['Solrock', 'Lunatone', 'Buneary'], when: { turn: { min: 2 } } },
      { card: 'Picnic Basket' },
      { card: 'Fighting Energy', when: { settingUp: true } },
    ],
    target: [{ card: { ex: true } }],
  },
};
