import type { Condition, DeckStrategy, Preference } from '../types';

/** Conditions and lists the plans of the ASC format's decks share. */

export const inPlay = (card: string | string[], min = 1): Condition => ({
  count: card,
  in: 'play',
  min,
});
export const noneInPlay = (card: string | string[]): Condition => ({
  count: card,
  in: 'play',
  max: 0,
});
/** Neither in play nor in hand. */
export const lacking = (card: string): Condition => ({
  all: [noneInPlay(card), { count: card, in: 'hand', max: 0 }],
});

/** A Technical Machine is taken by Arven only while its attack would set the board up. */
export const machineFor = (machine: string, basics: string[], evolved: string[]): Preference => ({
  card: machine,
  from: ['Arven'],
  first: true,
  when: {
    all: [
      { openingTurn: false },
      { turn: { max: 3 } },
      { count: basics, in: 'bench', min: 2 },
      { count: evolved, in: 'play', max: 0 },
    ],
  },
});

/** Basics small enough to fall to spread damage, and the start of most decks' main lines. */
export const SMALL_TARGETS: Preference[] = [
  {
    card: [
      'Dreepy',
      'Drakloak',
      'Ralts',
      'Kirlia',
      "Marnie's Impidimp",
      "N's Zorua",
      'Gimmighoul',
      'Charmander',
      'Pidgey',
      'Snorunt',
    ],
  },
  { card: { ex: true } },
];

/** Basics held back from the Bench until they have a use, but never while the Active stands alone. */
export const heldBack = (rules: NonNullable<DeckStrategy['benchOnly']>): typeof rules =>
  rules.map((rule) => ({
    ...rule,
    when: rule.when && { any: [rule.when, { count: {}, in: 'play', max: 1 }] },
  }));

/** What a search takes for a Stage 2 line: the card that evolves a Pokémon this turn before one that waits. */
export const lineSearch = (basic: string, stage1: string, stage2: string): Preference[] => [
  {
    card: stage2,
    first: true,
    when: {
      all: [
        { count: stage2, in: 'hand', max: 0 },
        {
          any: [
            { count: stage1, in: 'settled' },
            {
              all: [
                { count: basic, in: 'settled' },
                { count: 'Rare Candy', in: 'hand' },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    card: stage1,
    first: true,
    when: {
      all: [
        { count: basic, in: 'settled' },
        { count: stage1, in: 'hand', max: 0 },
        {
          not: {
            all: [
              { count: 'Rare Candy', in: 'hand' },
              { count: stage2, in: 'hand' },
            ],
          },
        },
      ],
    },
  },
  { card: stage2, when: { all: [lacking(stage2), inPlay([basic, stage1])] } },
];

/** A charged attacker waits behind an Active that can't pay its retreat, and Latias ex would free it. */
export const latiasFrees: Condition = {
  all: [
    { attackerWaiting: true },
    { benchHasRoom: true },
    lacking('Latias ex'),
    { count: 'Latias ex', in: 'deck' },
  ],
};
export const findLatias: Preference = { card: 'Latias ex', first: true, when: latiasFrees };
