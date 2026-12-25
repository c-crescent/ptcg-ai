import { cageAhead } from './general';
import type { Condition, DeckStrategy } from './types';

const CYNDAQUIL = "Ethan's Cyndaquil";
const QUILAVA = "Ethan's Quilava";
const TYPHLOSION = "Ethan's Typhlosion";
const PICHU = "Ethan's Pichu";
const ADVENTURE = "Ethan's Adventure";
const FIRE = 'Fire Energy';

/** The opponent's main attackers are Pokemon ex (Mega ones included): what Victini and Brave Bangle are for. */
const exAttackers: Condition = {
  count: { kind: 'Pokemon', ex: true },
  main: true,
  in: 'remaining',
  of: 'opponent',
};

/** Victini on the Bench for Victory Cheer. The owner (2026-12-25): not under Risky Ruins, unless a Knock Out needs it (`benchForKnockOut`). */
const cheers: Condition = { all: [exAttackers, { not: { stadium: 'Risky Ruins' } }] };

/** The opponent's main attackers are Stage 2 Pokemon ex: what Gravity Mountain is for. */
const stage2Ex: Condition = {
  count: { kind: 'Stage 2 Pokemon', ex: true },
  main: true,
  in: 'remaining',
  of: 'opponent',
};

/** The opponent has taken 2 or more Prizes more than we have (their Prizes left are 2+ fewer than ours). */
const behindTwo: Condition = {
  any: [2, 3, 4, 5, 6].map((n) => ({
    all: [{ prizesLeft: { min: n } }, { prizesLeft: { max: n - 2 }, of: 'opponent' }],
  })),
};

/**
 * A Quilava is in hand, or something can still bring one: a search in hand with one in the deck, a recovery card in hand
 * with one in the discard pile, or a draw Ability not used yet this turn (it is used first, then this is asked again).
 */
const quilavaInReach: Condition = {
  any: [
    { count: QUILAVA, in: 'hand' },
    {
      all: [
        { count: QUILAVA, in: 'deck' },
        { count: [ADVENTURE, 'Poké Pad', 'Ultra Ball', 'Secret Box'], in: 'hand' },
      ],
    },
    {
      all: [
        { count: QUILAVA, in: 'discard' },
        { count: ['Night Stretcher', "Lana's Aid"], in: 'hand' },
      ],
    },
    { abilityReady: 'Drakloak' },
    { abilityReady: 'Fezandipiti ex' },
  ],
};

/**
 * Ethan's Typhlosion, as the owner described it (2026-12-15). Notes: docs/ai/ethans-typhlosion.md.
 *
 * Buddy Blast (1 Fire) does 40, plus 60 for each Ethan's Adventure in the discard pile. Quilava's Bonded by the
 * Journey finds an Adventure each turn, and every Adventure is played (or discarded to Ultra Ball and Secret Box):
 * the discard pile is the damage.
 */
