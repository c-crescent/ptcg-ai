import type { Condition, DeckStrategy, Preference } from './types';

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
/**
 * Set up enough that Lillie's isn't worth the Gladion's it would shuffle away (the user): 2 Thwackey and 2 Festival Lead
 * Pokemon in play, short of the full `board`.
 */
const setUpEnough: Condition = {
  all: [
    { count: 'Thwackey', in: 'play', min: 2 },
    { count: LEADS, in: 'play', min: 2 },
  ],
};
const gladionHeld: Condition = { count: GLADION, in: 'hand' };
const rabscaWanted: Condition = { any: [dragapult, shayminPrized] };
/**
 * Shaymin's Flower Curtain matters against a Bench sniper (Slowking; Fezandipiti ex's Cruel Arrow in Mega Excadrill's list,
 * charged or not). Elsewhere (Mega Lucario never hits the Bench) it is only a body for the Bench: Poké Pad takes an Applin.
 */
const shayminMatters: Condition = {
  any: [{ benchSnipers: true }, { count: 'Fezandipiti ex', in: 'remaining', of: 'opponent' }],
};

/**
 * The opponent's attackers damage the Bench every turn (Starmie Froslass, Slowking): Shaymin comes first of all. (2026-12-24:
 * 419 and 667 Benched Pokemon fell to their attacks in 300 games each. Shaymin first: 29% -> 64% against Slowking, 100 paired games.)
 */
const benchHit: Condition = {
  all: [{ benchSnipers: true }, { not: rabscaWanted }],
};
/** That Shaymin is still to be found, with a place for it. */
const shayminFirst: Condition = {
  all: [
    { count: 'Shaymin', in: 'play', max: 0 },
    { count: 'Shaymin', in: 'hand', max: 0 },
    { benchSpace: { min: 1 } },
    benchHit,
  ],
};

/** Festival Lead is lost to Legendary Pyroduct (Evolution Pokemon have no Abilities): worth replacing. */
const harmfulStadium: Condition = {
  all: [{ stadiumOwner: 'opponent' }, { stadium: 'Legendary Pyroduct' }],
};

/**
 * Festival Grounds when the second attack adds a Prize or a Knock Out, to replace a harmful Stadium, before Lillie's,
 * and as soon as a Festival Lead Pokemon is Active.
 */
const lilliesNext: Condition = {
  all: [{ count: "Lillie's Determination", in: 'hand' }, { supporterPlayed: false }],
};
/** Their Risky Ruins puts 2 counters on each Basic about to be benched: Festival Grounds replaces it first. */
const ruinsFirst: Condition = {
  all: [
    { stadium: 'Risky Ruins' },
    { benchSpace: { min: 1 } },
    { count: ['Buddy-Buddy Poffin', 'Applin', 'Grookey', 'Goldeen', 'Shaymin'], in: 'hand' },
  ],
};
const groundsWanted: Condition = {
  any: [
    harmfulStadium,
    ruinsFirst,
    // Before Lillie's Determination: out of the hand, it isn't shuffled back into the deck (a thinner deck).
    lilliesNext,
    { secondAttackAdds: true },
    // Gladion's Final Battle (+80) on both attacks: the Knock Out needs the Stadium too (Mega Lucario ex: 340 HP).
    { lastCardTakesPrizes: GLADION },
    { count: LEADS, in: 'active' },
  ],
};

/**
 * The routes that make Gladion's Final Battle the last card in hand. `size` is the hand each needs: the outlet, Gladion's
 * (or, for a fetch, nothing) and the cards it discards. Ultra Ball discards 2 and Secret Box 3, and both find nothing
 * (see `lastCard`) when Gladion's is already in hand. A fetch: Secret Box with Gladion's still in the deck discards 3
 * and finds it (one Supporter), leaving it the only card.
 */
const ROUTES = [
  { card: 'Ultra Ball', size: 4, fetch: false, chain: false },
  { card: 'Secret Box', size: 5, fetch: false, chain: false },
  { card: 'Secret Box', size: 4, fetch: true, chain: false },
  // The user: Secret Box (discards 3) finds the Ultra Ball (discards 2): 4 or 5 dead cards, Gladion's and the Box make 6 or
  // 7. With 4, the Box also takes a Stadium, one more card for the Ultra Ball to discard.
  { card: 'Secret Box', size: 6, fetch: false, chain: true },
  { card: 'Secret Box', size: 7, fetch: false, chain: true },
] as const;
type Route = (typeof ROUTES)[number];
/** Gladion's in hand and a Festival Lead line out against an ex: the Knock Out is the plan, though not yet in reach (a lookahead). */
const gladionLine: Condition = {
  all: [
    { count: GLADION, in: 'hand' },
    { count: [DIPPLIN, 'Applin'], in: 'play' },
    { count: { kind: 'Pokemon', ex: true }, in: 'active', of: 'opponent' },
  ],
};
/** The Knock Out needs Gladion's: it is in hand, or (a fetch) in the deck and not in hand. */
const needsGladion = (route: Route): Condition =>
  route.fetch
    ? { all: [{ lastCardFindable: GLADION }, { count: GLADION, in: 'hand', max: 0 }] }
    : route.chain
      ? gladionLine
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
    // Whatever else is played this turn, the cards left are what the outlet discards: Ultra Ball 2, Secret Box 3.
    {
      deadHand: {
        min: route.size - (route.fetch ? 1 : 2),
        max: route.size - (route.fetch ? 1 : 2),
      },
    },
  ],
});
/**
 * A line with its evolution in hand and no Basic in play to take it (a Thwackey with no Grookey, a Dipplin with no
 * Applin), or with nothing of it in play at all: Poké Pad finds the Basic (Mega Lucario game 60 turn 1 held Poké Pad with
 * a Thwackey in hand and no Grookey; game 57 turn 4 held two with a lone Goldeen Benched).
 */
