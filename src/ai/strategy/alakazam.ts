import { cageAhead } from './general';
import type { Condition, DeckStrategy } from './types';

/**
 * The opponent's big Pokemon (ex or Stage 2) are Weak to [P], so Full Moon Rondo does double: Dragons by Fairy Zone
 * (Dragapult ex), or by their own Weakness (Mega Lucario ex, Annihilape). Powerful Hand places damage counters, which
 * Weakness doesn't change: there Lillie's Clefairy ex is the better attacker.
 */
const weakToClefairy: Condition = {
  any: (['Stage 2 Pokemon', 'Pokemon'] as const).flatMap((kind) => {
    const ex = kind === 'Pokemon' ? { ex: true } : {};
    return [
      {
        count: { kind, type: 'Dragon' as const, ...ex },
        in: 'remaining' as const,
        of: 'opponent' as const,
      },
      {
        count: { kind, weakness: 'Psychic' as const, ...ex },
        in: 'remaining' as const,
        of: 'opponent' as const,
      },
    ];
  }),
};
/**
 * No Genesect of theirs with a Tool, whose ACE Nullifier stops our ACE SPEC: Hilda fetched Enriching Energy in front of one,
 * and it stayed in hand (vs Mega Lucario seed 220003, turn 4).
 */
const noAceNullifier: Condition = { aceSpecBlocked: false };
/** Abra lines in play (Abra, Kadabra, Alakazam). */
const abraLine = ['Abra', 'Kadabra', 'Alakazam'];
/** Enough Abra are out: 3, or fewer when the deck has no more to make 3. */
const abrasOut: Condition = {
  any: [
    { count: abraLine, in: 'play', min: 3 },
    {
      all: [
        { count: abraLine, in: 'play', min: 2 },
        { count: 'Abra', in: 'deck', max: 0 },
      ],
    },
    {
      all: [
        { count: abraLine, in: 'play', min: 1 },
        { count: 'Abra', in: 'deck', max: 1 },
      ],
    },
  ],
};
/**
 * An Alakazam is in play or on the way: a Kadabra that can evolve, or Rare Candy in hand with an Abra that can take
 * it (not one put down this turn).
 */
const reachesAlakazam: Condition = {
  any: [
    { count: 'Alakazam', in: 'play' },
    { count: 'Kadabra', in: 'settled' },
    {
      all: [
        { count: 'Rare Candy', in: 'hand' },
        { count: 'Abra', in: 'settled' },
      ],
    },
  ],
};
/**
 * A Pearl may go on Genesect: Clefairy ex won't attack in this matchup (no big Pokemon Weak to [P]), or there is
 * another Pearl for it (two in hand, or one already on it).
 */
const pearlForGenesect: Condition = {
  any: [
    { not: weakToClefairy },
    { count: "Lillie's Pearl", in: 'hand', min: 2 },
    { count: "Lillie's Pearl", in: 'play' },
  ],
};
/**
 * Genesect is worth its Bench place only for ACE Nullifier: while the opponent hasn't used their ACE SPEC, and with a
 * Tool to attach (Handheld Fan, or a Pearl it may take). Otherwise it does nothing but take up the space.
 */
const genesectWorks: Condition = {
  all: [
    { opponentAceSpecUsed: false },
    {
      any: [
        { count: 'Handheld Fan', in: 'hand' },
        { all: [{ count: "Lillie's Pearl", in: 'hand' }, pearlForGenesect] },
      ],
    },
  ],
};
/**
 * A Metal deck, by its Metal Pokemon ex (Mega Excadrill ex, Genesect ex): Lillie's Clefairy ex is Weak to them, an
 * easy 2 Prizes. Kept off the Bench there: 46.7 to 52.3 against Mega Excadrill at 1000 games (2026-12-03).
 */
