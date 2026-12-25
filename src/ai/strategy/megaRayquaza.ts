import type { Condition, DeckStrategy } from './types';

const missing = (card: string): Condition => ({
  all: [
    { count: card, in: 'play', max: 0 },
    { count: card, in: 'hand', max: 0 },
    { count: card, in: 'deck' },
  ],
});
/** Cyrano's three: Latias, Talonflame, Ho-Oh. */
const cyranoWanted: Condition = {
  any: ['Latias ex', 'Talonflame ex', "Ethan's Ho-Oh ex"].map(missing),
};
const talonflameUp: Condition = { energyOn: 'Talonflame ex', min: 2 };
/** Talon Hunt's 150 Knocks Out every attacker they have. */
const smallDeck: Condition = { not: { opponentMainHp: { min: 151 } } };
const rayquazaWanted: Condition = {
  all: [
    {
      any: [
        { not: smallDeck },
        { count: 'Talonflame ex', in: 'discard', min: 3 },
        // With no Kangaskhan it is the Mega that lets Talonflame in.
        {
          all: [
            { count: 'Mega Kangaskhan ex', in: 'play', max: 0 },
            { count: 'Mega Kangaskhan ex', in: 'hand', max: 0 },
          ],
        },
      ],
    },
    // The second waits until the first is gone or badly hurt.
    {
      any: [
        { count: 'Mega Rayquaza ex', in: 'play', max: 0 },
        { damageOn: 'Mega Rayquaza ex', min: 140 },
      ],
    },
  ],
};
const attackerOut: Condition = { count: ['Talonflame ex', 'Mega Rayquaza ex'], in: 'play' };
/** Something Cyrano would fetch that is wanted. */
const cyranoUseful: Condition = {
  any: [
    cyranoWanted,
    missing('Mega Kangaskhan ex'),
    { all: [missing('Mega Rayquaza ex'), rayquazaWanted] },
  ],
};
/** Something Ultra Ball would fetch that is wanted now. */
const ultraBallUseful: Condition = {
  any: [
    cyranoUseful,
    { all: [{ knockedOutLastTurn: true }, missing('Fezandipiti ex')] },
    // Meowth ex for a Supporter, with none to play.
    {
      all: [
        { supporterPlayed: false },
        { count: { kind: 'Supporter' }, in: 'hand', max: 0 },
        missing('Meowth ex'),
        // (Last-Ditch Catch is off under Team Rocket's Watchtower.)
        { not: { stadium: "Team Rocket's Watchtower" } },
      ],
    },
  ],
};
const evolutionAbility: Condition = {
  count: { kind: 'Evolution Pokemon', ability: true },
  in: 'play',
  of: 'opponent',
};
const bigHand: Condition = { handSize: { min: 5 }, of: 'opponent' };
const BLOWTORCH_TARGETS = ["Hero's Cape", 'Legacy Energy'];
/** The Stadiums that hurt this deck (Gravity Mountain: Talonflame ex is a Stage 2). */
const harmfulStadium: Condition = {
  any: [{ stadium: "Team Rocket's Watchtower" }, { stadium: 'Gravity Mountain' }],
};

