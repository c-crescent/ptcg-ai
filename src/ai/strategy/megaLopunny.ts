import type { Condition, DeckStrategy, Preference } from './types';

const LOPUNNY = 'Mega Lopunny ex';
const FROSLASS = 'Mega Froslass ex';
const MEGAS = [LOPUNNY, FROSLASS];

/** The opponent has a Pokemon whose Ability Knocks Out its user (Cursed Blast, Overvolt Discharge): Damp stops it. */
const selfKnockOutAbilities: Condition = {
  count: ['Dusclops', 'Dusknoir', 'Magneton'],
  in: 'remaining',
  of: 'opponent',
};

/** A Mega and the Energy it attacks with are both in hand already, so Hilda can take the draw engine instead. */
const megaReadyInHand: Condition = {
  any: [
    {
      all: [
        { count: LOPUNNY, in: 'hand' },
        { count: 'Mist Energy', in: 'hand' },
      ],
    },
    {
      all: [
        { count: FROSLASS, in: 'hand' },
        { count: ['Bubbly Water Energy', 'Water Energy'], in: 'hand' },
      ],
    },
  ],
};

/** No Air Balloon is left to draw or play: Hero's Cape may take Lopunny's Tool slot. */
const noBalloonLeft: Condition = {
  all: [
    { count: 'Air Balloon', in: 'hand', max: 0 },
    { count: 'Air Balloon', in: 'deck', max: 0 },
  ],
};

/**
 * The user: a Dunsparce or Dudunsparce stays benched as the free pivot (Run Away Draw), searched again whenever the
 * Bench has none, and a Dudunsparce for a Dunsparce that can evolve.
 */
const PIVOT_SEARCH: Preference[] = [
  { card: 'Dunsparce', when: { count: ['Dunsparce', 'Dudunsparce'], in: 'bench', max: 0 } },
  {
    card: 'Dudunsparce',
    when: {
      all: [
        { count: 'Dunsparce', in: 'settled' },
        { count: 'Dudunsparce', in: 'bench', max: 0 },
      ],
    },
  },
];

/** The user: on turn 1 with no Fan Rotom yet, Poffin, Poké Pad or Ultra Ball takes it first, so Fan Call fetches the rest. */
const FIRST_ROTOM: Preference = {
  card: 'Fan Rotom',
  from: ['Buddy-Buddy Poffin', 'Poké Pad', 'Ultra Ball'],
  first: true,
  upTo: 1,
  when: {
    all: [
      { turn: { max: 1 } },
      { count: 'Fan Rotom', in: 'play', max: 0 },
      // Watchtower switches Fan Call off, unless Battle Cage is there to replace it.
      { any: [{ not: { stadium: "Team Rocket's Watchtower" } }, { canPlay: 'Battle Cage' }] },
    ],
  },
};

/**
 * Dudunsparce ex waits for 3 opposing ex (`holdBenchEvolution`), so a search takes it last: Hilda took it over the second
 * Mega Froslass ex, with two Snorunt in play (Mega Lucario seed 1002, turn 3).
 */
const EX_LAST: Preference = {
  card: 'Dudunsparce ex',
  from: ['Hilda', 'Ultra Ball'],
  upTo: 0,
  when: { count: { ex: true }, in: 'play', of: 'opponent', max: 2 },
};

/** No attack this turn, the turn's Energy from the hand included, or one for next to nothing (Snorunt's Chilly for 10). */
const NO_REAL_HIT: Condition = { hitsFor: { max: 30 } };

/** The draw from Run Away Draw is safe: the deck keeps more than 8 cards. */
const deckCanDraw: Condition = { count: {}, in: 'deck', min: 9 };

/**
 * Mega Lopunny, from the bootstrap Q&A (2026-12-08, see docs/ai/mega-lopunny.md for the rules the schema doesn't
 * cover yet). Not measured yet.
 */
