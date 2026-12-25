import type { Condition, DeckStrategy } from './types';

const KANG = 'Mega Kangaskhan ex';
const CLEFAIRY = "Lillie's Clefairy ex";
const TEAL = 'Teal Mask Ogerpon ex';
const WELLSPRING = 'Wellspring Mask Ogerpon ex';
const BOLT = 'Raging Bolt ex';
const PASSIMIAN = 'Passimian';

const theirEx = (weakness: 'Psychic' | 'Fire'): Condition => ({
  count: { weakness, ex: true },
  in: 'remaining',
  of: 'opponent',
});
const vsPsychicWeak = theirEx('Psychic'); // Mega Lucario ex: Clefairy does the attacking
const vsFireWeak = theirEx('Fire'); // Mega Excadrill ex, Hydrapple ex: Raging Bolt ex takes the big Knock Outs
// Fairy Zone makes their Dragons (Dragapult ex) weak to Psychic, which no card prints.
const vsDragon: Condition = {
  count: { type: 'Dragon', ex: true },
  in: 'remaining',
  of: 'opponent',
};
/** Mega Rayquaza ex (Talonflame ex beside it): Raging Bolt ex's Bellowing Thunder takes their 2- and 3-Prize Pokemon. */
const vsRayquaza: Condition = { count: 'Mega Rayquaza ex', in: 'remaining', of: 'opponent' };
/** Raging Bolt ex is built on the Bench: the Fire-weak matchups and Mega Rayquaza. */
const boltMatchup: Condition = { any: [vsFireWeak, vsRayquaza] };
/** A Knock Out on a Kangaskhan wouldn't end the game: they have 4 or more Prizes left. */
const kangSafe: Condition = { prizesLeft: { min: 4 }, of: 'opponent' };
/** No Kangaskhan is benched or recovered against Mega Rayquaza once its 3 Prizes would win them the game. */
const kangOk: Condition = {
  not: { all: [vsRayquaza, { not: kangSafe }] },
};
const clefairyMatchup: Condition = { any: [vsPsychicWeak, vsDragon] };
/** The user (2026-12-25): with a Kangaskhan loaded, the next Energy is for the matchup's 2-Prize attacker, Clefairy by default. */
const clefairyNext: Condition = {
  any: [clefairyMatchup, { all: [{ energyOn: KANG, min: 3 }, { not: boltMatchup }] }],
};
const clefairyIn = (zone: 'play' | 'hand' | 'deck'): Condition => ({ count: CLEFAIRY, in: zone });
const gone = (card: string): Condition => ({ count: card, in: 'discard' });
/** The user: Clefairy's matchup with it out, where every Benched Pokemon adds damage to Full Moon Rondo. */
const wide: Condition = { all: [clefairyMatchup, { count: CLEFAIRY, in: 'play' }] };
const kangHurt: Condition = { damageOn: KANG, min: 150 };
const grassLeft: Condition = { count: 'Grass Energy', in: 'deck' };
/**
 * Prize mapping (the user): a Kangaskhan is down, and another attacker goes first. With 3 Prizes left to them, any
 * 2-Prize one makes them need 8. With 2 left, only Clefairy wearing Lillie's Pearl (1 Prize) does better than
 * Kangaskhan: anything worth 2 ends the game all the same.
 */
const pearlClefairy: Condition = {
  all: [
    {
      any: [
        { count: CLEFAIRY, in: 'play' },
        { count: CLEFAIRY, in: 'hand' },
      ],
    },
    {
      any: [
        { count: "Lillie's Pearl", in: 'play' },
        { count: "Lillie's Pearl", in: 'hand' },
      ],
    },
  ],
};
const kangDown: Condition = {
  all: [
    { count: KANG, in: 'discard' },
    {
      any: [
        { prizesLeft: { min: 3, max: 3 }, of: 'opponent' },
        { all: [{ prizesLeft: { min: 2, max: 2 }, of: 'opponent' }, pearlClefairy] },
      ],
    },
  ],
};

/** Neither in play nor in hand. */
const missing = (card: string): Condition => ({
  all: [
    { count: card, in: 'play', max: 0 },
    { count: card, in: 'hand', max: 0 },
  ],
});
/** Two of the board's Pokemon are to be found: Cyrano's job, not Ultra Ball's. */
const twoMissing: Condition = {
  any: [
    { all: [missing(KANG), missing('Latias ex')] },
    { all: [missing(KANG), missing(TEAL)] },
    { all: [missing('Latias ex'), missing(TEAL)] },
  ],
};

