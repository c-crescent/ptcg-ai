import type { BoardPiece, Condition, DeckStrategy, Preference } from './types';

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
    {
      any: [
        { stadium: 'Gravity Mountain' },
        { stadium: 'Nighttime Mine' },
        { stadium: "N's Castle" },
      ],
    },
  ],
};
/** The user: replace an opposing Stadium only if it is harmful. First, so it overrides the rules below. */
const keepTheirs = ["Team Rocket's Watchtower", 'Gravity Mountain', "N's Castle"].map((card) => ({
  card,
  use: 'never' as const,
  when: harmlessTheirs,
  note: "the user: replace the opponent's Stadium only if it is harmful",
}));

/**
 * A Stadium in play worth more than thinning the hand: the opponent's when it does nothing to this deck, and N's Castle
 * with a Zoroark ex in play (the free retreat resets the Thunder lock).
 */
const stadiumStays: Condition = {
  any: [
    harmlessTheirs,
    { all: [{ stadium: "N's Castle" }, { count: "N's Zoroark ex", in: 'play' }] },
  ],
};
/** The user: a Stadium is played before Lillie's Determination shuffles it back into the deck. */
export const spareStadiums: DeckStrategy['burnBeforeShuffle'] = [
  // (Kept for the Knock Out on a Stage 2 that it can make: see `comboWanted`.)
  {
    card: 'Gravity Mountain',
    when: {
      all: [
        { not: stadiumStays },
        { not: { count: { kind: 'Stage 2 Pokemon' }, in: 'remaining', of: 'opponent' } },
      ],
    },
  },
  { card: "N's Castle", when: { not: stadiumStays } },
  // Last: it switches off Meowth ex too, while one can still fetch a Supporter.
  {
    card: "Team Rocket's Watchtower",
    when: {
      all: [
        { not: stadiumStays },
        { not: { count: 'Meowth ex', in: 'hand' } },
        { not: { count: 'Meowth ex', in: 'deck' } },
      ],
    },
  },
];

/** More Zorua in play than Zoroark ex in hand to evolve them: the turn-2 goal is 3 Zoroark ex. */
const zoruaWaiting: Condition = {
  any: [1, 2, 3].map((k) => ({
    all: [
      { count: "N's Zorua", in: 'play', min: k },
      { count: "N's Zoroark ex", in: 'hand', max: k - 1 },
    ],
  })),
};

/** No more than two Zoroark ex between the board and the hand, and a Zorua in hand or still to be found. */
const firstTwoZoroark: Condition = {
  all: [
    { count: "N's Zoroark ex", in: 'play', max: 1 },
    {
      any: [
        { count: "N's Zoroark ex", in: 'hand', max: 1 },
        {
          all: [
            { count: "N's Zoroark ex", in: 'play', max: 0 },
            { count: "N's Zoroark ex", in: 'hand', max: 2 },
          ],
        },
      ],
    },
    { any: [{ count: "N's Zorua", in: 'hand' }, { count: "N's Zorua", in: 'deck' }] },
  ],
};

/** Cyrano in hand during setup, with Zoroark ex still to fetch: next turn it takes one for every Zorua. */
const cyranoWaiting: Condition = {
  all: [
    { settingUp: true },
    { count: 'Cyrano', in: 'hand', min: 1 },
    { count: "N's Zoroark ex", in: 'play', max: 2 },
    { count: "N's Zoroark ex", in: 'deck', min: 1 },
  ],
};

/** Cyrano waits in hand and the board has room for one more Zorua line: a search finds the Zorua. */
const cyranoBallZorua: Condition = {
  all: [
    cyranoWaiting,
    { benchHasRoom: true },
    { count: "N's Zorua", in: 'deck' },
    { count: ["N's Zorua", "N's Zoroark ex"], in: 'play', max: 2 },
  ],
};

/**
 * A Zoroark ex is ready (or one Energy in hand short) with no N's Zekrom to copy, in play or in hand: Ultra Ball finds
 * it, paying with anything. zb-s0 game 29: two Ultra Balls were held for want of spare cards for three turns, and a
 * Zoroark ex with 2 Energy never attacked.
 */
