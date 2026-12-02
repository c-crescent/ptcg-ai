import { exp } from '../exp';
import type { Condition, DeckStrategy, UseRule } from './types';

/**
 * The user: Night Stretcher can bring Fezandipiti ex back after a Knock Out to draw off it. Benched only with a
 * small hand (Fezandipiti ex's `needed` rule: 3 cards or fewer besides it), so the hand counts Night Stretcher too.
 */
const fezandipitiBack: Condition = {
  all: [
    { knockedOutLastTurn: true },
    { count: 'Fezandipiti ex', in: 'discard' },
    { not: { count: 'Fezandipiti ex', in: 'play' } },
    { benchHasRoom: true },
    { handSize: { max: 4 } },
  ],
};

/** Experiments with hand disruption (EXP switches). */
function stampRules(): UseRule[] {
  if (exp('stamp-any')) return [{ card: 'Unfair Stamp', use: 'prefer' }];
  if (exp('stamp-big'))
    return [
      { card: 'Unfair Stamp', use: 'only', when: { handSize: { min: 5 }, of: 'opponent' } },
      { card: 'Unfair Stamp', use: 'prefer' },
    ];
  if (exp('stamp-late')) return [{ card: 'Unfair Stamp', use: 'prefer', when: { turn: { min: 4 } } }];
  return [
    {
      card: 'Unfair Stamp',
      use: 'only',
      when: { any: [{ settingUp: true }, { turn: { min: 4 } }] },
    },
  ];
}
function judgeRules(): UseRule[] {
  if (exp('judge-big')) return [{ card: 'Judge', use: 'prefer', when: { handSize: { min: 6 }, of: 'opponent' } }];
  if (exp('judge-big5'))
    return [
      {
        card: 'Judge',
        use: 'prefer',
        when: { all: [{ handSize: { min: 5 }, of: 'opponent' }, { handSize: { max: 5 } }] },
      },
    ];
  return [];
}

/**
 * Dragapult, v1: learned from self-play against Mega Lucario and Mega Excadrill (see docs/ai/dragapult-tuning.md).
 * Two Dreepy lines to Dragapult ex, Munkidori to move damage onto the Bench Phantom Dive has spread, Drakloak to
 * dig, and the draw Pokemon only when they are needed.
 */