/** The user: Talonflame ex only if it attacks by turn 2, which takes Crispin and a Latias ex. */
const talonEarly: Condition = {
  all: [
    { turn: { max: 2 } },
    {
      any: [
        { count: 'Talonflame ex', in: 'play' },
        {
          all: [
            { count: 'Crispin', in: 'hand' },
            {
              any: [
                { count: 'Latias ex', in: 'play' },
                { count: 'Latias ex', in: 'hand' },
              ],
            },
          ],
        },
      ],
    },
  ],
};
const talonLeads: Condition = {
  all: [
    talonEarly,
    { count: 'Talonflame ex', in: 'play' },
    { not: { energyOn: 'Talonflame ex', min: 2 } },
  ],
};
const pump: Condition = { pumpDoubleKnockOut: true };
/** A Kangaskhan is in play, and none has the Energy to attack. */
const kangShort: Condition = {
  all: [{ count: KANG, in: 'play' }, { not: { energyOn: KANG, min: 3 } }],
};
const watchtower: Condition = { stadium: "Team Rocket's Watchtower" };
/** Meowth ex, benched now, would fetch the Crispin the Kangaskhan needs. */
const catchCrispin: Condition = {
  all: [
    kangShort,
    { supporterPlayed: false },
    { openingTurn: false },
    { benchHasRoom: true },
    { count: 'Crispin', in: 'hand', max: 0 },
    { count: 'Meowth ex', in: 'hand', max: 0 },
    { count: 'Crispin', in: 'deck' },
    { not: watchtower },
  ],
};

/** No attacker has its Energy, and no card in hand gets it any: Ultra Ball looks for Meowth ex, whatever it costs. */
const stuck: Condition = {
  all: [
    { supporterPlayed: false },
    { openingTurn: false },
    { benchHasRoom: true },
    { not: { energyOn: KANG, min: 3 } },
    { not: { energyOn: CLEFAIRY, min: 2 } },
    { not: { energyOn: WELLSPRING, min: 3 } },
    { not: { energyOn: TEAL, min: 3 } },
    { not: { energyOn: BOLT, min: 2 } },
    ...['Crispin', 'Cyrano', 'Meowth ex'].map((card): Condition => ({ count: card, in: 'hand', max: 0 })),
    { count: 'Meowth ex', in: 'deck' },
    { any: [{ count: 'Crispin', in: 'deck' }, { count: 'Cyrano', in: 'deck' }] },
    { not: watchtower },
  ],
};
/** The Meowth ex that fetches Crispin is in hand, or an Ultra Ball that finds it: the last place on the Bench is its. */
const meowthFirst: Condition = {
  any: [
    { all: [stuck, { canPlay: 'Ultra Ball' }] },
    {
      all: [
        { count: 'Meowth ex', in: 'hand' },
        { count: 'Crispin', in: 'hand', max: 0 },
        { count: 'Crispin', in: 'deck' },
        { not: { energyOn: KANG, min: 3 } },
        { supporterPlayed: false },
        { openingTurn: false },
        { not: watchtower },
      ],
    },
  ],
};
const danceToClefairy: Condition = {
  all: [{ count: TEAL, in: 'play' }, { count: CLEFAIRY, in: 'play' }],
};
/** Watchtower switches off Run Errand, Last-Ditch Catch and Excited Dive: Chien-Pao's Snow Sink discards it. */
const sinkTower: Condition = {
  all: [
    watchtower,
    { stadiumOwner: 'opponent' },
    { benchHasRoom: true },
    { count: KANG, in: 'play' },
  ],
};
const findChienPao: Condition = {
  all: [sinkTower, { count: 'Chien-Pao', in: 'deck' }, { count: 'Chien-Pao', in: 'hand', max: 0 }],
};

