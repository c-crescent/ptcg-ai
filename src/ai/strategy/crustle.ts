import type { Condition, DeckStrategy } from './types';

const CRUSTLE = 'Crustle';
const DWEBBLE = 'Dwebble';
const KANGASKHAN = 'Mega Kangaskhan ex';

const goingSecond: Condition = { goingFirst: false };

/**
 * Crustle (Ethan Hegyi, 27th at Regional Las Vegas, 2026-12-03), planned by Claude and reviewed by the owner
 * (2026-12-23; docs/ai/crustle.md). The owner: "The deck is a wall deck, not a prize trade deck. It can win even through
 * deckouts. Even if a Kangaskhan dies early against an ex deck that's still fine, as long as they don't take the last
 * prizes." Its turns are played by `wall.ts`; the rest of the plan is for the code every deck shares.
 */
export const crustle: DeckStrategy = {
  deck: 'Crustle',
  plan: "Crustle takes no damage from Pokemon ex: it stands in front, healed, until the opponent runs out of attackers or cards. Mega Kangaskhan ex walls against decks that don't attack with Pokemon ex.",
  goFirst: false,
  wall: {
    wall: CRUSTLE,
    tank: KANGASKHAN,
    tankAgainst: [
      'Alakazam',
      "Ethan's Typhlosion",
      'Thwackey',
      "Team Rocket's Honchkrow",
      'Mega Garchomp Z ex',
    ],
  },
  board: [{ card: CRUSTLE }, { card: KANGASKHAN }, { card: CRUSTLE, count: 2 }],
  attackers: { main: [CRUSTLE, KANGASKHAN] },
  liabilities: [],
  priorities: {
    setupActive: [
      // Ascension makes it Crustle on the first turn.
      { card: DWEBBLE, when: goingSecond },
      { card: 'Azurill', when: goingSecond },
      { card: KANGASKHAN },
      { card: DWEBBLE },
      { card: 'Azurill' },
    ],
  },
};
