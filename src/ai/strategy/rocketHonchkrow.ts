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
export const veilWanted: Condition = {
  count: ['Dreepy', 'Drakloak', 'Dragapult ex', 'Abra', 'Kadabra', 'Alakazam'],
  in: 'remaining',
  of: 'opponent',
};
const none = (card: string, where: 'hand' | 'play'): Condition => ({
  not: { count: card, in: where },
});

const murkrowLeft: Condition = { count: MURKROW, in: 'deck' };

/** Fewer than 3 Pokemon in play: any Basic is worth fetching, Murkrow or not. */
const thinBoard: Condition = { count: { kind: 'Pokemon' }, in: 'play', max: 2 };

/** Proton can be played now and still has Murkrow to find. */
const protonPending: Condition = { all: [{ canPlay: PROTON }, murkrowLeft] };

/**
 * An attacker is Active to wear a Brave Bangle.
 * shortcut: counts any Bangle already attached as the Active's; ask per Pokemon if a second Bangle is ever missed.
 */
const bangleUsable: Condition = {
  all: [{ count: [HONCHKROW, PORYGON2], in: 'active' }, none('Brave Bangle', 'play')],
};
const bangleWanted: Condition = {
  all: [bangleUsable, { count: { ex: true }, in: 'active', of: 'opponent' }],
};

/** One Pokemon in play and none in hand to join it: a single Knock Out loses the game. */
const stranded: Condition = {
  all: [
    { count: { kind: 'Pokemon' }, in: 'play', max: 1 },
    { not: { count: { kind: 'Basic Pokemon' }, in: 'hand' } },
  ],
};

/** No Supporter in hand to count on next turn (Giovanni is only for a Knock Out, so he doesn't count). */
const noNextSupporter: Condition = {
  not: {
    any: [
      { count: [ARIANA, PETREL, ARCHER], in: 'hand' },
      { all: [{ count: PROTON, in: 'hand' }, murkrowLeft] },
    ],
  },
};

/** This turn's Supporter is still to be found: none has been played, and none in hand is going to be. */
const supporterWanted: Condition = {
  all: [
    { supporterPlayed: false },
    {
      not: {
        any: [
          { canPlay: ARIANA },
          { canPlay: PETREL },
          { all: [{ canPlay: PROTON }, murkrowLeft] },
          { all: [{ canPlay: ARCHER }, { handSize: { max: 4 } }] },
        ],
      },
    },
  ],
};

const roomForTwo: Condition = { count: { kind: 'Pokemon' }, in: 'bench', max: 3 };