const opening: DeckStrategy = {
  deck: 'Basic Box',
  plan: 'Kangaskhan draws and attacks; Teal Mask loads Energy; the other Basics answer a Weakness or a matchup.',
  goFirst: true,
  // The user: one healthy Kangaskhan, Latias ex and a Teal Mask (while it has Grass to draw); the rest as called for.
  board: [
    {
      card: KANG,
      when: {
        all: [
          { any: [{ not: vsPsychicWeak }, { not: gone(KANG) }] },
          kangOk,
          // (A damaged one leaves its slot open for a fresh copy.)
          { not: { all: [{ count: KANG, in: 'play' }, meowthFirst] } },
        ],
      },
    },
    { card: TEAL, when: grassLeft },
    { card: 'Chien-Pao', when: sinkTower },
    { card: 'Talonflame ex', when: talonEarly },
    { card: 'Latias ex' },
    { card: KANG, when: { all: [kangHurt, { not: vsPsychicWeak }, kangOk, { not: meowthFirst }] } },
    { card: CLEFAIRY, when: clefairyNext },
    { card: WELLSPRING, when: pump },
    { card: BOLT, when: boltMatchup },
  ],
  swapWhenDamaged: [KANG],
  attackers: {
    main: [KANG, 'Talonflame ex'],
    secondary: [BOLT, CLEFAIRY, WELLSPRING, 'Passimian'],
  },
  // The user (2026-12-25): Latias ex is never the 2-Prize attacker, Clefairy is better for that. It is there for Skyliner, and
  // gets Energy only for an attack that wins the game (`chargesUnfed`).
  noEnergy: ['Latias ex'],
  buildMainFirst: true,
  // (Entries don't rank against each other, so their conditions keep them apart.)
  lead: [
    { card: 'Talonflame ex', when: talonLeads },
    // The user: against Mega Lucario Clefairy first; against Dragapult the first Kangaskhan, then the first Clefairy,
    // then whoever gets the Knock Out.
    {
      card: KANG,
      when: {
        all: [
          { not: talonLeads },
          { not: vsPsychicWeak },
          { not: { all: [vsDragon, gone(KANG)] } },
          { not: { energyOn: KANG, min: 3 } },
        ],
      },
    },
    {
      card: CLEFAIRY,
      when: {
        all: [
          { not: talonLeads },
          { any: [vsPsychicWeak, { energyOn: KANG, min: 3 }, { all: [vsDragon, gone(KANG)] }] },
          { not: { all: [vsDragon, gone(CLEFAIRY)] } },
          { not: { energyOn: CLEFAIRY, min: 2 } },
        ],
      },
    },
    { card: WELLSPRING, when: pump },
  ],
  benchOnly: [
    // The user: no more than 1 Kangaskhan all game against Mega Lucario.
    {
      card: KANG,
      when: {
        any: [
          { all: [{ count: KANG, in: 'play', max: 0 }, { not: gone(KANG) }] },
          {
            all: [
              { not: vsPsychicWeak },
              {
                any: [
                  { count: KANG, in: 'play', max: 0 },
                  // (Meowth ex for Crispin goes first: a second Kangaskhan took the last place on the Bench, and three
                  // Ultra Balls stayed in hand. vs Mega Venusaur seed 92003, turn 8.)
                  { all: [kangHurt, { not: meowthFirst }] },
                ],
              },
              kangOk,
            ],
          },
        ],
      },
    },
    {
      card: TEAL,
      when: { any: [{ all: [{ count: TEAL, in: 'play', max: 0 }, grassLeft] }, wide] },
    },
    { card: 'Latias ex', when: { any: [{ count: 'Latias ex', in: 'play', max: 0 }, wide] } },
    { card: CLEFAIRY, when: { any: [clefairyNext, kangDown] } },
    { card: WELLSPRING, when: { any: [pump, wide] } },
    { card: 'Talonflame ex', when: talonEarly },
    {
      card: 'Passimian',
      when: { count: { weakness: 'Fighting', ex: true }, in: 'play', of: 'opponent' },
    },
    { card: BOLT, when: boltMatchup },
  ],
  manualAttach: { first: 'Grass Energy', spare: [KANG, TEAL, CLEFAIRY] },
  // The user: Teal Mask (3 Grass for little) isn't built up, and isn't a liability for that.
  liabilities: ['Meowth ex', 'Fezandipiti ex'],
  // The user (2026-12-25): Meowth ex is a core engine piece here, never held back: most of the deck gives up 2 Prizes.
  neverHeldBack: ['Meowth ex'],
  // The user: Night Stretcher recovers the matchup's attacker, or key Energy.
  recover: [
    { card: BOLT, when: boltMatchup },
    { card: CLEFAIRY, when: clefairyMatchup },
    { card: KANG, when: { all: [{ not: vsPsychicWeak }, kangOk] } },
  ],
  // The user: no Energy Switch for Sob or the like.
  switchOnto: [KANG, CLEFAIRY, BOLT],
  switchForKnockOut: true,
  // Raging Bolt ex comes from the hand to the Bench and up for a Knock Out worth 2+ Prizes against Mega Rayquaza, and
  // with Clefairy in play Basics are benched for Full Moon Rondo's 20 each. (vs Mega Lucario game 28, turn 5: 3 of the
  // Basics in hand made 340 on Mega Lucario ex; the bot gusted a Riolu for 1 Prize.)
  benchForKnockOut: {
    cards: [BOLT],
    when: { any: [vsRayquaza, { count: CLEFAIRY, in: 'play' }] },
    upTo: 3,
    // (Meowth ex made the 3 Prizes on Mega Lucario ex that a gust for 1 was played over: seed 91006, turn 5.)
    fill: [TEAL, 'Latias ex', 'Passimian', WELLSPRING, 'Chien-Pao', 'Meowth ex', 'Fezandipiti ex', KANG],
  },
  // Mega Froslass ex's Resentful Refrain took Kangaskhan at full HP with 6 or more cards in hand.
  playsHandDown: true,
  drawAmongLiabilities: true,
  energySwitch: true,
  energyForKnockOut: true,
  // With no Knock Out in reach, Energy and a retreat go to a 150+ hit this turn instead of Sob or Burst Roar.
  hitLine: true,
  drawer: KANG,
  drawerPays: true,
  trimOwnStadium: true,
  vernier: true,
  attach: [{ card: "Lillie's Pearl", to: CLEFAIRY }],
  uses: [
    {
      card: 'Area Zero Underdepths',
      use: 'only',
      when: {
        any: [
          { stadiumOwner: 'opponent' },
          {
            all: [
              { count: { tera: true }, in: 'play' },
              { count: { kind: 'Pokemon' }, in: 'bench', min: 3 },
            ],
          },
        ],
      },
    },
    { card: 'Cyrano', use: 'prefer', when: { count: { kind: 'Pokemon' }, in: 'play', max: 2 } },
    { card: 'Cyrano', use: 'prefer', when: twoMissing },
    { card: 'Ultra Ball', use: 'never', when: { all: [{ canPlay: 'Cyrano' }, twoMissing] } },
    { card: 'Ultra Ball', use: 'prefer', when: stuck },
    { card: 'Ultra Ball', use: 'prefer', first: true, when: findChienPao },
    { card: 'Crispin', use: 'prefer', when: { benchNeedsEnergy: true } },
  ],
  attacks: [
    {
      pokemon: BOLT,
      attack: 'Bellowing Thunder',
      use: 'only',
      when: { attackTakes: { min: 1 } },
      note: 'Only for a Knock Out: it discards no more Basic Energy than that takes',
    },
    {
      pokemon: BOLT,
      attack: 'Burst Roar',
      use: 'prefer',
      when: { all: [{ turn: { max: 3 } }, { handSize: { max: 2 } }] },
      note: 'Early, with a bad hand',
    },
  ],
  priorities: {
    setupActive: [
      { card: KANG },
      { card: TEAL },
      { card: 'Latias ex' },
      { card: 'Chien-Pao' },
      { card: 'Passimian' },
      { card: CLEFAIRY },
    ],
    search: [
      // Last-Ditch Catch: Cyrano with 2 or fewer Pokemon besides Meowth ex, else Crispin.
      {
        card: 'Cyrano',
        from: ['Last-Ditch Catch'],
        first: true,
        when: { count: { kind: 'Pokemon' }, in: 'play', max: 3 },
      },
      { card: 'Crispin', from: ['Last-Ditch Catch'], first: true },
      // Ultra Ball takes Meowth ex (for Crispin) while a Kangaskhan in play lacks Energy and no Crispin is held
      { card: 'Meowth ex', from: ['Ultra Ball'], first: true, when: { any: [catchCrispin, stuck] } },
      { card: 'Chien-Pao', from: ['Ultra Ball'], first: true, when: findChienPao },
      // Talon Hunt takes what the next attack needs, not a Wellspring Mask and Unfair Stamp (seed 92000, turn 3), and
      // Boss's Orders for the last Prizes (vs Mega Venusaur seed 92007, turns 8 and 10).
      {
        card: "Boss's Orders",
        from: ['Talon Hunt'],
        upTo: 1,
        first: true,
        when: { all: [{ prizesLeft: { max: 2 }, of: 'me' }, { count: "Boss's Orders", in: 'hand', max: 0 }] },
      },
      {
        card: 'Crispin',
        from: ['Talon Hunt'],
        upTo: 1,
        first: true,
        when: { any: [kangShort, { energySetsUpKnockOut: 'Crispin' }] },
      },
      { card: 'Energy Switch', from: ['Talon Hunt'], upTo: 1, first: true, when: { energySetsUpKnockOut: 'Energy Switch' } },
      // The user: Cyrano takes the board's Pokemon, not Meowth ex.
      { card: 'Meowth ex', from: ['Cyrano'], upTo: 0 },
      { card: WELLSPRING, upTo: 1, when: pump },
    ],
    keep: [
      { card: 'Night Stretcher' },
      // (On turn 1 too, for turn 2's Supporter: Ultra Ball gave it up for Latias ex with a Raging Bolt ex in hand. vs Mega
      // Lopunny seed 92002.)
      { card: 'Cyrano', when: { any: [twoMissing, { openingTurn: true }] } },
      {
        card: "Lillie's Pearl",
        when: { any: (['play', 'hand', 'deck'] as const).map((zone) => clefairyIn(zone)) },
      },
      { card: 'Area Zero Underdepths', when: { not: stuck } },
      // Ultra Ball gives up other cards before Crispin and Energy Switch (self-play vs N Zoroark: +1.0 +-1.7).
      { card: 'Crispin' },
      // (Teal Dance's Grass goes on to Clefairy with it: vs Mega Lucario game 6 of the checks on every deck, turn 3.)
      { card: 'Energy Switch', when: { any: [{ not: stuck }, danceToClefairy] } },
      // Teal Dance's Grass: Ultra Ball gave it up over Judge, with Cyrano about to find the Teal Mask (vs Mega Sharpedo
      // seed 92007, turn 2).
      {
        card: 'Grass Energy',
        when: {
          any: [
            { count: TEAL, in: 'play' },
            { count: TEAL, in: 'hand' },
            { all: [{ canPlay: 'Cyrano' }, { count: TEAL, in: 'deck' }] },
          ],
        },
      },
    ],
    discard: [
      { card: 'Talonflame ex', when: { turn: { min: 3 } } },
    ],
  },
};