const grookeyLacking: Condition = {
  all: [
    { count: 'Grookey', in: 'play', max: 0 },
    {
      any: [
        { count: 'Thwackey', in: 'hand' },
        { count: 'Thwackey', in: 'play', max: 0 },
      ],
    },
  ],
};
const applinLacking: Condition = {
  all: [
    { count: 'Applin', in: 'play', max: 0 },
    {
      any: [
        { count: DIPPLIN, in: 'hand' },
        { count: DIPPLIN, in: 'play', max: 0 },
      ],
    },
  ],
};

/** A settled Grookey with no Thwackey in hand to evolve it. */
const grookeyWaiting: Condition = {
  all: [
    { count: 'Grookey', in: 'settled' },
    { count: 'Thwackey', in: 'hand', max: 0 },
  ],
};

/** Fewer than 2 Applin and Dipplin in play, and none in hand: a second line, so the next attacker waits behind the first. */
const secondLine: Condition = {
  all: [
    { count: ['Applin', DIPPLIN], in: 'play', max: 1 },
    { count: 'Applin', in: 'hand', max: 0 },
    { benchSpace: { min: 1 } },
  ],
};
/** Nothing on the Bench could lead (or grow into a Lead) once the Active is Knocked Out, and none is in hand. */
const leadBehind: Condition = {
  all: [
    { count: [...LEADS, 'Applin'], in: 'bench', max: 0 },
    { count: ['Goldeen', 'Applin'], in: 'hand', max: 0 },
    { benchSpace: { min: 1 } },
  ],
};
/**
 * A Goldeen Active since last turn, with an Energy and no attack: the Seaking found now uses Rapid Draw this turn (60 and 2
 * cards, twice with Festival Grounds). Dragapult game 5 turn 6 ended with a Grass Energy and an Ultra Ball in hand.
 */
const seakingAttacks: Condition = {
  all: [
    { count: 'Goldeen', in: 'active' },
    { count: 'Goldeen', in: 'settled' },
    // (Not the Growing Grass Energy, which the attach rule keeps for Dipplin and Applin.)
    { any: [{ count: 'Grass Energy', in: 'hand' }, { energyOn: 'Goldeen' }] },
    { count: 'Seaking', in: 'hand', max: 0 },
    { count: 'Seaking', in: 'deck' },
    // (The Dipplin for a settled Applin comes first: taking the Seaking over it lost 12 to 19 points a play.)
    {
      not: {
        all: [
          { count: 'Applin', in: 'settled' },
          { count: DIPPLIN, in: 'hand', max: 0 },
        ],
      },
    },
  ],
};
/** Ultra Ball for the Shaymin: only with no Poké Pad to find it for nothing. */
const shayminBall: Condition = { all: [{ count: 'Poké Pad', in: 'hand', max: 0 }, shayminFirst] };
/** Ultra Ball for it: only with no Poké Pad to find it for nothing. */
const seakingBall: Condition = { all: [{ count: 'Poké Pad', in: 'hand', max: 0 }, seakingAttacks] };
/** What Poké Pad is for: a Dipplin for a settled Applin, a Thwackey for a waiting Grookey, a first Lead, or a missing Basic. */
const padFinds: Condition = {
  any: [
    {
      all: [
        { count: 'Applin', in: 'settled' },
        { count: DIPPLIN, in: 'hand', max: 0 },
      ],
    },
    grookeyWaiting,
    { count: LEADS, in: 'play', max: 0 },
    grookeyLacking,
    applinLacking,
    seakingAttacks,
    shayminFirst,
    secondLine,
    leadBehind,
  ],
};
/** Buddy-Buddy Poffin with room on the Bench: played before Secret Box or Ultra Ball could discard it. */
const poffinFirst: Condition = {
  all: [{ count: 'Buddy-Buddy Poffin', in: 'hand' }, { benchSpace: { min: 1 } }],
};
/** Night Stretcher in hand for an evolution that comes down this turn: Secret Box paid with it (Dragapult seed 230001, turn 10). */
const stretcherFirst: Condition = {
  all: [
    { count: 'Night Stretcher', in: 'hand' },
    {
      any: ([[DIPPLIN, 'Applin'], ['Thwackey', 'Grookey']] as const).map(
        ([card, basic]): Condition => ({
          all: [
            { count: card, in: 'discard' },
            { count: card, in: 'hand', max: 0 },
            { count: basic, in: 'settled' },
          ],
        }),
      ),
    },
  ],
};
/** A Basic in hand that the board still wants, with room for it: Secret Box paid with a Grookey (Starmie Froslass seed 230007, turn 4). */
const basicFirst: Condition = {
  all: [
    { benchSpace: { min: 1 } },
    // (With no more than 3 cards left to pay with, the turn's Energy would go in its place.)
    { handSize: { min: 6 } },
    {
      any: [
        { all: [{ count: 'Applin', in: 'hand' }, { count: ['Applin', DIPPLIN], in: 'play', max: 1 }] },
        { all: [{ count: 'Grookey', in: 'hand' }, { count: ['Grookey', 'Thwackey'], in: 'play', max: 2 }] },
        { all: [{ count: 'Goldeen', in: 'hand' }, { count: ['Goldeen', 'Seaking'], in: 'play', max: 0 }] },
      ],
    },
  ],
};
/** A poor start: the board has gaps and the hand can pay Secret Box's 3 discards, with Gladion's not needing it. */
const poorStart: Condition = {
  all: [
    { settingUp: true },
    { handSize: { min: 4 } },
    { not: { lastCardTakesPrizes: GLADION } },
    // (Not over what can be played first: Starmie Froslass game 190 turn 1 discarded two Poffin and a Poké Pad for it.)
    {
      not: {
        any: [
          poffinFirst,
          { all: [{ count: 'Poké Pad', in: 'hand' }, padFinds] },
          { count: 'Bug Catching Set', in: 'hand' },
          stretcherFirst,
          basicFirst,
        ],
      },
    },
  ],
};
/** A Festival Lead is Active and a Grookey waits with no Thwackey anywhere: a Thwackey found now can Groove this turn. */
const grooveLacking: Condition = {
  all: [
    { count: LEADS, in: 'active' },
    { count: 'Grookey', in: 'settled' },
    { count: 'Thwackey', in: 'play', max: 0 },
    { count: 'Thwackey', in: 'hand', max: 0 },
    { count: 'Thwackey', in: 'deck' },
  ],
};
/** A Festival Lead is Active and a settled Grookey waits for a Thwackey: one that Poké Pad finds Grooves this turn. */
const padGrooves: Condition = {
  all: [
    { count: LEADS, in: 'active' },
    { count: 'Grookey', in: 'settled' },
    { count: 'Thwackey', in: 'hand', max: 0 },
    { count: 'Thwackey', in: 'deck' },
  ],
};
/**
 * The Active Applin has its Energy (on it, or in hand) and a Bench to count, and only the Dipplin is missing: found now,
 * it attacks this turn. (Poké Pad finds it for nothing when there is one.)
 */
