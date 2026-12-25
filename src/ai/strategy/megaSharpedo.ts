import type { Condition, DeckStrategy } from './types';

const SHARPEDO = 'Mega Sharpedo ex';
const CARVANHA = 'Carvanha';
const TOXTRICITY = 'Toxtricity';
const TATSUGIRI = 'Tatsugiri';
const PECHARUNT = 'Pecharunt ex';
const MUNKIDORI = 'Munkidori';
const FEZANDIPITI = 'Fezandipiti ex';
const WATCHTOWER = "Team Rocket's Watchtower";
const LILLIES = "Lillie's Determination";
const PETREL = "Team Rocket's Petrel";
const DARK = 'Darkness Energy';

const missing = (card: string): Condition => ({ count: card, in: 'play', max: 0 });
/** Neither in play nor in hand. */
const lacking = (card: string): Condition => ({
  all: [missing(card), { count: card, in: 'hand', max: 0 }],
});
const sharpedoUp: Condition = { count: SHARPEDO, in: 'play' };
/** The turn's loop can run: retreat into Tatsugiri, then Subjugating Chains brings a Mega Sharpedo ex back up. */
const loopReady: Condition = {
  all: [
    { count: SHARPEDO, in: 'bench' },
    { count: PECHARUNT, in: 'play' },
  ],
};
/** A charged Sharpedo waits on the Bench with no Subjugating Chains to bring it up. */
const pushMissing: Condition = {
  all: [
    { energyOn: SHARPEDO },
    { count: SHARPEDO, in: 'active', max: 0 },
    lacking(PECHARUNT),
    { count: PECHARUNT, in: 'deck' },
    { benchHasRoom: true },
  ],
};
/** A charged Carvanha waits for the first Mega Sharpedo ex. */
const evolutionMissing: Condition = {
  all: [
    { energyOn: CARVANHA },
    lacking(SHARPEDO),
    { count: SHARPEDO, in: 'deck' },
    { turn: { min: 2 } },
  ],
};
/** No Mega Sharpedo ex in sight, and nothing in hand that finds one. */
const deadStart: Condition = {
  all: [lacking(SHARPEDO), { count: ['Ultra Ball', PETREL, LILLIES], in: 'hand', max: 0 }],
};
const colorlessAbilities: Condition = {
  count: { kind: 'Pokemon', type: 'Colorless', ability: true },
  in: 'play',
  of: 'opponent',
};
const festivalLead: Condition = {
  count: ['Dipplin', 'Thwackey', 'Seaking'],
  in: 'remaining',
  of: 'opponent',
};
/** Ours is out, or their Stadium does this deck no harm. */
const stadiumFine: Condition = {
  any: [
    { stadium: WATCHTOWER },
    { stadium: 'Gravity Mountain' },
    { stadium: 'Nighttime Mine' },
    { stadium: "N's Castle" },
  ],
};

