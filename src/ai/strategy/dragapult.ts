import type { Condition, DeckStrategy } from './types';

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

/** The user: Rosa's Encouragement only to put a Fire or Psychic onto a Dragapult ex that lacks it. */
const rosaHelps: Condition = {
  any: (['Fire', 'Psychic'] as const).map((type) => ({
    all: [
      { count: { kind: 'Basic Energy', type }, in: 'discard' },
      { energyOn: 'Dragapult ex', type, min: 0, max: 0 },
    ],
  })),
};

/**
 * An opposing Alakazam line with a big hand to fuel Powerful Hand (2 counters a card: 14 cards one-shot a Dragapult
 * ex). Unfair Stamp (they draw 2) or Judge (they draw 4) is worth more than any other Supporter then. Without
 * this, a set-up hand of 6+ kept the Stamp ("not worth throwing a good hand away"). Tuning vs Alakazam, 2026-12-11: +1.3 ± 1.8
 * over 300 games. (Genesect's ACE Nullifier blocks the Stamp, an ACE SPEC: that held it in 3 of the games read.)
 */
const alakazamLoaded: Condition = {
  all: [
    {
      any: [
        { count: 'Alakazam', in: 'play', of: 'opponent' },
        { count: 'Kadabra', in: 'play', of: 'opponent' },
      ],
    },
    { handSize: { min: 7 }, of: 'opponent' },
  ],
};

/**
 * Dragapult, v2: learned from self-play against Mega Lucario and Mega Excadrill (see docs/ai/dragapult-tuning.md),
 * then tuned against Mega Lucario over 4000-game paired runs (docs/ai/dragapult-vs-lucario-log.md). Two Dreepy
 * lines to Dragapult ex, Munkidori to move damage onto the Bench Phantom Dive has spread (and to attack: its
 * Psychic Mind Bend hits Fighting decks for Weakness), Drakloak to dig, and the draw Pokemon only when they are
 * needed.
 */
