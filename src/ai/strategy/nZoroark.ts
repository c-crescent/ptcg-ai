import type { Condition, DeckStrategy } from './types';

/** A Zoroark ex with the 2 Energy for Night Joker, or one short with an Energy in hand. */
const zoroarkReady: Condition = {
  any: [
    { energyOn: "N's Zoroark ex", min: 2 },
    {
      all: [
        { energyOn: "N's Zoroark ex", min: 1 },
        { count: { kind: 'Basic Energy' }, in: 'hand' },
      ],
    },
  ],
};

/** The opponent relies on Colorless Pokemon with Abilities (Fan Rotom, Dudunsparce, Lopunny's deck). */
const colorlessAbilities: Condition = {
  count: { kind: 'Pokemon', type: 'Colorless', ability: true },
  in: 'play',
  of: 'opponent',
};

/** Meowth ex can still fetch a Supporter this turn: Watchtower would switch its Ability off. */
const meowthWanted: Condition = {
  all: [
    { count: 'Meowth ex', in: 'hand' },
    { benchHasRoom: true },
    { not: { count: 'Meowth ex', in: 'play' } },
  ],
};

/**
 * The opponent's Stadium is in play and does nothing to this deck: no Stage 2 here for Gravity Mountain, no Tera for
 * Nighttime Mine, and N's Castle only helps. Every other one hurts it (Legendary Pyroduct turns off Trade, Watchtower
 * Meowth ex, Battle Cage Adrena-Brain on the Bench, Risky Ruins damages Budew, Zekrom and Meowth) or helps them.
 */
const harmlessTheirs: Condition = {
  all: [
    { stadiumOwner: 'opponent' },
    { any: [{ stadium: 'Gravity Mountain' }, { stadium: 'Nighttime Mine' }, { stadium: "N's Castle" }] },
  ],
};
/** The user: replace an opposing Stadium only if it is harmful. First, so it overrides the rules below. */
const keepTheirs = ["Team Rocket's Watchtower", 'Gravity Mountain', "N's Castle"].map((card) => ({
  card,
  use: 'never' as const,
  when: harmlessTheirs,
  note: "the user: replace the opponent's Stadium only if it is harmful",
}));

/** More Zorua in play than Zoroark ex in hand to evolve them: the turn-2 goal is 3 Zoroark ex. */
const zoruaWaiting: Condition = {
  any: [1, 2, 3].map((k) => ({
    all: [
      { count: "N's Zorua", in: 'play', min: k },
      { count: "N's Zoroark ex", in: 'hand', max: k - 1 },
    ],
  })),
};

/**
 * Budew against Budew: both sides lock Items with Itchy Pollen, 10 a turn. Munkidori's Adrena-Brain moves the
 * damage from ours onto theirs (30 HP), so ours wins the race and keeps the lock.
 */
const budewDuel: Condition = {
  all: [
    { count: 'Budew', in: 'play' },
    { count: 'Budew', in: 'play', of: 'opponent' },
  ],
};

/**
 * N's Zoroark, as described by the user (2026-12-03).
 *
 * At least 3 N's Zoroark ex as fast as possible (Trade draws, Night Joker attacks for 2 Energy), Budew in front
 * if possible. N's Zekrom is benched only once a Zoroark is ready, as the attack Night Joker copies: Rampaging
 * Thunder (250) for big Knock Outs, Shred (70) through effects on the Defending Pokemon. The Thunder lock is
 * reset by retreating the Zoroark (N's Castle makes it free) and switching it straight back in with Pecharunt
 * ex's Subjugating Chains; the Poison turns on Binding Mochi (+40), and Munkidori's Adrena-Brain adds 30 (Mochi +
 * Thunder + Adrena-Brain Knocks Out a Dragapult ex). Pecharunt ex is the pivot and the late attacker.
 */
