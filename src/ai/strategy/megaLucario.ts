import type { DeckStrategy } from './types';
import { exp } from '../exp';

/** The early game, for what this deck does differently then: the bot's first 3 turns. */
const early = { turn: { max: 3 } };
const late = { late: true };
// Searches take damage, gust and Energy cards all game, not only late
const lateSearch = exp('lucDamageSearchAlways') ? undefined : late;
// Air Balloon onto Mega Lucario ex first all game, not only late
const balloonOnLucario = exp('lucBalloonOnLucario') ? undefined : late;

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
  // Never swap out a damaged Mega Lucario ex for a healthy one
  swapWhenDamaged: exp('lucNoSwap') ? [] : ['Mega Lucario ex'],
  // "Attach energy to Solrock / Riolu to prepare for Mega Lucario next turn depending on the HP of the
  // opponent."
  buildMainFirst: true,
  // "Since you lose after 2 Mega Lucario is knocked out, do not bother setting up a 3rd one."
  setUpAtMost: { 'Mega Lucario ex': 2 },
  // "Attach (Air Balloon) to Makuhita or Solrock, or Lucario late game to switch."
  attach: [
    {
      card: 'Air Balloon',
      to: 'Mega Lucario ex',
      when: balloonOnLucario,
    },
    { card: 'Air Balloon', to: 'Makuhita' },
    { card: 'Air Balloon', to: 'Solrock' },
  ],
  priorities: {
    // "Riolu for fast evolution attack or Solrock for early strong attack."
    setupActive: [
      // Solrock always starts Active when there is one (an early attacker), ahead of Riolu
      ...(exp('lucSolrockLead') ? [{ card: 'Solrock' }] : []),
      { card: 'Riolu', when: { count: 'Mega Lucario ex', in: 'hand' } },
      { card: 'Solrock', when: { count: 'Lunatone', in: 'hand' } },
      { card: 'Riolu' },
      { card: 'Solrock' },
    ],
    // "Early game fetch setup. Late game fetch damage, gust, energy."
    search: [
      { card: { purpose: 'boost' }, when: lateSearch },
      { card: { purpose: 'gust' }, when: lateSearch },
      { card: { kind: 'Basic Energy' }, when: lateSearch },
    ],
    // "Discard extra pieces of setup (spare Lunatones etc), early energy, or what doesn't apply." (Spare pieces
    // are discarded first by every deck; Gravity Mountain and the like are in the general strategy.)
    // Basic Energy is not discarded first early on (kept for attachments instead of relying on Aura Jab)
    discard: exp('lucKeepEarlyEnergy')
      ? []
      : [{ card: { kind: 'Basic Energy' }, when: early, note: 'Aura Jab takes it back' }],
  },
  attacks: [
    {
      pokemon: 'Mega Lucario ex',
      attack: 'Aura Jab',
      use: 'prefer',
      // Aura Jab preferred whenever Energy is in the discard pile, not only when the Bench needs it
      when: exp('lucAuraJabAlways')
        ? { count: { kind: 'Basic Energy' }, in: 'discard' }
        : { all: [{ count: { kind: 'Basic Energy' }, in: 'discard' }, { benchNeedsEnergy: true }] },
      note: 'Aura Jab early on to help flow energy to Makuhita and other Riolus for later game.',
    },
  ],
};
