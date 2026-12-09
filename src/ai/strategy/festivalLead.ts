import { exp } from '../exp';
import type { Condition, DeckStrategy } from './types';

const DIPPLIN = 'Dipplin';
const GROUNDS = 'Festival Grounds';
const GLADION = "Gladion's Final Battle";
/** The Pokemon with Festival Lead: Groove needs one Active, and Festival Grounds lets it attack twice. */
const LEADS = [DIPPLIN, 'Goldeen', 'Seaking'];

const inList = (cards: string[], zone: 'hand' | 'play' | 'deck' | 'discard'): Condition => ({
  count: cards,
  in: zone,
});

/** The opponent plays Dragapult ex: Rabsca's Spherical Shield stops its Bench spread, Shaymin's doesn't (Rule Box). */
const dragapult: Condition = { count: 'Dragapult ex', in: 'remaining', of: 'opponent' };
/** Shaymin is nowhere (not in hand, play, deck or discard pile): it is Prized, and Rabsca shields instead. */
const shayminPrized: Condition = {
  all: ['hand', 'play', 'deck', 'discard'].map((zone) => ({
    not: inList(['Shaymin'], zone as 'hand'),
  })),
};
const rabscaWanted: Condition = { any: [dragapult, shayminPrized] };

/** Festival Lead is lost to Legendary Pyroduct (Evolution Pokemon have no Abilities): worth replacing. */
const harmfulStadium: Condition = {
  all: [{ stadiumOwner: 'opponent' }, { stadium: 'Legendary Pyroduct' }],
};

/**
 * The user: Festival Grounds only when the second attack adds a Prize or a Knock Out, or to replace a harmful Stadium.
 * The switch plays it as soon as a Festival Lead Pokemon is Active instead (the deck's baseline plan for what the
 * second attack is worth, tested against holding it).
 */
const groundsWanted: Condition = {
  any: [
    harmfulStadium,
    { secondAttackAdds: true },
    {
      all: [
        { count: LEADS, in: 'active' },
        // Plays Festival Grounds as soon as a Festival Lead Pokemon is Active, not only when the second attack adds a Prize
        { exp: () => exp('festivalGroundsEarly') },
      ],
    },
  ],
};

/**
 * The routes that make Gladion's Final Battle the last card in hand. `size` is the hand each needs: the outlet, Gladion's
 * (or, for a fetch, nothing) and the cards it discards. Ultra Ball discards 2 and Secret Box 3, and both find nothing
 * (see `lastCard`) when Gladion's is already in hand. A fetch: Secret Box with Gladion's still in the deck discards 3
 * and finds it (one Supporter), leaving it the only card.
 */
const ROUTES = [
  { card: 'Ultra Ball', size: 4, fetch: false },
  { card: 'Secret Box', size: 5, fetch: false },
  { card: 'Secret Box', size: 4, fetch: true },
] as const;
type Route = (typeof ROUTES)[number];
/** The Knock Out needs Gladion's: it is in hand, or (a fetch) in the deck and not in hand. */
const needsGladion = (route: Route): Condition =>
  route.fetch
    ? { all: [{ lastCardFindable: GLADION }, { count: GLADION, in: 'hand', max: 0 }] }
    : { lastCardTakesPrizes: GLADION };
/** The hand is the right size for this route's outlet in hand now. */
const routeReady = (route: Route): Condition => ({
  all: [
    needsGladion(route),
    { count: route.card, in: 'hand' },
    { handSize: { min: route.size, max: route.size } },
  ],
});
/** One card short of that size, with the outlet in the deck: Boom Boom Groove finds it (the hand grows by one). */
const routeWanted = (route: Route): Condition => ({
  all: [
    needsGladion(route),
    { count: route.card, in: 'hand', max: 0 },
    { count: route.card, in: 'deck' },
    { handSize: { min: route.size - 1, max: route.size - 1 } },
  ],
});
const outletSearch: Condition = { any: ROUTES.map(routeWanted) };
/** Secret Box fetching Gladion's: the route in progress (the hand is empty by then). */
const fetching: Condition = {
  all: [{ lastCardFindable: GLADION }, { count: GLADION, in: 'hand', max: 0 }],
};

/** A settled Grookey with no Thwackey in hand to evolve it. */
const grookeyWaiting: Condition = {
  all: [
    { count: 'Grookey', in: 'settled' },
    { count: 'Thwackey', in: 'hand', max: 0 },
  ],
};

/**
 * Festival Lead, from the bootstrap Q&A (2026-12-09, see docs/ai/festival-lead.md): Dipplin's Do the Wave (20 for each
 * Benched Pokemon) is the one-hit Knock Out, Festival Grounds makes a Knock Out's second attack, Thwackey's Boom Boom
 * Groove tutors from a Festival Lead Active.
 */
