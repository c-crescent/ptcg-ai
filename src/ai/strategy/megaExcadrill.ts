import type { Condition, DeckStrategy } from './types';

const petrel = ["Team Rocket's Petrel"];
/**
 * Against Dragapult, Fezandipiti ex is set up early to snipe with Cruel Arrow: while they still have a Dreepy or
 * Drakloak to come, or in play.
 */
const dreepyLine: Condition = { count: ['Dreepy', 'Drakloak'], in: 'remaining', of: 'opponent' };

/** None of these cards is in the bot's hand, play or deck: every copy is Prized or discarded (nothing recovers a Pokemon). */
const allGone = (card: string): Condition => ({
  all: ['hand', 'play', 'deck'].map((zone) => ({
    not: { count: card, in: zone as 'hand' },
  })),
});
/**
 * Mega Excadrill ex can't come into play until a Prize brings it: every copy of it, or every Drilbur, is Prized or in the
 * discard pile. Known from the first search of the deck on, as for a player.
 */
const excadrillGone: Condition = {
  all: [
    { searchedDeck: true },
    {
      any: [
        allGone('Mega Excadrill ex'),
        { all: [{ not: { count: 'Mega Excadrill ex', in: 'play' } }, allGone('Drilbur')] },
      ],
    },
  ],
};

/** Metallic Signal still finds an evolution of a Pokemon in play (or early on, of one to come). */
const signalFinds: Condition = {
  any: [
    { turn: { max: 3 } },
    ...[
      ['Beldum', 'Metang'],
      ['Metang', 'Metagross'],
      ['Drilbur', 'Mega Excadrill ex'],
    ].map(
      ([from, into]): Condition => ({
        all: [
          { count: from, in: 'play' },
          { count: into, in: 'deck' },
        ],
      }),
    ),
  ],
};

/**
 * Mega Excadrill, as described (the notes are the instructions' own words).
 *
 * The loop: find Precious Trolley as fast as possible (with Team Rocket's Petrel and the other searches) and
 * put out 3 Beldum, 1 Genesect ex and 1 or 2 Drilbur. Genesect ex finds the Metangs and the Excadrills; evolve to
 * Metang as fast as possible and begin attaching Energy (Metal Maker) to Excadrill, the main attacker.
 */
