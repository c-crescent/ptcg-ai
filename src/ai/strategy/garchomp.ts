import type { DeckStrategy, UseRule } from './types';

const GIBLE = "Cynthia's Gible";
const GABITE = "Cynthia's Gabite";
const GARCHOMP = "Cynthia's Garchomp ex";
const ROSERADE = "Cynthia's Roserade";
const SPIRITOMB = "Cynthia's Spiritomb";
const PETREL = "Team Rocket's Petrel";

/** Cynthia's Garchomp, as the user described it (2026-12-08). Tuning log: docs/ai/garchomp.md. */
export const garchomp: DeckStrategy = {
  deck: "Cynthia's Garchomp",
  plan: 'Three Gible lines to Garchomp ex and two Roserade for +60; Corkscrew Dive draws, Draconic Buster finishes.',
  // The user: second, for a turn-1 Supporter (Lillie's Determination).
  goFirst: false,
  // The user: 3 Garchomp lines + 2 Roserade.
  board: [
    { card: GARCHOMP, count: 3 },
    { card: ROSERADE, count: 2 },
  ],
  // The user: "3 Gabites as fast as possible. 1 Garchomp then 2 Roserades then other Garchomps" (Champion's Call).
  evolutionSearch: [GABITE, GABITE, GABITE, GARCHOMP, ROSERADE, ROSERADE, GARCHOMP, GARCHOMP],
  attackers: { main: [GARCHOMP] },
  // The user: Energy goes to the next Garchomp on the Bench ahead of time.
  buildMainFirst: true,
  // Corkscrew Dive takes one Energy: a second on a Gible or Gabite waits until every line has its first (gc-luc-0 game
  // 5, turn 4: the Active Gabite took it and fell to Mega Brave, and no Garchomp ex attacked until turn 12).
  spreadEnergy: true,
  // Nor does the turn's Energy go on an Active Garchomp ex that already attacks and falls next turn.
  spareEnergyBenched: true,
  // A Garchomp ex goes up with its Energy still in hand: a Roserade was sent up instead, which can neither attack nor
  // retreat for free (Hydrapple Meganium game 0, turn 10: at 1 Prize to 5, the turn passed and the game was lost).
  promoteUnreadyMain: true,
  // What Hilda, Petrel (Fighting Gong, Switch), Fighting Gong and Poké Pad find counts for the turn's Knock Out, and Rare
  // Candy too: Boss's Orders took 1 Prize with the Petrel in hand that made Draconic Buster 2 (Dragapult game 1 of seed
  // 11000, turn 10), and Rare Candy with Garchomp ex was shuffled away (Alakazam Dudunsparce game 2, turn 5).
  findersForKnockOut: ['Hilda', PETREL, 'Fighting Gong', 'Poké Pad'],
  candyForKnockOut: true,
  // Of equal Knock Outs, and of who goes up for one, the attacker that gives up the fewest Prizes to the reply.
  weighsReply: true,
  // The user: 0 retreat, so a damaged Garchomp steps back for a fresh one with Energy.
  swapWhenDamaged: [GARCHOMP],
  // The user: Neo Upper Energy only for a Garchomp that needs both Energy this turn; a basic Fighting when either does.
  manualAttach: { first: 'Fighting Energy', spare: [] },
  benchOnly: [
    // Raging Curse is only for late, with damage on the Bench: before that Spiritomb is a Prize for Boss's Orders (it was
    // the last one: Alakazam Dudunsparce game 6 of seed 11000, turn 9). A lone Active still gets it as a Bench.
    {
      card: SPIRITOMB,
      when: { all: [{ late: true }, { damageOn: { kind: 'Pokemon' }, min: 60 }] },
    },
    // Risky Ruins puts 2 counters on it, and Phantom Dive's spread takes the Prize (Dragapult game 1, turn 7).
    { card: 'Budew', when: { not: { stadium: 'Risky Ruins' } } },
  ],
  attach: [
    // (`upTo`: not onto one that has Energy already. A third went on top of its two, 3 times in 32 games. A Knock Out
    // line still attaches it as the second.)
    { card: 'Neo Upper Energy', to: GARCHOMP, spot: 'active', upTo: 1 },
    // The user: Power Weight on the Garchomp line only (Gible and Gabite too), never Roserade.
    { card: "Cynthia's Power Weight", to: GARCHOMP, upTo: 1 },
    // On a Benched one: a Weight on the Active Gible or Gabite was lost with it about 100 times in 300 games
    // (gc-luc-0 game 5, turn 4), and it stays on through evolution to Garchomp ex.
    { card: "Cynthia's Power Weight", to: [GABITE, GIBLE], spot: 'bench', upTo: 1 },
    // Except a lone Active one with an empty Bench: Gible's 140 HP lives through Cosmic Beam and Premium Power Pro, and
    // its Knock Out ends the game (gc-luc-3 games 82 and 90: two Weights held, lost on turn 2).
    {
      card: "Cynthia's Power Weight",
      to: [GABITE, GIBLE],
      spot: 'active',
      upTo: 1,
      when: { count: { kind: 'Pokemon' }, in: 'bench', max: 0 },
    },
    {
      card: 'Neo Upper Energy',
      to: GABITE,
      spot: 'bench',
      upTo: 1,
      reserves: false,
      note: "The user: Neo Upper on a Benched Gabite with no Energy, 2 of every type once it's Garchomp ex.",
    },
  ],
  priorities: {
    // The user: Budew starts for Itchy Pollen, else Gible.
    setupActive: [{ card: 'Budew' }, { card: GIBLE }],
    // The user: Budew goes up whenever it can (it retreats for free to a ready Garchomp ex).
    // Then Gabite ("it can always evolve"), unless a Garchomp ex is on the Bench to go up instead: a Roserade sent
    // up has nothing to attack with and no way back (game 9).
    promote: [{ card: 'Budew' }, { card: GABITE, when: { not: { count: GARCHOMP, in: 'bench' } } }],
    search: [
      // Hilda's Energy when any will do: a basic Fighting for the Garchomp ex that already has one, or for the Bench.
      // Neo Upper then had nowhere to go (Mega Lucario game 7 of seed 11000, turn 10).
      { card: 'Fighting Energy', from: ['Hilda'], when: { energyOn: GARCHOMP, min: 1 } },
      // Fighting Gong takes the turn's Energy when a Poffin in hand finds the Gible (Mega Venusaur game 3, turn 2).
      {
        card: 'Fighting Energy',
        from: ['Fighting Gong'],
        first: true,
        when: {
          all: [
            { energyAttached: false },
            { count: ['Fighting Energy', 'Rocky Fighting Energy'], in: 'hand', max: 0 },
            { canPlay: 'Buddy-Buddy Poffin' },
            { count: GIBLE, in: 'deck' },
            { count: [GIBLE, GABITE, GARCHOMP], in: 'play' },
          ],
        },
      },
      // A lone Basic with an empty Bench takes Poffin before anything (Petrel took Rare Candy, the Gible was KO'd).
      {
        card: 'Buddy-Buddy Poffin',
        from: [PETREL],
        first: true,
        when: { count: { kind: 'Pokemon' }, in: 'bench', max: 0 },
      },
      // The user's Petrel order (all `first`, so it is followed as written): Premium Power Pro for a Knock Out,
      // Power Weight and Battle Cage (below), Poffin while setting up, Rare Candy for a Garchomp ex that Knocks Out this turn, else Fighting Gong for
      // the turn's Energy. Almost never Lillie's Determination.
      {
        card: 'Premium Power Pro',
        from: [PETREL],
        first: true,
        when: { knocksOutWith: 'Premium Power Pro' },
      },
      // Then, against a one-hit Knock Out of a Garchomp ex in play (Maximum Drilling's 330, by their board's Energy): Power Weight while a Garchomp ex
      // has none (fewer Weights in play than Garchomp ex), and Battle Cage over a Jamming Tower that turns them off.
      // In 300 games against Excadrill no Garchomp ex with a Weight was Knocked Out by Drilling but under Jamming Tower.
      {
        card: "Cynthia's Power Weight",
        from: [PETREL],
        first: true,
        when: {
          all: [
            { threatened: GARCHOMP },
            {
              any: [1, 2, 3].map((n) => ({
                all: [
                  { count: GARCHOMP, in: 'play', min: n },
                  { count: "Cynthia's Power Weight", in: 'play', max: n - 1 },
                ],
              })),
            },
          ],
        },
      },
      {
        card: 'Battle Cage',
        from: [PETREL],
        first: true,
        when: {
          all: [{ stadium: 'Jamming Tower' }, { count: "Cynthia's Power Weight", in: 'play' }],
        },
      },
      // With a Garchomp ex in play and no Energy for the turn, Fighting Gong comes before Poffin: Petrel took a Poffin
      // the bot then held back (a Bench that gives up the game) and the Garchomp ex didn't attack (gc-luc-0 game 9,
      // turn 8; 42 such picks in 600 games).
      {
        card: 'Fighting Gong',
        from: [PETREL],
        first: true,
        when: {
          all: [
            { energyAttached: false },
            { count: { kind: 'Energy' }, in: 'hand', max: 0 },
            { count: GARCHOMP, in: 'play' },
          ],
        },
      },
      // Poké Pad for the first Gabite once two Gible are down: Champion's Call finds the rest.
      {
        card: 'Poké Pad',
        from: [PETREL],
        first: true,
        when: {
          all: [
            { count: GIBLE, in: 'play', min: 2 },
            { count: GABITE, in: 'play', max: 0 },
            { count: GABITE, in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: 'Buddy-Buddy Poffin',
        from: [PETREL],
        first: true,
        when: { all: [{ settingUp: true }, { benchHasRoom: true }] },
      },
      { card: 'Rare Candy', from: [PETREL], first: true, when: { knocksOutWith: 'Rare Candy' } },
      {
        card: 'Fighting Gong',
        from: [PETREL],
        first: true,
        when: {
          all: [{ energyAttached: false }, { count: { kind: 'Energy' }, in: 'hand', max: 0 }],
        },
      },
      { card: "Lillie's Determination", from: [PETREL], upTo: 0 },
      // A lone Active with an empty Bench: Poké Pad and Fighting Gong take a Gible first. Poké Pad took a Gabite, so
      // the bot held it, and the lone Gible was Knocked Out on turn 2 (gc-luc-3 games 78 and 158).
      {
        card: GIBLE,
        from: ['Poké Pad', 'Fighting Gong'],
        first: true,
        when: { count: { kind: 'Pokemon' }, in: 'bench', max: 0 },
      },
      // Poké Pad takes a Roselia for a Roserade held with none in play, once a Gabite is there: Champion's Call finds the
      // line. Both Pads stayed in hand (Mega Lucario games 5 and 18 of seed 1000).
      {
        card: "Cynthia's Roselia",
        from: ['Poké Pad'],
        first: true,
        when: {
          all: [
            { count: "Cynthia's Roserade", in: 'hand' },
            { count: "Cynthia's Roselia", in: 'play', max: 0 },
            { count: "Cynthia's Roselia", in: 'hand', max: 0 },
            { count: GABITE, in: 'play' },
            { benchHasRoom: true },
          ],
        },
      },
      // Fighting Gong takes a Gible, not the Energy, for a Gabite held with no Gible to go on (game 1015).
      {
        card: GIBLE,
        from: ['Fighting Gong'],
        first: true,
        when: {
          all: [
            { count: GIBLE, in: 'hand', max: 0 },
            // (More Gabite in hand than Gible in play.)
            {
              any: [1, 2, 3].map((n) => ({
                all: [
                  { count: GABITE, in: 'hand', min: n },
                  { count: GIBLE, in: 'play', max: n - 1 },
                ],
              })),
            },
            { benchHasRoom: true },
          ],
        },
      },
      // The user: Night Stretcher may take back Energy when there is none in hand for the turn's attachment.
      {
        card: { kind: 'Basic Energy', type: 'Fighting' },
        from: ['Night Stretcher'],
        when: {
          all: [
            { energyAttached: false },
            { count: { kind: 'Energy' }, in: 'hand', max: 0 },
            { count: GARCHOMP, in: 'play' },
          ],
        },
      },
    ],
  },
  uses: [
    // A lone Basic with an empty Bench and no Basic or Basic search in hand: the turn's Supporter digs for one, Petrel
    // (it takes Poffin) first, then Lillie's Determination, then Judge. Hilda finds no Basic: the bot played it and
    // the lone Gible fell on turn 3 (gc-luc-3 game 271; games 57 and 293 held Judge).
    ...[PETREL, "Lillie's Determination", 'Judge'].map((card, i, all): UseRule => ({
      card,
      use: 'prefer',
      when: {
        all: [
          { count: { kind: 'Pokemon' }, in: 'bench', max: 0 },
          { count: { kind: 'Basic Pokemon' }, in: 'hand', max: 0 },
          {
            count: ['Buddy-Buddy Poffin', 'Poké Pad', 'Fighting Gong', ...all.slice(0, i)],
            in: 'hand',
            max: 0,
          },
        ],
      },
    })),
    // The user: Lillie's Determination on turn 1 (going second).
    { card: "Lillie's Determination", use: 'prefer', when: { turn: { max: 1 } } },
    // The user: Judge into a big hand (the general rule) or late, with the opponent at 3 Prizes or fewer.
    { card: 'Judge', use: 'prefer', when: { prizesLeft: { max: 3 }, of: 'opponent' } },
    // The user: Battle Cage only against Bench damage counters, or to replace their Stadium.
    {
      card: 'Battle Cage',
      use: 'only',
      when: {
        any: [{ benchCountersComing: true }, { stadiumOwner: 'opponent' }],
      },
    },
  ],
  burnBeforeDraw: {
    attack: 'Corkscrew Dive',
    drawsTo: 6,
    // The user: Poké Pad, Fighting Gong and Poffin go before Corkscrew Dive, for a bigger draw.
    cards: ['Poké Pad', 'Fighting Gong', 'Buddy-Buddy Poffin'],
  },
  attacks: [
    // The user: Draconic Buster only when it Knocks Out. A Knock Out ranks first anyway, so preferring Corkscrew
    // Dive leaves Buster for the turns only it takes the Prize.
    { pokemon: GARCHOMP, attack: 'Corkscrew Dive', use: 'prefer' },
    // The user: Spiritomb attacks only late, once the Bench holds damage.
    { pokemon: SPIRITOMB, attack: 'Raging Curse', use: 'only', when: { late: true } },
  ],
};