export const festivalLead: DeckStrategy = {
  deck: 'Festival Lead',
  plan:
    "Dipplin (Do the Wave) Knocks Out in one hit, with Gladion, Kieran, Brave Bangle or a Boss's Orders gust only for " +
    'a Knock Out. A Festival Lead Pokemon stays Active so Thwackey searches every turn; Goldeen with an Air Balloon ' +
    'takes over after a Knock Out. Festival Grounds only when the second attack adds a Prize.',
  goFirst: true,
  // The user: 3 Thwackey, 2 Festival Lead lines, and Shaymin (Slowking, Mega Excadrill) or Rabsca (Dragapult, or when
  // Shaymin is Prized). Against other decks whichever takes less room: Shaymin (a single Basic).
  board: [
    { card: DIPPLIN },
    { card: 'Thwackey', count: 3 },
    { card: 'Goldeen' },
    { card: 'Rabsca', when: rabscaWanted },
    { card: 'Shaymin', when: { not: rabscaWanted } },
  ],
  // The user: the Bench is filled beyond the board only when this turn's Do the Wave needs it for a Knock Out (any
  // Prize count: the deck aims at a one-hit Knock Out, and a Bench spot frees up easily).
  benchForKnockOut: {
    cards: ['Applin', 'Grookey', 'Goldeen', 'Rellor', 'Shaymin'],
    upTo: 4,
    minPrizes: 1,
    when: { count: DIPPLIN, in: 'active' },
  },
  attackers: { main: [DIPPLIN], secondary: ['Seaking', 'Goldeen'] },
  // The user: Dipplin stays Active, replaced on a Knock Out only. Goldeen, Seaking and Thwackey may retreat.
  noRetreat: [DIPPLIN],
  lastCard: GLADION,
  // A lone Active still gets the held Rellor or Shaymin: a Bench-out loses the game (smoke game 0 held Rellor and lost).
  benchWhenAlone: true,
  benchOnly: [
    {
      card: 'Rellor',
      when: rabscaWanted,
      note: 'The user: the Rabsca line only when it is the one that shields',
    },
    {
      card: 'Shaymin',
      when: { not: rabscaWanted },
      note: 'The user: Shaymin or Rabsca by matchup',
    },
  ],
  priorities: {
    // The user: Goldeen is the ideal start (Air Balloon: the free swap into Groove after a Knock Out). Going second,
    // the Dragon Applin (Find a Friend) starts.
    setupActive: [
      { card: 'Goldeen' },
      { card: { attack: 'Find a Friend' }, when: { goingFirst: false } },
      { card: 'Applin' },
      { card: 'Grookey' },
      { card: 'Shaymin' },
      { card: 'Rellor' },
    ],
    // A Dipplin that is ready comes up after a Knock Out; Goldeen (Groove, free swap) otherwise.
    promote: [{ card: DIPPLIN }, { card: 'Goldeen' }, { card: 'Seaking' }],
    // The user: Boom Boom Groove takes, in order, Thwackey for every Grookey that can evolve, the first Dipplin line,
    // Energy, Festival Grounds, what the Knock Out needs, then more setup (Poffin, Lillie's, Air Balloon).
    search: [
      // The user: Groove can find the Ultra Ball or Secret Box that trims the hand for Gladion's.
      ...ROUTES.map((route) => ({
        card: route.card,
        from: ['Boom Boom Groove'],
        first: true,
        when: routeWanted(route),
      })),
      // The user: Secret Box also searches for Gladion's (a Supporter): the chain's last card.
      { card: GLADION, from: ['Secret Box'], first: true, when: fetching },
      // The user: along with it the Stadium, Poffin to set up more, Poke Pad for the attacker and Brave Bangle for the
      // boost, each only when it will be played out (Gladion's needs the hand empty).
      {
        card: 'Brave Bangle',
        from: ['Secret Box'],
        when: {
          all: [
            fetching,
            { count: DIPPLIN, in: 'active' },
            { count: { kind: 'Pokemon', ex: true }, in: 'active', of: 'opponent' },
            { count: 'Brave Bangle', in: 'play', max: 0 },
          ],
        },
      },
      {
        card: GROUNDS,
        from: ['Secret Box'],
        when: { all: [fetching, groundsWanted, { not: { stadium: GROUNDS } }] },
      },
      {
        card: 'Buddy-Buddy Poffin',
        from: ['Secret Box'],
        when: { all: [fetching, { benchSpace: { min: 1 } }] },
      },
      {
        card: 'Poké Pad',
        from: ['Secret Box'],
        when: {
          all: [
            fetching,
            { count: 'Applin', in: 'settled' },
            { count: DIPPLIN, in: 'play', max: 0 },
            { count: DIPPLIN, in: 'hand', max: 0 },
          ],
        },
      },
      { card: DIPPLIN, from: ['Poké Pad'], when: { count: 'Applin', in: 'settled' } },
      { card: 'Thwackey', from: ['Boom Boom Groove'], when: grookeyWaiting },
      { card: DIPPLIN, from: ['Boom Boom Groove'], when: { count: 'Applin', in: 'play' } },
      {
        card: 'Applin',
        from: ['Boom Boom Groove'],
        when: { count: ['Applin', DIPPLIN], in: 'play', max: 0 },
      },
      { card: { kind: 'Basic Energy' }, from: ['Boom Boom Groove'] },
      { card: GROUNDS, from: ['Boom Boom Groove'], when: { count: GROUNDS, in: 'hand', max: 0 } },
      { card: 'Brave Bangle', from: ['Boom Boom Groove'], when: { knocksOutWith: 'Brave Bangle' } },
      {
        card: ["Boss's Orders"],
        from: ['Boom Boom Groove'],
        when: { knocksOutWith: "Boss's Orders" },
      },
      { card: ['Kieran'], from: ['Boom Boom Groove'], when: { knocksOutWith: 'Kieran' } },
      { card: [GLADION], from: ['Boom Boom Groove'], when: { knocksOutWith: GLADION } },
      {
        card: ['Buddy-Buddy Poffin', "Lillie's Determination", 'Air Balloon'],
        from: ['Boom Boom Groove'],
      },
    ],
    // The user: Gladion's needs a last-card hand and Ultra Ball (which can find nothing) empties it, so both stay.
    keep: [
      { card: GLADION },
      { card: ['Ultra Ball', 'Secret Box'], when: { lastCardFindable: GLADION } },
    ],
    // The user: dead cards by matchup (the shield not in use, the 4th Thwackey), and Lillie's once set up.
    discard: [
      { card: ['Rabsca', 'Rellor'], when: { not: rabscaWanted } },
      { card: 'Shaymin', when: rabscaWanted },
      { card: 'Thwackey', when: { count: 'Thwackey', in: 'play', min: 3 } },
      { card: "Lillie's Determination", when: { not: { settingUp: true } } },
    ],
  },
  attach: [
    // The user: Goldeen holds the Air Balloon (a free swap into Groove after Dipplin falls).
    { card: 'Air Balloon', to: 'Goldeen' },
    // Brave Bangle (+30 to an Active ex) on the Pokemon that hits: for a Knock Out on an ex.
    {
      card: 'Brave Bangle',
      to: [DIPPLIN, 'Seaking'],
      when: { count: { kind: 'Pokemon', ex: true }, in: 'active', of: 'opponent' },
    },
    { card: 'Growing Grass Energy', to: DIPPLIN, upTo: 1 },
    { card: { kind: 'Energy' }, to: DIPPLIN, upTo: 2 },
    { card: { kind: 'Energy' }, to: ['Seaking', 'Goldeen'], upTo: 2 },
  ],
  uses: [
    {
      card: GROUNDS,
      use: 'only',
      when: groundsWanted,
      note: 'The user: only when the second attack adds a Prize or a Knock Out, or to replace a harmful Stadium',
    },
    // The user: Gladion's, Kieran and Boss's Orders only for a Knock Out; Supporters, so one a turn.
    { card: [GLADION, 'Kieran', "Boss's Orders"], use: 'forKnockOut' },
    // The user: Gladion's must be the last card in hand. The hand is played out, then Ultra Ball (discards 2) or Secret
    // Box (discards 3) takes the last cards and finds nothing (see `lastCard`), then Gladion's. Held for it: exactly
    // Gladion's, the outlet and the cards it discards, and no Energy still unattached (the turn's attachment is first).
    ...(['Ultra Ball', 'Secret Box'] as const).map((card) => ({
      card,
      use: 'only' as const,
      when: {
        all: [
          { any: ROUTES.filter((route) => route.card === card).map(routeReady) },
          { supporterPlayed: false },
          {
            any: [
              { energyAttached: true },
              { count: { kind: 'Energy' as const }, in: 'hand' as const, max: 0 },
            ],
          },
        ],
      } satisfies Condition,
      note: `The user: ${card} is kept to empty the hand for Gladion's Final Battle`,
    })),
    // The user: Groove can wait until after Gladion's, to find what the Knock Out still needs (Energy, Brave Bangle, a
    // Stadium: not a Supporter, Gladion's is this turn's). Not while it would find the outlet that trims the hand.
    {
      card: 'Thwackey',
      use: 'never',
      when: {
        all: [
          // Gladion's in hand, or Secret Box in hand to fetch it
          {
            any: [
              { lastCardTakesPrizes: GLADION },
              { all: [{ lastCardFindable: GLADION }, { count: 'Secret Box', in: 'hand' }] },
            ],
          },
          { not: outletSearch },
          // Groove waits until after Gladion's (it would add a card to the hand Gladion's needs empty)
          { exp: () => exp('festivalGrooveAfterGladion') },
        ],
      },
      note: "The user: Boom Boom Groove after Gladion's Final Battle",
    },
  ],
  attacks: [
    // The user: Seaking only for a Knock Out, or when the setup is going badly (a short Bench).
    {
      pokemon: 'Seaking',
      attack: 'Rapid Draw',
      use: 'only',
      when: { any: [{ attackTakes: { min: 1 } }, { benchSpace: { min: 3 } }] },
    },
  ],
};