const excadrillPlan: DeckStrategy = {
  deck: 'Mega Excadrill',
  // "If Trolley cannot be found, fall back to Buddy-Buddy Poffin, Brock's Scouting (prefers to find Genesect +1),
  // and Drilbur's Call for Family attack to set up the ideal bench."
  opening: ['Precious Trolley', 'Buddy-Buddy Poffin', "Brock's Scouting"],
  goFirst: false,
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
      // Petrel, once the opening's cards are found: "prioritise non-supporters, then other supporters".
      { card: "Boss's Orders", from: petrel, first: true, when: { gustWouldKnockOut: true } },
      {
        card: 'Special Red Card',
        from: petrel,
        when: {
          all: [
            { prizesLeft: { max: 3 }, of: 'opponent' },
            { handSize: { min: 6 }, of: 'opponent' },
          ],
        },
      },
      {
        card: 'Jamming Tower',
        from: petrel,
        when: {
          all: [
            { not: { stadium: 'Jamming Tower' } },
            { count: { kind: 'Tool' }, in: 'play', of: 'opponent' },
          ],
        },
      },
      {
        card: 'Gravity Mountain',
        from: petrel,
        when: {
          all: [
            { not: { stadium: 'Gravity Mountain' } },
            { count: { kind: 'Stage 2 Pokemon' }, main: true, in: 'play', of: 'opponent' },
          ],
        },
      },
      {
        card: 'Energy Recycler',
        from: petrel,
        when: {
          all: [
            { count: 'Metal Energy', in: 'deck', max: 4 },
            { count: 'Metal Energy', in: 'discard' },
          ],
        },
      },
      {
        card: "Team Rocket's Watchtower",
        from: petrel,
        when: {
          all: [
            { not: { stadium: "Team Rocket's Watchtower" } },
            {
              count: { kind: 'Pokemon', type: 'Colorless', ability: true },
              in: 'remaining',
              of: 'opponent',
            },
          ],
        },
      },
      {
        card: ['Precious Trolley', 'Buddy-Buddy Poffin'],
        from: petrel,
        // (Not with 2 or fewer spaces and a Poffin in hand to fill them.)
        when: {
          all: [
            { benchHasRoom: true },
            {
              not: {
                all: [
                  { count: 'Buddy-Buddy Poffin', in: 'hand' },
                  { count: { kind: 'Pokemon' }, in: 'bench', min: 3 },
                ],
              },
            },
          ],
        },
      },
      { card: 'Pokégear 3.0', from: petrel },
    ],
  },
  // Genesect ex's search: two Metang (to get Metal Maker going), the first Excadrill, the third Metang, the second
  // Excadrill, then Metagross. A copy already in hand or in play takes its place, and the rest move up.
  evolutionSearch: [
    'Metang',
    'Metang',
    'Mega Excadrill ex',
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
    { card: 'Fezandipiti ex', when: dreepyLine },
    { card: 'Mega Excadrill ex', note: 'from Drilbur' },
    {
      card: 'Genesect ex',
      when: { all: [{ threatened: 'Genesect ex' }, signalFinds] },
      note: 'The opponent can Knock Out the first: a second takes over the search',
    },
    { card: 'Metang', note: 'the second Beldum' },
    { card: 'Metang', note: 'the third Beldum' },
    {
      card: 'Mega Excadrill ex',
      note: 'a second Drilbur when there is room; Call for Family fills the Bench too',
    },
  ],
  // "Excadrill main attacker, Metagross secondary, Fezandipiti to attack Benches."
  attackers: {
    main: ['Mega Excadrill ex'],
    secondary: ['Metagross', 'Fezandipiti ex'],
  },
  // "Build Excadrill to whatever benchmark is needed ... but use it to attack as soon as possible, because 90
  // damage is relevant early. Then load up a Metang on the Bench to prepare for Metagross later."
  buildMainFirst: true,
  lead: { card: 'Fezandipiti ex', when: dreepyLine },
  chargers: ['Metang'],
  // An unready Mega Excadrill ex is promoted when the hand's Energy plus Metal Maker should let it attack next turn.
  promoteUnreadyMain: true,
  // So is a Drilbur with Mega Excadrill ex in hand: a Beldum or Metang sent up instead has to be paid out of the way.
  promoteEvolving: true,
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
  // "Fezandipiti ex: bench it only after a Knock Out (draw 3)."
  benchOnly: [
    // One Genesect ex on the board is enough; a second only when the opponent could Knock Out the first (or the
    // Active would be alone). Neither once Metallic Signal has nothing left to find: it was 2 Prizes for no card.
    {
      card: 'Genesect ex',
      when: {
        any: [
          { all: [{ not: { count: 'Genesect ex', in: 'play' } }, signalFinds] },
          { all: [{ threatened: 'Genesect ex' }, signalFinds] },
          { not: { count: { kind: 'Pokemon' }, in: 'bench' } },
        ],
      },
    },
    { card: 'Fezandipiti ex', needed: true, when: dreepyLine },
    { card: 'Shaymin', when: { benchSnipers: true }, note: 'Flower Curtain against Bench damage' },
  ],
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
    {
      card: 'Jamming Tower',
      use: 'only',
      when: { count: { kind: 'Tool' }, in: 'play', of: 'opponent' },
      note: 'When their Tools matter',
    },
    // It shuffles up to 5 back, and was played for a single Energy with 13 still in the deck.
    {
      card: 'Energy Recycler',
      use: 'only',
      when: {
        any: [
          { count: 'Metal Energy', in: 'discard', min: 3 },
          { count: 'Metal Energy', in: 'deck', max: 4 },
        ],
      },
      note: 'With several Energy in the discard pile, or few left in the deck',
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
    // "Fez should be used to target Drakloaks, especially ones with Energy, then Dreepy, before the rest."
    {
      pokemon: 'Fezandipiti ex',
      attack: 'Cruel Arrow',
      use: 'prefer',
      targets: [{ card: 'Drakloak', energized: true }, { card: 'Drakloak' }, { card: 'Dreepy' }],
    },
    // Undermine instead of Maximum Drilling when both Knock Out: the same Prize, and it discards 2 of their cards
    {
      pokemon: 'Mega Excadrill ex',
      attack: 'Undermine',
      use: 'prefer',
      onKnockOut: true,
      note: 'Same Knock Out, and it discards the top 2 cards of their deck.',
    },
    // Genesect ex attacks whenever it has the Energy (owner, 2026-12-22; before: only against decks that attack twice).
    // It is no attacker of the plan, so none is sent to it: as a secondary one it took Energy from the Metang line, -1.4
    // ±1.7 vs Mega Lucario and -2.3 ±3.4 vs Mega Excadrill (20 games each, audit).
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

const notExcadrill = (name: string) => name !== 'Mega Excadrill ex';

/**
 * Mega Excadrill ex can't come (`excadrillGone`): the other attackers take over until a Prize brings the line back.
 * Genesect ex first: it is usually Active already, and Protect Charge does 150 for 3 Energy. Then Metagross, and
 * Fezandipiti ex on the Bench. Nothing is looked for that can't be played (owner's game 2243095236: Metallic Signal took
 * a Mega Excadrill ex with both Drilbur Prized, and the Energy was spread over three Metang). From that game's turn 1,
 * playouts won 8% with the plan above and 50% with this one; 2% with Fezandipiti ex but no attacks by Genesect ex
 * (docs/ai/mega-excadrill.md).
 */
const withoutExcadrill: DeckStrategy = {
  ...excadrillPlan,
  evolutionSearch: excadrillPlan.evolutionSearch?.filter(notExcadrill),
  board: [
    ...(excadrillPlan.board ?? []).filter((piece) => notExcadrill(piece.card)),
    { card: 'Fezandipiti ex', when: { not: dreepyLine } },
  ],
  attackers: { main: ['Genesect ex', 'Metagross', 'Fezandipiti ex'] },
  // (Both Fezandipiti ex may come down: holding it to one measured -3.7 ±2.5.)
  benchOnly: excadrillPlan.benchOnly?.filter((rule) => rule.card !== 'Fezandipiti ex'),
};

export const megaExcadrill: DeckStrategy = {
  ...excadrillPlan,
  later: { when: excadrillGone, plan: withoutExcadrill },
};
