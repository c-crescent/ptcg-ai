import type { DeckStrategy } from '../types';
import { heldBack, inPlay, lineSearch, machineFor, noneInPlay, SMALL_TARGETS } from './common';

const GARDE = 'Gardevoir ex';
const LINE = ['Ralts', 'Kirlia', GARDE];

/** ASC format. Psychic Energy goes to the discard pile, and Psychic Embrace puts it on whoever takes the Knock Out. */
export const gardevoir: DeckStrategy = {
  deck: 'Gardevoir',
  plan: 'Gardevoir ex attaches Psychic Energy from the discard pile; Scream Tail, Mega Diancie ex and Clefairy attack.',
  goFirst: false,
  opening: ['Artazon', 'Nest Ball'],
  board: [
    { card: GARDE },
    { card: GARDE },
    { card: 'Munkidori', note: 'moves the counters Psychic Embrace puts down' },
    { card: 'Scream Tail', when: inPlay(GARDE), note: 'one Prize, and it hits the Bench' },
    { card: 'Mega Diancie ex', when: inPlay(GARDE) },
    { card: 'Munkidori' },
  ],
  attackers: {
    main: [GARDE, 'Mega Diancie ex'],
    secondary: ['Scream Tail', "Lillie's Clefairy ex", 'Mew ex', 'Munkidori'],
  },
  setUpAtMost: { [GARDE]: 2 },
  tries: [
    'Psychic Embrace',
    'Counter Catcher',
    "Professor Turo's Scenario",
    'Technical Machine: Evolution',
    'Technical Machine: Devolution',
  ],
  candyForKnockOut: true,
  benchForKnockOut: { cards: ["Lillie's Clefairy ex", 'Mega Diancie ex', 'Scream Tail'] },
  benchOnly: heldBack([
    {
      card: "Lillie's Clefairy ex",
      when: { all: [inPlay(GARDE), { count: { type: 'Dragon' }, in: 'play', of: 'opponent' }] },
    },
    { card: 'Mega Diancie ex', when: inPlay(GARDE) },
    { card: 'Scream Tail', when: inPlay(['Kirlia', GARDE]) },
    { card: 'Mew ex', when: { all: [inPlay(GARDE), { handSize: { max: 2 } }] } },
    { card: 'Munkidori', when: inPlay(LINE, 2) },
    { card: 'Frillish', when: { turn: { max: 2 } } },
  ]),
  lead: {
    card: 'Frillish',
    when: {
      all: [
        { count: 'Frillish', in: 'active' },
        { not: { energyOn: 'Frillish' } },
        noneInPlay(GARDE),
      ],
    },
    note: 'Oceanic Gloom stops their Items from turn 2',
  },
  earlyLead: { card: 'Frillish', turns: 2, maxRetreat: 1, needsEnergy: true },
  attach: [
    { card: 'Darkness Energy', to: 'Munkidori', upTo: 1, strict: true },
    { card: 'Bravery Charm', to: ['Scream Tail', 'Munkidori'], upTo: 1 },
  ],
  uses: [{ card: 'Artazon', use: 'prefer', when: { settingUp: true } }],
  priorities: {
    setupActive: [
      { card: 'Frillish' },
      { card: 'Munkidori' },
      { card: 'Scream Tail' },
      { card: 'Ralts' },
      { card: 'Mew ex' },
    ],
    search: [
      machineFor('Technical Machine: Evolution', ['Ralts'], ['Kirlia', GARDE]),
      {
        card: 'Ralts',
        first: true,
        when: { all: [{ turn: { max: 3 } }, { count: LINE, in: 'play', max: 1 }] },
      },
      ...lineSearch('Ralts', 'Kirlia', GARDE),
      {
        card: 'Earthen Vessel',
        from: ['Arven', 'Secret Box'],
        first: true,
        when: { all: [{ turn: { min: 2 } }, { count: 'Psychic Energy', in: 'discard', max: 2 }] },
      },
      {
        card: 'Darkness Energy',
        from: ['Earthen Vessel'],
        when: { energyOn: 'Munkidori', max: 0, min: 0 },
      },
      { card: 'Psychic Energy', from: ['Earthen Vessel'] },
    ],
    discard: [
      { card: 'Psychic Energy', note: 'Psychic Embrace takes it from the discard pile' },
      { card: 'Frillish', when: { turn: { min: 2 } } },
      { card: 'Artazon', when: { turn: { min: 4 } } },
      { card: 'Nest Ball', when: { turn: { min: 4 } } },
    ],
    keep: [
      { card: GARDE, when: { count: GARDE, in: 'play', max: 1 } },
      { card: 'Rare Candy', when: noneInPlay(GARDE) },
      { card: 'Kirlia', when: noneInPlay(GARDE) },
      { card: 'Counter Catcher' },
      {
        card: ['Earthen Vessel', 'Secret Box'],
        when: { count: 'Psychic Energy', in: 'discard', max: 2 },
      },
      {
        card: 'Technical Machine: Evolution',
        when: { all: [noneInPlay(['Kirlia', GARDE]), { turn: { max: 3 } }] },
      },
    ],
    target: SMALL_TARGETS,
  },
};
