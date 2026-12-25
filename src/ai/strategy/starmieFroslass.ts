import type { Condition, DeckStrategy } from './types';

const STARMIE = 'Mega Starmie ex';
const MEGA_FROSLASS = 'Mega Froslass ex';
const FROSLASS = 'Froslass';
const MEGAS = [STARMIE, MEGA_FROSLASS];
const LILLIES = "Lillie's Determination";

/**
 * The owner: Lucian forces a large hand when the opponent plays theirs down to avoid Resentful Refrain. They draw 6 on
 * heads (300) and 3 on tails (150), so into 3 cards or fewer it never does less.
 */
const lucianLoadsRefrain: Condition = {
  all: [
    { count: MEGA_FROSLASS, in: 'active' },
    { energyOn: MEGA_FROSLASS, type: 'Water', min: 1 },
    { handSize: { max: 3 }, of: 'opponent' },
    { not: { canKnockOut: 'any' } },
  ],
};

/** No Mega in play to attack yet. */
const noMega: Condition = { count: MEGAS, in: 'play', max: 0 };

/** The opponent has at least as many Pokemon with an Ability as this: Freezing Shroud pays off. */
const theirAbilities = (min: number): Condition => ({
  count: { kind: 'Pokemon', ability: true },
  in: 'play',
  of: 'opponent',
  min,
});

/**
 * Starmie Froslass, planned by Claude and reviewed by the owner (2026-12-24): Mega Starmie ex usually attacks early, a
 * Snorunt on the Bench is the threat of a Mega Froslass ex, and Legacy Energy goes on whoever attacks. The notes and
 * what was tried are in docs/ai/starmie-froslass.md.
 */