const loop: DeckStrategy = {
  deck: 'Mega Sharpedo',
  plan: 'Mega Sharpedo ex steps back for free, Tatsugiri finds the Supporter of the turn, Pecharunt ex brings a Sharpedo back up Poisoned, and Hungry Jaws hits for 270.',
  goFirst: true,
  finderLoop: { attacker: SHARPEDO, finder: TATSUGIRI },
  board: [
    { card: SHARPEDO },
    { card: TOXTRICITY },
    { card: TATSUGIRI, note: 'the owner: extremely important, used every turn' },
    { card: PECHARUNT, note: 'the owner: pushes Sharpedo back up and Poisons it' },
    { card: SHARPEDO },
    { card: MUNKIDORI },
  ],
  attackers: { main: [SHARPEDO], secondary: [PECHARUNT] },
  liabilities: [FEZANDIPITI],
  buildMainFirst: true,
  promoteEvolving: true,
  hitLine: true,
  playsHandDown: 'anyCard',
  energyBenchmarks: [{ pokemon: SHARPEDO, total: 2 }],
  benchOnly: [
    { card: PECHARUNT, when: missing(PECHARUNT) },
    { card: MUNKIDORI, when: missing(MUNKIDORI) },
    { card: TATSUGIRI, when: missing(TATSUGIRI) },
    { card: FEZANDIPITI, needed: true, when: { knockedOutLastTurn: true } },
  ],
  attach: [
    {
      card: 'Binding Mochi',
      to: SHARPEDO,
      upTo: 1,
      when: { count: PECHARUNT, in: 'play' },
    },
    // The owner: "munkidori exists so it can be attached with dark energy". With one Sharpedo paid for, Sinister Surge
    // charges the next from the deck.
    {
      card: DARK,
      to: MUNKIDORI,
      upTo: 1,
      reserves: false,
      when: { all: [{ energyOn: SHARPEDO, min: 2 }, { count: TOXTRICITY, in: 'play' }] },
    },
    { card: DARK, to: SHARPEDO, upTo: 2 },
    {
      card: DARK,
      to: MUNKIDORI,
      upTo: 1,
      reserves: false,
      when: { energyOn: SHARPEDO, min: 2 },
    },
    { card: DARK, to: CARVANHA, upTo: 2, reserves: false },
    { card: DARK, to: MUNKIDORI, upTo: 1, reserves: false },
    { card: DARK, to: PECHARUNT, upTo: 2, reserves: false },
  ],
  uses: [
    {
      card: WATCHTOWER,
      use: 'only',
      when: {
        all: [
          { not: { stadium: WATCHTOWER } },
          {
            any: [
              colorlessAbilities,
              { all: [{ stadiumOwner: 'opponent' }, { not: stadiumFine }] },
            ],
          },
        ],
      },
      note: 'Against Colorless Abilities, or over a Stadium that hurts (Festival Grounds stops the Poison)',
    },
    // (A `prefer`, which goes ahead of the general rule: that one allows Watchtower only against Colorless Abilities,
    // so it was never played against Festival Lead, whose Dipplin attack twice under Festival Grounds.)
    { card: WATCHTOWER, use: 'prefer', when: { stadium: 'Festival Grounds' } },
    {
      card: 'Buddy-Buddy Poffin',
      use: 'only',
      when: {
        all: [{ benchHasRoom: true }, { count: [CARVANHA, 'Toxel', TATSUGIRI], in: 'deck' }],
      },
    },
    {
      card: 'Judge',
      use: 'only',
      when: {
        any: [
          { newHandBetter: true },
          { all: [{ settingUp: true }, { handSize: { max: 4 } }] },
          deadStart,
          { all: [{ canKnockOut: 'any' }, { handSize: { min: 5 }, of: 'opponent' }] },
          { handAttackLoaded: true },
          // To dig for the Energy an Active Sharpedo is missing.
          {
            all: [
              { count: SHARPEDO, in: 'active' },
              { energyAttached: false },
              { count: DARK, in: 'hand', max: 0 },
              { not: { energyOn: SHARPEDO, min: 2 } },
              { not: { canKnockOut: 'any' } },
            ],
          },
        ],
      },
    },
    { card: 'Unfair Stamp', use: 'prefer' },
    {
      card: 'Unfair Stamp',
      use: 'only',
      when: { any: [{ newHandBetter: true }, { handSize: { min: 4 }, of: 'opponent' }] },
      note: 'It gives them 2 cards',
    },
    // The loop's missing piece is worth any 2 cards: the way back up for a charged Sharpedo, or the evolution.
    { card: 'Ultra Ball', use: 'prefer', when: { any: [pushMissing, evolutionMissing] } },
  ],
  attacks: [
    // Of attacks that Knock Out, the one that draws 2.
    { pokemon: SHARPEDO, attack: 'Greedy Fang', use: 'prefer', onKnockOut: true },
    {
      pokemon: SHARPEDO,
      attack: 'Greedy Fang',
      use: 'prefer',
      when: { all: [{ settingUp: true }, { not: { damageOn: SHARPEDO } }] },
      note: 'Hungry Jaws is only 120 from an undamaged Sharpedo',
    },
  ],
  priorities: {
    setupActive: [
      { card: TATSUGIRI },
      { card: MUNKIDORI },
      { card: 'Toxel' },
      { card: PECHARUNT },
      { card: CARVANHA },
      { card: FEZANDIPITI },
    ],
    promote: [
      { card: TATSUGIRI, when: loopReady, note: 'the loop starts from the Active Spot' },
      {
        card: TATSUGIRI,
        when: { not: { energyOn: SHARPEDO } },
        note: 'nothing to attack with: it digs',
      },
    ],
    search: [
      {
        card: SHARPEDO,
        first: true,
        upTo: 1,
        when: {
          all: [
            { count: CARVANHA, in: 'play' },
            { count: SHARPEDO, in: 'hand', max: 0 },
            missing(SHARPEDO),
          ],
        },
      },
      {
        card: CARVANHA,
        first: true,
        upTo: 1,
        when: { all: [lacking(CARVANHA), missing(SHARPEDO)] },
      },
      {
        card: PECHARUNT,
        first: true,
        from: ['Ultra Ball'],
        upTo: 1,
        when: { all: [lacking(PECHARUNT), { count: TATSUGIRI, in: 'play' }, sharpedoUp] },
      },
      {
        card: TATSUGIRI,
        first: true,
        from: ['Buddy-Buddy Poffin', 'Poké Pad'],
        upTo: 1,
        when: {
          all: [lacking(TATSUGIRI), { count: [CARVANHA, SHARPEDO], in: 'play' }],
        },
      },
      // (Not a Toxtricity with nothing to evolve from.)
      {
        card: 'Toxel',
        first: true,
        from: ['Poké Pad'],
        upTo: 1,
        when: { all: [lacking('Toxel'), missing(TOXTRICITY), { benchHasRoom: true }] },
      },
      {
        card: TOXTRICITY,
        first: true,
        from: ['Poké Pad'],
        upTo: 1,
        when: { all: [{ count: 'Toxel', in: 'play' }, lacking(TOXTRICITY)] },
      },
      // Petrel takes the way to the piece the loop is missing.
      {
        card: 'Ultra Ball',
        first: true,
        from: [PETREL],
        upTo: 1,
        when: {
          any: [
            { all: [{ count: CARVANHA, in: 'play' }, lacking(SHARPEDO)] },
            { all: [sharpedoUp, lacking(PECHARUNT)] },
          ],
        },
      },
      {
        card: 'Poké Pad',
        first: true,
        from: [PETREL],
        upTo: 1,
        when: {
          any: [lacking(TATSUGIRI), { all: [{ count: 'Toxel', in: 'play' }, lacking(TOXTRICITY)] }],
        },
      },
    ],
    keep: [
      { card: SHARPEDO, when: { count: CARVANHA, in: 'play' } },
      { card: TATSUGIRI, when: missing(TATSUGIRI) },
      { card: PECHARUNT, when: missing(PECHARUNT) },
      { card: TOXTRICITY, when: { count: 'Toxel', in: 'play' } },
      { card: DARK },
      { card: LILLIES, when: { settingUp: true } },
      {
        card: 'Judge',
        when: { all: [{ settingUp: true }, { count: LILLIES, in: 'hand', max: 0 }] },
      },
      { card: "Boss's Orders", when: { count: "Boss's Orders", in: 'hand', max: 1 } },
    ],
    discard: [
      { card: PECHARUNT, when: { count: PECHARUNT, in: 'play' } },
      { card: WATCHTOWER, when: { not: { any: [colorlessAbilities, festivalLead] } } },
      { card: FEZANDIPITI, when: { late: true } },
      { card: 'Judge' },
      { card: 'Buddy-Buddy Poffin', when: { not: { settingUp: true } } },
    ],
  },
};