const lopunnyMain: DeckStrategy = {
  deck: 'Mega Lopunny',
  plan:
    'Lopunny ex comes up from the Bench each turn (Run Away Draw, Teleporter or a retreat) for a 230 Gale Thrust; ' +
    "Froslass ex hits for 50 per card in the opponent's hand. Dudunsparce draws and is the pivot.",
  // The user: first, so Fan Call fetches the Basics on turn 1.
  goFirst: true,
  // The user: Pokégear 3.0 isn't played into Lillie's.
  holdSupporterFinders: true,
  // The user: 1 Buneary, 2 Dunsparce, 1 Snorunt, then the second Buneary.
  board: [
    { card: LOPUNNY },
    { card: 'Dudunsparce', count: 2 },
    { card: FROSLASS },
    // (`count` adds places: one more Lopunny, 2 in all. The 6th place stays open for Abra and other Basics.)
    { card: LOPUNNY },
  ],
  // The user: Lopunny and Froslass are co-main; whoever Knocks Out attacks, Lopunny when both do.
  attackers: { main: [LOPUNNY, FROSLASS], secondary: ['Dudunsparce ex'] },
  // (Not Fan Rotom: the user has it attack only when Battle Cage makes Assault Landing Knock Out, which the KO search finds.)
  // Gale Thrust's 230: Lopunny comes up from the Bench each turn, and a pivot goes in front of it (pivot.ts).
  movedUpAttackers: [LOPUNNY],
  // The user, 2026-12-25: Wally's Compassion below 150 damage too, when it keeps an attacker that takes the same Knock Out.
  healsToKeepAttacker: true,
  // Hilda goes for the Energy (or Mega) of a Knock Out ahead of Lillie's Determination.
  findersForKnockOut: ['Hilda'],
  benchOnly: [
    {
      card: 'Psyduck',
      when: selfKnockOutAbilities,
      note: 'The user: only against self-KO Abilities',
    },
    {
      card: 'Fan Rotom',
      when: { any: [{ turn: { max: 1 } }, { count: {}, in: 'play', max: 2 }] },
      note: 'Fan Call only works on the first turn: later it is an easy Prize',
    },
  ],
  // The user: the 2-Prize Dudunsparce ex only against 3 or more opposing ex (Tenacious Tail 180+).
  holdBenchEvolution: [
    {
      card: 'Dudunsparce ex',
      when: { count: { ex: true }, in: 'play', of: 'opponent', max: 2 },
      active: true,
      note: 'The user: Dudunsparce ex only against many opposing ex',
    },
  ],
  priorities: {
    // The user: Dunsparce first (the TEF printing retreats for 0), Buneary and Snorunt last.
    setupActive: [
      { card: 'Dunsparce' },
      { card: 'Fan Rotom' },
      { card: 'Abra' },
      { card: 'Psyduck' },
      { card: 'Snorunt' },
      { card: 'Buneary' },
    ],
    evolve: [
      { card: 'Dudunsparce ex', when: { count: { ex: true }, in: 'play', of: 'opponent', min: 3 } },
      { card: 'Dudunsparce' },
    ],
    // A fresh Lopunny promoted on our own turn (after Run Away Draw or Teleporter) gets Gale Thrust's 170.
    promote: [{ card: LOPUNNY }, { card: FROSLASS }],
    search: [
      FIRST_ROTOM,
      EX_LAST,
      // (A second Fan Rotom does nothing: a third Dunsparce or second Buneary instead.)
      { card: 'Fan Rotom', from: ['Fan Call'], upTo: 0 },
      // The user: Fan Call takes 1 Buneary and 2 Dunsparce.
      { card: 'Buneary', from: ['Fan Call'], first: true, upTo: 1 },
      { card: 'Dunsparce', from: ['Fan Call'], first: true, upTo: 2 },
      ...PIVOT_SEARCH,
      // The user: Hilda takes the missing Mega and its Energy; with those in hand, Dudunsparce for the draw.
      { card: 'Dudunsparce', from: ['Hilda'], first: true, upTo: 2, when: megaReadyInHand },
      { card: LOPUNNY, from: ['Hilda', 'Ultra Ball'], when: { count: 'Buneary', in: 'play' } },
      { card: FROSLASS, from: ['Hilda', 'Ultra Ball'], when: { count: 'Snorunt', in: 'play' } },
      {
        card: 'Bubbly Water Energy',
        from: ['Hilda'],
        when: { count: ['Snorunt', FROSLASS], in: 'play' },
      },
      { card: 'Mist Energy', from: ['Hilda'] },
      // The user: Ultra Ball takes a Mega, then Dudunsparce for continuous draw (with a Dunsparce for it).
      { card: 'Dudunsparce', from: ['Ultra Ball'], when: { count: 'Dunsparce', in: 'play' } },
    ],
    // Battle Cage blocks bench counters: not Ultra Ball fodder against a deck that places them, until it is up.
    keep: [
      {
        card: 'Battle Cage',
        when: {
          all: [
            { count: ['Dragapult ex', 'Munkidori'], in: 'remaining', of: 'opponent' },
            { not: { stadium: 'Battle Cage' } },
          ],
        },
      },
    ],
    // The user: spare Supporters (Lillie's once set up) and dead techs (Psyduck when Damp does nothing).
    discard: [
      { card: 'Psyduck', when: { not: selfKnockOutAbilities } },
      { card: "Lillie's Determination", when: { settingUp: false } },
      { card: 'Lucian', when: { settingUp: false } },
    ],
    // The user: Boss also for a 1-Prize Knock Out on a setup piece.
    target: [
      { card: { ex: true } },
      { card: ['Dreepy', 'Drakloak', 'Riolu', 'Beldum', 'Metang', 'Drilbur', 'Abra', 'Kadabra'] },
    ],
  },
  attach: [
    // The user: Air Balloon on Lopunny, for a free retreat (Balloon swap, or into Dudunsparce to come back up).
    { card: 'Air Balloon', to: LOPUNNY, upTo: 1 },
    // The user: Hero's Cape on Froslass, Active or Benched; on Lopunny only once no Air Balloon is left for it.
    { card: "Hero's Cape", to: FROSLASS, upTo: 1 },
    { card: "Hero's Cape", to: LOPUNNY, spot: 'active', upTo: 1, when: noBalloonLeft },
    // The user: Bubbly Water first on Froslass, then basic Water (Night Stretcher can bring that back).
    { card: 'Bubbly Water Energy', to: FROSLASS, upTo: 1 },
    { card: 'Water Energy', to: FROSLASS, upTo: 1 },
    { card: 'Mist Energy', to: LOPUNNY, upTo: 1 },
    // The user: with the Megas set, the Energy readies a Benched Buneary or Snorunt to evolve (not Fan Rotom).
    { card: 'Bubbly Water Energy', to: 'Snorunt', upTo: 1 },
    { card: 'Water Energy', to: 'Snorunt', upTo: 1 },
    { card: 'Mist Energy', to: 'Buneary', upTo: 1 },
    { card: 'Mist Energy', to: FROSLASS, upTo: 3, note: "Absolute Snow's [C][C]" },
  ],
  uses: [
    // The user: early, over Hilda (8 cards at 6 Prizes).
    {
      card: "Lillie's Determination",
      use: 'prefer',
      when: { all: [{ turn: { max: 2 } }, { prizesLeft: { min: 6 } }] },
    },
    {
      card: 'Lucian',
      use: 'only',
      when: {
        // Not over a Knock Out Resentful Refrain already has: Lucian changes the hand it counts.
        all: [
          { not: { all: [{ count: FROSLASS, in: 'active' }, { canKnockOut: 'any' }] } },
          {
            any: [
              { handSize: { min: 6 }, of: 'opponent' },
              // (2 cards besides Lucian itself.)
              { all: [{ settingUp: true }, { handSize: { max: 3 } }] },
              // Lucian leaves them 3 or 6 cards: Resentful Refrain does 150 or 300.
              {
                all: [
                  { count: FROSLASS, in: 'active' },
                  { energyOn: FROSLASS, type: 'Water', min: 1 },
                  { handSize: { max: 2 }, of: 'opponent' },
                ],
              },
            ],
          },
        ],
      },
      note: 'The user: break up a big hand, fix a dead hand, or let Froslass reach a Knock Out',
    },
    {
      card: "Wally's Compassion",
      use: 'only',
      when: { damageOn: MEGAS, min: 150 },
      note: 'The user: any Mega with big damage (less, see healsToKeepAttacker)',
    },
    {
      card: 'Battle Cage',
      use: 'only',
      when: {
        all: [
          { not: { stadium: 'Battle Cage' } },
          {
            any: [
              { benchCountersThreaten: true },
              { stadium: "Team Rocket's Watchtower" },
              // It switches off Hero's Cape and Air Balloon.
              { stadium: 'Jamming Tower' },
              // 2 damage counters on every Basic benched.
              { stadium: 'Risky Ruins' },
              { lineUses: 'Battle Cage' },
            ],
          },
        ],
      },
      note: "The user: against Bench counters, over Watchtower, or for Fan Rotom's Assault Landing when it Knocks Out",
    },
    // Before the turn's Basics go down.
    { card: 'Battle Cage', use: 'prefer', first: true, when: { stadium: 'Risky Ruins' } },
    {
      card: 'Dudunsparce',
      use: 'only',
      when: {
        // (As the pivot for Gale Thrust, `pivotStep` in pivot.ts uses it directly, past this rule.)
        all: [
          deckCanDraw,
          // Never down to a lone Pokemon: its Knock Out would end the game.
          { count: {}, in: 'play', min: 3 },
          {
            any: [
              // Short of cards while setting up or with no attack: keep one Dudunsparce in play as the draw engine.
              {
                all: [
                  { any: [{ settingUp: true }, NO_REAL_HIT, { handSize: { max: 3 } }] },
                  { count: 'Dudunsparce', in: 'play', min: 2 },
                ],
              },
              // The user: the last one too when nothing can attack.
              NO_REAL_HIT,
            ],
          },
        ],
      },
      note: 'The user: as the Lopunny pivot, or when the hand is short; keep one unless nothing can attack',
    },
  ],
  attacks: [
    // The user: Absolute Snow rarely, only when Resentful Refrain would do 50 or less.
    {
      pokemon: FROSLASS,
      attack: 'Absolute Snow',
      use: 'never',
      when: { handSize: { min: 2 }, of: 'opponent' },
    },
  ],
};