const copierBall: Condition = {
  all: [
    zoroarkReady,
    { benchHasRoom: true },
    { count: "N's Zekrom", in: 'play', max: 0 },
    { count: "N's Zekrom", in: 'hand', max: 0 },
    { count: "N's Zekrom", in: 'deck' },
  ],
};

/**
 * Janine's Secret Art readies Night Joker this turn: a Zoroark ex has 1 Energy and the turn's attachment is made (or
 * there is no Energy for it), or has none and the attachment gives the first. It is Active, or Chains brings it in.
 */
const janineReadies: Condition = {
  all: [
    { count: "N's Zekrom", in: 'bench' },
    { count: 'Darkness Energy', in: 'deck' },
    { canAttack: false },
    {
      any: [
        {
          all: [
            { energyOn: "N's Zoroark ex", min: 1, max: 1 },
            { any: [{ energyAttached: true }, { not: { count: { kind: 'Basic Energy' }, in: 'hand' } }] },
          ],
        },
        {
          all: [
            { energyOn: "N's Zoroark ex", min: 0, max: 0 },
            { energyAttached: false },
            { count: { kind: 'Basic Energy' }, in: 'hand' },
          ],
        },
      ],
    },
    {
      any: [
        { abilityReady: 'Pecharunt ex' },
        {
          all: [
            { count: "N's Zoroark ex", in: 'active' },
            { not: { energyOn: "N's Zoroark ex", min: 2 } },
          ],
        },
      ],
    },
  ],
};

/** An opposing Alakazam (Powerful Hand: damage by the cards in their hand) and a big hand to fuel it. (7+ cards: +7.0 ± 1.9 against Alakazam;
 * 5+: +6.7, 9+: see the deck doc) */
const handAttackerLoaded: Condition = {
  all: [
    { count: 'Alakazam', in: 'play', of: 'opponent' },
    { handSize: { min: 7 }, of: 'opponent' },
  ],
};

/** The opponent's deck has Alakazam: Zekrom is wanted early (Shred Knocks Alakazam Out through its Weakness). */
const againstAlakazam: Condition = { count: 'Alakazam', in: 'remaining', of: 'opponent' };
/**
 * The user: against a big Stage 2 (Dragapult ex, 320) Night Joker builds one-hit Knock Outs: Rampaging Thunder 250,
 * +40 (Black Belt's Training, or Binding Mochi on a Poisoned Zoroark), +30 (Gravity Mountain, or Adrena-Brain). The
 * pieces are kept through discards once a Zoroark ex is (nearly) ready (searching them first measured −1.3).
 */
const comboWanted: Condition = {
  all: [
    {
      any: [{ count: { kind: 'Stage 2 Pokemon' }, in: 'remaining', of: 'opponent' }],
    },
    zoroarkReady,
  ],
};
const COMBO = ["Black Belt's Training", 'Gravity Mountain', 'Binding Mochi'];

/**
 * N's Zekrom, the copy source (Rampaging Thunder for the 250, which locks the Zoroark; Shred through effects): once a
 * Zoroark ex is in play, and from the start against Alakazam. Against Dragapult, Mega Lucario and small decks it
 * waits for a Zoroark ex too (self-play: better than benching it from the start).
 */
const zekromWanted: Condition = { any: [againstAlakazam, { count: "N's Zoroark ex", in: 'play' }] };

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

/** A Knock Out left no Zoroark ex ready: Fezandipiti ex digs (Flip the Script) before Munkidori takes its place. */
const fezDig: Condition = {
  all: [
    { knockedOutLastTurn: true },
    { not: zoroarkReady },
    { count: 'Fezandipiti ex', in: 'play', max: 0 },
    { count: 'Fezandipiti ex', in: 'discard', max: 0 },
  ],
};

/** One Bench space left, and N's Zekrom, what Night Joker copies, is still to come: the space is its. */
const lastSpaceForZekrom: Condition = {
  all: [
    { count: "N's Zekrom", in: 'play', max: 0 },
    { count: {}, in: 'bench', min: 4 },
    {
      any: [
        { count: "N's Zekrom", in: 'deck' },
        { count: "N's Zekrom", in: 'hand' },
      ],
    },
  ],
};

