import type { DeckStrategy } from '../types';
import { heldBack, inPlay, lineSearch, machineFor, noneInPlay, SMALL_TARGETS } from './common';

const GRIMM = "Marnie's Grimmsnarl ex";
const LINE = ["Marnie's Impidimp", "Marnie's Morgrem", GRIMM];

/** ASC format. Freezing Shroud and Munkidori spread damage while Marnie's Grimmsnarl ex hits for 180 and 30. */
export const grimmsnarlFroslass: DeckStrategy = {
  deck: 'Grimmsnarl Froslass',
  plan: "Punk Up loads Marnie's Grimmsnarl ex; Froslass and Munkidori add the counters that finish Knock Outs.",
  goFirst: true,
  opening: ['Buddy-Buddy Poffin', 'Spikemuth Gym'],
  board: [
    { card: GRIMM },
    { card: 'Froslass' },
    { card: 'Munkidori' },
    { card: 'Munkidori' },
    { card: GRIMM },
  ],
  attackers: { main: [GRIMM], secondary: ['Munkidori'] },
  tries: [
    'Counter Catcher',
    'Hyper Blower',
    'Technical Machine: Evolution',
    'Technical Machine: Devolution',
  ],
  candyForKnockOut: true,
  earlyLead: { card: 'Budew', turns: 2, maxRetreat: 1, bench: true },
  benchOnly: heldBack([
    { card: 'Tatsugiri', when: { count: {}, in: 'play', max: 1 } },
    { card: 'Iron Bundle', when: { all: [inPlay(GRIMM), { canKnockOut: 'bench' }] } },
    { card: 'Snorunt', when: noneInPlay(['Snorunt', 'Froslass']) },
    { card: 'Munkidori', when: inPlay(LINE) },
  ]),
  attach: [
    { card: 'Darkness Energy', to: 'Munkidori', upTo: 1, when: inPlay(LINE) },
    { card: 'Air Balloon', to: 'Munkidori', spot: 'active', upTo: 1 },
    { card: 'Air Balloon', to: GRIMM, upTo: 1 },
    { card: 'Bravery Charm', to: 'Munkidori', upTo: 1 },
  ],
  uses: [
    { card: 'Spikemuth Gym', use: 'prefer', when: { settingUp: true } },
    {
      card: 'Artazon',
      use: 'only',
      when: { all: [{ benchHasRoom: true }, { not: { stadium: 'Spikemuth Gym' } }] },
    },
    // (Boss's Orders twice and Super Rod stayed in hand for three turns instead of paying for it: seed 7101, turns 6 to 10.)
    { card: 'Secret Box', use: 'prefer', when: { settingUp: true } },
    {
      card: 'Arven',
      use: 'prefer',
      when: { all: [{ settingUp: true }, { handSize: { min: 4 } }] },
    },
  ],
  priorities: {
    setupActive: [
      { card: 'Budew' },
      { card: 'Tatsugiri' },
      { card: 'Munkidori' },
      { card: 'Snorunt' },
      { card: "Marnie's Impidimp" },
    ],
    search: [
      machineFor(
        'Technical Machine: Evolution',
        ["Marnie's Impidimp", 'Snorunt'],
        ["Marnie's Morgrem", GRIMM, 'Froslass'],
      ),
      {
        card: 'Rare Candy',
        from: ['Arven'],
        when: { all: [inPlay("Marnie's Impidimp"), { count: GRIMM, in: 'hand' }] },
      },
      { card: 'Secret Box', from: ['Arven'], when: { settingUp: true } },
      {
        card: "Marnie's Impidimp",
        first: true,
        when: { all: [{ turn: { max: 3 } }, { count: LINE, in: 'play', max: 1 }] },
      },
      ...lineSearch("Marnie's Impidimp", "Marnie's Morgrem", GRIMM),
      {
        card: 'Budew',
        from: ['Buddy-Buddy Poffin'],
        upTo: 1,
        when: { all: [{ turn: { max: 1 } }, noneInPlay('Budew')] },
      },
    ],
    keep: [{ card: LINE, when: { count: GRIMM, in: 'play', max: 1 } }, { card: 'Counter Catcher' }],
    discard: [
      { card: 'Budew', when: { turn: { min: 3 } } },
      { card: 'Tatsugiri' },
      { card: 'Artazon' },
      { card: 'Darkness Energy', when: { count: 'Darkness Energy', in: 'hand', min: 3 } },
    ],
    target: SMALL_TARGETS,
  },
};