export const dragapult: DeckStrategy = {
  deck: 'Dragapult',
  plan: 'Two Dragapult ex fed by Drakloak draws; Phantom Dive spreads 6 counters to take Prizes off the Bench.',
  opening: ['Buddy-Buddy Poffin', 'Poké Pad'],
  board: exp('board2')
    ? [
        { card: 'Dragapult ex' },
        { card: 'Dragapult ex' },
        { card: 'Munkidori' },
      ]
    : exp('munk2')
      ? [
          { card: 'Dragapult ex' },
          { card: 'Dragapult ex' },
          { card: 'Drakloak' },
          { card: 'Munkidori', count: 2 },
        ]
      : exp('munk-early')
      ? [
          { card: 'Dragapult ex' },
          { card: 'Dragapult ex' },
          { card: 'Munkidori' },
          { card: 'Drakloak' },
        ]
      : [
          // The user: "as many Drakloaks early game as possible to guarantee a steady stream of card draws".
          { card: 'Dragapult ex', note: 'from the first Dreepy' },
          { card: 'Dragapult ex', note: 'the second line: a second Drakloak drawing meanwhile' },
          { card: 'Drakloak', note: 'a third line, for its draw' },
          { card: 'Munkidori', note: 'Adrena-Brain adds 3 counters a turn to what Phantom Dive spread' },
        ],
  attackers: {
    main: ['Dragapult ex'],
    secondary: exp('no-sec') ? ['Fezandipiti ex'] : exp('no-sec2') ? [] : ['Drakloak', 'Dreepy', 'Fezandipiti ex'],
  },
  benchOnly: [
    { card: 'Fezandipiti ex', needed: !exp('no-fez') },
    ...(exp('no-meowth') ? [{ card: 'Meowth ex', when: { turn: { min: 99 } } }] : []),
    ...(exp('budew1')
      ? [{ card: 'Budew', when: { not: { count: 'Budew', in: 'play' } } as Condition }]
      : []),
  ],
  ...(exp('swap-drag') ? { swapWhenDamaged: ['Dragapult ex'] } : {}),
  buildMainFirst: true,
  // Learned against Mega Lucario: Dunsparce evolves into the single-Prize Dudunsparce (draw 3), never the 2-Prize
  // Dudunsparce ex, which sat Active and gave up 2 Prizes.
  neverEvolveInto: ['Dudunsparce ex'],
  // Guide: Boss's Orders is "also used as an Energy denial card" (Boss up a Meowth ex to take their next attachment).
  gustToStall: true,
  // The user: retreat into Budew and get Itchy Pollen off very early, but not for more than 1 Energy.
  // The user: evolve into Dragapult ex only to Phantom Dive that turn; Recon Directive keeps the Energy that
  // brings Phantom Dive first, and Dragapult ex only if it can attack (else a Supporter); Crispin takes the
  // missing type, then Psychic if Dragapult ex can be Knocked Out next turn, else Darkness with another
  // acceleration card in hand, else Psychic.
  keyAttack: {
    pokemon: 'Dragapult ex',
    attack: 'Phantom Dive',
    draws: ['Recon Directive'],
    accelerators: ['Crispin'],
    keepOne: 'Drakloak',
    // The user: the last Drakloak evolves only to Phantom Dive that turn (option 2; evolving every Drakloak only
    // to attack measured -2.0 / -2.6).
    evolveOnlyToAttack: !exp('no-evolve-hold'),
    spread: 6,
    // (Walls in front while no Dragapult ex can attack: neutral as a promotion rule, -3.3 with the retreat
    // restriction; not used. See docs/ai/dragapult-tuning.md.)
  },
  ...(exp('nolead')
    ? {}
    : {
        earlyLead: {
          card: 'Budew',
          turns: exp('lead4') ? 4 : exp('lead3') ? 3 : 2,
          maxRetreat: exp('lead-free') ? 0 : 1,
        },
      }),
  // The user: the turn's one manual attachment comes just behind setting up 3 Drakloaks (board pieces 0-2).
  energyAfterBoard: 2,
  uses: [
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: {
        all: [
          {
            all: [
              ...(exp('no-meowth') ? [{ turn: { max: -1 } }] : []),
              { turn: { max: 2 } },
              { settingUp: true },
              { not: { count: "Lillie's Determination", in: 'hand' } },
              { count: "Lillie's Determination", in: 'deck' },
              { not: { count: 'Meowth ex', in: 'play' } },
            ],
          },
          { not: { count: 'Meowth ex', in: 'hand' } },
        ],
      },
    },
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: {
        all: [
          ...(exp('no-fez-ub') ? [{ turn: { max: -1 } }] : []),
          { knockedOutLastTurn: true },
          { not: { count: 'Fezandipiti ex', in: 'play' } },
          { not: { count: 'Fezandipiti ex', in: 'hand' } },
          { count: 'Fezandipiti ex', in: 'deck' },
        ],
      },
    },
    // Crushing Hammer is a coin flip: played before the rest of the turn, so the turn is decided knowing the result.
    { card: 'Crushing Hammer', use: 'prefer' },
    // The user's order: Lillie's Determination sets the board up (after the Drakloak and Fezandipiti draws), then
    // Crispin finds the Energy for attacks, and Rosa's Encouragement speeds Energy up later.
    ...(exp('crispin-early')
      ? [
          {
            card: 'Crispin',
            use: 'prefer' as const,
            when: { all: [{ turn: { max: 2 } }, { count: ['Dreepy', 'Drakloak'], in: 'play' as const }] },
          },
        ]
      : exp('crispin-any')
        ? [{ card: 'Crispin', use: 'prefer' as const }]
        : []),
    {
      card: 'Crispin',
      use: 'prefer',
      // The user: also to fire Phantom Dive this turn, if a Drakloak is left after the evolution.
      when: { any: [{ not: { settingUp: true } }, { accelerationAttacks: true }] },
    },
    {
      card: "Rosa's Encouragement",
      use: 'prefer',
      when: {
        all: [
          { count: 'Dragapult ex', in: 'play' },
          { count: { kind: 'Basic Energy' }, in: 'discard' },
        ],
      },
    },
    // The user: Night Stretcher is reserved for important setup early on, or for Phantom Dive (the Energy, or the
    // Dragapult ex just Knocked Out), and can bring Fezandipiti ex back to draw. (It was played whenever the discard
    // pile held anything: 166 of 253 Fire and Psychic Energy taken back sat in hand at the end of the turn.)
    {
      card: 'Night Stretcher',
      use: 'only',
      when: {
        any: [
          { recoveryAttacks: true },
          { all: [{ settingUp: true }, { recoveryBuilds: true }] },
          fezandipitiBack,
        ],
      },
    },
    // Guide: Stamp early "just to use Itchy Pollen" is weak, but while the board is still being set up its 5-card
    // draw is what is wanted (the user's clarification), so only a set-up board in the early game holds it back.
    // (Holding it early unless the opponent isn't set up, and saving Stamp / Judge for right before a big Knock
    // Out, measured -4.1 / 0 against Mega Lucario: undone at the user's request.)
    ...(exp('ruins-counter')
      ? [{ card: 'Risky Ruins', use: 'only' as const, when: { not: { stadium: null } } }]
      : exp('ruins-keep1')
        ? [
            {
              card: 'Risky Ruins',
              use: 'only' as const,
              when: {
                any: [
                  { stadium: 'Gravity Mountain' },
                  { count: 'Risky Ruins', in: 'hand' as const, min: 2 },
                ],
              },
            },
          ]
        : []),
    ...(exp('ruins-gm') ? [{ card: 'Risky Ruins', use: 'prefer' as const, when: { stadium: 'Gravity Mountain' } }] : []),
    ...(exp('ruins-prefer') ? [{ card: 'Risky Ruins', use: 'prefer' as const }] : []),
    ...stampRules(),
    ...judgeRules(),
  ],
  priorities: {
    // The user's discard order (Ultra Ball and the like), most expendable first.
    discard: [
      { card: 'Ultra Ball' },
      { card: 'Buddy-Buddy Poffin', when: { not: { settingUp: true } } },
      ...(exp('judge-keep') || exp('judge-big') || exp('judge-big5') ? [] : [{ card: 'Judge' }]),
      { card: 'Dudunsparce ex' },
      {
        card: 'Budew',
        when: {
          any: [
            { count: 'Budew', in: 'play' },
            { count: 'Budew', in: 'discard' },
          ],
        },
        note: 'a second Budew',
      },
      ...(exp('ruins-counter') || exp('ruins-keep1') || exp('ruins-nodiscard')
        ? []
        : [
            {
              card: 'Risky Ruins',
              when: { count: 'Risky Ruins', in: 'hand' as const, min: 2 },
            },
          ]),
      { card: "Lillie's Determination", when: { not: { settingUp: true } } },
      { card: 'Crispin', when: { not: { count: { kind: 'Basic Energy' }, in: 'deck' } } },
      { card: 'Poké Pad', when: { late: true } },
      {
        card: 'Crushing Hammer',
        when: { count: 'Metang', in: 'remaining', of: 'opponent' },
        note: 'against a deck that accelerates Energy (Mega Excadrill); kept against Mega Lucario',
      },
    ],
    // What is held on to, most important first: no setup pieces early, one early Dragapult ex at most, no Energy,
    // and Rosa's Encouragement (the comeback against fast decks).
    keep: [
      {
        card: 'Dragapult ex',
        when: { all: [{ turn: { max: 3 } }, { count: 'Dragapult ex', in: 'discard' }] },
      },
      { card: { kind: 'Basic Energy', type: 'Fire' } },
      { card: { kind: 'Basic Energy', type: 'Psychic' } },
      { card: ['Dreepy', 'Drakloak'], when: { turn: { max: 3 } } },
      { card: "Rosa's Encouragement" },
      { card: 'Crispin', when: { count: { kind: 'Basic Energy' }, in: 'deck' } },
      { card: "Lillie's Determination", when: { settingUp: true } },
      { card: { kind: 'Basic Energy' } },
    ],
    search: [
      // The user: early, while setting up, Ultra Ball finds Meowth ex to fetch Lillie's Determination.
      {
        card: 'Meowth ex',
        from: ['Ultra Ball'],
        first: true,
        when: {
          all: [
            ...(exp('no-meowth') ? [{ turn: { max: -1 } }] : []),
            { turn: { max: 2 } },
            { settingUp: true },
            { not: { count: "Lillie's Determination", in: 'hand' } },
            { count: "Lillie's Determination", in: 'deck' },
            { not: { count: 'Meowth ex', in: 'play' } },
          ],
        },
      },
      {
        card: "Lillie's Determination",
        from: ['Last-Ditch Catch'],
        first: true,
        when: { settingUp: true },
      },
      // Night Stretcher's pick (`from` names it): Fezandipiti ex, after Phantom Dive's own card (see recoverPick).
      { card: 'Fezandipiti ex', from: ['Night Stretcher'], when: fezandipitiBack },
      // The user: after a Knock Out, Ultra Ball finds Fezandipiti ex to draw and keep setting up.
      {
        card: 'Fezandipiti ex',
        first: true,
        when: {
          all: [
            ...(exp('no-fez-ub') ? [{ turn: { max: -1 } }] : []),
            { knockedOutLastTurn: true },
            { not: { count: 'Fezandipiti ex', in: 'play' } },
          ],
        },
      },
      // The user's early order: 2 Dreepy, 1 Drakloak for next turn (unless a Lillie's or Judge is about to
      // shuffle the hand away), then the first Budew. (A card already in hand isn't preferred again.)
      {
        card: 'Dreepy',
        when: {
          all: [
            { turn: { max: 2 } },
            { count: ['Dreepy', 'Drakloak', 'Dragapult ex'], in: 'play', max: 1 },
          ],
        },
      },
      {
        card: 'Drakloak',
        when: {
          all: [
            { turn: { max: 2 } },
            { count: 'Dreepy', in: 'play' },
            { not: { count: ["Lillie's Determination", 'Judge'], in: 'hand' } },
          ],
        },
      },
      {
        card: 'Budew',
        // The user: Budew is searched for with Buddy-Buddy Poffin and Poké Pad, not Ultra Ball. Poké Pad measured
        // worse (-1.6 / -0.8 against Poffin alone), so only Poffin for now.
        from: ['Buddy-Buddy Poffin'],
        when: {
          all: [
            { turn: { max: 2 } },
            { count: 'Budew', in: 'play', max: 0 },
            { count: 'Budew', in: 'discard', max: 0 },
          ],
        },
      },
    ],
    // Guide: "one of the best users of Budew's Itchy Pollen, which prevents Items and slows down the opponent".
    setupActive: [{ card: 'Budew' }, { card: 'Dreepy' }],
  },
  attacks: [
    {
      pokemon: 'Dunsparce',
      attack: 'Trading Places',
      use: 'never',
      note: 'The user: it wastes the Energy attachment (a retreat does the same without an attack).',
    },
  ],
  // Darkness Energy only powers Munkidori's Adrena-Brain; Phantom Dive needs a Fire and a Psychic.
  attach: [{ card: 'Darkness Energy', to: 'Munkidori', upTo: 1 }],
};