const dipplinAttacks: Condition = {
  all: [
    { count: 'Applin', in: 'active' },
    { count: 'Applin', in: 'settled' },
    { count: { kind: 'Pokemon' }, in: 'bench', min: 2 },
    { any: [{ count: { kind: 'Energy' }, in: 'hand' }, { energyOn: 'Applin' }] },
    { count: [DIPPLIN, 'Poké Pad'], in: 'hand', max: 0 },
    { count: DIPPLIN, in: 'deck' },
  ],
};
/** The Active is no Festival Lead and one waits on the Bench: an Air Balloon swaps it in, and Groove runs this turn. */
const balloonFrees: Condition = {
  all: [
    { count: LEADS, in: 'active', max: 0 },
    { count: LEADS, in: 'bench' },
    { count: 'Air Balloon', in: 'hand', max: 0 },
  ],
};
/** The Knock Out is covered and Gladion's is in hand with no outlet: the rest of the turn thins the hand for next turn. */
const burning: Condition = {
  all: [
    { canKnockOut: 'any' },
    { count: GLADION, in: 'hand' },
    { count: ['Ultra Ball', 'Secret Box'], in: 'hand', max: 0 },
  ],
};
const outletSearch: Condition = { any: ROUTES.map(routeWanted) };
/** Secret Box fetching Gladion's: the route in progress (the hand is empty by then). */
const fetching: Condition = {
  all: [{ lastCardFindable: GLADION }, { count: GLADION, in: 'hand', max: 0 }],
};

/** A Dipplin attacks from the Active, none is on the Bench or in hand, and an Applin there can evolve now. */
const nextAttackerWanted: Condition = {
  all: [
    { count: DIPPLIN, in: 'active' },
    { count: 'Applin', in: 'settled' },
    { count: DIPPLIN, in: 'bench', max: 0 },
    { count: DIPPLIN, in: 'hand', max: 0 },
  ],
};