/**
 * Toxtricity attacks first. Crustle takes no damage from Pokemon ex: a Poisoned Toxtricity with Binding Mochi hits it for
 * 140. Festival Lead's 1-Prize Dipplin hit Sharpedo's Weakness for 3 Prizes: Toxtricity's 100 trades one for one.
 */
const toxtricityFirst: DeckStrategy = {
  ...loop,
  board: [
    { card: TOXTRICITY },
    { card: TATSUGIRI },
    { card: SHARPEDO },
    { card: PECHARUNT },
    { card: TOXTRICITY },
    { card: MUNKIDORI },
  ],
  attackers: { main: [TOXTRICITY, SHARPEDO] },
  energyBenchmarks: [
    { pokemon: TOXTRICITY, total: 3 },
    { pokemon: SHARPEDO, total: 2 },
  ],
  attach: [
    { card: 'Binding Mochi', to: TOXTRICITY, upTo: 1 },
    { card: DARK, to: TOXTRICITY, upTo: 3 },
    { card: DARK, to: MUNKIDORI, upTo: 1, reserves: false },
    { card: DARK, to: SHARPEDO, upTo: 2 },
  ],
  benchOnly: [
    { card: PECHARUNT, when: missing(PECHARUNT) },
    { card: MUNKIDORI, when: missing(MUNKIDORI) },
    { card: TATSUGIRI, when: missing(TATSUGIRI) },
    { card: FEZANDIPITI, needed: true, when: { knockedOutLastTurn: true } },
  ],
};

/**
 * Mega Sharpedo (Justin Stites, 25th at Regional Las Vegas), planned by Claude and reviewed by the owner (2026-12-24;
 * docs/ai/mega-sharpedo.md). The owner: "Tatsugiri is extremely important to the running of the deck. The combo is to
 * retreat to it to find a supporter for turn, then use Pecharunt to push Sharpedo up and activate poison." It needs a
 * Sharpedo that has already evolved (Carvanha pays to retreat). The loop's moves are in `finderLoop.ts`.
 */
export const megaSharpedo: DeckStrategy = {
  ...loop,
  later: {
    // (Not Dipplin: Hydrapple Meganium plays it too.)
    when: { count: ['Crustle', 'Thwackey', 'Seaking'], in: 'remaining', of: 'opponent' },
    plan: toxtricityFirst,
  },
};
