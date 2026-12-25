import type { Condition, DeckStrategy } from './types';

const SLOWKING = 'Slowking';
const KANGASKHAN = 'Mega Kangaskhan ex';
const ACADEMY = 'Academy at Night';
const CIPHER = "Ciphermaniac's Codebreaking";
const CLEFAIRY = "Lillie's Clefairy ex";
/** What Seek Inspiration is meant to copy: kept in the hand, deck or discard pile, never put into play. */
const COPY_TARGETS = ['Kyurem', 'Metagross', 'Zeraora', 'Annihilape'];

/**
 * The owner (2026-12-18): Mega Kangaskhan ex is searched for whenever none is in play, at most 2 per game (`setUpAtMost`).
 * It gave up 3 Prizes in 281 of 300 games vs Mega Excadrill and 280 vs Mega Lucario, most of them from the Bench.
 * Not under Team Rocket's Watchtower with no Academy at Night to replace it: Run Errand is off (sk0-zor game 24, turn 9).
 */
const kangaWanted: Condition = {
  all: [
    { count: KANGASKHAN, in: 'play', max: 0 },
    { not: { noMoreOf: KANGASKHAN } },
    {
      not: {
        all: [
          { stadium: "Team Rocket's Watchtower" },
          { not: { canPlay: ACADEMY } },
        ],
      },
    },
  ],
};

/** Never true: keeps a Basic off the Bench for good (`{ all: [] }` always holds). */
const NEVER: Condition = { not: { all: [] } };

/** The opponent has evolved to a Dragapult ex: Lillie's Clefairy ex is loaded to finish it. */
const pultInPlay: Condition = { count: 'Dragapult ex', in: 'play', of: 'opponent' };
/** Telepathic Psychic Energy's search would find nothing: no Slowpoke left in the deck, or no room on the Bench. */
const telepathicIdle: Condition = {
  any: [{ benchHasRoom: false }, { not: { count: 'Slowpoke', in: 'deck' } }],
};

/** The opponent's Dragapult ex line is coming: a Drakloak or a Dragapult ex in play. */
const pultLine: Condition = { count: ['Drakloak', 'Dragapult ex'], in: 'play', of: 'opponent' };

/** The opponent's Active is Dragapult ex: Lillie's Clefairy ex's Fairy Zone makes it Weak to Psychic. */
const pultActive: Condition = { count: 'Dragapult ex', in: 'active', of: 'opponent' };

/**
 * Our turns 1-2 with no Lillie's in hand and no Supporter played: Secret Box is the way to Lillie's (8 cards). Not only
 * with no Supporter in hand: game 28 held it on turn 2 with Ciphermaniac's and Surfer, and no Energy anywhere.
 */
const boxForLillie: Condition = {
  all: [
    { turn: { max: 2 } },
    { count: "Lillie's Determination", in: 'hand', max: 0 },
    { supporterPlayed: false },
  ],
};

/** No Supporter a Knock Out may need (Ciphermaniac's, Surfer) is in hand: Meowth ex's Last-Ditch Catch finds it. */
const supporterMissing: Condition = {
  all: [
    { count: ["Ciphermaniac's Codebreaking", 'Surfer'], in: 'hand', max: 0 },
    // No Supporter at all in hand and none played yet, so the one it finds is played (it found Surfer or Lillie's
    // and played none in 17 of 45 uses, then gave up 2 Prizes: game 95).
    { count: { kind: 'Supporter' }, in: 'hand', max: 0 },
    { supporterPlayed: false },
  ],
};

/**
 * Slowking, from the bootstrap Q&A (2026-12-09, see docs/ai/slowking.md for the rules the schema doesn't cover
 * yet: stacking the top card for Seek Inspiration and which target to stack). Tuned vs Dragapult: 43.0% (docs table).
 */
