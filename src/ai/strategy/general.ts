import type { Condition, GeneralStrategy } from './types';

/** The game counts as late once either player has this many Prize cards left, or fewer. */
export const LATE_GAME_PRIZES = 3;

/** A Pokemon in `swapWhenDamaged` counts as damaged at this share of its HP left, or less. */
export const DAMAGED_SHARE = 0.5;

/** The early game, for what is done differently then: the bot's first 3 turns. */
const early: Condition = { turn: { max: 3 } };

/** The order of play and the preferences every deck follows. Filled in as the instructions are given. */
export const GENERAL_STRATEGY: GeneralStrategy = {
  sequence: [],
  priorities: {
    // "...what doesn't apply (Gravity Mountain against an enemy whose main attacker isn't a Stage 2)." Dead is dead
    // for good: a Stage 2 that isn't out yet can still come, so it is the opponent's whole list that counts, not what is
    // in play.
    discard: [
      {
        card: "Team Rocket's Watchtower",
        when: {
          all: [
            { listKnown: true },
            {
              not: {
                count: { kind: 'Pokemon', type: 'Colorless', ability: true },
                in: 'remaining',
                of: 'opponent',
              },
            },
          ],
        },
      },
      {
        card: 'Gravity Mountain',
        when: {
          all: [
            { listKnown: true },
            {
              not: {
                count: { kind: 'Stage 2 Pokemon' },
                main: true,
                in: 'remaining',
                of: 'opponent',
              },
            },
          ],
        },
      },
    ],
  },
  attach: [],
  lines: [
    {
      name: 'Pay the retreat to bring up a set-up attacker',
      when: { attackerWaiting: true },
      steps: [
        {
          move: 'attachEnergy',
          to: 'active',
          note: "An attacker with all it needs is on the Bench behind a Pokemon that cannot pay to retreat: the Energy (the turn's attachment, an Ability's like Metal Maker) goes to the Active, so far as it completes the retreat.",
        },
        { move: 'retreat', note: 'The attacker comes up' },
        { move: 'attack' },
      ],
      note: 'Energy spent on the retreat is cheaper than a turn without the attack.',
    },
  ],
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
    {
      card: 'Lunatone',
      use: 'prefer',
      when: early,
      note: 'Setting up comes first: draw (after searching) even with the only Energy in hand. More cards, more options.',
    },
    {
      card: "Team Rocket's Watchtower",
      use: 'only',
      when: {
        count: { kind: 'Pokemon', type: 'Colorless', ability: true },
        in: 'remaining',
        of: 'opponent',
      },
      note: 'Switches off the Abilities of [C] Pokemon (Meowth ex, Dudunsparce...): played against a deck that has them, otherwise fodder.',
    },
    { card: 'Premium Power Pro', use: 'forKnockOut', note: 'Only use it for KO.' },
    {
      card: 'Gravity Mountain',
      use: 'only',
      when: { count: { kind: 'Stage 2 Pokemon' }, main: true, in: 'play', of: 'opponent' },
      note: 'Play it against a main attacker that is a Stage 2 to help KO, otherwise fodder.',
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
      when: {
        any: [
          { handSize: { min: 6 }, of: 'opponent' },
          { all: [{ canAttack: false }, { count: { kind: 'Basic Energy' }, in: 'hand', max: 0 }] },
        ],
      },
      note: "When no better Supporter presents itself and the opponent's hand is large, or when the bot's own hand can't make an attack (no attack now, no Basic Energy in hand): a new 4 beats a dead hand.",
    },
    { card: 'Judge', use: 'fallback' },
    {
      card: "Ciphermaniac's Codebreaking",
      use: 'only',
      when: { drawComing: true },
      note: 'Stacks the top of the deck for a draw: used in combo with any draw (Lunatone, a draw Ability or Item).',
    },
  ],
  // What each Trainer in the opponent decks does, from its text.
  purposes: {
    Dawn: ['search'],
    'Glass Trumpet': ['energy'],
    "Iris's Fighting Spirit": ['draw'],
    'Tera Orb': ['search'],
    Lucian: ['shuffleDraw', 'disruption'],
    Hilda: ['search', 'energy'],
    "Boss's Orders": ['gust'],
    'Buddy-Buddy Poffin': ['search'],
    'Poké Pad': ['search'],
    'Rare Candy': ['search'],
    'Wondrous Patch': ['energy'],
    'Sacred Ash': ['recovery'],
    'Night Stretcher': ['recovery'],
    'Special Red Card': ['disruption'],
    Crispin: ['energy', 'search'],
    "Janine's Secret Art": ['energy'],
    Cyrano: ['search'],
    "Ciphermaniac's Codebreaking": ['search'],
    Judge: ['shuffleDraw', 'disruption'],
    'Ultra Ball': ['search'],
    'Energy Switch': ['energy'],
    'Unfair Stamp': ['shuffleDraw', 'disruption'],
    "Lillie's Determination": ['shuffleDraw'],
    "Rosa's Encouragement": ['energy'],
    'Crushing Hammer': ['disruption'],
    "Lana's Aid": ['recovery'],
    "Team Rocket's Petrel": ['search'],
    "Team Rocket's Proton": ['search'],
    "Team Rocket's Giovanni": ['gust'],
    // Ammunition for Rocket Feathers: not 'search', which would make them dead cards once set up.
    "Team Rocket's Transceiver": [],
    'Roto-Stick': [],
    'Miracle Headset': [],
    "Team Rocket's Ariana": ['draw'],
    "Team Rocket's Archer": ['shuffleDraw', 'disruption'],
    Briar: ['boost'],
    'Bug Catching Set': ['search'],
    'Energy Retrieval': ['recovery'],
    "Brock's Scouting": ['search'],
    Kieran: ['switch', 'boost'],
    'Pokégear 3.0': ['search'],
    'Energy Recycler': ['recovery'],
    Switch: ['switch'],
    'Precious Trolley': ['search'],
    'Jumbo Ice Cream': ['heal'],
    "Wally's Compassion": ['heal'],
    // Played only by Mega Venusaur's plan, to save a Venusaur (see solar.ts).
    'Scoop Up Cyclone': ['heal'],
    "AZ's Tranquility": ['switch', 'heal'],
    'Fighting Gong': ['search'],
    'Premium Power Pro': ['boost'],
    'Secret Box': ['search'],
    'Adventure Lantern': ['search', 'energy'],
    Blowtorch: ['disruption'],
    "Black Belt's Training": ['boost'],
    "N's PP Up": ['energy'],
    Surfer: ['switch', 'draw'],
    "Ethan's Adventure": ['search', 'energy'],
    'Redeemable Ticket': ['prizes'],
  },
};
