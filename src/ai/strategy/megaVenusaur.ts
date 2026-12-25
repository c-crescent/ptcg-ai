import type { Condition, DeckStrategy } from './types';

const VENUSAUR = 'Mega Venusaur ex';
const OGERPON = 'Teal Mask Ogerpon ex';
const FOREST = 'Forest of Vitality';

/** The user: Regigigas is wanted against a Tera Pokemon, or once a Drakloak shows Dragapult ex is coming. */
const regigigasWanted: Condition = {
  any: [
    { count: { tera: true }, in: 'play', of: 'opponent' },
    { count: 'Drakloak', in: 'play', of: 'opponent' },
  ],
};

/** Mega Venusaur, as the user described it (2026-12-08). Solar Transfer and Scoop Up Cyclone are played by `solar.ts`. Not measured yet. */
export const megaVenusaur: DeckStrategy = {
  deck: 'Mega Venusaur',
  plan: 'Ogerpon ex draws and charges; Mega Venusaur ex banks the Energy and moves it to whoever attacks with Solar Transfer.',
  // The user: first (the baseline won 45% going first against 27% second vs Dragapult, and better first in 8 of 9).
  goFirst: true,
  // The user: Ogerpon x2, then Venusaur, then the third Ogerpon, then Regigigas; Celebi early to search.
  board: [
    { card: OGERPON, count: 2 },
    { card: VENUSAUR },
    { card: OGERPON, count: 3 },
    // The user: after the third Ogerpon. Benched (and searched for) once it is wanted, not only allowed.
    { card: 'Regigigas', when: regigigasWanted },
    { card: 'Celebi', when: { count: VENUSAUR, in: 'play', max: 0 } },
  ],
  attackers: { main: [VENUSAUR], secondary: [OGERPON, 'Tapu Bulu', 'Regigigas'] },
  // Bulbasaur is not limited: it goes down whenever there is room (measured 2026-12-08, +4.6 overall against
  // holding the line in hand until Forest could evolve it at once).
  benchOnly: [{ card: 'Regigigas', when: regigigasWanted }],
  searcher: { card: 'Celebi', until: VENUSAUR },
  liabilities: ['Meowth ex', 'Fezandipiti ex'],
  priorities: {
    // The user: Celebi, Ogerpon, Bulbasaur, then the 2-Prize Pokemon, Meowth ex last.
    setupActive: [
      { card: 'Celebi' },
      { card: OGERPON },
      { card: 'Bulbasaur' },
      { card: 'Fezandipiti ex' },
      { card: 'Meowth ex' },
    ],
    // The user: before Mega Venusaur ex is out, Celebi goes up to Traverse Time (its Grass comes next turn), unless
    // an Ogerpon Knocks Out next turn (`ogerponPromotion` in solar.ts).
    promote: [{ card: 'Celebi', when: { count: VENUSAUR, in: 'play', max: 0 } }],
    search: [
      // Dawn's Ivysaur and Mega Venusaur ex need their Bulbasaur: it is her Basic, once an Ogerpon is there or a Tera Orb in hand
      // finds it (Mega Lucario seed 1017, turn 2: she took the Ogerpon, the Tera Orb the next one, and the line never came down).
      {
        card: 'Bulbasaur',
        from: ['Dawn'],
        first: true,
        when: {
          all: [
            { count: ['Bulbasaur', 'Ivysaur', VENUSAUR], in: 'play', max: 0 },
            {
              any: [
                { count: OGERPON, in: 'play' },
                { count: [OGERPON, 'Tera Orb'], in: 'hand' },
              ],
            },
          ],
        },
      },
      // Traverse Time takes what finishes the line: Forest, Venusaur and Ivysaur with a Bulbasaur to evolve, else
      // Bulbasaur, Venusaur and Ivysaur (no room left for Forest).
      {
        card: 'Bulbasaur',
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: {
          all: [
            { count: VENUSAUR, in: 'play', max: 0 },
            { count: 'Ivysaur', in: 'play', max: 0 },
          ],
        },
      },
      {
        card: FOREST,
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: {
          all: [
            { count: VENUSAUR, in: 'play', max: 0 },
            {
              any: [
                { count: 'Bulbasaur', in: 'play' },
                { count: 'Bulbasaur', in: 'hand' },
                { count: 'Ivysaur', in: 'play' },
              ],
            },
            { not: { stadium: FOREST } },
            { count: FOREST, in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: VENUSAUR,
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: { count: VENUSAUR, in: 'play', max: 0 },
      },
      {
        card: 'Ivysaur',
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: { count: VENUSAUR, in: 'play', max: 0 },
      },
    ],
  },
  attach: [
    // The user: Air Balloon wherever it helps a retreat (Venusaur's 4 first, Celebi early to get it up).
    { card: 'Air Balloon', to: [VENUSAUR, 'Celebi', 'Tapu Bulu', 'Regigigas'], upTo: 1 },
    // An Active Celebi gets the Grass for Traverse Time: before Venusaur's Solar Transfer, nothing else gives it one.
    {
      card: 'Grass Energy',
      to: 'Celebi',
      spot: 'active',
      upTo: 1,
      reserves: false,
      when: { count: VENUSAUR, in: 'play', max: 0 },
    },
  ],
  uses: [
    // The user: Dawn only to find the line's missing pieces (or a Celebi to search them).
    { card: 'Dawn', use: 'only', when: { count: VENUSAUR, in: 'play', max: 0 } },
    // The user: Forest only on the turn the line evolves.
    {
      card: FOREST,
      use: 'only',
      when: {
        any: [
          {
            all: [
              { count: 'Ivysaur', in: 'hand' },
              { count: 'Bulbasaur', in: 'play' },
            ],
          },
          {
            all: [
              { count: VENUSAUR, in: 'hand' },
              { count: 'Ivysaur', in: 'play' },
            ],
          },
        ],
      },
    },
  ],
  attacks: [
    // The user: Celebi is there to search (else Solar Cutter's 30 always won and Traverse Time was never used).
    {
      pokemon: 'Celebi',
      attack: 'Traverse Time',
      use: 'prefer',
      when: { count: VENUSAUR, in: 'play', max: 0 },
    },
  ],
};