/** A Zorua with the Energy for Night Joker (or one short with an Energy in hand), and a Zoroark ex to evolve it into. */
const zoruaCharged: Condition = {
  all: [
    {
      any: [
        { energyOn: "N's Zorua", min: 2 },
        {
          all: [
            { energyOn: "N's Zorua", min: 1 },
            { count: { kind: 'Basic Energy' }, in: 'hand' },
          ],
        },
      ],
    },
    {
      any: [
        { count: "N's Zoroark ex", in: 'hand' },
        { count: "N's Zoroark ex", in: 'deck' },
      ],
    },
  ],
};

/**
 * The Active can't attack, a Zorua evolves this turn, and Pecharunt ex (Chains brings the Zoroark ex in) is in hand, with
 * just enough Bench spaces for it and any N's Zekrom still to come down: nothing else takes one. mr-hydrapple-meganium
 * game 0, turn 5, and mr-mega-excadrill game 0, turn 7: a third Zorua and Fezandipiti ex filled the Bench, and a 2-Prize
 * Knock Out went.
 */
const spacesForAttack: Condition = {
  all: [
    { canAttack: false },
    { count: ["N's Zorua", "N's Zoroark ex"], in: 'play' },
    {
      any: [
        { count: "N's Zoroark ex", in: 'play' },
        { count: "N's Zoroark ex", in: 'hand' },
        {
          all: [
            { count: ['Cyrano', 'Ultra Ball'], in: 'hand' },
            { count: "N's Zoroark ex", in: 'deck' },
          ],
        },
      ],
    },
    { count: 'Pecharunt ex', in: 'hand' },
    { count: 'Pecharunt ex', in: 'play', max: 0 },
    {
      any: [
        {
          all: [
            { count: "N's Zekrom", in: 'play' },
            { count: {}, in: 'bench', min: 4 },
          ],
        },
        {
          all: [
            { count: "N's Zekrom", in: 'play', max: 0 },
            { count: "N's Zekrom", in: 'hand' },
            { count: {}, in: 'bench', min: 3 },
          ],
        },
      ],
    },
  ],
};

/** The user: Budew is only benched early. Self-play: never benched at all (only a starting Active), so this never holds. */
const budewEarly: Condition = { not: { turn: { min: 0 } } };

/** Pecharunt ex (Chains, 2 Prizes on the Bench): once a Zoroark ex is in play and the Active can't attack. */
const pecharuntWanted: Condition = {
  all: [
    { count: "N's Zoroark ex", in: 'play' },
    // Only when the Active can't attack (Chains then brings a Zoroark ex in)
    { canAttack: false },
  ],
};

const zekromPiece: BoardPiece = {
  card: "N's Zekrom",
  when: zekromWanted,
  note: 'the user: as soon as a Zoroark ex is in play (measured with the switch zoroZekromEarly); against Alakazam from Poké Pad on turn 1',
};
const thirdZoroark: BoardPiece = { card: "N's Zoroark ex", note: 'the user: a flex place' };
/**
 * The user's ideal Bench: 2 Zoroark ex, 1 copier, Pecharunt ex and 2 flex places (3rd Zoroark ex, Munkidori,
 * Fezandipiti ex, 2nd copier, or Budew early). The copier is N's Zekrom.
 */
const copiersAndPecharunt: BoardPiece[] = [
  zekromPiece,
  {
    card: 'Pecharunt ex',
    when: pecharuntWanted,
    note: 'the user: Chains, part of the ideal Bench',
  },
  thirdZoroark,
];