export const nZoroark: DeckStrategy = {
  deck: 'N Zoroark',
  plan: 'Three Zoroark ex drawing with Trade; Night Joker copies a Benched Zekrom; Chains resets the Thunder lock.',
  // The user: go first.
  goFirst: true,
  opening: ['Buddy-Buddy Poffin', 'Ultra Ball', 'Poké Pad'],
  board: [
    { card: "N's Zoroark ex", note: 'the first attacker and Trade' },
    { card: "N's Zoroark ex", note: 'the second' },
    { card: "N's Zoroark ex", note: 'the user: at least 3 Zoroarks' },
    { card: 'Budew', when: { turn: { max: 2 } }, note: 'the user: Budew if possible' },
    {
      card: 'Munkidori',
      when: budewDuel,
      note: "the user: Adrena-Brain helps our Budew beat theirs and keep the Item lock",
    },
    { card: "N's Zekrom", when: zoroarkReady, note: 'the user: Zekrom only when ready to attack' },
    {
      card: 'Munkidori',
      when: { count: "N's Zoroark ex", in: 'play', min: 2 },
      note: 'the user: Adrena-Brain helps finish Knock Outs',
    },
  ],
  attackers: { main: ["N's Zoroark ex"], secondary: ['Pecharunt ex', 'Budew'] },
  buildMainFirst: true,
  // The user: Budew attacks before Zoroark is set up (Itchy Pollen).
  earlyLead: { card: 'Budew', turns: 2, maxRetreat: 1 },
  benchOnly: [
    { card: "N's Zekrom", when: zoroarkReady },
    { card: 'Fezandipiti ex', needed: true },
    { card: 'Pecharunt ex', when: { any: [{ late: true }, { count: "N's Zoroark ex", in: 'play' }] } },
  ],
  guardLastPrizes: true,
  // Zekrom is the copy source on the Bench: never powered by hand. Night Joker needs 2.
  energyBenchmarks: [{ pokemon: "N's Zoroark ex", total: 2 }],
  attach: [
    // The user: Binding Mochi always goes on the attacking Zoroark ex.
    { card: 'Binding Mochi', to: "N's Zoroark ex", upTo: 1 },
    // The user: late game, Pecharunt ex for an alternate attacker.
    { card: { kind: 'Basic Energy' }, to: 'Pecharunt ex', upTo: 2, when: { late: true } },
    {
      card: { kind: 'Basic Energy' },
      to: 'Munkidori',
      upTo: 1,
      when: { damageOn: { kind: 'Pokemon' } },
      note: 'the user: Munkidori whenever there is damage on our board to move, setup or not',
    },
    { card: { kind: 'Basic Energy' }, to: "N's Zoroark ex", upTo: 2 },
  ],
  uses: [
    ...keepTheirs,
    // Never for nothing: only while the deck still holds a Basic of 70 HP or less (Zorua, Budew).
    {
      card: 'Buddy-Buddy Poffin',
      use: 'only',
      when: { all: [{ benchHasRoom: true }, { count: { kind: 'Basic Pokemon', hp: { max: 70 } }, in: 'deck' }] },
    },
    // The user: Watchtower early against Colorless Ability decks, but not while Meowth ex still has a Supporter
    // to fetch this turn.
    {
      card: "Team Rocket's Watchtower",
      use: 'only',
      when: { all: [colorlessAbilities, { not: meowthWanted }] },
    },
    // The user: N's Castle for the Thunder reset (the retreat is free).
    {
      card: "N's Castle",
      use: 'only',
      when: {
        all: [
          { not: { stadium: "N's Castle" } },
          { count: "N's Zoroark ex", in: 'play' },
          { canAttack: false },
        ],
      },
    },
    // The user: Gravity Mountain only when it makes a Knock Out on a Stage 2 (the Knock Out search tries it).
    { card: 'Gravity Mountain', use: 'forKnockOut' },
    // The user: Judge and Special Red Card right before taking a Prize, to stop the opponent's recovery.
    { card: 'Judge', use: 'only', when: { any: [{ canKnockOut: 'any' }, { settingUp: true }] } },
    { card: 'Special Red Card', use: 'only', when: { canKnockOut: 'any' } },
    // The user: Black Belt's Training when it turns an attack into a Knock Out.
    { card: "Black Belt's Training", use: 'forKnockOut' },
    // The user: Cyrano for the ex early.
    { card: 'Cyrano', use: 'prefer', when: { settingUp: true } },
  ],
  priorities: {
    setupActive: [
      { card: 'Budew', note: 'Itchy Pollen while the Zoroarks come' },
      { card: 'Pecharunt ex', note: 'the pivot: Chains brings a set-up Zoroark in' },
      { card: "N's Zorua" },
    ],
    // The user: Boss's Orders for the 2-Prize Pokemon.
    target: [{ card: { ex: true } }],
    search: [
      // The early goal: 3 Zoroark ex on turn 2. With a Zorua waiting, Ultra Ball takes its Zoroark ex, and a search
      // for Items (Secret Box) takes the Ultra Ball that finds it.
      // The user: on turn 2, an Ultra Ball that would leave 2 cards or fewer besides the Zoroark ex (the hand as
      // the search asks: the Ball and its 2 discards are gone) finds Meowth ex instead, for Lillie's Determination.
      {
        card: 'Meowth ex',
        first: true,
        from: ['Ultra Ball'],
        when: {
          all: [
            { turn: { min: 2, max: 2 } },
            { handSize: { max: 2 } },
            { benchHasRoom: true },
            { not: { count: "Lillie's Determination", in: 'hand' } },
            { count: "Lillie's Determination", in: 'deck' },
            { not: { count: 'Meowth ex', in: 'play' } },
          ],
        },
      },
      { card: "N's Zoroark ex", first: true, when: zoruaWaiting },
      // No Lillie's Determination for turn 2: Meowth ex (Last-Ditch Catch) fetches it.
      {
        card: 'Meowth ex',
        first: true,
        when: {
          all: [
            { turn: { max: 2 } },
            { not: { count: "Lillie's Determination", in: 'hand' } },
            { count: "Lillie's Determination", in: 'deck' },
            { not: { count: 'Meowth ex', in: 'play' } },
            { not: { count: 'Meowth ex', in: 'hand' } },
          ],
        },
      },
      { card: 'Ultra Ball', first: true, from: ['Secret Box'], when: zoruaWaiting },
      // The user: Meowth ex finds Boss's Orders for the game, or Lillie's Determination for early setup.
      { card: "Lillie's Determination", from: ['Meowth ex'], when: { settingUp: true } },
      { card: "Boss's Orders", from: ['Meowth ex'] },
    ],
    // Kept through discards while setting up: the Zoroark ex a Zorua waits for, and one Lillie's Determination.
    keep: [
      { card: "N's Zoroark ex", when: { count: "N's Zorua", in: 'play' } },
      { card: "Lillie's Determination", when: { all: [{ settingUp: true }, { count: "Lillie's Determination", in: 'hand', max: 1 }] } },
    ],
    // The user's Trade order: Darkness Energy (mind the N's PP Ups left), extra Stadiums, spent Poffins and Balls.
    discard: [
      {
        card: 'Darkness Energy',
        when: { count: "N's PP Up", in: 'deck', min: 1 },
        note: "only while N's PP Up can bring it back",
      },
      { card: "Team Rocket's Watchtower", when: { not: colorlessAbilities } },
      { card: 'Gravity Mountain', when: { not: { count: { kind: 'Stage 2 Pokemon' }, in: 'remaining', of: 'opponent' } } },
      { card: "N's Castle", when: { stadium: "N's Castle" } },
      { card: 'Buddy-Buddy Poffin', when: { not: { settingUp: true } } },
      { card: 'Ultra Ball', when: { not: { settingUp: true } } },
      { card: 'Poké Pad', when: { not: { settingUp: true } } },
    ],
  },
};
