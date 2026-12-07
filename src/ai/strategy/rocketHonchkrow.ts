import type { Condition, DeckStrategy } from './types';

const MURKROW = "Team Rocket's Murkrow";
const HONCHKROW = "Team Rocket's Honchkrow";
const PORYGON = "Team Rocket's Porygon";
const PORYGON2 = "Team Rocket's Porygon2";
const ARTICUNO = "Team Rocket's Articuno";
const PROTON = "Team Rocket's Proton";
const GIOVANNI = "Team Rocket's Giovanni";
const PETREL = "Team Rocket's Petrel";
const ARCHER = "Team Rocket's Archer";
const ARIANA = "Team Rocket's Ariana";
const TRANSCEIVER = "Team Rocket's Transceiver";
const FACTORY = "Team Rocket's Factory";
const ENERGY = "Team Rocket's Energy";

/** Dragapult or Alakazam across the table: Articuno's Repelling Veil is wanted. */
const veilWanted: Condition = {
  count: ['Dreepy', 'Drakloak', 'Dragapult ex', 'Abra', 'Kadabra', 'Alakazam'],
  in: 'remaining',
  of: 'opponent',
};
const none = (card: string, where: 'hand' | 'play'): Condition => ({
  not: { count: card, in: where },
});

const murkrowLeft: Condition = { count: MURKROW, in: 'deck' };

/** Early (the first 3 turns) with fewer than 3 Pokemon out: Proton fills the board, Ariana can wait. */
const protonFirst: Condition = {
  all: [{ turn: { max: 3 } }, { count: { kind: 'Pokemon' }, in: 'play', max: 2 }, murkrowLeft],
};

/**
 * Rocket's Honchkrow, as described by the owner (2026-12-07).
 *
 * As many Murkrow as possible, then Honchkrow, whose Rocket Feathers does 60 for each Team Rocket Supporter
 * discarded from the hand. Porygon2 comes late, for when too few Supporters are left. What Feathers discards is
 * decided in `engine/cards/handAttacks.ts`; Giovanni, Miracle Headset and held Supporters in `ai/rocket.ts`.
 */
export const rocketHonchkrow: DeckStrategy = {
  deck: "Rocket's Honchkrow",
  plan: 'Many Murkrow into Honchkrow; Supporters in hand are the damage; highest Prizes first.',
  goFirst: true,
  opening: [PROTON],
  board: [
    { card: HONCHKROW },
    { card: HONCHKROW },
    { card: ARTICUNO, when: veilWanted },
    { card: HONCHKROW },
    { card: PORYGON2, when: { late: true } },
    { card: HONCHKROW },
  ],
  attackers: { main: [HONCHKROW], secondary: [PORYGON2] },
  buildMainFirst: true,
  promoteUnreadyMain: true,
  // Articuno in every matchup: a card out of the hand is one more for Ariana to draw.
  keepBenching: [MURKROW, ARTICUNO],
  benchOnly: [{ card: PORYGON, when: { late: true } }],
  // Rocket's Energy goes on Honchkrow (or the Murkrow to be), keeping Ignition for Porygon2.
  attach: [
    { card: ENERGY, to: HONCHKROW, upTo: 1 },
    { card: ENERGY, to: MURKROW, upTo: 1 },
    {
      card: 'Ignition Energy',
      to: [HONCHKROW, PORYGON2],
      spot: 'active',
      when: { canAttack: false },
    },
  ],
  attacks: [
    { pokemon: PORYGON, attack: 'Hacking', use: 'never' },
    {
      pokemon: MURKROW,
      attack: 'Deceit',
      use: 'prefer',
      when: { all: [{ settingUp: true }, none(PROTON, 'hand')] },
    },
  ],
  uses: [
    { card: PROTON, use: 'prefer', when: protonFirst },
    // With no Murkrow left to find, Petrel and the others go first.
    { card: PROTON, use: 'fallback', when: { not: murkrowLeft } },
    // She draws to 8: already worth it with 6 cards in hand.
    {
      card: ARIANA,
      use: 'prefer',
      when: {
        all: [
          { handSize: { max: 6 } },
          { not: { all: [protonFirst, { count: PROTON, in: 'hand' }] } },
        ],
      },
    },
    // Only with a small hand and no Ariana to draw with.
    { card: ARCHER, use: 'only', when: { all: [{ handSize: { max: 4 } }, none(ARIANA, 'hand')] } },
    {
      card: 'Miracle Headset',
      use: 'only',
      when: {
        any: [
          { lineUses: 'Miracle Headset' },
          {
            all: [{ count: ARIANA, in: 'discard' }, none(ARIANA, 'hand'), { handSize: { max: 4 } }],
          },
        ],
      },
    },
    { card: 'Night Stretcher', use: 'only', when: { recoveryBuilds: true } },
  ],
  priorities: {
    setupActive: [{ card: MURKROW }, { card: PORYGON }, { card: ARTICUNO }],
    // Highest Prizes first.
    target: [{ card: { ex: true } }],
    search: [
      {
        card: ARTICUNO,
        first: true,
        from: [PROTON],
        when: { all: [veilWanted, none(ARTICUNO, 'play')] },
      },
      { card: MURKROW, first: true, from: [PROTON] },
      // Transceiver: Proton to set up, Giovanni to free a stuck Porygon / Articuno, else Ariana.
      {
        card: PROTON,
        first: true,
        from: [TRANSCEIVER],
        when: { all: [{ turn: { max: 2 } }, murkrowLeft] },
      },
      // Deceit: Proton while there are Murkrow to find, else Ariana to draw, else Giovanni.
      { card: PROTON, first: true, from: ['Deceit'], when: murkrowLeft },
      { card: ARIANA, first: true, from: ['Deceit'] },
      { card: GIOVANNI, first: true, from: ['Deceit'] },
      {
        card: GIOVANNI,
        first: true,
        from: [TRANSCEIVER],
        when: { count: [PORYGON, PORYGON2, ARTICUNO], in: 'active' },
      },
      { card: ARIANA, from: [TRANSCEIVER] },
      { card: GIOVANNI, from: [TRANSCEIVER] },
      // Petrel: Factory, Headset, Bangle, then the rest, Transceiver last.
      {
        card: FACTORY,
        first: true,
        from: [PETREL],
        when: { all: [{ not: { stadium: FACTORY } }, none(FACTORY, 'hand')] },
      },
      {
        card: 'Miracle Headset',
        first: true,
        from: [PETREL],
        when: { count: { kind: 'Supporter' }, in: 'discard', min: 2 },
      },
      {
        card: 'Brave Bangle',
        first: true,
        from: [PETREL],
        when: { count: { ex: true }, in: 'active', of: 'opponent' },
      },
      { card: 'Roto-Stick', from: [PETREL] },
      { card: 'Poké Pad', from: [PETREL] },
      { card: 'Night Stretcher', from: [PETREL] },
      { card: TRANSCEIVER, from: [PETREL] },
      // Articuno is not worth a search unless its Veil is wanted.
      { card: ARTICUNO, upTo: 0, when: { not: veilWanted } },
    ],
  },
};
