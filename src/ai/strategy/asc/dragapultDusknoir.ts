import type { DeckStrategy } from '../types';
import { findLatias, heldBack, inPlay, noneInPlay, SMALL_TARGETS, latiasFrees } from './common';

/** ASC format. Dragapult ex as in the Delta Reign deck, with Cursed Blast and Counter Catcher for the last points. */
export const dragapultDusknoir: DeckStrategy = {
  deck: 'Dragapult Dusknoir',
  plan: 'Phantom Dive spreads 6 counters a turn; Cursed Blast and Counter Catcher turn them into extra Prizes.',
  goFirst: true,
  opening: ['Buddy-Buddy Poffin', 'Poké Pad'],
  board: [
    { card: 'Dragapult ex' },
    { card: 'Dragapult ex' },
    { card: 'Dusclops', note: 'Cursed Blast: 5 counters, or 13 as Dusknoir' },
    { card: 'Drakloak', note: 'a third line, for its draw' },
  ],
  attackers: { main: ['Dragapult ex'], secondary: ['Bloodmoon Ursaluna ex', 'Munkidori'] },
  buildMainFirst: true,
  tries: ['Counter Catcher', 'Cursed Blast'],
  gustToStall: true,
  candyForKnockOut: true,
  keyAttack: {
    pokemon: 'Dragapult ex',
    attack: 'Phantom Dive',
    draws: ['Recon Directive'],
    keepOne: 'Drakloak',
    // (No `evolveOnlyToAttack`, unlike the Delta Reign deck: a Dragapult ex held for later was shuffled away with Lillie's.)
    evolveWhenSniped: true,
    spread: 6,
    overSecondary: true,
  },
  earlyLead: {
    card: 'Budew',
    turns: 2,
    // Only on a free retreat: with 7 Energy in the deck, a Luminous or Neo Upper Energy went to bring up Budew.
    maxRetreat: 0,
    whenIdle: true,
    bench: true,
    untilKeyReady: true,
    holdsLock: true,
  },
  energyAfterBoard: 1,
  benchOnly: heldBack([
    { card: 'Bloodmoon Ursaluna ex', when: { prizesLeft: { max: 3 }, of: 'opponent' } },
    {
      card: 'Hawlucha',
      when: { all: [inPlay('Dragapult ex'), { count: {}, in: 'bench', of: 'opponent', min: 2 }] },
    },
    { card: 'Latias ex', when: { all: [inPlay('Dragapult ex'), { attackerWaiting: true }] } },
    { card: 'Munkidori', when: inPlay('Dragapult ex') },
    { card: 'Duskull', when: inPlay(['Dreepy', 'Drakloak', 'Dragapult ex'], 2) },
  ]),
  noEnergy: ['Latias ex', 'Hawlucha', 'Duskull', 'Dusclops', 'Dusknoir'],
  uses: [
    { card: 'Ultra Ball', use: 'prefer', when: latiasFrees },
    {
      card: 'Night Stretcher',
      use: 'only',
      when: {
        any: [{ recoveryAttacks: true }, { all: [{ settingUp: true }, { recoveryBuilds: true }] }],
      },
    },
  ],
  priorities: {
    setupActive: [
      { card: 'Budew' },
      { card: 'Munkidori' },
      { card: 'Dreepy' },
      { card: 'Duskull' },
    ],
    search: [
      findLatias,
      {
        card: 'Dreepy',
        when: {
          all: [
            { turn: { max: 2 } },
            { count: ['Dreepy', 'Drakloak', 'Dragapult ex'], in: 'play', max: 1 },
          ],
        },
      },
      {
        card: 'Budew',
        upTo: 1,
        from: ['Buddy-Buddy Poffin'],
        when: {
          all: [
            { turn: { max: 2 } },
            noneInPlay('Budew'),
            { count: 'Budew', in: 'discard', max: 0 },
          ],
        },
      },
      { card: 'Drakloak', when: { all: [{ turn: { max: 2 } }, inPlay('Dreepy')] } },
    ],
    keep: [
      { card: 'Dragapult ex', when: { count: 'Dragapult ex', in: 'hand', max: 1 } },
      { card: ['Luminous Energy', 'Neo Upper Energy', 'Fire Energy', 'Psychic Energy'] },
      { card: 'Counter Catcher' },
      { card: ['Dreepy', 'Drakloak'], when: { turn: { max: 3 } } },
    ],
    discard: [
      { card: 'Budew', when: { turn: { min: 3 } } },
      { card: 'Hawlucha' },
      { card: 'Ultra Ball' },
      { card: 'Jamming Tower' },
      { card: 'Buddy-Buddy Poffin', when: { turn: { min: 4 } } },
    ],
    target: SMALL_TARGETS,
  },
};