/** Mega Rayquaza, as described by the user (2026-12-07): see docs/ai/mega-rayquaza.md. */
export const megaRayquaza: DeckStrategy = {
  deck: 'Mega Rayquaza',
  plan: 'Kangaskhan draws, Talonflame attacks first, Storm Emerald counts every Energy in play.',
  goFirst: true,
  board: [
    { card: 'Mega Kangaskhan ex' },
    { card: 'Latias ex' },
    { card: 'Talonflame ex' },
    { card: "Ethan's Ho-Oh ex" },
    { card: 'Mega Rayquaza ex', when: rayquazaWanted },
    { card: 'Talonflame ex' },
  ],
  attackers: { main: ['Talonflame ex'], secondary: ['Mega Rayquaza ex'] },
  swapWhenDamaged: ['Mega Rayquaza ex'],
  benchOnly: [
    { card: 'Mega Rayquaza ex', when: rayquazaWanted },
  ],
  // One Talonflame ex first, then Mega Rayquaza ex, before a second Talonflame.
  lead: [
    { card: 'Talonflame ex', when: { not: talonflameUp } },
    { card: 'Mega Rayquaza ex', when: talonflameUp },
  ],
  // Lightning by hand, so Fire stays for Golden Flame. Kangaskhan only when there is no attacker.
  manualAttach: {
    first: 'Lightning Energy',
    spare: ['Mega Rayquaza ex', 'Talonflame ex', 'Mega Kangaskhan ex'],
    // Golden Flame waits for the turn's Energy, and Energy Switch and Storm Emerald use what is on Ho-Oh: turns ended with
    // five Energy in hand and a Mega Froslass ex across (seed 141000 vs Starmie Froslass, turn 7).
    flood: { card: 'Fire Energy', to: "Ethan's Ho-Oh ex", held: 3 },
  },
  // Hero's Cape on the 3-Prize attacker, else on whoever is Active: it stayed in hand all game with no rule for it.
  attach: [
    { card: "Hero's Cape", to: 'Mega Rayquaza ex', upTo: 1 },
    { card: "Hero's Cape", to: 'Talonflame ex', spot: 'active', upTo: 1 },
    { card: "Hero's Cape", to: 'Mega Kangaskhan ex', spot: 'active', upTo: 1 },
  ],
  energySwitch: true,
  energyForKnockOut: true,
  hitLine: true,
  switchForKnockOut: true,
  playsHandDown: 'discards',
  // Latias ex benched for its free retreat, so a charged attacker behind a stuck Active comes up.
  benchForKnockOut: {
    cards: ['Latias ex'],
    when: { count: 'Latias ex', in: 'play', max: 0 },
    minPrizes: 1,
  },
  drawer: 'Mega Kangaskhan ex',
  uses: [
    {
      card: "Ethan's Ho-Oh ex",
      use: 'only',
      when: {
        any: [
          { energyAttached: true },
          {
            all: [
              {
                count: ['Talonflame ex', 'Mega Rayquaza ex', 'Mega Kangaskhan ex'],
                in: 'play',
                max: 0,
              },
              { count: 'Lightning Energy', in: 'hand' },
            ],
          },
        ],
      },
      note: 'the user: Golden Flame after the manual attachment, or with no one for it and Lightning to keep',
    },
    { card: 'Ultra Ball', use: 'only', when: ultraBallUseful },
    // With Kangaskhan stuck behind the Active and next to nothing else in hand, Latias ex is worth any two cards: the turn
    // passed with Hero's Cape, Boss's Orders and an Ultra Ball (seed 141003, turn 4, three opponents).
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: {
        all: [missing('Latias ex'), { count: 'Mega Kangaskhan ex', in: 'bench' }, { handSize: { max: 3 } }, { count: { kind: 'Energy' }, in: 'hand', max: 0 }],
      },
    },
    { card: 'Cyrano', use: 'only', when: cyranoUseful },
    { card: 'Cyrano', use: 'prefer', when: cyranoWanted },
    { card: 'Crispin', use: 'only', when: attackerOut, note: 'the user: not with no attacker out' },
    { card: 'Crispin', use: 'prefer', when: { not: cyranoWanted } },
    { card: 'Special Red Card', use: 'only', when: bigHand },
    { card: 'Judge', use: 'only', when: { any: [bigHand, { newHandBetter: true }] } },
    {
      card: 'Judge',
      use: 'prefer',
      when: {
        all: [
          bigHand,
          { not: cyranoWanted },
          { not: { all: [{ canPlay: 'Crispin' }, attackerOut] } },
        ],
      },
    },
    {
      card: 'Legendary Pyroduct',
      use: 'only',
      when: { any: [{ stadiumOwner: 'opponent' }, evolutionAbility] },
    },
    {
      card: 'Blowtorch',
      use: 'only',
      when: { any: [harmfulStadium, { count: BLOWTORCH_TARGETS, in: 'play', of: 'opponent' }] },
    },
  ],
  attacks: [
    {
      pokemon: "Ethan's Ho-Oh ex",
      attack: 'Shining Feathers',
      use: 'only',
      when: { attackTakes: { min: 1 } },
      note: 'the user: never unless it Knocks Out',
    },
  ],
  priorities: {
    setupActive: [{ card: 'Mega Kangaskhan ex' }],
    search: [
      {
        card: 'Crispin',
        from: ['Talon Hunt'],
        upTo: 1,
        first: true,
        when: { energySetsUpKnockOut: 'Crispin' },
      },
      {
        card: 'Energy Switch',
        from: ['Talon Hunt'],
        first: true,
        when: { energySetsUpKnockOut: 'Energy Switch' },
      },
      { card: 'Legendary Pyroduct', from: ['Talon Hunt'], when: evolutionAbility },
      // With no Pokemon missing, Crispin builds Mega Rayquaza ex even short of a Knock Out.
      {
        card: 'Crispin',
        from: ['Talon Hunt'],
        upTo: 1,
        when: {
          all: [{ not: cyranoUseful }, { not: { energyOn: 'Mega Rayquaza ex', min: 3 } }],
        },
      },
      { card: "Boss's Orders", from: ['Talon Hunt'], upTo: 1 },
      // In play already, it can't be played again.
      { card: 'Legendary Pyroduct', upTo: 0, when: { stadium: 'Legendary Pyroduct' } },
      // No other Talonflame ex while one is still waiting on the Bench.
      { card: 'Talonflame ex', upTo: 0, when: { count: 'Talonflame ex', in: 'bench' } },
      // The user: the missing Pokemon (Rayquaza), not Meowth ex.
      { card: 'Meowth ex', from: ['Talon Hunt'], upTo: 0 },
      // (No Last-Ditch Catch under Team Rocket's Watchtower.)
      { card: 'Meowth ex', upTo: 0, when: { stadium: "Team Rocket's Watchtower" } },
    ],
    keep: [{ card: 'Mega Rayquaza ex' }, { card: 'Fire Energy' }],
    discard: [
      {
        card: 'Blowtorch',
        when: {
          all: [
            { listKnown: true },
            {
              not: {
                count: [...BLOWTORCH_TARGETS, "Team Rocket's Watchtower", 'Gravity Mountain'],
                in: 'remaining',
                of: 'opponent',
              },
            },
          ],
        },
      },
    ],
  },
};
