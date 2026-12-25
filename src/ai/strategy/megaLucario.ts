import type { Condition, DeckStrategy } from './types';

/** The early game, for what this deck does differently then: the bot's first 3 turns. */
const early = { turn: { max: 3 } };
const late = { late: true };
const lateAttack: Condition = {
  all: [late, { any: [{ canAttack: true }, { count: { kind: 'Basic Energy' }, in: 'hand' }] }],
};

/** Mega Lucario, as described (the notes are the instructions' own words). */
export const megaLucario: DeckStrategy = {
  deck: 'Mega Lucario',
  goFirst: true, // "Usually first."
  // "1 Mega Lucario, 1 Riolu ready to evolve, 1 Luna 1 Solrock to draw every turn, 1 Makuhita ready to
  // evolve." In the order to look for them: "both Solrock and Lunatone, then 2 Riolu, then 1 Makuhita."
  board: [
    { card: 'Solrock' },
    { card: 'Lunatone' },
    { card: 'Mega Lucario ex' },
    { card: 'Riolu', note: 'kept ready to evolve' },
    { card: 'Makuhita', note: 'kept ready to evolve' },
  ],
  attackers: { main: ['Mega Lucario ex'], secondary: ['Hariyama', 'Solrock'] },
  // "Mega Lucario can be treated as a liability if another healthy Mega Lucario is ready to attack and the
  // damaged one can retreat."
  swapWhenDamaged: ['Mega Lucario ex'],
  // "Attach energy to Solrock / Riolu to prepare for Mega Lucario next turn depending on the HP of the
  // opponent."
  buildMainFirst: true,
  // "Since you lose after 2 Mega Lucario is knocked out, do not bother setting up a 3rd one."
  setUpAtMost: { 'Mega Lucario ex': 2 },
  // (Two Premium Power Pro stayed in the hand, and Resentful Refrain took the last 3 Prizes on them: vs Starmie Froslass
  // seed 160005, turn 10.)
  playsHandDown: 'forMega',
  // "Attach (Air Balloon) to Makuhita or Solrock, or Lucario late game to switch."
  attach: [
    // Genesect's ACE Nullifier needs a Tool.
    { card: 'Air Balloon', to: 'Genesect', when: { opponentAceSpecUsed: false } },
    {
      card: 'Air Balloon',
      to: 'Mega Lucario ex',
      when: late,
    },
    { card: 'Air Balloon', to: 'Makuhita' },
    { card: 'Air Balloon', to: 'Solrock' },
  ],
  benchOnly: [
    {
      card: 'Genesect',
      when: { all: [{ opponentAceSpecUsed: false }, { count: 'Air Balloon', in: 'hand' }] },
    },
  ],
  priorities: {
    // "Riolu for fast evolution attack or Solrock for early strong attack."
    setupActive: [
      { card: 'Riolu', when: { count: 'Mega Lucario ex', in: 'hand' } },
      { card: 'Solrock', when: { count: 'Lunatone', in: 'hand' } },
      { card: 'Riolu' },
      { card: 'Solrock' },
    ],
    // "Early game fetch setup. Late game fetch damage, gust, energy."
    search: [
      // (A boost or a gust only with an attack to make: Meowth ex took Boss's Orders with a bare Solrock in front and no
      // Energy in hand, vs Dhelmise seed 150002, turn 9.)
      { card: { purpose: 'boost' }, when: lateAttack },
      { card: { purpose: 'gust' }, when: lateAttack },
      { card: { kind: 'Basic Energy' }, when: late },
    ],
    // "Discard extra pieces of setup (spare Lunatones etc), early energy, or what doesn't apply." (Spare pieces
    // are discarded first by every deck; Gravity Mountain and the like are in the general strategy.)
    discard: [
      { card: 'Switch', when: early, note: 'Not needed while setting up; the Energy is.' },
      { card: { kind: 'Basic Energy' }, when: early, note: 'Aura Jab takes it back' },
    ],
  },
  attacks: [
    {
      pokemon: 'Mega Lucario ex',
      attack: 'Aura Jab',
      use: 'prefer',
      // Only while it charges 2 Energy into a Pokemon that needs them (the next Lucario, or Hariyama): not for one
      // Energy, nor for Solrock, which attacks with 1. Otherwise the bigger hit (Mega Brave).
      when: {
        all: [
          { count: { kind: 'Basic Energy' }, in: 'discard', min: 2 },
          {
            benchShort: ['Riolu', 'Mega Lucario ex', 'Makuhita', 'Hariyama'],
            min: 2,
          },
        ],
      },
      note: 'Aura Jab early on to help flow energy to Makuhita and other Riolus for later game.',
    },
  ],
};