/** No Festival Lead Pokemon in play: Groove (a Thwackey needs one Active) is shut off until one is found. */
const noLead: Condition = { count: [...LEADS], in: 'play', max: 0 };
/** Ultra Ball for one, once the free searches are played (game 29 turn 2 discarded Poké Pad and Bug Catching Set for a Goldeen). */
const ballForLead: Condition = {
  all: [
    noLead,
    // (Not with a Dipplin in hand for an Applin in play: it is the Lead next turn, and Ultra Ball discarded it.)
    {
      not: {
        all: [
          { count: 'Applin', in: 'play' },
          { count: DIPPLIN, in: 'hand' },
        ],
      },
    },
    // (Nor with so few cards that it would discard the Lillie's to play: Mega Excadrill game 7 turn 10.)
    { not: { all: [lilliesNext, { handSize: { max: 3 } }] } },
    { count: ['Poké Pad', 'Buddy-Buddy Poffin', 'Bug Catching Set'], in: 'hand', max: 0 },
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
  // The hand's only Energy stays in hand rather than going to a Benched Applin it alone readies (owner, 2026-12-10).
  holdBenchEnergy: true,
  // The user: 3 Thwackey, 2 Festival Lead lines, and Shaymin (Slowking, Mega Excadrill) or Rabsca (Dragapult, or when
  // Shaymin is Prized). Against other decks whichever takes less room: Shaymin (a single Basic).
  board: [
    { card: 'Shaymin', when: benchHit },
    // Two Applin lines: the second is the spare Do the Wave attacker once the first is Knocked Out.
    { card: DIPPLIN, count: 2 },
    { card: 'Thwackey', count: 3 },
    // Seaking, not Goldeen: Goldeen evolves as soon as it can (110 HP, Festival Lead kept). The user, 2026-12-10, from the
    // `festivalSeakingBoard` switch (with Lillie's over Gladion's and Rapid Draw freely: 22.0% -> 30.7% vs Mega Lucario).
    { card: 'Seaking' },
    // The user: where Shaymin's Ability doesn't matter, a third Applin (another Dipplin line, a body for Do the Wave) comes first.
    { card: DIPPLIN, when: { not: shayminMatters } },
    { card: 'Rabsca', when: rabscaWanted },
    { card: 'Shaymin', when: { all: [{ not: rabscaWanted }, { not: benchHit }] } },
  ],
  // The user: the Bench is filled beyond the board only when this turn's Do the Wave needs it for a Knock Out (any
  // Prize count: the deck aims at a one-hit Knock Out, and a Bench spot frees up easily).
  benchForKnockOut: {
    cards: ['Applin', 'Grookey', 'Goldeen', 'Rellor', 'Shaymin'],
    upTo: 4,
    minPrizes: 1,
    when: { count: DIPPLIN, in: 'active' },
  },
  // Goldeen goes down whenever there is room: the board keeps places for 3 Thwackey first, and with a Shaymin or Rellor in
  // play it waited in hand with no Lead in play and 3 places open (Mega Excadrill games 0 turn 3 and 15 turn 4).
  keepBenching: ['Goldeen'],
  // The user: Night Stretcher recovers toward the board above (3 Thwackey for the Grookey in play, a Dipplin line, Goldeen)
  // before anything else, then Energy when the hand has none.
  recover: [
    { card: 'Shaymin', when: shayminFirst },
    // (No Festival Lead Pokemon in play: the Thwackey there can't Groove, and another one can't either. Mega Lucario seed
    // 230001, turn 12.)
    {
      card: 'Goldeen',
      when: {
        all: [
          noLead,
          { count: 'Thwackey', in: 'play' },
          { not: { all: [{ count: 'Applin', in: 'settled' }, { count: DIPPLIN, in: 'discard' }] } },
        ],
      },
    },
    { card: 'Thwackey', copies: 3, when: { count: 'Grookey', in: 'settled' } },
    { card: 'Goldeen', when: { count: ['Goldeen', 'Seaking'], in: 'play', max: 0 } },
    { card: DIPPLIN, when: { count: 'Applin', in: 'settled' } },
    // (A second line too, as Groove takes one: the next attacker waits behind the one in front.)
    { card: 'Applin', when: { count: ['Applin', DIPPLIN], in: 'play', max: 1 } },
    { card: 'Grookey', when: { count: ['Grookey', 'Thwackey'], in: 'play', max: 2 } },
    // The last Dipplin, for an Applin on the Bench, with one attacking already: Poke Pad, Ultra Ball and Groove have none
    // left to find, and they do find Energy (Mega Excadrill games 140 turn 13 and 160 turn 11).
    {
      card: DIPPLIN,
      copies: 3,
      when: {
        all: [
          { count: 'Applin', in: 'play' },
          { count: DIPPLIN, in: 'hand', max: 0 },
          { count: DIPPLIN, in: 'deck', max: 0 },
          { any: [{ energyAttached: true }, { count: { kind: 'Energy' }, in: 'hand' }] },
        ],
      },
    },
    { card: 'Grass Energy', when: { count: { kind: 'Energy' }, in: 'hand', max: 0 } },
  ],
  attackers: { main: [DIPPLIN], secondary: ['Seaking', 'Goldeen'] },
  // The Energy goes to whoever attacks this turn, Seaking or Goldeen included (game 21 turn 4: Seaking attacked while
  // the Dipplin line was still being built), not to the main attacker first.
  buildMainFirst: false,
  // No liabilities: every Pokemon here is a single Prize, and Do the Wave adds 20 for each one on the Bench. The default
  // (80 HP or less, not an attacker) kept Grookey and Shaymin in hand once either side had 3 Prizes left (Mega Lucario
  // game 22 turn 11: a Grookey held with one Pokemon Benched).
  liabilities: [],
  // The user: Dipplin stays Active, replaced on a Knock Out only. Goldeen, Seaking and Thwackey may retreat.
  noRetreat: [DIPPLIN],
  lastCard: GLADION,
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
      // Rellor before Applin: Lucario takes a first-turn Knock Out easily, so the Active should be the cheap one to lose.
      // Rellor retreats later (Grass, Air Balloon) and fills the Bench for Do the Wave if it lives.
      // Only with a way to retreat it later (Air Balloon, or Grass Energy to pay), so a Festival Lead Pokémon can come up.
      {
        card: 'Rellor',
        when: {
          any: [
            { count: 'Air Balloon', in: 'hand' },
            { count: ['Grass Energy', 'Growing Grass Energy'], in: 'hand' },
          ],
        },
      },
      { card: 'Applin' },
      { card: 'Grookey' },
      { card: 'Shaymin' },
      { card: 'Rellor' },
    ],
    // A Dipplin that is ready comes up after a Knock Out; an Applin with a Dipplin in hand (it evolves into the Festival Lead,
    // Grooves and attacks this turn: the user, game 3020 turn 2); Goldeen (Groove, free swap) otherwise.
    promote: [
      { card: DIPPLIN },
      { card: 'Applin', when: { count: DIPPLIN, in: 'hand' } },
      { card: 'Goldeen' },
      { card: 'Seaking' },
      // Then an Applin with a Dipplin still to come, before a Thwackey, Grookey or Shaymin: evolved, it is the Festival
      // Lead that switches Groove on, where an Active Thwackey (Retreat Cost 2) sits with no Groove at all (Mega Lucario:
      // 17 dead turns of 91 with Thwackey Active had an Applin on the Bench, often Poké Pad or Ultra Ball in hand).
      { card: 'Applin', when: { count: DIPPLIN, in: 'deck' } },
    ],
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
      // The user: Secret Box on the way to Gladion's takes no spare Supporter, and no Stadium unless the Ultra Ball needs the fodder.
      {
        card: ["Boss's Orders", 'Kieran', "Lillie's Determination", "Lana's Aid"],
        from: ['Secret Box'],
        upTo: 0,
        when: gladionLine,
      },
      {
        card: GROUNDS,
        from: ['Secret Box'],
        upTo: 0,
        when: { all: [gladionLine, { deadHand: { min: 2 } }] },
      },
      // The swap that switches Groove on beats the Brave Bangle (Mega Lucario game 12 turn 3: Shaymin stayed Active in front
      // of a Dipplin and a Thwackey).
      { card: 'Air Balloon', from: ['Secret Box'], first: true, when: balloonFrees },
      // (The Tool it takes is a Brave Bangle for the Active Dipplin, played before the Ultra Ball: never a spare Air Balloon.)
      {
        card: 'Brave Bangle',
        from: ['Secret Box'],
        first: true,
        when: { all: [gladionLine, { count: 'Brave Bangle', in: 'play', max: 0 }] },
      },
      {
        card: 'Air Balloon',
        from: ['Secret Box'],
        upTo: 0,
        when: { all: [gladionLine, { not: balloonFrees }] },
      },
      // The user: Secret Box then Ultra Ball: the Box finds the Ultra Ball, and a Stadium as one more card for it to discard.
      {
        card: 'Ultra Ball',
        from: ['Secret Box'],
        first: true,
        when: {
          all: [gladionLine, { count: 'Ultra Ball', in: 'hand', max: 0 }, { deadHand: { max: 2 } }],
        },
      },
      {
        card: GROUNDS,
        from: ['Secret Box'],
        first: true,
        when: {
          all: [gladionLine, { count: 'Ultra Ball', in: 'hand', max: 0 }, { deadHand: { max: 1 } }],
        },
      },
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
      // The user: a Festival Lead is Active and a Grookey waits: Ultra Ball finds the Thwackey that Grooves this turn.
      { card: 'Thwackey', from: ['Ultra Ball'], first: true, when: grooveLacking },
      // The user: with no Festival Lead in play, Ultra Ball (otherwise kept to empty the hand) finds one.
      {
        card: DIPPLIN,
        from: ['Ultra Ball'],
        first: true,
        when: { all: [noLead, { count: 'Applin', in: 'settled' }] },
      },
      { card: DIPPLIN, from: ['Ultra Ball'], first: true, when: dipplinAttacks },
      { card: 'Shaymin', from: ['Ultra Ball'], first: true, when: shayminBall },
      { card: 'Seaking', from: ['Ultra Ball'], first: true, when: seakingBall },
      { card: 'Goldeen', from: ['Ultra Ball'], first: true, when: noLead },
      { card: 'Applin', from: ['Ultra Ball'], first: true, when: noLead },
      // With a Lead Active the Thwackey for a waiting Grookey comes first, ahead of the Dipplin: its Groove finds the
      // Dipplin this turn, one card more (Mega Lucario game 36 turn 3 took the Dipplin and had no Groove).
      { card: 'Thwackey', from: ['Poké Pad'], first: true, when: padGrooves },
      { card: 'Shaymin', from: ['Poké Pad', 'Boom Boom Groove'], first: true, when: shayminFirst },
      {
        card: 'Seaking',
        from: ['Poké Pad', 'Boom Boom Groove'],
        first: true,
        when: seakingAttacks,
      },
      { card: DIPPLIN, from: ['Poké Pad'], when: { count: 'Applin', in: 'settled' } },
      // The Thwackey for a waiting Grookey: one Groove search saved for Energy or Grounds.
      { card: 'Thwackey', from: ['Poké Pad'], when: grookeyWaiting },
      // The Basic for an evolution in hand, or for a line not in play: the one whose evolution is in hand first, an Applin
      // for a Dipplin (the attacker and Festival Lead) before a Grookey for a Thwackey (game 37 turn 2 took the Grookey,
      // and the Dipplin had nothing to evolve).
      {
        card: 'Applin',
        from: ['Poké Pad'],
        when: { all: [applinLacking, { count: DIPPLIN, in: 'hand' }] },
      },
      {
        card: 'Grookey',
        from: ['Poké Pad'],
        when: { all: [grookeyLacking, { count: 'Thwackey', in: 'hand' }] },
      },
      { card: 'Applin', from: ['Poké Pad'], when: applinLacking },
      { card: 'Grookey', from: ['Poké Pad'], when: grookeyLacking },
      { card: 'Applin', from: ['Poké Pad'], when: secondLine },
      {
        card: ['Applin', 'Goldeen'],
        from: ['Poké Pad'],
        when: leadBehind,
      },
      // The Basic for a Thwackey in hand (Mega Excadrill game 4 turn 3: two Applin with two Thwackey in hand and no Grookey).
      {
        card: 'Grookey',
        from: ['Buddy-Buddy Poffin'],
        first: true,
        upTo: 1,
        when: {
          all: [
            { count: 'Thwackey', in: 'hand' },
            { count: 'Grookey', in: 'play', max: 0 },
            { count: ['Applin', DIPPLIN], in: 'play' },
          ],
        },
      },
      { card: 'Thwackey', from: ['Boom Boom Groove'], first: true, when: grookeyWaiting },
      // The user: an empty hand in a poor start: Lillie's refills it (the Dipplin, Energy and Poffin come with the draw).
      {
        card: "Lillie's Determination",
        from: ['Boom Boom Groove'],
        first: true,
        when: { all: [{ handSize: { max: 1 } }, { supporterPlayed: false }, { settingUp: true }] },
      },
      // The user's order: the first Dipplin line comes before Festival Grounds (Grounds goes before the *next* Dipplin
      // only). Mega Lucario game 21 turn 4: Groove took Grounds over the Dipplin for a waiting Applin, and nothing attacked.
      {
        card: DIPPLIN,
        from: ['Boom Boom Groove'],
        first: true,
        when: {
          all: [
            { count: 'Applin', in: 'settled' },
            { count: DIPPLIN, in: 'play', max: 0 },
            { count: DIPPLIN, in: 'hand', max: 0 },
          ],
        },
      },
      // The user (game 3020 turn 3): a Dipplin Active with no Energy anywhere can't attack: the Energy comes before Grounds.
      {
        card: { kind: 'Basic Energy' },
        from: ['Boom Boom Groove'],
        first: true,
        when: {
          all: [
            { count: DIPPLIN, in: 'active' },
            { not: { energyOn: DIPPLIN } },
            { count: { kind: 'Energy' }, in: 'hand', max: 0 },
            { energyAttached: false },
          ],
        },
      },
      // The next attacker: a Dipplin attacks now and none waits on the Bench, so a settled Applin evolves for next turn
      // (Mega Lucario Knocks Out the Active every turn). The user, 2026-12-10: "a continuous stream of attackers so there
      // are no dead turns". A turn that starts with a Dipplin in play attacks 9 times in 10; one without, under half.
      {
        card: DIPPLIN,
        from: ['Boom Boom Groove'],
        first: true,
        when: {
          all: [
            nextAttackerWanted,
            // (The second attack this turn comes first: Mega Excadrill game 4 turn 9 took the Dipplin with no Stadium in play.)
            {
              not: {
                all: [
                  { energyOn: DIPPLIN },
                  { not: { stadium: GROUNDS } },
                  { count: GROUNDS, in: 'hand', max: 0 },
                ],
              },
            },
            // (Poké Pad in hand finds that Dipplin: Groove takes what Poké Pad can't.)
            { count: 'Poké Pad', in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: GROUNDS,
        from: ['Boom Boom Groove'],
        first: true,
        when: {
          all: [
            groundsWanted,
            { count: GROUNDS, in: 'hand', max: 0 },
            { not: { stadium: GROUNDS } },
          ],
        },
      },
      { card: DIPPLIN, from: ['Boom Boom Groove'], when: { count: 'Applin', in: 'play' } },
      // A second line too, so one waits behind the attacker (the user, 2026-12-10: "a continuous stream of attackers"):
      // an Applin benched now evolves next turn. Most turns with no Applin or Dipplin in play attacked nothing.
      {
        card: 'Applin',
        from: ['Boom Boom Groove'],
        when: { all: [{ count: ['Applin', DIPPLIN], in: 'play', max: 1 }, { benchSpace: { min: 1 } }] },
      },
      // A Lead to come up behind the last one (Mega Excadrill game 1 turn 12: Seaking fell and three Thwackey had none).
      {
        card: 'Goldeen',
        from: ['Boom Boom Groove'],
        when: leadBehind,
      },
      {
        card: { kind: 'Basic Energy' },
        from: ['Boom Boom Groove'],
        when: { count: { kind: 'Energy' }, in: 'hand', max: 0 },
      },
      {
        card: GROUNDS,
        from: ['Boom Boom Groove'],
        when: {
          all: [{ count: GROUNDS, in: 'hand', max: 0 }, { not: { stadium: GROUNDS } }],
        },
      },
      {
        // (With nothing behind the attacker that could lead, the next one first: Mega Lucario seed 230001, turn 8, had no
        // attacker left the turn after, 1 Prize short.)
        card: 'Goldeen',
        from: ['Boom Boom Groove'],
        first: true,
        when: { all: [leadBehind, { canKnockOut: 'any' }] },
      },
      {
        card: 'Night Stretcher',
        from: ['Boom Boom Groove'],
        first: true,
        when: {
          all: [
            leadBehind,
            { canKnockOut: 'any' },
            { count: ['Goldeen', 'Applin'], in: 'deck', max: 0 },
            { count: ['Goldeen', 'Applin'], in: 'discard' },
            { count: 'Night Stretcher', in: 'hand', max: 0 },
          ],
        },
      },
      // The cheapest Knock Out line (festivalLines.ts) lacks only this card: Groove finds it, a turn ahead of `knocksOutWith`.
      // (Gladion's only when the dead cards in hand can still be trimmed: it must be the last card.)
      ...['Brave Bangle', GROUNDS, 'Kieran', 'Seaking', GLADION].map((card): Preference => ({
        card,
        from: ['Boom Boom Groove'],
        first: true,
        when: {
          all: [
            { koLineNeeds: card },
            { count: card, in: 'hand', max: 0 },
            ...(card === GLADION ? [{ deadHand: { max: 2 } }] : []),
          ],
        },
      })),
      {
        card: 'Brave Bangle',
        from: ['Boom Boom Groove'],
        first: true,
        when: { knocksOutWith: 'Brave Bangle' },
      },
      {
        card: ["Boss's Orders"],
        from: ['Boom Boom Groove'],
        when: { knocksOutWith: "Boss's Orders" },
      },
      { card: ['Kieran'], from: ['Boom Boom Groove'], when: { knocksOutWith: 'Kieran' } },
      { card: [GLADION], from: ['Boom Boom Groove'], when: { knocksOutWith: GLADION } },
      {
        card: [GLADION],
        from: ['Boom Boom Groove'],
        first: true,
        when: { all: [{ count: GLADION, in: 'hand', max: 0 }, { canKnockOut: 'any' }] },
      },
      {
        card: [GLADION],
        from: ['Secret Box'],
        when: { all: [{ count: GLADION, in: 'hand', max: 0 }, { supporterPlayed: true }] },
      },
      {
        // (Ultra Ball instead paid with the Festival Grounds and Kieran of the same Box, for one Goldeen: 19 points fewer in
        // playouts, Mega Lucario check game 11, turn 2.)
        card: 'Buddy-Buddy Poffin',
        from: ['Secret Box'],
        first: true,
        when: {
          all: [
            { benchSpace: { min: 3 } },
            { count: 'Buddy-Buddy Poffin', in: 'hand', max: 0 },
            { count: ['Applin', 'Goldeen'], in: 'deck', min: 2 },
            { not: { any: [gladionLine, fetching, grooveLacking] } },
          ],
        },
      },
      // The user: with Gladion's in hand it is this turn's Supporter: Groove fetches no second one (Boss's Orders did nothing).
      {
        card: ["Boss's Orders", 'Kieran'],
        from: ['Boom Boom Groove'],
        upTo: 0,
        when: { count: GLADION, in: 'hand' },
      },
      // The user: Knock Out covered, Gladion's in hand: Groove finds the outlet that burns the dead cards (thinning the hand for
      // next turn): Secret Box for 3, Ultra Ball for 2.
      {
        card: 'Secret Box',
        from: ['Boom Boom Groove'],
        first: true,
        when: { all: [burning, { deadHand: { min: 3 } }] },
      },
      {
        card: 'Ultra Ball',
        from: ['Boom Boom Groove'],
        first: true,
        when: { all: [burning, { deadHand: { min: 2 } }] },
      },

      {
        card: 'Buddy-Buddy Poffin',
        from: ['Boom Boom Groove'],
        when: { benchSpace: { min: 1 } },
      },
      // (With a full Bench it took a Poffin all the same: Mega Lucario seed 230006, turn 7.)
      { card: ["Lillie's Determination", 'Air Balloon'], from: ['Boom Boom Groove'] },
    ],
    // The user: Gladion's needs a last-card hand and Ultra Ball (which can find nothing) empties it, so both stay.
    keep: [
      // (Always: the user, Gladion's is never an Ultra Ball discard, even when Ultra Ball finds the Thwackey that Grooves.)
      { card: GLADION },
      { card: ['Ultra Ball', 'Secret Box'], when: { lastCardFindable: GLADION } },
    ],
    // The user: dead cards by matchup (the shield not in use, the 4th Thwackey), and Lillie's once set up.
    discard: [
      { card: ['Rabsca', 'Rellor'], when: { not: rabscaWanted } },
      { card: 'Shaymin', when: rabscaWanted },
      { card: 'Thwackey', when: { count: 'Thwackey', in: 'play', min: 3 } },
      {
        card: "Lillie's Determination",
        when: { any: [{ not: { settingUp: true } }, { all: [gladionHeld, setUpEnough] }] },
      },
      { card: 'Seaking' },
      { card: "Boss's Orders" },
      // Gladion's is this turn's Supporter (and Kieran never combines with it): any other Supporter in hand is dead weight.
      { card: ['Kieran', "Lana's Aid"], when: { count: GLADION, in: 'hand' } },
    ],
  },
  attach: [
    // A starter that is no Festival Lead (Rellor, Shaymin) keeps Groove shut off until it leaves: the Air Balloon goes on it
    // while a Lead or an Applin waits on the Bench, so the swap into the evolved Dipplin or the Goldeen is free (2026-12-11
    // log: Rellor sat Active to turn 5 with the Balloon on a Grookey, and two Thwackey never Grooved).
    {
      card: 'Air Balloon',
      to: ['Rellor', 'Shaymin', 'Rabsca'],
      spot: 'active',
      when: { count: [...LEADS, 'Applin'], in: 'bench' },
    },
    // The user: Goldeen holds the Air Balloon (a free swap into Groove after Dipplin falls).
    { card: 'Air Balloon', to: 'Goldeen' },
    // The user: with no Goldeen in play, a Grookey line holds it as the backup promotion.
    {
      card: 'Air Balloon',
      to: ['Grookey', 'Thwackey'],
      when: {
        all: [
          { count: ['Goldeen', 'Seaking'], in: 'play', max: 0 },
          // (Nor with one in hand to bench: Mega Lucario seed 230003, turn 18.)
          { not: { all: [{ count: 'Goldeen', in: 'hand' }, { benchSpace: { min: 1 } }] } },
        ],
      },
    },
    // Brave Bangle (+30 to an Active ex) on the Pokemon that hits: for a Knock Out on an ex.
    {
      card: 'Brave Bangle',
      to: [DIPPLIN, 'Seaking'],
      spot: 'bench',
      when: { count: { kind: 'Pokemon', ex: true }, in: 'active', of: 'opponent' },
    },
    {
      card: 'Brave Bangle',
      to: 'Applin',
      spot: 'bench',
      when: { count: { kind: 'Pokemon', ex: true }, in: 'active', of: 'opponent' },
    },
    {
      card: 'Brave Bangle',
      to: [DIPPLIN, 'Seaking'],
      when: { count: { kind: 'Pokemon', ex: true }, in: 'active', of: 'opponent' },
    },
    // (Onto the Applin already: it evolves into Dipplin with the Energy on, and nothing else wants it.)
    { card: 'Growing Grass Energy', to: [DIPPLIN, 'Applin'], upTo: 1, strict: true },
    // (Onto a Benched Applin, not an Active Goldeen: Energy on an Active that is Knocked Out is lost.)
    { card: { kind: 'Energy' }, to: [DIPPLIN, 'Applin'], upTo: 1 },
    // Growing Grass Energy is kept for Dipplin: on Goldeen (which retreats or is Knocked Out) it is wasted.
    // (Pierce asks for 2, Rapid Draw for 1. A second one on a Dipplin, an Applin or a Seaking does nothing: it stays in
    // hand for the next attacker. Games 0 and 14 of the checks on every deck, 2026-12-24.)
    { card: 'Grass Energy', to: 'Goldeen', upTo: 2 },
    { card: 'Grass Energy', to: 'Seaking', upTo: 1 },
  ],
  uses: [
    {
      card: GROUNDS,
      use: 'only',
      when: groundsWanted,
      note: 'The user: only when the second attack adds a Prize or a Knock Out, or to replace a harmful Stadium',
    },
    // The user: Festival Grounds goes down first when Lillie's is about to shuffle the hand away.
    {
      card: GROUNDS,
      use: 'prefer',
      when: lilliesNext,
      note: "The user: Grounds before Lillie's thins the deck",
    },
    // (Dragapult seed 230007, turn 4: Poffin's Applin took 2 counters, then Grounds replaced Risky Ruins.)
    { card: GROUNDS, use: 'prefer', first: true, when: ruinsFirst },
    // The user: both Poffins before Bug Catching Set, which then looks at a deck with the Basics gone (more hits on what
    // Poffin can't find: Energy, evolutions).
    {
      card: 'Bug Catching Set',
      use: 'never',
      when: { all: [{ count: 'Buddy-Buddy Poffin', in: 'hand' }, { benchSpace: { min: 1 } }] },
      note: 'The user: Poffin first, then Bug Catching Set',
    },
    // The user (game 3020 turn 1): Poké Pad was spent on a Shaymin. It waits for a find that sets the next turn up: a Dipplin
    // for a settled Applin, a Thwackey for a waiting Grookey, or a first Festival Lead; the search is a Groove saved.
    {
      card: 'Poké Pad',
      use: 'never',
      when: {
        not: padFinds,
      },
      note: 'The user: Poké Pad is held for the Dipplin or Thwackey that needs it, not spent on a Shaymin',
    },
    // The user: Lana's Aid waits until it takes 3 cards.
    {
      card: "Lana's Aid",
      use: 'only',
      when: { lanaTargets: { min: 3 } },
      note: "The user: Lana's Aid is saved for a 3-card recovery",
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
        any: [
          {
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
          },
          // The user: with no Festival Lead in play, Ultra Ball finds one instead.
          ...(card === 'Ultra Ball'
            ? [
                ballForLead,
                grooveLacking,
                dipplinAttacks,
                seakingBall,
                shayminBall,
              ]
            : []),
          ...(card === 'Secret Box' ? [poorStart] : []),
          // The user: with the Knock Out covered and Gladion's held, the outlet burns the dead cards now.
          {
            all: [
              { canKnockOut: 'any' },
              { count: GLADION, in: 'hand' },
              { deadHand: { min: card === 'Secret Box' ? 3 : 2 } },
            ],
          },
        ],
      } satisfies Condition,
      note: `The user: ${card} is kept to empty the hand for Gladion's Final Battle`,
    })),
    // The user: with no Festival Lead in play, Ultra Ball finds one first, paying with any cards (see `canSpare`).
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: ballForLead,
      note: 'The user: Ultra Ball finds a Festival Lead Pokémon when none is in play',
    },
    // The user: with a Festival Lead Active and a Grookey but no Thwackey, Ultra Ball finds one to evolve and Groove.
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: grooveLacking,
      note: 'The user: Ultra Ball finds the Thwackey that Grooves this turn',
    },
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: dipplinAttacks,
      note: 'Ultra Ball finds the Dipplin that attacks this turn',
    },
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: shayminBall,
      note: 'Ultra Ball finds the Shaymin that shields the Bench',
    },
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: seakingBall,
      note: 'Ultra Ball finds the Seaking that attacks this turn',
    },
    // The user: a poor start (the board has gaps): Secret Box (discards 3) finds what it lacks, unless Gladion's needs the hand.
    {
      card: 'Secret Box',
      use: 'prefer',
      first: true,
      when: poorStart,
      note: 'The user: Secret Box fills the gaps of a poor start',
    },
    // The user (Mega Lucario log, turn 6): with the Knock Out covered, Lillie's isn't played: the turn is for thinning the
    // hand for Gladion's next turn, and Lillie's would shuffle it all away. (Groove goes first and finds what the Knock Out lacks.)
    {
      card: "Lillie's Determination",
      use: 'never',
      when: {
        any: [
          {
            all: [
              { canKnockOut: 'any' },
              {
                any: [
                  { count: GLADION, in: 'hand' },
                  { count: GLADION, in: 'deck' },
                ],
              },
            ],
          },
          // (Not merely for holding Gladion's: the user, 2026-12-10, from the `festivalLilliesOverGladion` switch. Lillie's
          // sets up, and Gladion's was played in 10 of 300 games vs Mega Lucario while it waited.)
        ],
      },
      note: "The user: no Lillie's once the Knock Out is covered; the hand is thinned for Gladion's",
    },
    // The user: Groove can wait until after Gladion's, to find what the Knock Out still needs (Energy, Brave Bangle, a
    // Stadium: not a Supporter, Gladion's is this turn's). Not while it would find the outlet that trims the hand.
    {
      card: 'Thwackey',
      use: 'never',
      abilityOnly: true,
      yieldsToLine: true,
      when: {
        all: [
          // Gladion's in hand, or Secret Box in hand to fetch it
          {
            any: [
              { lastCardTakesPrizes: GLADION },
              // (The Knock Out line plays out the hand and then Gladion's: a Groove find would be one card too many.)
              { lineUses: GLADION },
              { all: [{ lastCardFindable: GLADION }, { count: 'Secret Box', in: 'hand' }] },
            ],
          },
          // Groove waits until after Gladion's (it would add a card to the hand Gladion's needs empty)
          { not: outletSearch },
        ],
      },
      note: "The user: Boom Boom Groove after Gladion's Final Battle",
    },
    // Not even for a Knock Out the tutor search sees (`yieldsToLine`) while the hand is ready for a Secret Box that starts
    // the chain to Gladion's: that search doesn't know what the Box fetches.
    {
      card: 'Thwackey',
      use: 'never',
      abilityOnly: true,
      when: {
        any: ROUTES.filter((route) => route.fetch || route.chain).map((route): Condition => ({
          all: [
            route.fetch ? { lastCardFindable: GLADION } : { lastCardTakesPrizes: GLADION },
            routeReady(route),
          ],
        })),
      },
    },
  ],
  // Seaking's Rapid Draw whenever it can attack (60, twice with Festival Grounds, and 2 cards each): the user, 2026-12-10,
  // from the `festivalSeakingAttacks` switch (it was only for a Knock Out or a short Bench).
};