/** The same deck while a second Kangaskhan must be kept back (see `kangDown`). */
const prizeMapped: DeckStrategy = {
  ...opening,
  attackers: {
    main: [CLEFAIRY],
    secondary: [BOLT, WELLSPRING, 'Passimian'],
  },
  liabilities: [KANG, 'Meowth ex', 'Fezandipiti ex'],
  board: [{ card: CLEFAIRY }, ...opening.board!],
  lead: [{ card: CLEFAIRY, when: { not: { energyOn: CLEFAIRY, min: 2 } } }],
  manualAttach: { first: 'Grass Energy', spare: [TEAL, CLEFAIRY] },
  drawer: undefined,
  // (No Kangaskhan comes back while its 3 Prizes would win them the game: vs Mega Venusaur seeds 92001 and 92005.)
  recover: opening.recover!.filter((rule) => rule.card !== KANG),
};

/** Against Mega Rayquaza. */
function ray(base: DeckStrategy): DeckStrategy {
  const plan: DeckStrategy = {
    ...base,
    // A damaged Kangaskhan keeps attacking: a fresh one would only split the Energy, and Storm Emerald takes either.
    swapWhenDamaged: [],
    priorities: {
      ...base.priorities,
      // Ultra Ball gives up what does nothing here before the Energy, Crispin and Unfair Stamp.
      discard: [
        { card: 'Iron Leaves ex' },
        { card: CLEFAIRY },
        { card: "Lillie's Pearl" },
        { card: WELLSPRING },
        { card: 'Chien-Pao' },
        ...(base.priorities?.discard ?? []),
      ],
      keep: [
        ...(base.priorities?.keep ?? []),
        { card: 'Unfair Stamp' },
        { card: 'Crispin' },
        {
          card: 'Grass Energy',
          when: {
            any: [
              { count: TEAL, in: 'play' },
              { count: TEAL, in: 'hand' },
            ],
          },
        },
      ],
    },
  };
  // Clefairy (1 Prize with Lillie's Pearl) attacks too: Full Moon Rondo counts their full Bench and ours.
  // Kangaskhan comes up to draw even under threat: Boss's Orders reaches it on the Bench anyway.
  return {
    ...plan,
    drawerDespiteThreat: true,
    board: [...plan.board!.slice(0, 2), { card: CLEFAIRY }, ...plan.board!.slice(2)],
    benchOnly: plan
      .benchOnly!.filter((rule) => rule.card !== CLEFAIRY)
      .map((rule) =>
        [TEAL, 'Latias ex', WELLSPRING].includes(rule.card)
          ? { ...rule, when: { any: [rule.when!, { count: CLEFAIRY, in: 'play' as const }] } }
          : rule,
      ),
  };
}
/**
 * Against Mega Rayquaza, once a Kangaskhan is down: Clefairy does nothing to Talonflame ex, so Raging Bolt ex
 * takes the Knock Outs, its Lightning and Fighting kept for it, and Teal Mask feeds it.
 */
