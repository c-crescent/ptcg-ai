import type { Condition, DeckStrategy } from './types';

const HYDRAPPLE = 'Hydrapple ex';
const MEGANIUM = 'Meganium';
const OGERPON = 'Teal Mask Ogerpon ex';
const FOREST = 'Forest of Vitality';
const LILLIES = "Lillie's Determination";

const noMeganium: Condition = { count: MEGANIUM, in: 'play', max: 0 };
const noHydrapple: Condition = { count: HYDRAPPLE, in: 'play', max: 0 };
const noForest: Condition = {
  all: [{ not: { stadium: FOREST } }, { count: FOREST, in: 'hand', max: 0 }],
};
/**
 * Mega Lucario ex takes a searching Celebi on turn 2 for one Energy, and Aura Jab builds its Bench as it does. Fetching
 * Celebi early, 80 paired games each: Dragapult 14 won, 3 lost; Mega Lopunny 12, 7; Mega Excadrill 8, 7; Mega Lucario
 * 4, 12.
 */
const fastLucario: Condition = {
  count: ['Riolu', 'Mega Lucario ex'],
  in: 'remaining',
  of: 'opponent',
};

const evolvable = (from: string, to: string): Condition => ({
  all: [
    { count: to, in: 'hand' },
    { count: from, in: 'play' },
  ],
});

/** The turn's Supporter is still to play, no Lillie's Determination is in hand, and two Grass can be spared. */
const onlyDraw: Condition = {
  all: [
    { supporterPlayed: false },
    { count: LILLIES, in: 'hand', max: 0 },
    { count: 'Grass Energy', in: 'hand', min: 3 },
  ],
};

/** Their Risky Ruins puts 2 counters on each Basic about to be benched: Forest of Vitality replaces it first. */
const ruinsFirst: Condition = {
  all: [{ stadium: 'Risky Ruins' }, { benchSpace: { min: 1 } }],
};

/**
 * Hydrapple Meganium, planned by Claude at the owner's request (2026-12-23; docs/ai/hydrapple-meganium.md). Wild Growth
 * doubles every Basic Grass Energy: Syrup Storm does 30 + 60 for each one in play, 30 + 30 without Meganium.
 */