/** The opponent's main attackers are Fighting (Mega Lucario, Garchomp): Lopunny is weak to them, Froslass is not. */
const fightingMains: Condition = {
  count: { type: 'Fighting' },
  in: 'remaining',
  of: 'opponent',
  main: true,
};

const froslassMain: DeckStrategy = {
  ...lopunnyMain,
  plan:
    'Against Fighting, Froslass ex is the main attacker (50 per card in their hand); Lopunny, weak to Fighting, ' +
    'only fills in. Dudunsparce draws and is the pivot.',
  // The user: against Fighting main decks, switch entirely to Mega Froslass as the main attacker.
  board: [
    { card: FROSLASS },
    { card: 'Dudunsparce' },
    { card: FROSLASS },
    { card: 'Dudunsparce' },
    { card: LOPUNNY },
  ],
  attackers: { main: [FROSLASS], secondary: [LOPUNNY, 'Dudunsparce ex'] },
  // The user, 2026-12-25: up against Mega Lucario only for a Knock Out (230 damage alone cost it 3 Prizes next turn).
  movedUpForKnockOut: { count: 'Mega Lucario ex', in: 'remaining', of: 'opponent' },
  priorities: {
    ...lopunnyMain.priorities,
    setupActive: [
      { card: 'Dunsparce' },
      { card: 'Fan Rotom' },
      { card: 'Abra' },
      { card: 'Psyduck' },
      { card: 'Buneary' },
      { card: 'Snorunt' },
    ],
    promote: [{ card: FROSLASS }, { card: LOPUNNY }],
    search: [
      FIRST_ROTOM,
      EX_LAST,
      // (A second Fan Rotom does nothing: a third Dunsparce or second Buneary instead.)
      { card: 'Fan Rotom', from: ['Fan Call'], upTo: 0 },
      { card: 'Snorunt', from: ['Fan Call'], first: true, upTo: 1 },
      { card: 'Dunsparce', from: ['Fan Call'], first: true, upTo: 2 },
      ...PIVOT_SEARCH,
      { card: 'Dudunsparce', from: ['Hilda'], first: true, upTo: 2, when: megaReadyInHand },
      { card: FROSLASS, from: ['Hilda', 'Ultra Ball'], when: { count: 'Snorunt', in: 'play' } },
      { card: 'Bubbly Water Energy', from: ['Hilda'] },
      { card: LOPUNNY, from: ['Hilda', 'Ultra Ball'], when: { count: 'Buneary', in: 'play' } },
      { card: 'Mist Energy', from: ['Hilda'] },
      { card: 'Dudunsparce', from: ['Ultra Ball'], when: { count: 'Dunsparce', in: 'play' } },
    ],
  },
  attach: [
    { card: "Hero's Cape", to: FROSLASS, upTo: 1 },
    { card: 'Bubbly Water Energy', to: FROSLASS, upTo: 1 },
    { card: 'Water Energy', to: FROSLASS, upTo: 1 },
    { card: 'Bubbly Water Energy', to: 'Snorunt', upTo: 1 },
    { card: 'Water Energy', to: 'Snorunt', upTo: 1 },
    { card: 'Mist Energy', to: FROSLASS, upTo: 3, note: "Absolute Snow's [C][C]" },
    { card: 'Air Balloon', to: LOPUNNY, upTo: 1 },
    { card: 'Mist Energy', to: LOPUNNY, upTo: 1 },
    { card: 'Mist Energy', to: 'Buneary', upTo: 1 },
  ],
};

export const megaLopunny: DeckStrategy = {
  ...lopunnyMain,
  later: { when: fightingMains, plan: froslassMain },
};