const metalDeck: Condition = {
  count: { kind: 'Pokemon', type: 'Metal', ex: true },
  in: 'remaining',
  of: 'opponent',
};
/**
 * A Fighting deck, by its Fighting Pokemon ex (Mega Lucario ex): Fezandipiti ex is Weak to Fighting (Aura Jab Knocks
 * it Out in one hit), so Dawn takes it later there.
 */
const fightingDeck: Condition = {
  count: { kind: 'Pokemon', type: 'Fighting', ex: true },
  in: 'remaining',
  of: 'opponent',
};
/**
 * Opposing Stadiums worth replacing: Legendary Pyroduct "severely hurts this deck", Watchtower turns off Run Away
 * Draw, Risky Ruins damages Benched Basics, and the rest are the opponent's engines. (Not Gravity Mountain: not
 * picked.)
 */
const theirStadium: Condition = {
  any: [
    'Legendary Pyroduct',
    "Team Rocket's Watchtower",
    'Risky Ruins',
    'Forest of Vitality',
    'Area Zero Underdepths',
    'Academy at Night',
    "N's Castle",
  ].map((stadium) => ({ stadium })),
};

/**
 * Alakazam Dudunsparce, from the bootstrap Q&A (see docs/ai/alakazam-dudunsparce.md). The hand-size rules are in
 * handAttack.ts.
 */
/**
 * The deck sizes Run Away Draw needs: to set up, and for a Knock Out (see the Dudunsparce `uses` rule). Swept at
 * 1000 games a matchup (2026-12-03): 20 for setup cut the deck-out losses most (53 to 10 against Dragapult); the
 * Knock Out size made no difference between 3 and 10.
 */
const SETUP_DECK = 20;
const SHORT_DECK = 6;
/**
 * The deck size the other draws (Psychic Draw, Flip the Script) need, except for a Knock Out. Swept at 1000 games a
 * matchup (2026-12-03): 10 took the deck-out losses from 27/7/10 to 2/1/0 with no loss in wins; 15 and 20 cost wins.
 */
const DRAW_DECK = 10;
const drawsLeft = (min: number): Condition => ({ count: {}, in: 'deck', min });
/** A draw that is not into a deck-out: a deck of DRAW_DECK, or for the Knock Out a deck of SHORT_DECK. */
const drawSafe: Condition = {
  any: [drawsLeft(DRAW_DECK), { all: [{ handShortOfKnockOut: true }, drawsLeft(SHORT_DECK)] }],
};

