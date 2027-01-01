import type { Condition, GeneralStrategy } from './types';

/** The game counts as late once either player has this many Prize cards left, or fewer. */
export const LATE_GAME_PRIZES = 3;

/** A Pokemon in `swapWhenDamaged` counts as damaged at this share of its HP left, or less. */
export const DAMAGED_SHARE = 0.5;

/** The early game, for what is done differently then: the bot's first 3 turns. */
const early: Condition = { turn: { max: 3 } };

/** Judge as a draw: our hand is down to 5 cards and holds no Lillie's Determination. */
const judgeDraws: Condition = {
  all: [{ handSize: { max: 5 } }, { not: { count: "Lillie's Determination", in: 'hand' } }],
};

/**
 * The opponent's hand attacker (Alakazam's Powerful Hand) has a big hand to fuel it. Dragapult's rule (+1.3 ± 1.8
 * against Alakazam) and N's Zoroark's, for every deck.
 */
const handAttackerFed: Condition = { handAttackLoaded: true };

/**
 * Battle Cage before the Bench counters arrive: they have Dragapult ex, Drakloak or Munkidori in play or still to come
 * (Garchomp's rule, and Mega Lopunny's for keeping it), not only once the counters would Knock Out a Benched Pokemon.
 */
export const cageAhead: Condition = { benchCountersComing: true };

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
      // Spent once the board is set up: Meowth ex's Supporter and the Basics' searches.
      { card: 'Meowth ex', when: { not: { settingUp: true } } },
      { card: ['Buddy-Buddy Poffin', 'Poké Pad'], when: { not: { settingUp: true } } },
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
    { card: 'Judge', use: 'prefer', when: handAttackerFed },
    { card: 'Unfair Stamp', use: 'prefer', when: handAttackerFed },
    { card: 'Special Red Card', use: 'prefer', when: handAttackerFed },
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
          judgeDraws,
          { newHandBetter: true },
        ],
      },
      note: "When no better Supporter presents itself and the opponent's hand is large, or when the bot's own hand can't make an attack (no attack now, no Basic Energy in hand): a new 4 beats a dead hand. The owner: always to undead a hand, judged correctly (`newHandBetter`).",
    },
    // As a draw into a small hand of our own (Dragapult's rule, measured +1.2 there against Mega Lucario).
    { card: 'Judge', use: 'prefer', when: judgeDraws },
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
    "Larry's Skill": ['search'],
    Salvatore: ['search'],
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
    Gwynn: ['draw'],
    "Explorer's Guidance": ['draw'],
    "Ciphermaniac's Codebreaking": ['search'],
    Judge: ['shuffleDraw', 'disruption'],
    'Ultra Ball': ['search'],
    'Energy Switch': ['energy'],
    'Unfair Stamp': ['shuffleDraw', 'disruption'],
    "Lillie's Determination": ['shuffleDraw'],
    "Rosa's Encouragement": ['energy'],
    'Crushing Hammer': ['disruption'],
    // Throws cards from the deck away: the bot holds it (BOT_HOLDS), so it does none of these.
    'Brilliant Blender': [],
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
    "Gladion's Final Battle": ['boost'],
    'Pokégear 3.0': ['search'],
    'Energy Recycler': ['recovery'],
    Switch: ['switch'],
    'Precious Trolley': ['search'],
    'Jumbo Ice Cream': ['heal'],
    'Tasty Rice Ball': ['heal'],
    Eri: ['disruption'],
    "Xerosic's Machinations": ['disruption'],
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
    // Only in the ASC format's decks.
    Iono: ['shuffleDraw', 'disruption'],
    Arven: ['search'],
    "Professor Sada's Vitality": ['energy', 'draw'],
    'Nest Ball': ['search'],
    'Earthen Vessel': ['search'],
    'Superior Energy Retrieval': ['recovery'],
    'Super Rod': ['recovery'],
    'Picnic Basket': ['heal'],
    'Pal Pad': ['recovery'],
    "Colress's Tenacity": ['search'],
    // Played by their own steps (tryPlays.ts), never as a Trainer like the others.
    'Counter Catcher': [],
    'Prime Catcher': [],
    "Professor Turo's Scenario": [],
    Penny: [],
    'Tool Scrapper': [],
  },
  defaults: {
    uses: [
      {
        card: 'Special Red Card',
        use: 'only',
        when: { any: [{ handSize: { min: 6 }, of: 'opponent' }, { canKnockOut: 'any' }] },
        note: 'Into a loaded hand, or right before a Prize to stop their recovery',
      },
      {
        card: 'Night Stretcher',
        use: 'only',
        when: {
          any: [
            { recoveryBuilds: true },
            { recoveryAttacks: true },
            {
              all: [
                { energyAttached: false },
                { count: { kind: 'Energy' }, in: 'hand', max: 0 },
                { count: { kind: 'Basic Energy' }, in: 'discard' },
              ],
            },
          ],
        },
        note: "A Pokemon that fills the board now, the key attack's card, or Energy for the turn's attachment",
      },
      { card: "Lillie's Determination", use: 'prefer', when: { settingUp: true } },
      { card: 'Cyrano', use: 'prefer', when: { settingUp: true } },
      {
        card: 'Iono',
        use: 'only',
        when: {
          any: [
            {
              all: [
                { prizesLeft: { min: 4 } },
                {
                  any: [
                    { handSize: { max: 4 } },
                    { all: [{ itemsLocked: true }, { settingUp: true }] },
                    { newHandBetter: true },
                  ],
                },
              ],
            },
            {
              all: [
                { prizesLeft: { max: 3 }, of: 'opponent' },
                { handSize: { min: 4 }, of: 'opponent' },
                { any: [{ handSize: { max: 5 } }, { canKnockOut: 'any' }] },
              ],
            },
          ],
        },
        note: 'Early for a new hand, late to leave the opponent with few cards',
      },
      {
        card: 'Super Rod',
        use: 'only',
        when: {
          any: [
            { count: { kind: 'Pokemon' }, in: 'discard', min: 3 },
            { count: { kind: 'Basic Energy' }, in: 'discard', min: 3 },
            {
              all: [
                { count: { kind: 'Pokemon' }, in: 'discard' },
                { count: { kind: 'Basic Energy' }, in: 'discard', min: 2 },
              ],
            },
            {
              all: [
                { count: { kind: 'Pokemon' }, in: 'discard', min: 2 },
                { count: { kind: 'Basic Energy' }, in: 'discard' },
              ],
            },
          ],
        },
        note: 'For all three of the cards it may shuffle in',
      },
      {
        card: 'Battle Cage',
        use: 'only',
        when: {
          all: [
            { not: { stadium: 'Battle Cage' } },
            {
              any: [{ benchCountersThreaten: true }, { stadiumOwner: 'opponent' }, cageAhead],
            },
          ],
        },
        note: 'Against Bench damage counters, or to replace their Stadium',
      },
    ],
    // Left out for a deck that attacks with Fezandipiti ex (see `withDefaults`).
    benchOnly: [
      {
        card: 'Fezandipiti ex',
        needed: true,
        when: { knockedOutLastTurn: true },
        note: 'Flip the Script draws only after a Knock Out',
      },
      {
        card: 'Genesect',
        when: {
          all: [{ opponentAceSpecUsed: false }, { count: { kind: 'Tool' }, in: 'hand' }] },
        note: 'ACE Nullifier needs a Tool, and only until their ACE SPEC is used',
      },
    ],
    attacks: [{ pokemon: 'Fezandipiti ex', attack: 'Cruel Arrow', use: 'never' }],
    keep: [
      // The user: Hero's Cape is never discarded.
      { card: "Hero's Cape" },
      { card: "Lillie's Determination", when: { settingUp: true } },
      { card: 'Battle Cage', when: { all: [{ not: { stadium: 'Battle Cage' } }, cageAhead] } },
    ],
    search: [
      {
        card: 'Meowth ex',
        from: ['Ultra Ball'],
        first: true,
        when: {
          all: [
            { turn: { max: 2 } },
            { settingUp: true },
            { benchHasRoom: true },
            { not: { count: "Lillie's Determination", in: 'hand' } },
            { count: "Lillie's Determination", in: 'deck' },
            { not: { count: 'Meowth ex', in: 'play' } },
            { not: { count: 'Meowth ex', in: 'hand' } },
          ],
        },
        note: "Last-Ditch Catch finds the Lillie's Determination the hand lacks",
      },
    ],
    attach: [
      {
        card: { kind: 'Tool' },
        to: 'Genesect',
        upTo: 1,
        reserves: false,
        when: { opponentAceSpecUsed: false },
        note: 'Any Tool turns on ACE Nullifier',
      },
    ],
    // Budew's Itchy Pollen early, not for more than 1 Energy of retreat.
    earlyLead: { card: 'Budew', turns: 2, maxRetreat: 1 },
  },
};