export const ethansTyphlosion: DeckStrategy = {
  deck: "Ethan's Typhlosion",
  plan: 'Two Typhlosion and a Quilava engine; an Ethan’s Adventure into the discard pile every turn for Buddy Blast.',
  // The owner: second, Pichu Active, the Cyndaquils on the Bench.
  goFirst: false,
  // Between turns the Pokemon whose Knock Out line gives up the fewest Prizes goes up.
  promotesForLine: true,
  // The owner: 2 Typhlosion > 1st Dreepy > 3rd line (kept a Quilava) > 2nd Dreepy. Victini against ex attackers,
  // Shaymin against Bench snipers, ahead of the 3rd line.
  board: [
    { card: TYPHLOSION, count: 2 },
    { card: 'Drakloak' },
    { card: 'Victini', when: cheers, note: 'Victory Cheer: +10 against their ex' },
    { card: 'Shaymin', when: { benchSnipers: true }, note: 'Flower Curtain against Bench attacks' },
    // (The owner, 2026-12-25: it evolves too once no Adventure is left in the deck to search for.)
    {
      card: QUILAVA,
      when: { count: ADVENTURE, in: 'deck' },
      note: 'The third line stays a Quilava, for the Adventure search',
    },
    { card: TYPHLOSION, when: { count: ADVENTURE, in: 'deck', max: 0 }, note: 'No Adventure left to search for' },
    { card: 'Drakloak' },
  ],
  // The owner: whatever evolves next turn first (Quilava for a Benched Cyndaquil, Typhlosion for a Quilava).
  evolutionSearch: [QUILAVA, TYPHLOSION, QUILAVA, TYPHLOSION, QUILAVA],
  // The owner: then a Fire Energy when there is none in hand (after the two Typhlosion lines).
  energyAfterBoard: 1,
  attackers: { main: [TYPHLOSION] },
  // Victory Cheer adds up: with 4 Adventures in the discard pile, Buddy Blast + Brave Bangle + 2 Victini is 330, an
  // unweighted Cynthia's Garchomp ex. The Knock Out search benches them (from the hand, Poffin, Poké Pad or Ultra
  // Ball) for a Knock Out on an ex.
  benchForKnockOut: { cards: ['Victini'], when: exAttackers, upTo: 2 },
  // An Adventure played is 60 more for Buddy Blast at once: the Knock Out search counts it, ahead of Kieran's 30.
  knockOutSupporters: [ADVENTURE],
  // Every Pokemon here is worth 1 Prize but Fezandipiti ex: a 70 HP Dreepy held off the Bench late left a lone
  // Typhlosion and an empty Bench (Mega Lucario game 3, turn 8).
  liabilities: ['Fezandipiti ex'],
  // The owner: Fezandipiti ex on the turn after a Knock Out, for Flip the Script. It waited for a hand of 3 or fewer, and
  // sat in hand through three Knock Outs (Mega Lucario game 18).
  flipWithAnyHand: true,
  keyAttack: {
    pokemon: TYPHLOSION,
    attack: 'Buddy Blast',
    draws: ['Recon Directive'],
    // The owner: Pichu stays Active until a Typhlosion can attack (free retreat to it then).
    walls: [PICHU],
  },
  benchOnly: [
    { card: 'Victini', when: cheers, note: 'Only against ex attackers' },
    { card: 'Shaymin', when: { benchSnipers: true }, note: 'Only against Bench attacks' },
    // Its job is the opening Active. With a Quilava or Typhlosion in play it was 30 HP on the Bench for Matcha Spin or a
    // gust, and Ultra Ball was even spent on it (Dhelmise seed 200000, games 1, 4 and 7).
    {
      card: PICHU,
      when: { count: [QUILAVA, TYPHLOSION], in: 'play', max: 0 },
      note: 'Only until the line is set up',
    },
  ],
  // The owner (2026-12-25): never more than 1 Energy on an Ethan's Pokemon, not even to pay a retreat. And a front Quilava that
  // falls next turn leaves the Fire to the Benched line, rather than Combustion for 40.
  energyCap: {
    cards: [TYPHLOSION, QUILAVA, CYNDAQUIL, PICHU],
    upTo: 1,
    fedFirst: [TYPHLOSION, QUILAVA, CYNDAQUIL],
    notOnFalling: [QUILAVA, CYNDAQUIL],
  },
  // The owner: one Fire on each line, Active first, so any of them can Buddy Blast.
  spreadEnergy: true,
  attach: [
    { card: FIRE, to: [TYPHLOSION, QUILAVA, CYNDAQUIL], spot: 'active', upTo: 1 },
    { card: FIRE, to: [TYPHLOSION, QUILAVA, CYNDAQUIL], spot: 'bench', upTo: 1 },
    // The owner: Brave Bangle on the attacking Typhlosion when their attackers are ex.
    { card: 'Brave Bangle', to: TYPHLOSION, spot: 'active', upTo: 1, when: exAttackers },
    { card: 'Brave Bangle', to: TYPHLOSION, spot: 'bench', upTo: 1, when: exAttackers },
  ],
  priorities: {
    setupActive: [
      { card: PICHU, note: 'Free retreat, Zapping Draw' },
      { card: 'Shaymin' },
      { card: 'Victini' },
      { card: 'Dreepy' },
    ],
    promote: [
      { card: PICHU, when: { not: { count: TYPHLOSION, in: 'bench' } } },
    ],
    // The owner: spare Adventures go first to Ultra Ball and Secret Box (each is +60), one kept to play. Then a
    // spare Fire Energy (one is kept for the turn's attachment).
    discard: [
      { card: ADVENTURE, when: { count: ADVENTURE, in: 'hand', min: 2 } },
      { card: FIRE, when: { count: FIRE, in: 'hand', min: 2 } },
    ],
    // Ultra Ball gave up a Typhlosion and Rare Candy, with two spare Fire Energy and a Battle Cage in hand (Mega
    // Lucario game 2, turn 3).
    // Against ex attackers, Brave Bangle and Gravity Mountain (against a Stage 2 ex) are the damage that makes a
    // Knock Out: Ultra Ball gave both up for a Drakloak (Cynthia's Garchomp game 17, turn 4).
    keep: [
      { card: TYPHLOSION },
      { card: QUILAVA },
      { card: 'Rare Candy' },
      { card: 'Brave Bangle', when: exAttackers },
      { card: 'Gravity Mountain', when: stage2Ex },
      // (Ours go over Festival Grounds, which gives their attackers a second attack.)
      { card: { kind: 'Stadium' }, when: { count: 'Festival Grounds', in: 'remaining', of: 'opponent' } },
    ],
    search: [
      // The two Typhlosion lines come first: Cyndaquil while fewer than 2 lines are in play.
      {
        card: CYNDAQUIL,
        first: true,
        upTo: 2,
        when: {
          all: [{ count: [CYNDAQUIL, QUILAVA, TYPHLOSION], in: 'play', max: 1 }, { benchHasRoom: true }],
        },
      },
      // No Fire in hand or on a line: one before the evolutions, or nothing attacks for turns (Ethan's Adventure took 3
      // Quilava, then 2 Typhlosion and a Cyndaquil; the first attack came on turn 9: Mega Excadrill game 16).
      {
        card: FIRE,
        from: [ADVENTURE],
        first: true,
        upTo: 1,
        when: {
          all: [
            { energyAttached: false },
            { not: { energyOn: [CYNDAQUIL, QUILAVA, TYPHLOSION] } },
          ],
        },
      },
      // The owner: one Fire Energy for the turn's attachment, not three (an Adventure took 3 Fire with one
      // Cyndaquil on the Bench, and the Bench never grew: Mega Lucario game 2, turn 3).
      { card: FIRE, from: [ADVENTURE], upTo: 1 },
    ],
  },
  uses: [
    // The owner: an Adventure is played every turn, even one that finds nothing (the discard count is the point). It
    // is a Supporter, so it is the turn's Supporter, unless Boss's Orders takes a 2-Prize Knock Out (the owner). Only a
    // Boss's Orders in hand counts: with none, a gust that would win held the Adventure back, and Lillie's Determination
    // shuffled it away on the turn it made the winning Knock Out (Cynthia's Garchomp game 12, turn 15).
    {
      card: ADVENTURE,
      use: 'prefer',
      first: true,
      when: { not: { all: [{ gustWouldKnockOut: true }, { count: "Boss's Orders", in: 'hand' }] } },
    },
    // The owner: spare Adventures go to Secret Box (each is 60 more for every later Buddy Blast). With two in hand it
    // waited for a Knock Out that never came (Cynthia's Garchomp games 7, 37, 109, 264).
    { card: 'Secret Box', use: 'prefer', when: { count: ADVENTURE, in: 'hand', min: 2 } },
    // The owner: Rare Candy for the 2nd Typhlosion (a Quilava stays in play for the engine), or when behind by 2+
    // Prizes and the new Typhlosion Knocks Out at once.
    {
      card: 'Rare Candy',
      use: 'only',
      when: {
        any: [
          { count: QUILAVA, in: 'play' },
          { count: TYPHLOSION, in: 'play' },
          { all: [behindTwo, { canKnockOut: 'active' }] },
          // The owner (2026-12-22): the 1st Typhlosion too, when no Quilava can be had (see `quilavaInReach`). Rare Candy
          // and Typhlosion sat in hand all game while 70 HP Basics fell one by one (Mega Lucario games 10, 11, 38).
          { not: quilavaInReach },
        ],
      },
    },
    // The owner: Redeemable Ticket when key cards are Prizes, and only once no Adventure is left in the deck.
    {
      card: 'Redeemable Ticket',
      use: 'only',
      when: {
        all: [
          { count: ADVENTURE, in: 'deck', max: 0 },
          { count: [TYPHLOSION, 'Rare Candy', ADVENTURE], in: 'prizes' },
        ],
      },
    },
    // The owner: Special Red Card into a big hand (it needs them at 3 Prizes or fewer).
    { card: 'Special Red Card', use: 'only', when: { handSize: { min: 6 }, of: 'opponent' } },
    // The owner: Gravity Mountain against their Stage 2 ex, when it makes a Knock Out.
    {
      card: 'Gravity Mountain',
      use: 'only',
      when: { count: { kind: 'Stage 2 Pokemon', ex: true }, in: 'play', of: 'opponent' },
    },
    { card: 'Gravity Mountain', use: 'forKnockOut' },
    // It shuffles up to 5 Pokemon back, and was played for 1 or 2 of them in 6 of 32 games. Ahead of the turn's searches, so
    // they see what it brings back. (The Knock Out search still plays it for the Typhlosion it needs, see koPlan.ts.)
    {
      card: 'Sacred Ash',
      use: 'only',
      when: { count: { kind: 'Pokemon' }, in: 'discard', min: 3 },
      note: 'With 3 or more Pokemon to bring back',
    },
    {
      card: 'Sacred Ash',
      use: 'prefer',
      first: true,
      when: { count: { kind: 'Pokemon' }, in: 'discard', min: 3 },
    },
    // Their Risky Ruins puts 2 counters on each Basic benched, and our own Stadium went over it only after the Basics had
    // come down (Dragapult seed 200000, games 0 and 1).
    { card: 'Battle Cage', use: 'prefer', first: true, when: { stadium: 'Risky Ruins' } },
    // (The general rule, which the deck's own one above replaces.)
    {
      card: 'Battle Cage',
      use: 'only',
      when: {
        all: [
          { not: { stadium: 'Battle Cage' } },
          { any: [{ benchCountersThreaten: true }, { stadiumOwner: 'opponent' }, cageAhead] },
        ],
      },
    },
    {
      card: "Team Rocket's Watchtower",
      use: 'prefer',
      first: true,
      when: { stadium: 'Risky Ruins' },
    },
  ],
  attacks: [
    // The owner: Ember only when its 30 Knocks Out (it discards an Energy). (`attackTakes`, not `canKnockOut`: the
    // Knock Out search reads the attack rules.)
    { pokemon: CYNDAQUIL, attack: 'Ember', use: 'only', when: { attackTakes: { min: 1 } } },
  ],
};
