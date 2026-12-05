import type { Condition, DeckStrategy } from './types';

const late = { late: true };
/** Something in the opponent's deck could Knock Out a Drilbur (70 HP) in one attack: true against most decks. */
const threatensDrilbur: Condition = { opponentKnocksOut: 'Drilbur' };

/**
 * Mega Excadrill, as described (the notes are the instructions' own words).
 *
 * The loop: find Precious Trolley as fast as possible (with Team Rocket's Petrel and the other searches) and
 * put out 3 Beldum, 1 Genesect ex and 1 or 2 Drilbur. Genesect ex finds the Metangs and the Excadrills; evolve to
 * Metang as fast as possible and begin attaching Energy (Metal Maker) to Excadrill, the main attacker.
 */
export const megaExcadrill: DeckStrategy = {
  deck: 'Mega Excadrill',
  // "If Trolley cannot be found, fall back to Buddy-Buddy Poffin, Brock's Scouting (prefers to find Genesect +1),
  // and Drilbur's Call for Family attack to set up the ideal bench."
  opening: ['Precious Trolley', 'Buddy-Buddy Poffin', "Brock's Scouting"],
  priorities: {
    // Drilbur starts Active: its Call for Family finds more Basics, and it is the one that evolves into Mega
    // Excadrill by turn 2. Then Beldum (the Metang line); the rest follow the general order.
    setupActive: [
      {
        card: 'Drilbur',
        note: 'Call for Family searches for more Basics; evolves into the main attacker',
      },
      { card: 'Beldum' },
    ],
    // "Brock's Scouting (prefers to find Genesect +1)": Genesect ex first while it is not out, even before the
    // Excadrill the turn would otherwise be waiting on: it finds that one itself next turn.
    search: [
      {
        card: 'Genesect ex',
        first: true,
        when: { all: [{ settingUp: true }, { not: { count: 'Genesect ex', in: 'play' } }] },
      },
    ],
  },
  // Genesect ex's search: the first Metang (to start Metal Maker), the first Excadrill, the second and third Metang,
  // the second Excadrill, then Metagross. A copy already in hand or in play takes its place, and the rest move up.
  evolutionSearch: [
    'Metang',
    'Mega Excadrill ex',
    'Metang',
    'Metang',
    'Mega Excadrill ex',
    'Metagross',
  ],
  // "3 Beldums, 1 Genesect, 1-2 Drilburs." Genesect first: it is what finds the evolutions, and what Brock's
  // Scouting is for.
  // (Final forms, as in the other decks: each claims its own line, so a Beldum is looked for and evolved into
  // Metang, a Drilbur is kept for Mega Excadrill ex.)
  board: [
    { card: 'Genesect ex' },
    { card: 'Metang', note: 'from Beldum: evolve as fast as possible, to start Metal Maker' },
    { card: 'Mega Excadrill ex', note: 'from Drilbur' },
    { card: 'Metang', note: 'the second Beldum' },
    {
      card: 'Mega Excadrill ex',
      when: threatensDrilbur,
      note: 'The opponent can Knock Out a Drilbur: a second one ahead of the third Beldum (or both, with room)',
    },
    { card: 'Metang', note: 'the third Beldum' },
    {
      card: 'Mega Excadrill ex',
      when: { not: threatensDrilbur },
      note: 'a second Drilbur when there is room; Call for Family fills the Bench too',
    },
  ],
  // "Excadrill main attacker, Metagross secondary, Skarmory and Fezandipiti to attack Benches."
  attackers: {
    main: ['Mega Excadrill ex'],
    secondary: ['Metagross', 'Fezandipiti ex', 'Mega Skarmory ex'],
  },
  // "Build Excadrill to whatever benchmark is needed ... but use it to attack as soon as possible, because 90
  // damage is relevant early. Then load up a Metang on the Bench to prepare for Metagross later."
  buildMainFirst: true,
  energyBenchmarks: [
    {
      pokemon: 'Mega Excadrill ex',
      total: 5,
      // 330 damage (Maximum Drilling with 2 extra Energy) is only needed against decks with something that big.
      when: {
        any: [
          { listKnown: false },
          { count: { kind: 'Pokemon', hp: { min: 201 } }, in: 'remaining', of: 'opponent' },
        ],
      },
      // Only when one of their attackers has more than 200 HP (Alakazam's 140 and Clefairy's don't need the extra Energy)
      extraWhen: { opponentMainHp: { min: 201 } },
      note: 'The opponent has Pokemon that 200 damage does not Knock Out',
    },
  ],
  // "Fezandipiti ex: bench it only after a Knock Out (draw 3). Skarmory ex: a one-time sniping finisher, not a
  // setup piece" (to take the last Prizes).
  benchOnly: [
    { card: 'Fezandipiti ex', needed: true },
    { card: 'Mega Skarmory ex', when: late },
  ],
  // Not yet built: choosing the target of Cruel Arrow and Sonic Ripper. "Fezandipiti: early game important Bench
  // pieces it can kill in 1 hit, like Drakloak. Skarmory: to take the last Prizes." Both currently take the
  // weakest target (see `weakestFirst` in the engine's choice handlers).
  lines: [
    {
      name: 'Metal Maker pays the retreat',
      // The general line (pay the retreat to bring up a set-up attacker), with Metal Maker as its source: once
      // Excadrill has the Energy to Knock Out the opponent's Active but Genesect ex or Metang is in the way.
      when: { attackerWaiting: true },
      steps: [
        { move: 'useAbility', cards: 'Metang', note: 'Metal Maker: look at the top 4 cards' },
        {
          move: 'attachEnergy',
          to: 'active',
          note: 'The Metal Energy found goes to the current Active, up to its retreat cost, to be discarded',
        },
        { move: 'retreat', note: 'Mega Excadrill ex comes up' },
        { move: 'attack', note: 'and Knocks Out' },
      ],
      note: 'Energy for the retreat comes from Metal Maker, so Excadrill keeps all of its own.',
    },
  ],
  uses: [
    // Judge ahead of Brock's Scouting from the third turn on, when the opponent holds 6+ cards
    {
      card: 'Judge',
      use: 'prefer',
      when: { all: [{ turn: { min: 3 } }, { handSize: { min: 6 }, of: 'opponent' }] },
      note: 'Free disruption into a loaded hand, instead of another search.',
    },
    // Pokégear 3.0 after Buddy-Buddy Poffin and Metallic Signal: they thin the deck first, so it finds Petrel more often
    {
      card: 'Pokégear 3.0',
      use: 'only',
      when: {
        all: [{ not: { canPlay: 'Buddy-Buddy Poffin' } }, { not: { abilityReady: 'Genesect ex' } }],
      },
      note: 'Poffin and Metallic Signal first: a thinner deck makes the Supporter search likelier to hit.',
    },
  ],
  attacks: [
    // Undermine instead of Maximum Drilling when both Knock Out: the same Prize, and it discards 2 of their cards
    {
      pokemon: 'Mega Excadrill ex',
      attack: 'Undermine',
      use: 'prefer',
      onKnockOut: true,
      note: 'Same Knock Out, and it discards the top 2 cards of their deck.',
    },
    {
      pokemon: 'Genesect ex',
      attack: 'Protect Charge',
      use: 'only',
      when: { attacksTwice: true },
      note: 'Only against decks that attack twice: it reduces damage for the whole of their next turn.',
    },
    {
      pokemon: 'Drilbur',
      attack: 'Call for Family',
      // Drilbur never uses Call for Family (it attacks with Dig Claws instead)
      use: 'prefer',
      when: { all: [{ settingUp: true }, { benchHasRoom: true }] },
      note: 'Fills the Bench when the cards to do it are missing.',
    },
  ],
};
