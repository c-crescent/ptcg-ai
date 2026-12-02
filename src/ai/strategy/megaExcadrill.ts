import type { DeckStrategy } from './types';

const late = { late: true };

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
  // "3 Beldums, 1 Genesect, 1-2 Drilburs." Genesect first: it is what finds the evolutions, and what Brock's
  // Scouting is for.
  // (Final forms, as in the other decks: each claims its own line, so a Beldum is looked for and evolved into
  // Metang, a Drilbur is kept for Mega Excadrill ex.)
  board: [
    { card: 'Genesect ex' },
    { card: 'Metang', note: 'from Beldum: evolve as fast as possible, to start Metal Maker' },
    { card: 'Mega Excadrill ex', note: 'from Drilbur' },
    { card: 'Metang', count: 2, note: 'the other two Beldum' },
    {
      card: 'Mega Excadrill ex',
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
  attacks: [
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
      use: 'prefer',
      when: { all: [{ settingUp: true }, { benchHasRoom: true }] },
      note: 'Fills the Bench when the cards to do it are missing.',
    },
  ],
};
