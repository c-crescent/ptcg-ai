import type { Condition, DeckStrategy } from './types';

const DHELMISE = 'Dhelmise';

const goingSecond: Condition = { goingFirst: false };
const energyHeld: Condition = {
  count: ['Telepathic Psychic Energy', 'Psychic Energy', 'Legacy Energy'],
  in: 'hand',
};

/**
 * Dhelmise (Benjamin Ruan, 35th at Regional Las Vegas, 2026-12-03), planned by Claude and reviewed by the owner
 * (2026-12-24; docs/ai/dhelmise.md). The owner: "latias is also important if shuppet or bloodmoon ursaluna is forced to be
 * benched early, to preserve energy for attack. search for it with telepathic if needed". Its turns are played by
 * `sneak.ts`; the rest of the plan is for the code every deck shares.
 */
export const dhelmise: DeckStrategy = {
  deck: 'Dhelmise',
  plan: "Four Hide 'n' Sneak Pokemon into the discard pile fast, then Dhelmise hits for 170 with one Energy every turn, a 1-Prize attacker for bigger Pokemon.",
  // (The owner, 2026-12-24, after 1700 games: 68% going first, 61% going second.)
  goFirst: true,
  sneak: true,
  board: [{ card: DHELMISE }, { card: DHELMISE, count: 2 }, { card: 'Dudunsparce' }],
  attackers: {
    main: [DHELMISE],
    secondary: ['Banette', 'Sinistcha', 'Dudunsparce ex', 'Bloodmoon Ursaluna ex'],
  },
  priorities: {
    setupActive: [
      { card: DHELMISE, when: { all: [goingSecond, energyHeld] } },
      { card: 'Poltchageist' },
      { card: 'Dunsparce' },
      { card: 'Shuppet' },
      { card: DHELMISE },
      { card: 'Latias ex' },
      { card: "Lillie's Clefairy ex" },
      { card: 'Bloodmoon Ursaluna ex' },
    ],
  },
};