export const starmieFroslass: DeckStrategy = {
  deck: 'Starmie Froslass',
  plan:
    'Mega Starmie ex attacks early for one Energy (120, and 50 to the Bench); Froslass, Munkidori and Risky Ruins add ' +
    "the last points. A Benched Snorunt threatens Mega Froslass ex, 50 for each card in the opponent's hand.",
  // The owner: first, to evolve a turn sooner.
  goFirst: true,
  board: [
    { card: STARMIE },
    { card: 'Snorunt', note: 'The owner: the threat of a Mega Froslass ex' },
    { card: 'Munkidori' },
    { card: FROSLASS, when: theirAbilities(2) },
    { card: 'Munkidori' },
    { card: STARMIE },
  ],
  attackers: { main: MEGAS, secondary: ['Mew ex'] },
  setUpAtMost: { [STARMIE]: 2, [MEGA_FROSLASS]: 2 },
  energyForKnockOut: true,
  // Ten Energy: none goes to pay a retreat into Budew.
  earlyLead: { card: 'Budew', turns: 2, maxRetreat: 0 },
  promoteEvolving: true,
  weighsReply: true,
  // Mew ex comes down to borrow a Benched Mega's attack for a Knock Out, Munkidori for Adrena-Brain's last 30.
  benchForKnockOut: { cards: ['Mew ex', 'Munkidori'], minPrizes: 1 },
  // What the searches in hand reach this turn: Hilda's Mega and Energy, Poké Pad's Munkidori, Ultra Ball for the Meowth ex
  // that fetches Boss's Orders or Crispin. (The misplay review in docs/ai/starmie-froslass.md has the turns.)
  findersForKnockOut: ['Hilda', 'Poké Pad'],
  switchForKnockOut: true,
  meowthForEnergy: true,
  // One Water pays for an attack of either Mega: it goes where it readies another one.
  linesReady: true,
  spreadEnergy: 'evolved',
  evolvesToSurvive: true,
  benchOnly: [
    { card: 'Mew ex', when: { all: [{ count: MEGAS, in: 'bench' }, { late: true }] } },
    { card: 'Yveltal', when: { count: {}, in: 'play', max: 1 } },
  ],
  priorities: {
    setupActive: [
      { card: 'Budew' },
      { card: 'Yveltal' },
      { card: 'Munkidori' },
      { card: 'Snorunt' },
      { card: 'Staryu' },
      { card: 'Mew ex' },
      { card: 'Meowth ex' },
    ],
    promote: [{ card: STARMIE }, { card: MEGA_FROSLASS }],
    search: [
      { card: 'Staryu', from: ['Buddy-Buddy Poffin'], first: true, upTo: 1 },
      { card: 'Snorunt', from: ['Buddy-Buddy Poffin'], first: true, upTo: 2 },
      {
        card: STARMIE,
        from: ['Hilda', 'Ultra Ball', "Larry's Skill"],
        when: { count: 'Staryu', in: 'play' },
      },
      {
        card: MEGA_FROSLASS,
        from: ['Hilda', 'Ultra Ball', "Larry's Skill"],
        when: { count: 'Snorunt', in: 'play' },
      },
      // The one that attacks this turn first.
      {
        card: STARMIE,
        from: ['Salvatore'],
        first: true,
        when: { salvatoreAttacksWith: [STARMIE] },
      },
      {
        card: MEGA_FROSLASS,
        from: ['Salvatore'],
        first: true,
        when: { salvatoreAttacksWith: [MEGA_FROSLASS] },
      },
      { card: STARMIE, from: ['Salvatore'], when: { count: 'Staryu', in: 'play' } },
      { card: MEGA_FROSLASS, from: ['Salvatore'] },
      {
        card: 'Water Energy',
        from: ['Hilda', 'Crispin', "Larry's Skill"],
        when: { count: ['Water Energy', 'Legacy Energy'], in: 'hand', max: 0 },
      },
      // (Not a third Darkness with two in hand: a Mega Starmie ex had nothing to attack with later.)
      { card: 'Darkness Energy', from: ['Hilda', 'Crispin'], when: { count: 'Darkness Energy', in: 'hand', max: 0 } },
      { card: ['Water Energy', 'Legacy Energy'], from: ['Hilda', 'Crispin'] },
      // The owner: Meowth ex for Salvatore when he gives the first Mega attack, with the Energy ready.
      {
        card: 'Meowth ex',
        from: ['Ultra Ball'],
        first: true,
        when: {
          all: [
            { not: { stadium: "Team Rocket's Watchtower" } },
            { count: 'Meowth ex', in: 'hand', max: 0 },
            { meowthFindsSalvatore: true },
          ],
        },
      },
      {
        card: 'Salvatore',
        from: ['Last-Ditch Catch'],
        first: true,
        when: { salvatoreAttacksWith: MEGAS },
      },
      // A hand with no Supporter to set up with: Ultra Ball for Meowth ex, for Lillie's Determination.
      {
        card: 'Meowth ex',
        from: ['Ultra Ball'],
        first: true,
        when: {
          all: [
            { openingTurn: false },
            { settingUp: true },
            { benchHasRoom: true },
            { not: { stadium: "Team Rocket's Watchtower" } },
            { supporterPlayed: false },
            { prizesLeft: { min: 3 }, of: 'opponent' },
            { count: [LILLIES, 'Hilda', 'Meowth ex'], in: 'hand', max: 0 },
            { count: LILLIES, in: 'deck' },
            { count: 'Meowth ex', in: 'play', max: 0 },
          ],
        },
      },
      { card: LILLIES, from: ['Last-Ditch Catch'], first: true, when: { settingUp: true } },
    ],
    keep: [
      {
        card: 'Ignition Energy',
        when: {
          any: [
            { all: [{ count: MEGAS, in: 'active' }, { canAttack: false }] },
            { salvatoreAttacksWith: MEGAS },
          ],
        },
      },
      {
        card: ['Water Energy', 'Legacy Energy'],
        when: { count: ['Water Energy', 'Legacy Energy'], in: 'hand', max: 1 },
      },
      { card: 'Risky Ruins', when: { count: 'Battle Cage', in: 'remaining', of: 'opponent' } },
    ],
    discard: [
      { card: 'Psychic Energy' },
      { card: "Larry's Skill" },
      { card: 'Yveltal' },
      { card: 'Risky Ruins', when: { count: 'Risky Ruins', in: 'hand', min: 2 } },
      { card: LILLIES, when: { not: { settingUp: true } } },
      { card: 'Lucian', when: { not: { settingUp: true } } },
    ],
    target: [
      {
        card: [
          'Dreepy',
          'Drakloak',
          'Riolu',
          'Beldum',
          'Metang',
          'Drilbur',
          'Abra',
          'Kadabra',
          'Applin',
        ],
      },
      { card: { ex: true } },
    ],
  },
  attach: [
    // (`strict`: not toward Absolute Snow or Nebula Beam while no Munkidori is in play, the owner 2026-12-24.)
    { card: 'Darkness Energy', to: 'Munkidori', upTo: 1, strict: true },
    { card: 'Air Balloon', to: STARMIE, upTo: 1 },
    { card: 'Air Balloon', to: 'Munkidori', spot: 'active', upTo: 1 },
  ],
  uses: [
    // It throws the hand away for a Mega, a Supporter and an Energy: only from a small hand that does nothing.
    {
      card: "Larry's Skill",
      use: 'only',
      when: {
        all: [
          { canAttack: false },
          { handSize: { max: 5 } },
          { count: [...MEGAS, 'Staryu', 'Snorunt'], in: 'play' },
          { count: [LILLIES, 'Hilda', 'Crispin', 'Salvatore'], in: 'hand', max: 0 },
        ],
      },
    },
    {
      card: LILLIES,
      use: 'prefer',
      when: {
        all: [
          { settingUp: true },
          { prizesLeft: { min: 6 } },
          { not: { all: [{ canPlay: 'Salvatore' }, { salvatoreAttacksWith: MEGAS }] } },
        ],
      },
    },
    {
      card: 'Salvatore',
      use: 'only',
      when: { any: [noMega, { not: { count: MEGAS, in: 'active' } }] },
    },
    {
      card: 'Salvatore',
      use: 'prefer',
      when: { salvatoreAttacksWith: MEGAS },
    },
    {
      card: 'Crispin',
      use: 'prefer',
      when: { count: ['Water Energy', 'Legacy Energy', 'Darkness Energy'], in: 'hand', max: 0 },
    },
    {
      card: 'Lucian',
      use: 'only',
      when: {
        all: [
          { not: { all: [{ count: MEGA_FROSLASS, in: 'active' }, { canKnockOut: 'any' }] } },
          {
            any: [
              { handSize: { min: 6 }, of: 'opponent' },
              { all: [{ settingUp: true }, { handSize: { max: 3 } }] },
              lucianLoadsRefrain,
            ],
          },
        ],
      },
    },
    { card: 'Lucian', use: 'prefer', when: lucianLoadsRefrain },
    { card: "Wally's Compassion", use: 'only', when: { damageOn: MEGAS, min: 150 } },
    {
      card: 'Risky Ruins',
      use: 'only',
      when: {
        any: [
          { stadiumOwner: 'opponent' },
          { count: ['Staryu', 'Snorunt'], in: 'hand', max: 0 },
          { count: 'Munkidori', in: 'hand' },
        ],
      },
    },
  ],
  attacks: [
    {
      pokemon: MEGA_FROSLASS,
      attack: 'Absolute Snow',
      use: 'never',
      when: { handSize: { min: 3 }, of: 'opponent' },
    },
  ],
};