export const dragapult: DeckStrategy = {
  deck: 'Dragapult',
  plan: 'Two Dragapult ex fed by Drakloak draws; Phantom Dive spreads 6 counters to take Prizes off the Bench.',
  opening: ['Buddy-Buddy Poffin', 'Poké Pad'],
  board: [
    // The user: "as many Drakloaks early game as possible to guarantee a steady stream of card draws". Two lines
    // come first; Munkidori now comes ahead of the third Drakloak (part of +1.9 against Mega Lucario, see below).
    { card: 'Dragapult ex', note: 'from the first Dreepy' },
    { card: 'Dragapult ex', note: 'the second line: a second Drakloak drawing meanwhile' },
    // (Two Munkidori measured -1.1 against Mega Lucario.)
    {
      card: 'Munkidori',
      note: 'Adrena-Brain adds 3 counters a turn to what Phantom Dive spread; Mind Bend against Fighting',
    },
    { card: 'Drakloak', note: 'a third line, for its draw' },
  ],
  // Dreepy and Drakloak are no longer secondary attackers: the bot retreated Budew into a Dreepy or Drakloak with the
  // Energy for Bite or Dragon Headbutt, and Mega Lucario ex Knocked the line Out one by one (+3.9 without them).
  // Munkidori is: Mind Bend is Psychic, 120 and Confusion on the Psychic-weak Riolu, Makuhita, Hariyama and Mega
  // Lucario ex, and Munkidori resists Fighting (Aura Jab does 100 to its 110 HP). (Munkidori as a main attacker
  // measured -1.4, Fezandipiti ex as a secondary one -0.3.)
  attackers: { main: ['Dragapult ex'], secondary: ['Munkidori'] },
  benchOnly: [{ card: 'Fezandipiti ex', needed: true }],
  buildMainFirst: true,
  // Dunsparce evolves into the single-Prize Dudunsparce (draw 3). The user (2026-12-25): the 2-Prize Dudunsparce ex only
  // for a Knock Out worth 2 Prizes or when nothing better is there. (Until then it was never played: against Mega Lucario
  // it sat Active and gave up 2 Prizes, and few decks had the ex for Tenacious Tail.)
  evolveLastResort: ['Dudunsparce ex'],
  // The guide's Boss's Orders "also used as an Energy denial card": only while Phantom Dive is out of reach, setup
  // included (the user, 2026-12-07; the earlier set-up-board-only version measured -0.6 against Mega Lucario).
  // (Against Mega Excadrill, 300 games: 57 stall gusts, 26 of them on Mega Excadrill ex itself, which attacked next
  // turn 24 times; Genesect ex 28, retreated 16 times. Without any stall gust: -4.6 ± 2.2, priced on 40 games.)
  gustToStall: true,
  // The user: Boss's Orders up a big non-sniper (Mega Excadrill ex) while Fezandipiti ex snipes from the Active.
  // (Without it: -0.4 ± 0.3, priced on 40 games.)
  gustOffSniper: true,
  // The user: retreat into Budew and get Itchy Pollen off very early, but not for more than 1 Energy.
  // The user: evolve into Dragapult ex only to Phantom Dive that turn; Recon Directive keeps the Energy that
  // brings Phantom Dive first, and Dragapult ex only if it can attack (else a Supporter); Crispin takes the
  // missing type, then Psychic if Dragapult ex can be Knocked Out next turn, else Darkness with another
  // acceleration card in hand, else Psychic.
  // The Knock Out search plays Crispin too: Phantom Dive's bench counters take the Prize the Boss's Orders + Jet Headbutt
  // line took (game 3177510966 turn 8), and the 200 goes on top.
  energyForKnockOut: true,
  keyAttack: {
    pokemon: 'Dragapult ex',
    attack: 'Phantom Dive',
    draws: ['Recon Directive'],
    accelerators: ['Crispin'],
    fromDiscard: ["Rosa's Encouragement"],
    keepOne: 'Drakloak',
    // The user: the last Drakloak evolves only to Phantom Dive that turn (option 2; evolving every Drakloak only
    // to attack measured -2.0 / -2.6).
    evolveOnlyToAttack: true,
    // The user: a Benched Drakloak evolves into Tera Dragapult ex while the opponent can snipe the Bench (game 7000)
    evolveWhenSniped: true,
    // Tuning vs Alakazam: Dragapult ex evolved in front for a Jet Headbutt and fell to Powerful Hand (2 Prizes for 1).
    noExposeTo: ['Alakazam', 'Kadabra'],
    spread: 6,
    // The user (2026-12-25): Phantom Dive over Mind Bend, but Mind Bend stalls or chips an attacker that can Knock Out
    // Dragapult ex easily (Mega Excadrill ex, Mega Rayquaza ex) and that Phantom Dive doesn't Knock Out.
    overSecondary: true,
    // (Walls in front while no Dragapult ex can attack: neutral as a promotion rule, -3.3 with the retreat
    // restriction; not used. See docs/ai/dragapult-tuning.md.) What a key attack also brings for this deck (see
    // bot.ts and plan.ts): Dreepy and Drakloak are promoted last, an unready Dragapult ex out of Knock Out range
    // may be promoted to soak a hit, a Drakloak evolves a Benched Dreepy before an Active one that falls next
    // turn, and no Energy goes on an Active that falls next turn without bringing Phantom Dive. Also (keyAttack.ts,
    // situation.ts): the last Drakloak evolves anyway when it falls next turn in front and Dragapult ex would not;
    // Meowth ex and Fezandipiti ex are promoted last of all; and a lone Active with no Basic in hand plays whatever
    // may find one, benching any Basic it gets.
  },
  // Not from Munkidori, which survives a Fighting attack and attacks back (+0.6 against Mega Lucario). (Turn 1 only:
  // -0.4; only when the retreat is paid without a Fire or Psychic: -0.9.)
  earlyLead: {
    card: 'Budew',
    turns: 2,
    maxRetreat: 1,
    except: ['Munkidori'],
    // The tester: an idle Dunsparce passed turn after turn with Budew benched. Not measured.
    whenIdle: true,
    // (Benched even when the board's slots fill the Bench: game 7003, Fezandipiti ex sat Active instead.)
    bench: true,
    // The user: Budew shields the Bench until a Dragapult ex can Phantom Dive, not just for 2 turns
    untilKeyReady: true,
    // The user: Budew never retreats into a Dragapult ex that can't Phantom Dive this turn, neither to Jet Headbutt
    // nor to soak the hit (+0.5 ± 0.5 against Mega Lucario, 1000 games; games with no Phantom Dive 161 -> 150).
    holdsLock: true,
  },
  // The user: the turn's one manual attachment comes just behind setting up the first board pieces (0-2: the two
  // lines and Munkidori). (1 or 3 changes next to nothing against Mega Lucario.)
  energyAfterBoard: 2,
  uses: [
    {
      card: 'Ultra Ball',
      use: 'prefer',
      when: {
        all: [
          {
            all: [
              { turn: { max: 2 } },
              { openingTurn: false },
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
    // (Ultra Ball for Fezandipiti ex after a Knock Out, the user's rule, measured -1.1 against Mega Lucario: the
    // 2-Prize Fezandipiti ex on the Bench is a Boss's Orders or Heave-Ho Catcher target. Removed.)
    // Crushing Hammer is a coin flip: played before the rest of the turn, so the turn is decided knowing the result.
    // (Against Mega Lucario, never playing it measured -8.4: Energy denial is the deck's strongest disruption.)
    { card: 'Crushing Hammer', use: 'prefer' },
    // Cut a loaded Alakazam hand down. An Item, so after Crispin, whose Energy it would shuffle away.
    { card: 'Unfair Stamp', use: 'prefer', when: alakazamLoaded },
    // Battle Cage stops Phantom Dive's Bench counters (131 of 229 dives against Alakazam placed none). Risky Ruins
    // replaces it, once a Dragapult ex is in play to dive.
    {
      card: 'Risky Ruins',
      use: 'prefer',
      first: true,
      when: {
        all: [{ stadium: 'Battle Cage' }, { count: 'Dragapult ex', in: 'play' }],
      },
    },
    { card: 'Judge', use: 'prefer', when: alakazamLoaded },
    // The user: Risky Ruins damaging your own Munkidori is the point: Adrena-Brain moves those counters on, and with
    // Phantom Dive's 6 they Knock Out 80-HP Benched Pokemon. So it goes down before a Munkidori from the hand is
    // benched (16 Munkidori in 300 games against N Zoroark were benched with Ruins in hand). Not with a Budew in hand,
    // which would be benched into it too (30 HP).
    {
      card: 'Risky Ruins',
      use: 'prefer',
      first: true,
      when: {
        all: [
          { count: 'Munkidori', in: 'hand' },
          { benchHasRoom: true },
          { not: { stadium: 'Risky Ruins' } },
          { not: { count: 'Budew', in: 'hand' } },
        ],
      },
    },
    // The user's order: Lillie's Determination sets the board up (after the Drakloak and Fezandipiti draws), then
    // Crispin finds the Energy for attacks, and Rosa's Encouragement speeds Energy up later.
    {
      card: 'Crispin',
      use: 'prefer',
      // The user: also to fire Phantom Dive this turn, if a Drakloak is left after the evolution.
      when: { any: [{ not: { settingUp: true } }, { accelerationAttacks: true }] },
    },
    { card: "Rosa's Encouragement", use: 'only', when: rosaHelps },
    { card: "Rosa's Encouragement", use: 'prefer', when: rosaHelps },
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
    {
      card: 'Unfair Stamp',
      use: 'only',
      when: { any: [{ settingUp: true }, { turn: { min: 4 } }] },
    },
    // (No Lillie's Determination or Judge while the hand holds the Drakloak for a Dreepy in play: -0.6 against Mega
    // Lucario, the 6-8 card draw is worth more.)
    // (Unfair Stamp or Judge preferred late with Meowth ex or Fezandipiti ex in play, Judge into a hand of 6+, Stamp
    // into a hand of 4+: 0 to -0.2 against Mega Lucario. Stamp is already played whenever it can be, and Judge only
    // changes a few games.)
  ],
  priorities: {
    // The user's discard order (Ultra Ball and the like), most expendable first.
    discard: [
      { card: 'Ultra Ball' },
      { card: 'Judge' },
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
      {
        card: 'Risky Ruins',
        when: { count: 'Risky Ruins', in: 'hand', min: 2 },
      },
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
      // "One early Dragapult ex at most": the last copy in hand is kept, and so is any once one is in the discard.
      // (Only the second rule before: Ultra Ball on turn 3 gave up the one Dragapult ex for two waiting Drakloak and
      // kept Rosa's Encouragement, puzzle dragapult-keep-dragapult-ex-early.)
      {
        card: 'Dragapult ex',
        when: {
          all: [
            { turn: { max: 3 } },
            {
              any: [
                { count: 'Dragapult ex', in: 'discard' },
                { count: 'Dragapult ex', in: 'hand', max: 1 },
              ],
            },
          ],
        },
      },
      { card: { kind: 'Basic Energy', type: 'Fire' } },
      { card: { kind: 'Basic Energy', type: 'Psychic' } },
      // The only way past Battle Cage, which stops Phantom Dive's Bench counters.
      { card: 'Risky Ruins', when: { count: 'Battle Cage', in: 'remaining', of: 'opponent' } },
      { card: ['Dreepy', 'Drakloak'], when: { turn: { max: 3 } } },
      // The user (game 3177510966 turn 2): Ultra Ball discarded Buddy-Buddy Poffin with one Dreepy in play.
      { card: 'Buddy-Buddy Poffin', when: { all: [{ turn: { max: 3 } }, { settingUp: true }] } },
      { card: "Rosa's Encouragement" },
      { card: 'Crispin', when: { count: { kind: 'Basic Energy' }, in: 'deck' } },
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
            { turn: { max: 2 } },
            { openingTurn: false },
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
      // The user's early order: 2 Dreepy, 1 Drakloak for next turn (unless a Lillie's or Judge is about to
      // shuffle the hand away), then the first Budew. (A card already in hand isn't preferred again.)
      // (The same all game long, not only on turns 1-2: +0.1, not used.)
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
        // The user: only 1 is searched for.
        upTo: 1,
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
    // The user's order: Budew, Dunsparce (free retreat, can be sacrificed), Munkidori, Dreepy; Munkidori ahead of
    // all against Fighting attackers (it resists them). Not measured.
    setupActive: [
      {
        card: 'Munkidori',
        // `main`: a stray Fighting Basic (Mega Excadrill's Drilbur) doesn't count.
        when: { count: { type: 'Fighting' }, in: 'remaining', of: 'opponent', main: true },
      },
      { card: 'Budew' },
      { card: 'Dunsparce' },
      { card: 'Munkidori' },
      { card: 'Dreepy' },
    ],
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
  attach: [
    { card: 'Darkness Energy', to: 'Munkidori', upTo: 1 },
    {
      card: { kind: 'Basic Energy', type: 'Psychic' },
      to: 'Munkidori',
      spot: 'active',
      upTo: 2,
      reserves: false,
      // Psychic onto an Active Munkidori with Darkness, for Mind Bend while it walls, unless a Dragapult ex with Fire
      // needs it. Not reserved: Psychic still goes to Dragapult ex otherwise. +0.5 ± 0.4
      // against Mega Lucario, 1000 games. (Only while no Dragapult ex holds Energy +0.4, whatever they hold +0.4: a
      // Psychic is rarely in hand on Munkidori's idle turns.) Against N Zoroark, games dpz-base 44 and 46: not while a
      // Dragapult ex in play lacks a Psychic, Fire or not, 2 in hand or not (the second went to Lillie's shuffle; the
      // Fire came next turn and Phantom Dive a turn later).
      when: {
        all: [
          { energyOn: 'Munkidori', type: 'Darkness', min: 1 },
          { not: { energyOn: 'Dragapult ex', type: 'Psychic', min: 0, max: 0 } },
        ],
      },
    },
  ],
};

/**
 * The same deck and plan, led by the self-taught pilot (src/ai/pilot/lead.ts, docs/ai/pilot.md). For testers to play next to
 * the old one until one of them is retired (owner, 2026-12-31).
 */
export const dragapultNew: DeckStrategy = {
  ...dragapult,
  deck: 'Dragapult (New)',
  trialOf: 'Dragapult',
};