/** Honchkrow or Porygon2 is up, with Energy on it or in hand: this turn can attack. */
const attackerReady: Condition = {
  all: [
    { turn: { min: 2 } },
    { count: [HONCHKROW, PORYGON2], in: 'active' },
    { any: [{ canAttack: true }, { count: { kind: 'Energy' }, in: 'hand' }] },
  ],
};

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
  openingWhen: murkrowLeft,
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
  // Articuno and Porygon in every matchup: a card out of the hand is one more for Ariana to draw.
  keepBenching: [MURKROW, ARTICUNO, PORYGON],
  // For the last spaces: the first Articuno, then Porygon, then another Articuno.
  benchOnly: [
    {
      card: ARTICUNO,
      when: { any: [none(ARTICUNO, 'play'), none(PORYGON, 'hand'), roomForTwo] },
    },
    {
      card: PORYGON,
      when: {
        any: [{ count: ARTICUNO, in: 'play' }, none(ARTICUNO, 'hand'), roomForTwo],
      },
    },
  ],
  // Rocket's Energy goes on Honchkrow (or the Murkrow to be), keeping Ignition for Porygon2.
  attach: [
    // The user: Bangle is held until Ariana is about to draw (a card out of the hand is one more for her), or it
    // takes a Knock Out (koPlan.ts).
    // The Active only when it has Energy for an attack: otherwise it just falls with the Tool.
    { card: 'Brave Bangle', to: HONCHKROW, spot: 'bench', when: { canPlay: ARIANA } },
    {
      card: 'Brave Bangle',
      to: HONCHKROW,
      spot: 'active',
      when: {
        all: [
          { canPlay: ARIANA },
          { any: [{ canAttack: true }, { count: { kind: 'Energy' }, in: 'hand' }] },
        ],
      },
    },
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
    // Deceit only with no Supporter to count on next turn.
    { pokemon: MURKROW, attack: 'Deceit', use: 'only', when: noNextSupporter },
    { pokemon: MURKROW, attack: 'Deceit', use: 'prefer', when: noNextSupporter },
  ],
  uses: [
    // Proton finds the Basics for free: before Poke Pad or Night Stretcher is spent on one.
    { card: ['Poké Pad', 'Night Stretcher'], use: 'never', when: protonPending },
    { card: PROTON, use: 'prefer', when: protonFirst },
    // With no Murkrow left to find, Petrel and the others go first.
    { card: PROTON, use: 'fallback', when: { not: { any: [murkrowLeft, thinBoard] } } },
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
    // Supporters fetched on a turn with no attack are only there to be shuffled away: held, unless this turn's
    // Supporter is still to be found (or, early, Proton is). The Knock Out search plays them itself.
    {
      card: TRANSCEIVER,
      use: 'only',
      when: {
        any: [
          attackerReady,
          supporterWanted,
          { all: [{ turn: { max: 2 } }, murkrowLeft, none(PROTON, 'hand')] },
        ],
      },
    },
    { card: 'Roto-Stick', use: 'only', when: { any: [attackerReady, supporterWanted] } },
  ],
  priorities: {
    setupActive: [{ card: MURKROW }, { card: PORYGON }, { card: ARTICUNO }],
    // Never paid for an Ultra Ball: 2 Supporters back (120 damage), and the Ariana about to draw (misplay review, 2026-12-25).
    keep: [
      { card: 'Miracle Headset' },
      {
        card: ARIANA,
        when: { all: [{ supporterPlayed: false }, { count: ARIANA, in: 'hand', max: 1 }] },
      },
    ],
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
      // Transceiver: Proton to set up, Giovanni to free a stuck Porygon / Articuno, else Ariana. (A Porygon2 with the Energy
      // to attack isn't stuck: Mega Lucario seed 180006, turn 11.)
      {
        card: PROTON,
        first: true,
        from: [TRANSCEIVER],
        when: { all: [{ turn: { max: 2 } }, { any: [murkrowLeft, thinBoard] }] },
      },
      // Deceit: Proton while there are Murkrow to find, else Ariana to draw, else Archer. Never Giovanni.
      { card: PROTON, first: true, from: ['Deceit'], when: murkrowLeft },
      { card: ARIANA, first: true, from: ['Deceit'] },
      { card: ARCHER, first: true, from: ['Deceit'] },
      { card: GIOVANNI, upTo: 0, from: ['Deceit'] },
      {
        card: GIOVANNI,
        first: true,
        from: [TRANSCEIVER],
        when: {
          any: [
            { count: [PORYGON, ARTICUNO], in: 'active' },
            { all: [{ count: PORYGON2, in: 'active' }, { canAttack: false }] },
          ],
        },
      },
      { card: ARIANA, from: [TRANSCEIVER] },
      { card: GIOVANNI, from: [TRANSCEIVER] },
      // Petrel: with a lone Pokemon and no Basic to bench, Poke Pad for one comes before anything.
      {
        card: 'Poké Pad',
        first: true,
        from: [PETREL],
        when: stranded,
      },
      { card: MURKROW, first: true, from: ['Poké Pad'], when: stranded },
      { card: PORYGON, first: true, from: ['Poké Pad'], when: stranded },
      // Then Factory, Headset, Bangle, then the rest, Transceiver last.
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
      { card: 'Brave Bangle', first: true, from: [PETREL], when: bangleWanted },
      { card: 'Roto-Stick', from: [PETREL] },
      { card: 'Poké Pad', from: [PETREL] },
      { card: 'Night Stretcher', from: [PETREL] },
      { card: TRANSCEIVER, from: [PETREL] },
      { card: 'Brave Bangle', upTo: 0, from: [PETREL], when: { not: bangleUsable } },
      // Articuno is not worth a search unless its Veil is wanted or the board is thin.
      { card: ARTICUNO, upTo: 0, when: { not: { any: [veilWanted, thinBoard] } } },
    ],
  },
};