const doublesFirst: DeckStrategy = {
  deck: 'Hydrapple Meganium',
  plan: 'Meganium first (it doubles the Grass), Grass spread over the board, one-hit Knock Outs with Hydrapple ex or Ogerpon ex.',
  goFirst: true,
  board: [
    { card: OGERPON },
    { card: 'Celebi', when: { all: [noMeganium, { turn: { max: 2 } }, { not: fastLucario }] } },
    { card: OGERPON, count: 2 },
    { card: MEGANIUM },
    { card: HYDRAPPLE },
    { card: MEGANIUM, count: 2, when: noMeganium },
    { card: OGERPON, count: 3 },
    { card: 'Celebi', when: noMeganium },
  ],
  attackers: { main: [HYDRAPPLE], secondary: [OGERPON] },
  // Syrup Storm counts the Grass anywhere, so arming an Ogerpon ex costs Hydrapple ex nothing.
  buildMainFirst: false,
  liabilities: ['Meowth ex', 'Fezandipiti ex'],
  searcher: { card: 'Celebi', until: MEGANIUM, afterFreePlays: true },
  weighsReply: true,
  grassEngine: true,
  searchesWhenStranded: true,
  energyForKnockOut: true,
  hitLine: true,
  switchOnto: [HYDRAPPLE, OGERPON],
  recover: [
    { card: MEGANIUM, when: { all: [noMeganium, { count: 'Bayleef', in: 'play' }] } },
    { card: HYDRAPPLE, when: { all: [noHydrapple, { count: 'Dipplin', in: 'play' }] } },
    { card: OGERPON, when: { count: OGERPON, in: 'play', max: 1 } },
    {
      card: 'Chikorita',
      when: {
        all: [
          noMeganium,
          { count: 'Bayleef', in: 'play', max: 0 },
          {
            any: [
              { count: MEGANIUM, in: 'hand' },
              { count: MEGANIUM, in: 'deck' },
            ],
          },
        ],
      },
    },
    {
      card: 'Applin',
      when: {
        all: [
          noHydrapple,
          { count: 'Dipplin', in: 'play', max: 0 },
          {
            any: [
              { count: HYDRAPPLE, in: 'hand' },
              { count: HYDRAPPLE, in: 'deck' },
            ],
          },
        ],
      },
    },
  ],
  priorities: {
    setupActive: [
      { card: 'Celebi' },
      { card: OGERPON },
      { card: 'Chikorita' },
      { card: 'Applin' },
      { card: 'Fezandipiti ex' },
      { card: 'Meowth ex' },
    ],
    promote: [{ card: 'Celebi', when: noMeganium }],
    // Traverse Time takes what finishes Meganium next turn: Forest, Bayleef and Meganium with a Chikorita to evolve, else
    // Chikorita, Bayleef and Meganium. With Bayleef out already, the Hydrapple line fills the rest.
    search: [
      {
        card: 'Chikorita',
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: { all: [noMeganium, { count: 'Bayleef', in: 'play', max: 0 }] },
      },
      {
        card: FOREST,
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: {
          all: [noMeganium, { count: ['Chikorita', 'Applin'], in: 'play' }, noForest],
        },
      },
      { card: MEGANIUM, from: ['Traverse Time'], first: true, upTo: 1, when: noMeganium },
      {
        card: 'Bayleef',
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: { all: [noMeganium, { count: 'Bayleef', in: 'play', max: 0 }] },
      },
      // Any search finishes Meganium before the Hydrapple line (Mega Lucario game 19: Ultra Ball took Dipplin with
      // Meganium in hand and a Chikorita waiting).
      {
        card: MEGANIUM,
        first: true,
        upTo: 1,
        when: { all: [noMeganium, { count: 'Bayleef', in: 'play' }] },
      },
      {
        card: 'Bayleef',
        first: true,
        upTo: 1,
        when: {
          all: [
            noMeganium,
            { count: 'Chikorita', in: 'play' },
            { count: 'Bayleef', in: 'play', max: 0 },
          ],
        },
      },
      { card: LILLIES, from: ['Last-Ditch Catch'], when: { settingUp: true } },
    ],
    keep: [
      // The turn both Stages come down at once (Mega Excadrill game 31: Ultra Ball threw Forest away for the Bayleef it
      // would have evolved again).
      {
        card: FOREST,
        when: { all: [{ any: [noMeganium, noHydrapple] }, { not: { stadium: FOREST } }] },
      },
      { card: MEGANIUM, when: noMeganium },
      { card: HYDRAPPLE, when: noHydrapple },
    ],
    discard: [
      { card: 'Celebi', when: { not: noMeganium } },
      { card: FOREST, when: { stadium: FOREST } },
      // (Not the one the turn still has to play, with Grass to spare instead: Mega Excadrill seed 240004, turn 5.)
      { card: 'Judge', when: { not: onlyDraw } },
      { card: "Iris's Fighting Spirit", when: { not: onlyDraw } },
    ],
  },
  attach: [
    // An Active Celebi gets the Grass for Traverse Time.
    {
      card: 'Grass Energy',
      to: 'Celebi',
      spot: 'active',
      upTo: 1,
      reserves: false,
      when: noMeganium,
    },
  ],
  uses: [
    // Free cards before Ultra Ball's discards (Mega Excadrill game 8: it threw two Bug Catching Sets away).
    { card: 'Bug Catching Set', use: 'prefer' },
    // (Ultra Ball paid with a Tera Orb for the Ogerpon ex the Orb finds: Mega Lucario seed 240001, turn 2.)
    {
      card: 'Tera Orb',
      use: 'prefer',
      first: true,
      when: {
        all: [
          { benchSpace: { min: 1 } },
          { count: OGERPON, in: 'play', max: 2 },
          { count: OGERPON, in: 'hand', max: 0 },
        ],
      },
    },
    { card: FOREST, use: 'prefer', first: true, when: ruinsFirst },
    // It lets the opponent's Grass Pokemon evolve early too: only on a turn it helps this board evolve.
    {
      card: FOREST,
      use: 'only',
      when: {
        any: [
          evolvable('Chikorita', 'Bayleef'),
          evolvable('Bayleef', MEGANIUM),
          evolvable('Applin', 'Dipplin'),
          evolvable('Dipplin', HYDRAPPLE),
          // It puts 2 damage counters on each Basic benched here.
          { stadium: 'Risky Ruins' },
        ],
      },
    },
  ],
  // (A Knock Out by Solar Cutter still comes first. Mega Lopunny game 26: with Meganium out and no attacker in play, Celebi
  // hit for 30 four turns running.)
  attacks: [{ pokemon: 'Celebi', attack: 'Traverse Time', use: 'prefer' }],
};