export const slowking: DeckStrategy = {
  deck: 'Slowking',
  plan:
    'Slowking copies the attack of the card on top of the deck (Seek Inspiration), stacked with Academy at Night ' +
    "or Ciphermaniac's: Kyurem's Trifrost, Zeraora's Thunder Raid, Metagross's Metallic Hammer (300), " +
    "Annihilape's Destined Fight. Mega Kangaskhan ex starts Active for Run Errand and retreats for free (Latias ex).",
  // The user: first.
  goFirst: true,
  // The user: Kangaskhan Active, 2 Slowking lines and Latias ex; the 3rd Slowking shares a spot with the flex cards.
  board: [
    { card: SLOWKING, count: 2 },
    { card: 'Latias ex' },
    { card: KANGASKHAN },
    { card: SLOWKING },
  ],
  attackers: { main: [SLOWKING], secondary: [KANGASKHAN] },
  // The owner: at most 2 Mega Kangaskhan ex per game (in play or Knocked Out).
  setUpAtMost: { [KANGASKHAN]: 2 },
  // The user: Run Errand from the Active early; it retreats (free with Skyliner) once a Slowking is ready.
  drawer: KANGASKHAN,
  // The user: Run Errand as often as it can (Trifrost by turn 2 or 3). Kangaskhan's 300 HP takes a Phantom Dive.
  drawerDespiteThreat: true,
  // The owner: Energy is precious in this deck, none goes onto Kangaskhan (its attack needs 3, never reached).
  noEnergy: [KANGASKHAN],
  roles: { copyTarget: COPY_TARGETS },
  benchOnly: [
    // The copy targets stay in the deck, hand or discard pile, even with a lone Active at risk (`strict`, the owner
    // 2026-12-18): the lone-Active rule benched them in 6 to 40 of 300 games (Latias ex alone, slk-hon0 game 31).
    { card: 'Kyurem', when: NEVER, strict: true, note: 'The user: a copy target, never in play' },
    { card: 'Zeraora', when: NEVER, strict: true, note: 'The user: a copy target, never in play' },
    {
      card: CLEFAIRY,
      when: pultActive,
      note:
        'The user: against Dragons, to finish Dragapult ex: benched once it is Active (Fairy Zone makes it Weak). ' +
        'On the board from the Drakloak on, it gave up 95 Knock Outs in 300 games (66 before) for the same 57 of ' +
        'Dragapult ex',
    },
    {
      card: KANGASKHAN,
      when: kangaWanted,
      note: 'One drawer: a second is 3 more Prizes on the Bench for Boss to take (benched in 45 of 300 games)',
    },
    {
      card: 'Fezandipiti ex',
      when: { knockedOutLastTurn: true },
      note: 'The user: only on a turn Flip the Script works',
    },
    {
      card: 'Meowth ex',
      when: supporterMissing,
      note: "The user: only for a Supporter the Knock Out needs (Ciphermaniac's, Surfer)",
    },
  ],
  priorities: {
    // Then anything but a copy target: Kyurem (the most HP) started ahead of a Slowpoke or Latias ex in the opening
    // hand, stuck Active behind its Retreat Cost and gone from the deck as a Seek target (Kyurem starts won 29%).
    setupActive: [
      { card: KANGASKHAN },
      { card: 'Latias ex' },
      { card: 'Slowpoke' },
      { card: ['Fezandipiti ex', CLEFAIRY, 'Meowth ex'] },
    ],
    // Kangaskhan goes up first while Latias ex makes its retreat free: Run Errand, then retreat into the Slowking that
    // attacks (the user: maximise Run Errand). Without Latias it would be stuck there: Slowking first.
    promote: [
      { card: KANGASKHAN, when: { count: 'Latias ex', in: 'play' } },
      { card: SLOWKING },
    ],
    search: [
      // The user: Kangaskhan is maximised for draws. Ultra Ball (the only search that finds it) takes it first while
      // none is in play or in hand, then Latias ex, whose Skyliner lets Kangaskhan retreat for free.
      {
        card: KANGASKHAN,
        from: ['Ultra Ball'],
        first: true,
        when: kangaWanted,
      },
      // No Slowking line in play and no Slowpoke or Telepathic in hand to bench one: a Slowpoke before Latias ex (game
      // 154 took Latias on turn 1 and had no Slowpoke until turn 3; the first Seek by turn 3 wins about 70%, later about
      // 20%). A Slowking in hand doesn't count: it has nothing to evolve (game 19 of slk-hon0, turn 2: Ultra Ball would
      // take Meowth ex, so it was held, and no Slowking came down on turn 4).
      {
        card: 'Slowpoke',
        from: ['Ultra Ball'],
        first: true,
        when: {
          all: [
            { count: [SLOWKING, 'Slowpoke'], in: 'play', max: 0 },
            { count: ['Slowpoke', 'Telepathic Psychic Energy'], in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: 'Latias ex',
        from: ['Ultra Ball'],
        first: true,
        when: {
          all: [{ count: KANGASKHAN, in: 'play' }, { count: 'Latias ex', in: 'play', max: 0 }],
        },
      },
      // The user (vs Dragapult): Lillie's Clefairy ex finishes Dragapult ex, so a search finds it once a Drakloak or
      // Dragapult ex is in play (it was in play on few of the turns Dragapult ex was Active).
      {
        card: CLEFAIRY,
        first: true,
        when: { all: [pultLine, { count: CLEFAIRY, in: 'play', max: 0 }] },
      },
      // The user: Secret Box on turns 1-2 finds Lillie's.
      { card: "Lillie's Determination", from: ['Secret Box'], when: { turn: { max: 2 } } },
    ],
    // The user: Ultra Ball and Secret Box never discard the Slowking line (copy targets and Energy are fine).
    // The last Academy at Night and Ciphermaniac's are the stack's pieces: kept too (Ultra Ball threw both away for a
    // Latias ex on turn 1).
    keep: [
      { card: [SLOWKING, 'Slowpoke'] },
      // Secret Box while it is the way to Lillie's: Ultra Ball threw it away on turn 1 (games 15, 17), and going
      // second with no Supporter on the first turn won 21% (48 games).
      { card: 'Secret Box', when: boxForLillie },
      // The turn's Lillie's (8 cards early on): Ultra Ball threw the only one away right after Secret Box or Meowth ex
      // had found it (games 53, 149), and no Supporter was played that turn.
      {
        card: "Lillie's Determination",
        when: {
          all: [
            { count: "Lillie's Determination", in: 'hand', max: 1 },
            { supporterPlayed: false },
          ],
        },
      },
      { card: ACADEMY, when: { count: ACADEMY, in: 'hand', max: 1 } },
      { card: CIPHER, when: { count: CIPHER, in: 'hand', max: 1 } },
      // The turn's attachment, ahead of Powerglass: game 250's Secret Box threw away both Psychic Energy on turn 1 and
      // nothing was attached until turn 3.
      {
        card: { kind: 'Energy' },
        when: { all: [{ count: { kind: 'Energy' }, in: 'hand', max: 1 }, { energyAttached: false }] },
      },
      // A Telepathic that still fetches Slowpokes goes after Powerglass and Boomerang (game 4 of slk-luc0, turn 1: Ultra
      // Ball threw it away with Metagross and kept Boomerang, and the Slowpoke had no second until turn 3).
      { card: 'Telepathic Psychic Energy', when: { not: telepathicIdle } },
      // The user: Powerglass and Boomerang Energy let Slowking attack twice in a row (they refill it after a copied
      // Trifrost); neither comes back from the discard pile (Powerglass went to Ultra Ball in 44 of 300 games).
      { card: ['Powerglass', 'Boomerang Energy'] },
      // Telepathic is Special: Wondrous Patch and Powerglass never bring it back (56 went to Ultra Ball and Secret Box in
      // 300 games, game 60 threw it away with the Psychic for a second Slowking that had no Energy).
      { card: 'Telepathic Psychic Energy' },
      // The general rule, which naming Lillie's above replaces.
      { card: "Lillie's Determination", when: { settingUp: true } },
    ],
    discard: [{ card: 'Psychic Energy' }],
  },
  // The user: Night Stretcher for copy targets (Sacred Ash is for Slowking pieces); Metagross is saved for the
  // big Active Knock Outs, but it is the only one, so it comes back first.
  recover: [{ card: 'Metagross' }, { card: 'Zeraora' }, { card: 'Kyurem' }],
  // The user (vs Dragapult): Lillie's Clefairy ex finishes Dragapult ex; Full Moon Rondo counts every Benched
  // Pokemon, so Basics from the hand are benched for the Knock Out (two Kangaskhan made 280 into 360).
  benchForKnockOut: {
    cards: [CLEFAIRY, KANGASKHAN, 'Latias ex', 'Fezandipiti ex', 'Slowpoke'],
    upTo: 3,
    when: pultInPlay,
  },
  attach: [
    // The user: Telepathic first (it also fetches 2 Basic Psychic Pokemon), then Basic Psychic.
    // Each onto a Slowking first, then a Benched Slowpoke, then the Active one (the Active Slowpoke took it for Dangle
    // Tail while the Benched Slowking that attacks next turn had none).
    // Boomerang ahead of a Telepathic that would find nothing (no Slowpoke left in the deck, or a full Bench): it
    // comes back after a copied Trifrost (game 6 attached the Telepathic for no Pokemon and lost it).
    { card: 'Boomerang Energy', to: SLOWKING, spot: 'active', upTo: 2, when: telepathicIdle },
    { card: 'Telepathic Psychic Energy', to: SLOWKING, upTo: 2 },
    { card: 'Telepathic Psychic Energy', to: 'Slowpoke', spot: 'bench', upTo: 2 },
    { card: 'Telepathic Psychic Energy', to: 'Slowpoke', upTo: 2 },
    // With no Slowking line in play, Telepathic onto another Psychic Pokemon (Latias ex) still fetches the Slowpokes:
    // game 46 put two on Kangaskhan (Colorless: no search) and never had a Slowpoke by turn 5. No Energy cap: the
    // rules above take it once a Slowpoke is in play (game 287 held two Telepathic all turn 1 going second because
    // Wondrous Patch had already put a Psychic on the Latias ex).
    {
      card: 'Telepathic Psychic Energy',
      to: ['Latias ex', CLEFAIRY],
      when: { all: [{ count: 'Slowpoke', in: 'deck' }, { benchHasRoom: true }] },
    },
    // A copied Trifrost or Thunder Raid discards Slowking's Energy; Boomerang comes back.
    { card: 'Boomerang Energy', to: SLOWKING, spot: 'active', upTo: 2 },
    { card: 'Psychic Energy', to: SLOWKING, upTo: 2 },
    // The user (vs Dragapult): once Dragapult ex is in play, Lillie's Clefairy ex is loaded to finish it (Full Moon
    // Rondo, doubled by Fairy Zone) with Wondrous Patch and the attachment, after the Slowking that attacks (loading
    // it first measured -2.0 ±1.4).
    { card: ['Psychic Energy', 'Telepathic Psychic Energy'], to: CLEFAIRY, upTo: 2, when: pultInPlay },
    { card: 'Psychic Energy', to: 'Slowpoke', spot: 'bench', upTo: 2 },
    { card: 'Psychic Energy', to: 'Slowpoke', upTo: 2 },
    // The user: Powerglass on the Active Slowking, to refill after Trifrost or Thunder Raid.
    // Boomerang with nothing better: the line's second Energy, not a third onto a Slowpoke that has its 2 next to a bare
    // one (rt-luc game 6, turn 5).
    { card: 'Boomerang Energy', to: SLOWKING, upTo: 2 },
    { card: 'Boomerang Energy', to: 'Slowpoke', upTo: 2 },
    { card: 'Powerglass', to: SLOWKING, spot: 'active', upTo: 1 },
  ],
  uses: [
    // The owner (2026-12-18): Kangaskhan is always searched while none is in play (at most 2 a game). Ultra Ball goes
    // first, before Secret Box can discard it (game 17 of slk-exc-a, turn 2) or the Bench fills. Not against Fighting
    // main attackers (Mega Lucario, Cynthia's Garchomp): it measured -4.7 vs Mega Lucario, flat vs the others.
    {
      card: 'Ultra Ball',
      use: 'prefer',
      first: true,
      when: {
        all: [
          kangaWanted,
          { count: KANGASKHAN, in: 'hand', max: 0 },
          { count: KANGASKHAN, in: 'deck' },
          { not: { opponentMainType: 'Fighting' } },
        ],
      },
      note: 'The owner: Kangaskhan always searched while none is in play, at most 2 a game; not vs Fighting main attackers',
    },
    // Otherwise it waits: for the turn it completes a stacked Seek (seekLine.ts), not for 3 discards on turn 1 with
    // Lillie's in hand (sk0-dhe game 16).
    { card: 'Secret Box', use: 'only', when: boxForLillie },
    { card: 'Secret Box', use: 'prefer', when: boxForLillie, note: 'Turns 1-2 with no Supporter: it finds Lillie\'s' },
    // Lillie's 8 cards at 6 Prizes.
    {
      card: "Lillie's Determination",
      use: 'prefer',
      when: { all: [{ turn: { max: 2 } }, { prizesLeft: { min: 6 } }] },
    },
    // The user: never as a tutor for Run Errand; seek.ts plays it, only to stack Seek Inspiration's target.
    {
      card: "Ciphermaniac's Codebreaking",
      use: 'never',
      note: 'The user: only to stack the top card for Seek Inspiration (seek.ts)',
    },
    // The user: held until the turn it stacks Seek Inspiration's target, so the opponent's Stadium can't bump it first;
    // still played to replace the opponent's Stadium (Risky Ruins): always holding it measured -7.0 vs Dragapult.
    {
      card: 'Academy at Night',
      use: 'never',
      when: { not: { stadiumOwner: 'opponent' } },
      note: "The user: only to stack Seek Inspiration's top card (seek.ts), or over the opponent's Stadium",
    },
    {
      card: 'Sacred Ash',
      use: 'only',
      when: { count: [SLOWKING, 'Slowpoke'], in: 'discard', min: 1 },
      note: 'The user: Sacred Ash brings back the Slowking line',
    },
  ],
  attacks: [
    // The user: Seek Inspiration blind only as a last resort (a stacked one is played by seek.ts).
    { pokemon: SLOWKING, attack: 'Super Psy Bolt', use: 'prefer' },
  ],
};