const rayMapped: DeckStrategy = {
  ...prizeMapped,
  attackers: {
    main: [BOLT],
    secondary: [TEAL, WELLSPRING, 'Passimian'],
  },
  board: [{ card: BOLT }, { card: TEAL, when: grassLeft }, ...opening.board!],
  lead: [{ card: BOLT, when: { not: { energyOn: BOLT, min: 2 } } }],
  manualAttach: { first: 'Grass Energy', spare: [BOLT, TEAL] },
  attach: [
    ...opening.attach!,
    { card: 'Lightning Energy', to: BOLT, upTo: 1 },
    { card: 'Fighting Energy', to: BOLT, upTo: 1 },
  ],
  recover: [{ card: BOLT }],
  switchOnto: [BOLT],
};

/** Crustle takes no damage from a Pokemon ex: only Passimian gets through. */
const vsCrustle: Condition = { count: 'Crustle', in: 'remaining', of: 'opponent' };
/**
 * Against Crustle, Passimian waits in the hand (a Boss's Orders takes it off the Bench) for the turn it can hit, 20 for each
 * Basic in play. (Seed 92000: 8 games lost, with up to 7 turns each of attacks for no damage.)
 */
const wallUp: Condition = { all: [{ count: 'Crustle', in: 'play', of: 'opponent' }, { count: KANG, in: 'play' }] };
const never: Condition = { count: PASSIMIAN, in: 'play', max: -1 };
/** One Energy short of Talon Hunt, whose 2 cards come whatever the damage. */
const talonHalf: Condition = {
  all: [{ energyOn: 'Talonflame ex', min: 1 }, { not: { energyOn: 'Talonflame ex', min: 2 } }],
};
const wallBreaking: DeckStrategy = {
  ...opening,
  board: opening.board!.filter((slot) => slot.card !== CLEFAIRY),
  benchOnly: [
    ...opening.benchOnly!.filter((rule) => rule.card !== PASSIMIAN && rule.card !== CLEFAIRY),
    { card: PASSIMIAN, when: never },
    { card: CLEFAIRY, when: never },
  ],
  lead: [
    { card: 'Talonflame ex', when: { any: [talonLeads, talonHalf] } },
    { card: KANG, when: { all: [{ not: { any: [talonLeads, talonHalf] } }, { not: { energyOn: KANG, min: 3 } }] } },
  ],
  manualAttach: { first: 'Grass Energy', spare: [KANG, TEAL] },
  recover: [{ card: PASSIMIAN }, ...opening.recover!],
  switchOnto: [...opening.switchOnto!, PASSIMIAN],
  benchForKnockOut: { ...opening.benchForKnockOut!, cards: [PASSIMIAN], when: undefined, minPrizes: 1, hits: 80,
    fill: [...opening.benchForKnockOut!.fill!.filter((card) => card !== PASSIMIAN), CLEFAIRY],
  },
  priorities: {
    ...opening.priorities,
    search: [
      { card: PASSIMIAN, upTo: 1, first: true, from: ['Cyrano'], when: wallUp },
      // (Ultra Ball first builds the board: what it can't bench this turn, it waits with.)
      {
        card: PASSIMIAN,
        upTo: 1,
        first: true,
        from: ['Ultra Ball'],
        when: { all: [wallUp, { not: { any: [catchCrispin, stuck, missing('Latias ex'), missing(TEAL)] } }] },
      },
      ...opening.priorities!.search!,
    ],
    keep: [{ card: PASSIMIAN }, { card: 'Fighting Energy' }, ...opening.priorities!.keep!],
  },
};

/** Basic Box, as described by the user (2026-12-07); against Mega Rayquaza, tuned by self-play (2026-12-08). */
export const basicBox: DeckStrategy = {
  ...opening,
  later: {
    when: { any: [kangDown, vsRayquaza, vsCrustle] },
    plan: {
      ...prizeMapped,
      later: {
        when: { any: [vsRayquaza, vsCrustle] },
        plan: {
          ...rayMapped,
          later: {
            when: { any: [{ not: kangDown }, vsCrustle] },
            plan: { ...ray(opening), later: { when: vsCrustle, plan: wallBreaking } },
          },
        },
      },
    },
  },
};
