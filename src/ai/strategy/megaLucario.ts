import type { DeckStrategy } from './types';

/** The early game, for what this deck does differently then: the bot's first 3 turns. */
const early = { turn: { max: 3 } };
const late = { late: true };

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
  // "Attach (Air Balloon) to Makuhita or Solrock, or Lucario late game to switch."
  attach: [
    { card: 'Air Balloon', to: 'Mega Lucario ex', when: late },
    { card: 'Air Balloon', to: 'Makuhita' },
    { card: 'Air Balloon', to: 'Solrock' },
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
      { card: { purpose: 'boost' }, when: late },
      { card: { purpose: 'gust' }, when: late },
      { card: { kind: 'Basic Energy' }, when: late },
    ],
    // "Discard extra pieces of setup (spare Lunatones etc), early energy, or what doesn't apply (Gravity
    // Mountain against an enemy without a Stage 2)." (Spare pieces are discarded first by every deck.)
    discard: [
      {
        card: 'Gravity Mountain',
        when: { not: { count: { kind: 'Stage 2 Pokemon' }, in: 'play', of: 'opponent' } },
      },
      { card: { kind: 'Basic Energy' }, when: early, note: 'Aura Jab takes it back' },
    ],
  },
  uses: [
    {
      card: 'Lunatone',
      use: 'only',
      when: {
        any: [
          early,
          { count: { kind: 'Basic Energy' }, in: 'hand', min: 2 },
          { handSize: { max: 3 } },
        ],
      },
      note: 'Draw more aggressively early game. Keep some energy later. With no plan for next turn, draw.',
    },
    { card: 'Premium Power Pro', use: 'forKnockOut', note: 'Only use it for KO.' },
    {
      card: 'Gravity Mountain',
      use: 'only',
      when: { count: { kind: 'Stage 2 Pokemon' }, in: 'play', of: 'opponent' },
      note: 'Play it against a Stage 2 deck to help KO, otherwise fodder.',
    },
    {
      card: "Wally's Compassion",
      use: 'only',
      when: { healWouldSave: true },
      note: "When the Pokemon is low and the opponent can't KO it in 1 turn with what's on board.",
    },
    {
      card: 'Judge',
      use: 'only',
      when: { handSize: { min: 6 }, of: 'opponent' },
      note: "When no better Supporter presents itself and the opponent's hand is large.",
    },
    { card: 'Judge', use: 'fallback' },
    {
      card: "Ciphermaniac's Codebreaking",
      use: 'only',
      when: { abilityReady: 'Lunatone' },
      note: 'Used in combo with Lunatone to find cards.',
    },
  ],
  attacks: [
    {
      pokemon: 'Mega Lucario ex',
      attack: 'Aura Jab',
      use: 'prefer',
      when: {
        all: [{ count: { kind: 'Basic Energy' }, in: 'discard' }, { benchNeedsEnergy: true }],
      },
      note: 'Aura Jab early on to help flow energy to Makuhita and other Riolus for later game.',
    },
  ],
};