/**
 * N's Zoroark, as described by the user (2026-12-03).
 *
 * At least 3 N's Zoroark ex as fast as possible (Trade draws, Night Joker attacks for 2 Energy), Budew in front
 * if possible. N's Zekrom is benched once a Zoroark ex is in play, as the attack Night Joker copies: Rampaging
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
  // Stepping back for a healthy copy measured -0.3 ± 0.6 (docs/ai/n-zoroark.md), and pays 2 Energy.
  swapWhenDamaged: [],
  board: [
    { card: "N's Zoroark ex", note: 'the first attacker and Trade' },
    { card: "N's Zoroark ex", note: 'the second' },
    ...copiersAndPecharunt,
    { card: 'Fezandipiti ex', when: { all: [fezDig, { not: spacesForAttack }] } },
    { card: 'Budew', when: budewEarly, note: 'the user: Budew if possible' },
    // Benched under Risky Ruins: its 20 damage moves onto their Pokemon for free.
    {
      card: 'Munkidori',
      when: { stadium: 'Risky Ruins' },
      note: 'the tester: free damage to move',
    },
    {
      card: 'Munkidori',
      when: budewDuel,
      note: 'the user: Adrena-Brain helps our Budew beat theirs and keep the Item lock',
    },
    {
      card: 'Munkidori',
      when: { count: "N's Zoroark ex", in: 'play', min: 2 },
      note: 'the user: Adrena-Brain helps finish Knock Outs',
    },
    // In ahead of the duel when their Budew shows up first (going second, our own Budew can't be searched
    // out under the Item lock): Adrena-Brain is ready when the Phantom Dive spread lands, or moves the
    // duel damage onto their Budew.
    {
      card: 'Munkidori',
      when: {
        all: [
          { count: 'Budew', in: 'play', of: 'opponent' },
          { count: 'Munkidori', in: 'play', max: 1 },
          { not: budewDuel },
          { not: { count: "N's Zoroark ex", in: 'play', min: 2 } },
        ],
      },
    },
  ],
  attackers: { main: ["N's Zoroark ex"], secondary: ['Pecharunt ex', 'Budew'] },
  buildMainFirst: true,
  promoteNearlyReady: {
    all: [
      {
        any: [
          { count: "N's Zekrom", in: 'bench' },
          { count: "N's Zekrom", in: 'hand' },
        ],
      },
      { count: 'Pecharunt ex', in: 'play', max: 0 },
    ],
  },
  // The user: Budew attacks before Zoroark is set up (Itchy Pollen).
  // Never retreat into Budew early for Itchy Pollen
  earlyLead: { card: 'Budew', turns: 2, maxRetreat: 1 },
  benchOnly: [
    { card: "N's Zekrom", when: zekromWanted },
    {
      card: 'Fezandipiti ex',
      needed: true,
      when: { all: [fezDig, { not: spacesForAttack }] },
    },
    {
      card: 'Munkidori',
      when: {
        all: [{ not: fezDig }, { not: lastSpaceForZekrom }, { not: spacesForAttack }],
      },
    },
    { card: 'Budew', when: budewEarly },
    {
      card: 'Pecharunt ex',
      when: { any: [{ late: true }, pecharuntWanted] },
    },
    {
      card: "N's Zorua",
      when: { all: [{ not: lastSpaceForZekrom }, { not: spacesForAttack }] },
    },
  ],
  shield: { guard: ["N's Zekrom", "N's Zoroark ex"], fodder: "N's Zorua" },
  // The user: two Zoroark ex are crucial in every matchup; a third Zorua may go, Meowth ex goes before the first two.
  keepsLines: 2,
  burnBeforeShuffle: spareStadiums,

  // Zekrom is the copy source on the Bench: never powered by hand. Night Joker needs 2.
  energyBenchmarks: [{ pokemon: "N's Zoroark ex", total: 2 }],
  attach: [
    // The user: Binding Mochi always goes on the attacking Zoroark ex.
    { card: 'Binding Mochi', to: "N's Zoroark ex", upTo: 1 },
    // The Active can't attack (a Zoroark ex locked by Rampaging Thunder): the next Zoroark ex is readied first, to
    // come up and attack this turn.
    { card: { kind: 'Basic Energy' }, to: "N's Zoroark ex", upTo: 2, when: { canAttack: false } },
    // The user: late game, Pecharunt ex for an alternate attacker.
    {
      card: { kind: 'Basic Energy' },
      to: 'Pecharunt ex',
      upTo: 2,
      when: {
        all: [{ late: true }, { not: { energyOn: "N's Zoroark ex", min: 0, max: 1 } }],
      },
      note: 'once every Zoroark ex has its 2: 111 went to it in 200 games, for 14 attacks',
    },
    // Its Energy ahead of the damage on the board, so Adrena-Brain is ready when the spread lands
    // (or to beat their Budew in the duel).
    {
      card: { kind: 'Basic Energy' },
      to: 'Munkidori',
      upTo: 1,
      when: { count: 'Budew', in: 'play', of: 'opponent' },
    },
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
    // Trade draws 2 a turn from every Zoroark ex: past a point it decks the bot out. A floor of 5 measured +5.0 ± 1.3
    // against Mega Excadrill (10: +3.7, 15: -1.0, 20: -5.0; 3: +3.7)
    {
      card: "N's Zoroark ex",
      use: 'only',
      when: { count: {}, in: 'deck', min: 5 },
      note: 'Trade only while the deck holds enough cards',
    },
    // Never for nothing: only while the deck still holds a Zorua (Budew is never benched: zd-s0 game 30, all three
    // Zorua prized, played two Poffins that found nothing), and only while fewer than 3 Zorua lines are out (extra
    // Zorua on the Bench are Prizes for Phantom Dive's spread; measured with the switch zoroPoffinCap).
    {
      card: 'Buddy-Buddy Poffin',
      use: 'only',
      when: {
        all: [
          { benchHasRoom: true },
          { count: "N's Zorua", in: 'deck' },
          { count: ["N's Zorua", "N's Zoroark ex"], in: 'play', max: 2 },
        ],
      },
    },
    // Cyrano waits in hand: Ultra Ball finds one more Zorua (so Cyrano takes one more Zoroark ex next turn), paying
    // with anything the plan doesn't keep (zd-s0 game 36, turn 1: held for want of spare cards, then Items locked).
    { card: 'Ultra Ball', use: 'prefer', when: cyranoBallZorua },
    { card: 'Ultra Ball', use: 'prefer', when: copierBall },
    // The user: Watchtower early against Colorless Ability decks, but not while Meowth ex still has a Supporter
    // to fetch this turn. Against a deck that relies on them, as early as possible: first in the turn, after the
    // Red Card below when there is one, before a Judge (which shuffles it away) (their new hand can't dig with Abilities).
    {
      card: "Team Rocket's Watchtower",
      use: 'only',
      when: {
        all: [
          colorlessAbilities,
          { not: meowthWanted },
          { not: { stadium: "Team Rocket's Watchtower" } },
        ],
      },
    },
    // The user: N's Castle for the Thunder reset (the retreat is free).
    {
      card: "N's Castle",
      use: 'only',
      when: {
        all: [
          { not: { stadium: "N's Castle" } },
          // As soon as a Zoroark ex is in play, not only when the Active can't attack (self-play)
          { count: "N's Zoroark ex", in: 'play' },
        ],
      },
    },
    // The user: Gravity Mountain only when it makes a Knock Out on a Stage 2 (the Knock Out search tries it).
    { card: 'Gravity Mountain', use: 'forKnockOut' },
    // The user: Janine's Secret Art when it enables a Knock Out (the Knock Out search plays it: Energy onto the
    // Zoroark ex for Night Joker, or the Poison that turns Binding Mochi's +40 on), or an attack for Night Joker
    // when no Energy is in hand for it.
    {
      card: "Janine's Secret Art",
      use: 'only',
      when: {
        any: [
          { lineUses: "Janine's Secret Art" },
          janineReadies,
          {
            all: [
              { count: "N's Zekrom", in: 'bench' },
              { energyOn: "N's Zoroark ex", min: 0, max: 1 },
              { not: { count: { kind: 'Basic Energy' }, in: 'hand' } },
              { canAttack: false },
            ],
          },
        ],
      },
    },
    { card: "Janine's Secret Art", use: 'prefer', when: janineReadies },
    // The user: Judge and Special Red Card right before taking a Prize, to stop the opponent's recovery.
    // The user: the one Judge as a finisher, right before a Knock Out (or against a loaded hand attacker), and always
    // to undead a hand (2026-12-22).
    {
      card: 'Judge',
      use: 'only',
      when: { any: [{ canKnockOut: 'any' }, handAttackerLoaded, { newHandBetter: true }] },
    },
    {
      card: 'Special Red Card',
      use: 'only',
      when: { any: [{ canKnockOut: 'any' }, handAttackerLoaded] },
    },
    // Against a hand attacker (Alakazam's Powerful Hand) with a big hand, shrinking it comes first.
    { card: 'Judge', use: 'prefer', when: handAttackerLoaded },
    { card: 'Special Red Card', use: 'prefer', when: handAttackerLoaded },

    // The user: Black Belt's Training when it turns an attack into a Knock Out.
    { card: "Black Belt's Training", use: 'forKnockOut' },
    // The user: Cyrano for the ex early.
    { card: 'Cyrano', use: 'prefer', when: { settingUp: true } },
    // The user: Cyrano takes as many Zoroark ex as there are Zorua, so it waits for Poffin and Poké Pad (which bring
    // the Zorua) to be played first, unless they can't be.
    {
      card: 'Cyrano',
      use: 'only' as const,
      when: {
        not: {
          all: [
            { count: ['Buddy-Buddy Poffin', 'Poké Pad'], in: 'hand' },
            { count: "N's Zorua", in: 'deck' },
            // (Not with 3 out: the bot doesn't play Poffin for a fourth, and Cyrano waited for it on turns 3, 5 and 7;
            // zv-ray-new game 182.)
            { count: "N's Zorua", in: 'play', max: 2 },
            { benchHasRoom: true },
            { itemsLocked: false },
          ],
        },
      },
    },
    // The user: Night Stretcher is not spent too early (it took back a Pecharunt ex Trade had just discarded, with
    // one already benched). Only to fill a place on the board this turn (a Zorua, a Zoroark ex to evolve into, the
    // Zekrom once wanted), or for a Darkness Energy when no Zoroark ex is ready and none is in hand.
    {
      card: 'Night Stretcher',
      use: 'only' as const,
      when: {
        any: [
          { recoveryBuilds: true },
          {
            all: [
              { not: { energyOn: "N's Zoroark ex", min: 2 } },
              { energyOn: "N's Zoroark ex", min: 0, max: 1 },
              { not: { count: { kind: 'Basic Energy' }, in: 'hand' } },
              { count: 'Darkness Energy', in: 'discard' },
            ],
          },
        ],
      },
    },

    // The user: Secret Box is the key setup card: played first while setting up, discarding anything the plan
    // doesn't keep (see `canSpare`).
    { card: 'Secret Box', use: 'prefer' as const, when: { settingUp: true as const } },
  ],
  // The user: Zoroark should basically never copy Scratch, or nothing. Night Joker only with a Zekrom on the Bench
  // (benched first when it is in hand: see `benchOnly`).
  attacks: [
    {
      pokemon: "N's Zoroark ex",
      attack: 'Night Joker',
      use: 'only',
      when: { count: "N's Zekrom", in: 'bench' },
    },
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
      // (Not with a Zorua that has its Energy: its Zoroark ex attacks this turn, mr-mega-lucario game 3, turn 10.)
      {
        card: 'Fezandipiti ex',
        first: true,
        when: { all: [fezDig, { not: zoruaCharged }] },
      },
      // N's Zekrom stuck Active with a Zoroark ex ready: Pecharunt ex is searched first (Chains brings it in)
      {
        card: 'Pecharunt ex',
        first: true,
        when: {
          all: [
            { count: "N's Zekrom", in: 'active' },
            zoroarkReady,
            { not: { count: 'Pecharunt ex', in: 'play' } },
          ],
        },
      },
      // Cyrano's three: with a Zorua that has its Energy, one is the Pecharunt ex that brings its Zoroark ex in this turn.
      {
        card: 'Pecharunt ex',
        first: true,
        from: ['Cyrano'],
        upTo: 1,
        when: {
          all: [
            zoruaCharged,
            { canAttack: false },
            { benchHasRoom: true },
            { count: 'Pecharunt ex', in: 'play', max: 0 },
            { count: 'Pecharunt ex', in: 'hand', max: 0 },
            {
              any: [
                { count: "N's Zekrom", in: 'play' },
                { count: "N's Zekrom", in: 'hand' },
              ],
            },
          ],
        },
      },
      // The early goal: 3 Zoroark ex on turn 2. With a Zorua waiting, Ultra Ball takes its Zoroark ex, and a search
      // for Items (Secret Box) takes the Ultra Ball that finds it.
      {
        card: "N's Zekrom",
        first: true,
        from: ['Poké Pad'],
        when: {
          all: [
            againstAlakazam,
            { turn: { max: 1 } },
            { not: { count: "N's Zekrom", in: 'play' } },
          ],
        },
      },
      // A Zoroark ex ready to attack and no Zekrom to copy: Night Joker does nothing (or Scratch's 20) without it.
      {
        card: "N's Zekrom",
        first: true,
        when: {
          all: [
            zoroarkReady,
            { not: { count: "N's Zekrom", in: 'play' } },
            { not: { count: "N's Zekrom", in: 'hand' } },
          ],
        },
      },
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
      // Cyrano waits in hand: it takes a Zoroark ex for every Zorua, so a search finds one more Zorua.
      { card: "N's Zorua", first: true, when: cyranoBallZorua },
      {
        card: "N's Zoroark ex",
        first: true,
        when: { all: [zoruaWaiting, { not: cyranoWaiting }] },
      },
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
      // The user: Cyrano takes N's Zoroark ex (up to 3) while fewer than 3 are out: the Zoruas evolve next turn,
      // while Pecharunt ex does nothing yet.
      {
        card: "N's Zoroark ex",
        first: true,
        from: ['Cyrano'],
        when: { count: "N's Zoroark ex", in: 'play', max: 2 },
      },
      // The user: in the mid game, Secret Box sets up the one-hit Knock Outs: once a Zoroark ex is
      // (nearly) ready against a Stage 2 deck (see `comboWanted`), ahead of the setup picks below: Binding Mochi,
      // Black Belt's Training and Gravity Mountain.
      ...(COMBO.map((card) => ({
        card,
        first: true,
        from: ['Secret Box'],
        when: { all: [comboWanted, { not: { count: card, in: 'hand' as const } }] },
      })) as Preference[]),
      // The user's Secret Box targets in the early game:
      // - Item: Buddy-Buddy Poffin while fewer than 3 Zorua lines are out (it finds the Zoruas), else Poké Pad.
      // - Supporter: Cyrano going first (Zoroark ex for next turn), Lillie's Determination going second (a fresh hand).
      // - Stadium: N's Castle, for the early retreat.
      ...((
        [
          {
            card: 'Buddy-Buddy Poffin',
            when: {
              all: [
                { benchHasRoom: true },
                { count: "N's Zorua", in: 'deck' },
                { count: ["N's Zorua", "N's Zoroark ex"], in: 'play', max: 2 },
              ],
            },
          },
          { card: 'Poké Pad' },
          { card: 'Cyrano', when: { goingFirst: true } },
          { card: "Lillie's Determination", when: { goingFirst: false } },
          { card: "N's Castle" },
        ] as { card: string; when?: Condition }[]
      ).map(({ card, when }) => ({
        card,
        first: true,
        from: ['Secret Box'],
        when: { all: [{ settingUp: true as const }, ...(when ? [when] : [])] },
      })) as Preference[]),
      // The user: Meowth ex finds Boss's Orders for the game, or Lillie's Determination for early setup.
      // The user: with 2-3 Zorua on the Bench, Meowth ex fetches Cyrano for their Zoroark ex during setup, falling
      // back on Lillie's Determination.
      {
        card: 'Cyrano',
        from: ['Meowth ex'],
        when: {
          all: [
            { settingUp: true },
            { count: "N's Zorua", in: 'bench', min: 2 },
            { count: "N's Zoroark ex", in: 'deck' },
          ],
        },
      },
      { card: "Lillie's Determination", from: ['Meowth ex'], when: { settingUp: true } },
      { card: "Boss's Orders", from: ['Meowth ex'] },
      // Budew is never benched (only a starting Active): a search never takes it (zd-s0 game 23: Poké Pad took it over
      // N's Zekrom, and Secret Box discarded it).
      { card: 'Budew', upTo: 0 },
    ],
    // Kept through discards while setting up: the Zoroark ex a Zorua waits for, and one Lillie's Determination.
    keep: [
      // Pecharunt ex is kept through discards while N's Zekrom is stuck Active (Chains is its way out)
      {
        card: 'Pecharunt ex',
        when: {
          all: [
            { count: "N's Zekrom", in: 'active' },
            { not: { count: 'Pecharunt ex', in: 'play' } },
          ],
        },
      },
      ...COMBO.map((card) => ({ card, when: comboWanted })),
      // The only Zekrom: Night Joker's copy source (Trade threw it away).
      {
        card: "N's Zekrom",
        when: {
          all: [
            { not: { count: "N's Zekrom", in: 'play' } },
            { count: "N's Zekrom", in: 'hand', max: 1 },
          ],
        },
      },
      // The user: Trade must not throw away the Ultra Ball that finds the copy attacker (Zekrom).
      // (Kept while no copy attacker is on the board or in hand and one is in the deck.)
      {
        card: 'Ultra Ball',
        when: {
          all: [
            zekromWanted,
            { count: "N's Zekrom", in: 'play', max: 0 },
            { count: "N's Zekrom", in: 'hand', max: 0 },
            { count: "N's Zekrom", in: 'deck', min: 1 },
          ],
        },
      },
      // The same for the Poké Pad that finds it, and the Night Stretcher that takes it back (mr-mega-lucario game 0, turns
      // 7 and 9: both thrown away, and a ready Zoroark ex had nothing to copy).
      ...(['Poké Pad', 'Night Stretcher'] as const).map((card) => ({
        card,
        when: {
          all: [
            zekromWanted,
            { count: "N's Zekrom", in: 'play' as const, max: 0 },
            { count: "N's Zekrom", in: 'hand' as const, max: 0 },
            { count: "N's Zekrom", in: card === 'Poké Pad' ? 'deck' : 'discard', min: 1 },
          ],
        } as Condition,
      })),
      // No Zoroark ex has its 2 Energy: Janine's Secret Art gives one, or two of them one each (zb-s0 game 37, turn 6;
      // zry-s0 game 15, turn 4: Trade threw it away).
      {
        card: "Janine's Secret Art",
        when: {
          all: [
            { count: "N's Zoroark ex", in: 'play' },
            { not: { energyOn: "N's Zoroark ex", min: 2 } },
            { count: 'Darkness Energy', in: 'deck' },
          ],
        },
      },
      // The only Pecharunt ex: the pivot (Chains), kept through discards
      { card: 'Pecharunt ex', when: { not: { count: 'Pecharunt ex', in: 'play' } } },
      { card: "N's Zoroark ex", when: { count: "N's Zorua", in: 'play' } },
      // The first two, with the Zorua still to come (Secret Box threw one away, then found two Zorua).
      { card: "N's Zoroark ex", when: firstTwoZoroark },
      {
        card: "Lillie's Determination",
        when: {
          all: [{ settingUp: true }, { count: "Lillie's Determination", in: 'hand', max: 1 }],
        },
      },
      // The user's setup Supporter: Cyrano takes a Zoroark ex for every Zorua (zd-s0 game 36, turn 1: Ultra Ball
      // discarded it for one Zoroark ex).
      { card: 'Cyrano', when: cyranoWaiting },
      // Playable for free before the Knock Out, into a hand it shrinks (mr-hydrapple-meganium game 0, turn 7).
      {
        card: 'Special Red Card',
        when: {
          all: [
            { prizesLeft: { max: 3 }, of: 'opponent' },
            { handSize: { min: 4 }, of: 'opponent' },
            { canKnockOut: 'any' },
          ],
        },
      },
      // An Energy for a Benched Zoroark ex that lacks one (mr-hydrapple-meganium game 4, turn 7).
      {
        card: "N's PP Up",
        when: {
          all: [
            { count: 'Darkness Energy', in: 'discard' },
            { count: "N's Zoroark ex", in: 'bench' },
            { energyOn: "N's Zoroark ex", min: 0, max: 1 },
          ],
        },
      },
    ],
    // The user's Trade order: Darkness Energy (mind the N's PP Ups left), extra Stadiums, spent Poffins and Balls.
    discard: [
      {
        card: 'Darkness Energy',
        when: { count: "N's PP Up", in: 'deck', min: 1 },
        note: "only while N's PP Up can bring it back",
      },
      { card: "Team Rocket's Watchtower", when: { not: colorlessAbilities } },
      {
        card: 'Gravity Mountain',
        when: { not: { count: { kind: 'Stage 2 Pokemon' }, in: 'remaining', of: 'opponent' } },
      },
      { card: "N's Castle", when: { stadium: "N's Castle" } },
      { card: 'Ultra Ball', when: { not: { settingUp: true } } },
    ],
  },
};
