import type { Condition, DeckStrategy } from './types';

const SLOWKING = 'Slowking';
const KANGASKHAN = 'Mega Kangaskhan ex';
/** What Seek Inspiration is meant to copy: kept in the hand, deck or discard pile, never put into play. */
const COPY_TARGETS = ['Kyurem', 'Metagross', 'Zeraora', 'Annihilape'];

/** Never true: keeps a Basic off the Bench for good (`{ all: [] }` always holds). */
const NEVER: Condition = { not: { all: [] } };

/** The opponent can have a Dragon Pokemon: Fairy Zone makes it Weak to Psychic. */
const dragons: Condition = { count: { type: 'Dragon' }, in: 'remaining', of: 'opponent' };

/** No Supporter a Knock Out may need (Ciphermaniac's, Surfer) is in hand: Meowth ex's Last-Ditch Catch finds it. */
const supporterMissing: Condition = {
  count: ["Ciphermaniac's Codebreaking", 'Surfer'],
  in: 'hand',
  max: 0,
};

/**
 * Slowking, from the bootstrap Q&A (2026-12-09, see docs/ai/slowking.md for the rules the schema doesn't cover
 * yet: stacking the top card for Seek Inspiration and which target to stack). Not measured yet.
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
  // The user: Run Errand from the Active early; it retreats (free with Skyliner) once a Slowking is ready.
  drawer: KANGASKHAN,
  roles: { copyTarget: COPY_TARGETS },
  benchOnly: [
    // The copy targets stay in the deck, hand or discard pile.
    { card: 'Kyurem', when: NEVER, note: 'The user: a copy target, never in play' },
    { card: 'Zeraora', when: NEVER, note: 'The user: a copy target, never in play' },
    { card: "Lillie's Clefairy ex", when: dragons, note: 'The user: only against Dragons' },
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
    setupActive: [{ card: KANGASKHAN }],
    promote: [{ card: SLOWKING }],
    search: [
      // The user: Secret Box on turns 1-2 finds Lillie's.
      { card: "Lillie's Determination", from: ['Secret Box'], when: { turn: { max: 2 } } },
    ],
    // The user: Ultra Ball and Secret Box never discard the Slowking line (copy targets and Energy are fine).
    keep: [{ card: [SLOWKING, 'Slowpoke'] }],
    discard: [{ card: 'Psychic Energy' }],
  },
  // The user: Night Stretcher for copy targets (Sacred Ash is for Slowking pieces); Metagross is saved for the
  // big Active Knock Outs, but it is the only one, so it comes back first.
  recover: [{ card: 'Metagross' }, { card: 'Zeraora' }, { card: 'Kyurem' }],
  attach: [
    // The user: Telepathic first (it also fetches 2 Basic Psychic Pokemon), then Basic Psychic.
    { card: 'Telepathic Psychic Energy', to: [SLOWKING, 'Slowpoke'], upTo: 2 },
    // A copied Trifrost or Thunder Raid discards Slowking's Energy; Boomerang comes back.
    { card: 'Boomerang Energy', to: SLOWKING, spot: 'active', upTo: 2 },
    { card: 'Psychic Energy', to: [SLOWKING, 'Slowpoke'], upTo: 2 },
    // The user: Powerglass on the Active Slowking, to refill after Trifrost or Thunder Raid.
    { card: 'Powerglass', to: SLOWKING, spot: 'active', upTo: 1 },
  ],
  uses: [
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