export const alakazam: DeckStrategy = {
  deck: 'Alakazam Dudunsparce',
  plan:
    'Bench Abra (Telepathic Psychic Energy fetches more) and Dunsparce, evolve with Psychic Draw or Rare Candy, ' +
    'and hold a big hand for Powerful Hand. Dudunsparce draws and clears itself away.',
  opening: ['Buddy-Buddy Poffin', 'Dawn', 'Poké Pad'],
  priorities: {
    // Hilda's Energy. With no way to an Alakazam (none in play, no Kadabra to evolve, no Rare Candy), Telepathic
    // Psychic Energy, to bench more Abra; once enough Abra are out, Enriching Energy, to draw into the rest of the
    // board (also once an Alakazam has its Energy). The Evolution beside it follows the board.
    search: [
      // Dawn's Basic: the 1st Dunsparce, the 1st and 2nd Abra, then Fezandipiti ex when Flip the Script works this turn,
      // then the 2nd Dunsparce and more Abra; else any other 1-Prize Basic before an ex.
      {
        card: 'Dunsparce',
        first: true,
        from: ['Dawn'],
        when: {
          all: [
            { count: ['Dunsparce', 'Dudunsparce'], in: 'play', max: 0 },
            { count: 'Dunsparce', in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: 'Abra',
        first: true,
        from: ['Dawn'],
        when: {
          all: [
            { count: abraLine, in: 'play', max: 1 },
            { count: 'Abra', in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: 'Fezandipiti ex',
        first: true,
        from: ['Dawn'],
        when: {
          all: [
            { not: fightingDeck },
            { knockedOutLastTurn: true },
            { count: 'Fezandipiti ex', in: 'play', max: 0 },
            { count: 'Fezandipiti ex', in: 'hand', max: 0 },
            drawSafe,
          ],
        },
        note: 'Flip the Script is live this turn',
      },
      {
        card: 'Dunsparce',
        first: true,
        from: ['Dawn'],
        when: {
          all: [
            { count: ['Dunsparce', 'Dudunsparce'], in: 'play', max: 1 },
            { count: 'Dunsparce', in: 'hand', max: 0 },
          ],
        },
      },
      { card: 'Abra', first: true, from: ['Dawn'] },
      {
        card: 'Fezandipiti ex',
        first: true,
        from: ['Dawn'],
        when: {
          all: [
            fightingDeck,
            { knockedOutLastTurn: true },
            { count: 'Fezandipiti ex', in: 'play', max: 0 },
            { count: 'Fezandipiti ex', in: 'hand', max: 0 },
            drawSafe,
          ],
        },
        note: 'Against Fighting it is lower: Weak to Fighting, Aura Jab Knocks it Out in one hit',
      },
      { card: 'Dunsparce', first: true, from: ['Dawn'] },
      { card: { kind: 'Pokemon', ex: false }, first: true, from: ['Dawn'] },
      // Night Stretcher: Psychic Energy for an Alakazam without its [P], else the next Alakazam piece.
      {
        card: 'Psychic Energy',
        from: ['Night Stretcher'],
        when: {
          all: [
            { energyOn: 'Alakazam', type: 'Psychic', min: 0, max: 0 },
            { count: { kind: 'Energy', type: 'Psychic' }, in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: 'Alakazam',
        from: ['Night Stretcher'],
        when: {
          any: [
            { count: 'Kadabra', in: 'play' },
            { count: 'Rare Candy', in: 'hand' },
          ],
        },
      },
      { card: 'Kadabra', from: ['Night Stretcher'], when: { count: 'Abra', in: 'play' } },
      { card: abraLine, from: ['Night Stretcher'] },
      { card: 'Psychic Energy', from: ['Night Stretcher'] },
      {
        card: 'Telepathic Psychic Energy',
        first: true,
        from: ['Hilda'],
        when: { all: [{ not: reachesAlakazam }, { not: abrasOut }] },
      },
      {
        card: 'Enriching Energy',
        first: true,
        from: ['Hilda'],
        when: {
          all: [
            { any: [{ energyOn: 'Alakazam', min: 1 }, abrasOut] },
            { count: 'Enriching Energy', in: 'hand', max: 0 },
            noAceNullifier,
          ],
        },
      },
      // Otherwise, while setting up (an Alakazam on the way, fewer than 3 Abra): still a setup Energy, never plain
      // Psychic. Telepathic for more Abra, else Enriching.
      {
        card: 'Telepathic Psychic Energy',
        first: true,
        from: ['Hilda'],
        when: { settingUp: true },
      },
      {
        card: 'Enriching Energy',
        first: true,
        from: ['Hilda'],
        when: { all: [{ settingUp: true }, noAceNullifier] },
      },
    ],
    setupActive: [
      {
        card: 'Dunsparce',
        note: 'Evolves and Run Away Draw clears it off the Active without a retreat',
      },
      { card: 'Abra' },
    ],
  },
  board: [
    { card: 'Alakazam' },
    { card: 'Dudunsparce' },
    { card: 'Alakazam', note: 'the second Abra line' },
    { card: 'Dudunsparce', note: 'the second Dunsparce' },
    {
      card: 'Genesect',
      when: genesectWorks,
      note: 'Early, with a Tool for ACE Nullifier, while the opponent has not used their ACE SPEC',
    },
    {
      card: "Lillie's Clefairy ex",
      when: {
        all: [
          { not: metalDeck },
          { any: [weakToClefairy, { count: "Lillie's Pearl", in: 'hand' }] },
        ],
      },
      note: 'Against big Pokemon Weak to [P] (Dragons by Fairy Zone), or with a Pearl to attach (then worth 1 Prize)',
    },
    { card: 'Alakazam', note: 'more Abra: Dudunsparce frees Bench space' },
  ],
  attackers: { main: ['Alakazam'], secondary: ["Lillie's Clefairy ex"] },
  // The user: a Benched Kadabra stays unevolved while the Active Alakazam has the Knock Out in hand and the
  // opponent's Bench counters (Phantom Dive with Munkidori) can't Knock the Kadabra Out next turn. After a Judge,
  // that Alakazam evolution and its Psychic Draw rebuild the hand.
  holdBenchEvolution: [
    {
      card: 'Alakazam',
      when: {
        all: [
          { count: 'Alakazam', in: 'active' },
          { energyOn: 'Alakazam', type: 'Psychic', min: 1 },
          { not: { handShortOfKnockOut: true } },
          { not: { benchCountersThreaten: true } },
        ],
      },
      note: 'Kadabra and the Alakazam in hand are the answer to Judge',
    },
  ],
  // Setting up never ends: Run Away Draw and Teleporter keep freeing the Bench, and more Abra and Dunsparce mean
  // more Psychic Draw and Run Away Draw (more cards, more damage). Benched whenever there is room.
  keepBenching: ['Abra', 'Dunsparce'],
  // Late in the game too, while the opponent is far enough from their last Prizes: a Benched Dunsparce is a gust (or
  // snipe) target for them. Further against decks that hit the Bench themselves (Mega Skarmory ex, Phantom Dive).
  keepBenchingLate: [
    {
      above: 3,
      when: {
        any: [{ benchSnipers: true }, { count: 'Dragapult ex', in: 'remaining', of: 'opponent' }],
      },
      note: 'Dragapult (Phantom Dive) and other decks that hit the Bench',
    },
    { above: 2 },
  ],
  // Hoard the hand for Powerful Hand: play only what setup or the Knock Out needs (see handAttack.ts).
  handAttack: { pokemon: 'Alakazam', attack: 'Powerful Hand', perCard: 20 },
  // Alakazam stays the main attacker: Clefairy ex is charged with what is spare.
  buildMainFirst: true,
  uses: [
    {
      card: 'Dudunsparce ex',
      use: 'never',
      when: { not: { count: { kind: 'Pokemon', ex: true }, in: 'play', of: 'opponent', min: 3 } },
      note: 'Only against 3 or more Pokemon ex (Tenacious Tail), or for a Knock Out',
    },
    {
      card: "Boss's Orders",
      use: 'only',
      when: { any: [{ settingUp: false }, { handAttackBlocked: true }] },
      note: 'Only once the board is set up, or past an Active that Powerful Hand does nothing to',
    },
    {
      card: ['Kadabra', 'Alakazam', 'Fezandipiti ex'],
      use: 'only',
      when: drawSafe,
      note: 'Psychic Draw and Flip the Script, not into a deck-out',
    },
    {
      card: 'Abra',
      use: 'never',
      note: "Teleporter only as a pivot, in place of a retreat (see `planRetreat`), never just because it's free",
    },
    {
      card: 'Wondrous Patch',
      use: 'only',
      when: {
        any: [
          {
            all: [
              { count: 'Alakazam', in: 'bench' },
              { energyOn: 'Alakazam', type: 'Psychic', min: 0, max: 0 },
            ],
          },
          {
            all: [
              { count: "Lillie's Clefairy ex", in: 'bench' },
              { energyOn: "Lillie's Clefairy ex", min: 0, max: 1 },
            ],
          },
        ],
      },
      note: 'Onto a Benched Alakazam without its [P], or a Benched Clefairy ex short of Energy',
    },
    {
      card: 'Night Stretcher',
      use: 'only',
      when: {
        any: [
          { count: 'Psychic Energy', in: 'discard' },
          { count: abraLine, in: 'discard' },
        ],
      },
      note: 'Only for Psychic Energy or an Alakazam piece',
    },
    {
      card: 'Sacred Ash',
      use: 'only',
      when: {
        count: ['Abra', 'Kadabra', 'Alakazam'],
        in: 'discard',
        min: 3,
      },
      note: 'Once 3 or more Alakazam-line pieces are in the discard pile',
    },
    {
      card: 'Battle Cage',
      use: 'only',
      when: {
        all: [
          { not: { stadium: 'Battle Cage' } },
          {
            any: [{ benchCountersThreaten: true }, theirStadium, cageAhead],
          },
        ],
      },
      note: 'When Phantom Dive or Adrena-Brain could Knock Out a Benched Pokemon; or to replace their Stadium',
    },
    // Before the Basics come down: Risky Ruins put 2 counters on each of four, then the Cage replaced it (vs Starmie Froslass
    // seed 220005, turn 4).
    { card: 'Battle Cage', use: 'prefer', first: true, when: { stadium: 'Risky Ruins' } },
    {
      card: 'Special Red Card',
      use: 'only',
      // (3 Prizes or fewer is the card's own condition.) Into a hand of 6 or more: below that, 3 new cards are no
      // loss to them, and the Red Card is 20 damage kept in hand.
      when: {
        all: [
          { prizesLeft: { max: 3 }, of: 'opponent' },
          {
            handSize: { min: 6 },
            of: 'opponent',
          },
        ],
      },
      note: 'Late-game disruption: the opponent trades their hand for 3 cards',
    },
    {
      card: 'Dudunsparce',
      use: 'only',
      // (Not into a deck-out: a smaller deck draws only for the Knock Out, and a nearly empty one not at all.)
      when: {
        all: [
          {
            any: [
              { all: [{ settingUp: true }, { count: {}, in: 'deck', min: SETUP_DECK }] },
              { all: [{ handShortOfKnockOut: true }, { count: {}, in: 'deck', min: SHORT_DECK }] },
            ],
          },
          // From the Active Spot, only with a 1-Prize Pokemon on the Bench to come up (not Fezandipiti ex alone).
          {
            any: [
              { count: 'Dudunsparce', in: 'active', max: 0 },
              { count: { kind: 'Pokemon', ex: false }, in: 'bench', min: 1 },
            ],
          },
        ],
      },
      note: 'Run Away Draw only when the hand is short of the Knock Out, or pieces are missing in setup, and not into a deck-out',
    },
  ],
  benchOnly: [
    {
      card: 'Genesect',
      when: genesectWorks,
      note: 'Only with a Tool to attach, and until the opponent has used their ACE SPEC',
    },
    {
      card: "Lillie's Clefairy ex",
      when: {
        all: [
          { not: metalDeck },
          {
            any: [
              weakToClefairy,
              { all: [{ count: 'Alakazam', in: 'play' }, { handShortOfKnockOut: true }] },
              { handAttackBlocked: true },
              // With Lillie's Pearl to attach, it is worth only 1 Prize. (The hand floor keeps both the Clefairy and the
              // Pearl in hand when playing them would cost a Powerful Hand Knock Out: see handAttack.ts.)
              { count: "Lillie's Pearl", in: 'hand' },
            ],
          },
        ],
      },
      note: 'Early against big Pokemon Weak to [P] (Dragons by Fairy Zone), with a Pearl to attach, or once Alakazam falls short of the Knock Out',
    },
    {
      card: 'Fezandipiti ex',
      when: { knockedOutLastTurn: true },
      note: 'draw only, never attacks',
    },
  ],
  attach: [
    // Past Powerful Hand's reach Clefairy ex is the attacker
    ...['Mist Energy', 'Enriching Energy', 'Psychic Energy', 'Telepathic Psychic Energy'].map(
      (card) => ({
        card,
        to: "Lillie's Clefairy ex",
        upTo: 2,
        reserves: false,
        when: { handAttackBlocked: true },
      }),
    ),
    // Onto Abra while it still finds Abra (otherwise it is plain Psychic Energy, for whoever needs it).
    // One without Energy first, of the whole line, before a second Energy on an Abra.
    ...[
      { to: 'Abra', upTo: 1 },
      { to: ['Alakazam', 'Kadabra', "Lillie's Clefairy ex"], upTo: 1 },
      { to: 'Abra' },
    ].map((spot) => ({
      card: 'Telepathic Psychic Energy',
      ...spot,
      when: { all: [{ not: abrasOut }, { count: 'Abra', in: 'deck' as const, min: 1 }] },
      note: 'Turn 1: fetches 2 more Abra',
    })),
    // Once enough Abra are out, basic Psychic goes on before Telepathic (Telepathic only fetches Abra then), so the
    // basics reach the discard pile for Wondrous Patch to use
    { card: 'Psychic Energy', to: 'Alakazam', upTo: 1, when: abrasOut },
    { card: 'Psychic Energy', to: "Lillie's Clefairy ex", upTo: 2, when: abrasOut },
    { card: 'Enriching Energy', to: 'Dunsparce', note: 'Draw 4; Run Away Draw shuffles it back' },
    { card: 'Enriching Energy', to: 'Dudunsparce' },
    // Without a Dunsparce line in play: still worth its 4 cards while setting up or on a small hand. Clefairy ex first
    // (Full Moon Rondo uses the [C]). Not the Abra line, which needs [P]: `digAttachment` puts it there only when
    // nothing else is in play at the end of a setup turn and the hand has no [P] for the line.
    ...["Lillie's Clefairy ex", 'Genesect', 'Fezandipiti ex'].map((to) => ({
      card: 'Enriching Energy',
      to,
      when: { any: [{ settingUp: true }, { handSize: { max: 3 } }] },
    })),
    { card: "Lillie's Pearl", to: "Lillie's Clefairy ex" },
    // Genesect's ACE Nullifier needs a Tool: Handheld Fan first; a Pearl only where Clefairy ex won't attack (not
    // against Pokemon Weak to [P]), or with another Pearl for Clefairy (two in hand, or one already on it).
    {
      card: 'Handheld Fan',
      to: 'Genesect',
      when: { opponentAceSpecUsed: false },
      note: 'Any Tool turns on ACE Nullifier',
    },
    // Otherwise on the Active, which is the one to be hit.
    {
      card: 'Handheld Fan',
      to: ['Alakazam', 'Kadabra', 'Abra', 'Dunsparce', 'Dudunsparce', 'Dudunsparce ex'],
      spot: 'active',
      // (Not while a Genesect in hand is still to be benched for it.)
      when: { not: { all: [{ opponentAceSpecUsed: false }, { count: 'Genesect', in: 'hand' }] } },
    },
    {
      card: "Lillie's Pearl",
      to: 'Genesect',
      when: pearlForGenesect,
      note: 'Any Tool turns on ACE Nullifier',
    },
  ],
  attacks: [
    { pokemon: 'Dudunsparce', attack: 'Land Crush', use: 'never', note: 'A draw engine only' },
    {
      pokemon: 'Dunsparce',
      attack: 'Trading Places',
      use: 'never',
      note: 'It brings up someone worth more to the opponent for no damage',
    },
    {
      pokemon: 'Kadabra',
      attack: 'Super Psy Bolt',
      use: 'only',
      when: { attackTakes: { min: 1 } },
      note: 'Only for a Knock Out: Kadabra stays safe on the Bench to evolve into Alakazam',
    },
  ],
};

/**
 * The same deck and plan, led by the self-taught pilot (src/ai/pilot/lead.ts, docs/ai/pilot.md). For testers to play next to
 * the old one until one of them is retired.
 */
export const alakazamNew: DeckStrategy = {
  ...alakazam,
  deck: 'Alakazam Dudunsparce (New)',
  trialOf: 'Alakazam Dudunsparce',
};