const noDipplin: Condition = { count: 'Dipplin', in: 'play', max: 0 };

/**
 * Against Rocket's Honchkrow (the owner, 2026-12-23): its Pokemon have 130 HP or less, so nothing needs Meganium's
 * doubling to Knock Out. Hydrapple ex attacks rather than Ogerpon ex: the same 2 Prizes behind 330 HP (Rocket Feathers
 * needs 6 Supporters, 4 for Ogerpon ex). Meganium is an attacker too, not an enabler: Solar Beam's 140 Knocks Out
 * anything there and it gives up 1 Prize.
 */
const versusHonchkrow: DeckStrategy = {
  ...doublesFirst,
  board: [
    { card: OGERPON },
    { card: 'Celebi', when: { all: [noHydrapple, { turn: { max: 2 } }] } },
    { card: HYDRAPPLE },
    { card: MEGANIUM },
    { card: OGERPON, count: 2 },
    { card: HYDRAPPLE, count: 2 },
    { card: 'Celebi', when: noHydrapple },
  ],
  attackers: { main: [HYDRAPPLE], secondary: [MEGANIUM, OGERPON] },
  searcher: { card: 'Celebi', until: HYDRAPPLE, afterFreePlays: true },
  switchOnto: [HYDRAPPLE, MEGANIUM, OGERPON],
  // (The log of 2026-12-23, turn 4: Ogerpon ex hid behind the only Chikorita, its evolutions in hand.)
  keepsFirstLine: true,
  priorities: {
    ...doublesFirst.priorities,
    promote: [{ card: 'Celebi', when: noHydrapple }],
    search: [
      // (Celebi finishes whichever line it can first, see comboSearch.ts: these are for when it can't.)
      // Forest before the piece the next turns can still draw: with it the whole line comes down in one turn.
      {
        card: 'Applin',
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: { all: [noHydrapple, noDipplin] },
      },
      {
        card: 'Dipplin',
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: { all: [noHydrapple, noDipplin] },
      },
      {
        card: FOREST,
        from: ['Traverse Time'],
        first: true,
        upTo: 1,
        when: { all: [noHydrapple, noForest] },
      },
      { card: HYDRAPPLE, from: ['Traverse Time'], first: true, upTo: 1, when: noHydrapple },
      // Any search finishes the line that has started.
      {
        card: HYDRAPPLE,
        first: true,
        upTo: 1,
        when: { all: [noHydrapple, { count: 'Dipplin', in: 'play' }] },
      },
      {
        card: 'Dipplin',
        first: true,
        upTo: 1,
        when: { all: [noHydrapple, noDipplin, { count: 'Applin', in: 'play' }] },
      },
      ...doublesFirst.priorities!.search!,
    ],
  },
};

export const hydrappleMeganium: DeckStrategy = {
  ...doublesFirst,
  later: {
    when: {
      count: ["Team Rocket's Murkrow", "Team Rocket's Honchkrow"],
      in: 'remaining',
      of: 'opponent',
    },
    plan: versusHonchkrow,
  },
};
