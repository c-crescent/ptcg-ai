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

/** More Zorua in play than Zoroark ex in hand to evolve them: the turn-2 goal is 3 Zoroark ex. */
const zoruaWaiting: Condition = {
  any: [1, 2, 3].map((k) => ({
    all: [
      { count: "N's Zorua", in: 'play', min: k },
      { count: "N's Zoroark ex", in: 'hand', max: k - 1 },
    ],
  })),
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

/** Dragapult ex (320 HP) in the opponent's cards. */
const againstDragapult: Condition = { count: 'Dragapult ex', in: 'remaining', of: 'opponent' };
/** A piece of the 250 combo is at hand: Black Belt's Training or Binding Mochi in hand, or Gravity Mountain out. */
const comboAtHand: Condition = {
  any: [
    { count: ["Black Belt's Training", 'Binding Mochi'], in: 'hand' },
    { stadium: 'Gravity Mountain' },
    { count: 'Gravity Mountain', in: 'hand' },
  ],
};
/**
 * No big Pokemon in the opponent's cards (nothing of 250 HP or more): N's Reshiram's Virtuous Flame (170, no lock)
 * Knocks them Out. (The Alakazam and Typhlosion decks.)
 */
const smallDeck: Condition = {
  count: { kind: 'Pokemon', hp: { min: 250 } },
  in: 'remaining',
  of: 'opponent',
  max: 0,
};
/**
 * N's Zekrom, the copy for the 250 (Rampaging Thunder, which locks the Zoroark) and Shred (through effects): once a
 * Zoroark ex is in play. Against Dragapult only with a piece of the 250 combo at hand, or once the Reshiram is
 * gone for good (prized or discarded: then the Zekrom is the copy source, for Rampaging Thunder or Shred in place
 * of Reshiram's Powerful Rage).
 */
const reshiramGone: Condition = {
  all: [
    againstDragapult,
    { count: "N's Reshiram", in: 'play', max: 0 },
    { count: "N's Reshiram", in: 'hand', max: 0 },
    { count: "N's Reshiram", in: 'deck', max: 0 },
  ],
};
const zekromWanted: Condition = {
  any: [
    againstAlakazam,
    {
      all: [
        { count: "N's Zoroark ex", in: 'play' },
        {
          any: [{ not: againstDragapult }, comboAtHand, reshiramGone],
        },
      ],
    },
  ],
};
/** N's Reshiram: against Dragapult (Powerful Rage) and small decks (Virtuous Flame), from the start (measured +5.8 ± 1.2 against Dragapult at 1000 games, 2026-12-04). */
const reshiramWanted: Condition = {
  all: [
    {
      any: [
        againstDragapult,
        smallDeck,
        // Against Mega Lucario ex: a Zoroark ex survives Mega Brave (270 of 280 HP), and Powerful Rage then does 20 per counter (+6.4 ± 1.9 at 500 games, 2026-12-04)
        { count: 'Mega Lucario ex', in: 'remaining', of: 'opponent' },
      ],
    },
  ],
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

/** A Knock Out left no Zoroark ex ready: Fezandipiti ex digs (Flip the Script) before Munkidori takes its place. */
const fezDig: Condition = {
  all: [
    { knockedOutLastTurn: true },
    { not: zoroarkReady },
    { count: 'Fezandipiti ex', in: 'play', max: 0 },
    { count: 'Fezandipiti ex', in: 'discard', max: 0 },
  ],
};

/** The user: Budew is only benched early. */
const budewEarly: Condition = { turn: { max: 2 } };

const zekromPiece: BoardPiece = {
  card: "N's Zekrom",
  when: zekromWanted,
  note: 'the user: as soon as a Zoroark ex is in play (measured with the switch zoroZekromEarly); against Alakazam from Poké Pad on turn 1',
};
const reshiramPiece: BoardPiece = {
  card: "N's Reshiram",
  when: reshiramWanted,
  note: 'the user: Night Joker copies Powerful Rage against Dragapult, Virtuous Flame (170, no lock) against small decks',
};
const thirdZoroark: BoardPiece = { card: "N's Zoroark ex", note: 'the user: a flex place' };
/**
 * The user's ideal Bench: 2 Zoroark ex, 1 copier, Pecharunt ex and 2 flex places (3rd Zoroark ex, Munkidori,
 * Fezandipiti ex, 2nd copier, or Budew early). The copier is N's Reshiram where wanted (and not discarded, the
 * Zekrom then being the 2nd), else N's Zekrom.
 */
const reshiramFirst: Condition = {
  all: [reshiramWanted, { count: "N's Reshiram", in: 'discard', max: 0 }],
};
const copiersAndPecharunt: BoardPiece[] = [
  { ...reshiramPiece, when: reshiramFirst },
  { ...zekromPiece, when: { all: [zekromWanted, { not: reshiramFirst }] } },
  {
    card: 'Pecharunt ex',
    when: { count: "N's Zoroark ex", in: 'play' },
    note: 'the user: Chains, part of the ideal Bench',
  },
  { ...zekromPiece, when: { all: [zekromWanted, reshiramFirst] } },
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
  board: [
    { card: "N's Zoroark ex", note: 'the first attacker and Trade' },
    { card: "N's Zoroark ex", note: 'the second' },
    ...copiersAndPecharunt,
    { card: 'Fezandipiti ex', when: fezDig },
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
  // The user: Budew attacks before Zoroark is set up (Itchy Pollen).
  // Never retreat into Budew early for Itchy Pollen
  earlyLead: { card: 'Budew', turns: 2, maxRetreat: 1 },
  benchOnly: [
    { card: "N's Zekrom", when: zekromWanted },
    { card: "N's Reshiram", when: reshiramWanted },
    { card: 'Fezandipiti ex', needed: true, when: fezDig },
    { card: 'Munkidori', when: { not: fezDig } },
    { card: 'Budew', when: budewEarly },
    {
      card: 'Pecharunt ex',
      when: { any: [{ late: true }, { count: "N's Zoroark ex", in: 'play' }] },
    },
  ],
  guardLastPrizes: true,
  shield: { guard: ["N's Zekrom", "N's Reshiram", "N's Zoroark ex"], fodder: "N's Zorua" },

  // Zekrom is the copy source on the Bench: never powered by hand. Night Joker needs 2.
  energyBenchmarks: [{ pokemon: "N's Zoroark ex", total: 2 }],
  attach: [
    // The user: Binding Mochi always goes on the attacking Zoroark ex.
    { card: 'Binding Mochi', to: "N's Zoroark ex", upTo: 1 },
    // The Active can't attack (a Zoroark ex locked by Rampaging Thunder): the next Zoroark ex is readied first, to
    // come up and attack this turn.
    { card: { kind: 'Basic Energy' }, to: "N's Zoroark ex", upTo: 2, when: { canAttack: false } },
    // The user: late game, Pecharunt ex for an alternate attacker.
    { card: { kind: 'Basic Energy' }, to: 'Pecharunt ex', upTo: 2, when: { late: true } },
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
    // Never for nothing: only while the deck still holds a Basic of 70 HP or less (Zorua, Budew), and only while fewer
    // than 3 Zorua lines are out (extra Zorua on the Bench are Prizes for Phantom Dive's spread;
    // measured with the switch zoroPoffinCap).
    {
      card: 'Buddy-Buddy Poffin',
      use: 'only',
      when: {
        all: [
          { benchHasRoom: true },
          { count: { kind: 'Basic Pokemon', hp: { max: 70 } }, in: 'deck' },
          { count: ["N's Zorua", "N's Zoroark ex"], in: 'play', max: 2 },
        ],
      },
    },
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
          { count: "N's Zoroark ex", in: 'play' },
          { canAttack: false },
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
          {
            all: [
              { count: ["N's Zekrom", "N's Reshiram"], in: 'bench' },
              { energyOn: "N's Zoroark ex", min: 0, max: 1 },
              { not: { count: { kind: 'Basic Energy' }, in: 'hand' } },
              { canAttack: false },
            ],
          },
        ],
      },
    },
    // The user: Judge and Special Red Card right before taking a Prize, to stop the opponent's recovery.
    // The user: the one Judge only as a finisher, right before a Knock Out (or against a loaded hand attacker)
    {
      card: 'Judge',
      use: 'only',
      when: { any: [{ canKnockOut: 'any' }, handAttackerLoaded] },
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
      when: { count: ["N's Zekrom", "N's Reshiram"], in: 'bench' },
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
      { card: 'Fezandipiti ex', first: true, when: fezDig },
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
      // A Zoroark ex ready to attack and no copy source: N's Reshiram first where it is wanted (Dragapult, small decks)
      {
        card: "N's Reshiram",
        first: true,
        when: {
          all: [
            reshiramWanted,
            zoroarkReady,
            { not: { count: ["N's Zekrom", "N's Reshiram"], in: 'play' } },
            { not: { count: ["N's Zekrom", "N's Reshiram"], in: 'hand' } },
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
    ],
    // Kept through discards while setting up: the Zoroark ex a Zorua waits for, and one Lillie's Determination.
    keep: [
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
      {
        card: "N's Reshiram",
        when: {
          all: [
            reshiramWanted,
            { not: { count: "N's Reshiram", in: 'play' } },
            { count: "N's Reshiram", in: 'hand', max: 1 },
          ],
        },
      },
      // The user: Trade must not throw away the Ultra Ball that finds the copy attacker (Reshiram / Zekrom).
      // (Kept while no copy attacker is on the board or in hand and one is in the deck.)
      {
        card: 'Ultra Ball',
        when: {
          all: [
            { any: [zekromWanted, reshiramWanted] },
            { count: ["N's Zekrom", "N's Reshiram"], in: 'play', max: 0 },
            { count: ["N's Zekrom", "N's Reshiram"], in: 'hand', max: 0 },
            { count: ["N's Zekrom", "N's Reshiram"], in: 'deck', min: 1 },
          ],
        },
      },
      // The only Pecharunt ex: the pivot (Chains), kept through discards
      { card: 'Pecharunt ex', when: { not: { count: 'Pecharunt ex', in: 'play' } } },
      { card: "N's Zoroark ex", when: { count: "N's Zorua", in: 'play' } },
      {
        card: "Lillie's Determination",
        when: {
          all: [{ settingUp: true }, { count: "Lillie's Determination", in: 'hand', max: 1 }],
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
      // The user: Meowth ex in hand is dead weight once the Supporters it fetches are in hand, a better Trade discard than a Stadium.
      { card: 'Meowth ex', when: { not: { settingUp: true } } },
      { card: 'Buddy-Buddy Poffin', when: { not: { settingUp: true } } },
      { card: 'Ultra Ball', when: { not: { settingUp: true } } },
      { card: 'Poké Pad', when: { not: { settingUp: true } } },
    ],
  },
};
