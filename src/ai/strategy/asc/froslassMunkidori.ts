import type { DeckStrategy } from '../types';
import { heldBack, inPlay, lacking, noneInPlay, SMALL_TARGETS } from './common';

const MEGA = 'Mega Froslass ex';

/** ASC format. Freezing Shroud and Adrena-Brain wear down a board of Abilities behind Budew's Item lock. */
export const froslassMunkidori: DeckStrategy = {
  deck: 'Froslass Munkidori',
  plan: 'Two Froslass put counters on every Pokémon with an Ability each turn, and Munkidori moves ours across.',
  goFirst: false,
  opening: ['Buddy-Buddy Poffin', 'Artazon'],
  board: [
    { card: 'Froslass' },
    { card: 'Munkidori' },
    { card: 'Froslass' },
    { card: 'Munkidori' },
    { card: 'Munkidori' },
  ],
  attackers: { main: ['Munkidori'], secondary: [MEGA, 'Ting-Lu'] },
  tries: ['Counter Catcher', 'Technical Machine: Devolution'],
  // (Only for a free retreat: the deck has 8 Energy, and each Munkidori needs one for its Ability.)
  earlyLead: { card: 'Budew', turns: 4, maxRetreat: 0, bench: true, whenIdle: true },
  setUpAtMost: { Froslass: 3 },
  benchOnly: heldBack([
    { card: 'Shaymin', when: { benchSnipers: true } },
    { card: "Ethan's Sudowoodo", when: { count: {}, in: 'play', max: 1 } },
    { card: 'Ting-Lu', when: { all: [inPlay('Froslass', 2), { prizesLeft: { max: 3 } }] } },
  ]),
  holdBenchEvolution: [
    {
      card: MEGA,
      when: { not: { handSize: { min: 4 }, of: 'opponent' } },
      note: "Resentful Refrain counts the opponent's hand",
    },
  ],
  attach: [
    { card: ['Darkness Energy', 'Luminous Energy', 'Prism Energy'], to: 'Munkidori', upTo: 1 },
    { card: 'Bravery Charm', to: 'Munkidori', upTo: 1 },
    {
      card: 'Air Balloon',
      to: ['Snorunt', 'Munkidori', "Ethan's Sudowoodo"],
      spot: 'active',
      upTo: 1,
      when: { all: [inPlay('Budew'), { turn: { max: 4 } }] },
      note: 'Frees the retreat into Budew',
    },
    { card: 'Air Balloon', to: 'Munkidori', spot: 'active', upTo: 1 },
  ],
  uses: [
    { card: 'Artazon', use: 'prefer', when: { settingUp: true } },
    {
      card: 'Arven',
      use: 'prefer',
      when: { all: [{ settingUp: true }, { handSize: { min: 4 } }] },
    },
    { card: "Xerosic's Machinations", use: 'only', when: { handSize: { min: 6 }, of: 'opponent' } },
  ],
  priorities: {
    setupActive: [
      { card: 'Budew' },
      { card: "Ethan's Sudowoodo" },
      { card: 'Ting-Lu' },
      { card: 'Munkidori' },
      { card: 'Snorunt' },
    ],
    search: [
      {
        card: 'Snorunt',
        first: true,
        when: { count: ['Snorunt', 'Froslass', MEGA], in: 'play', max: 1 },
      },
      {
        card: 'Froslass',
        first: true,
        when: { all: [inPlay('Snorunt'), { count: 'Froslass', in: 'hand', max: 0 }] },
      },
      { card: 'Munkidori', when: { count: 'Munkidori', in: 'play', max: 1 } },
      { card: 'Budew', upTo: 1, when: { all: [{ turn: { max: 2 } }, lacking('Budew')] } },
      { card: 'Secret Box', from: ['Arven'], when: { settingUp: true } },
      { card: 'Counter Catcher', from: ['Arven'], when: { not: { settingUp: true } } },
    ],
    keep: [
      { card: 'Froslass', when: inPlay('Snorunt') },
      { card: ['Luminous Energy', 'Prism Energy', 'Darkness Energy'] },
      { card: 'Counter Catcher' },
    ],
    discard: [
      { card: 'Budew', when: inPlay('Budew') },
      { card: 'Shaymin' },
      { card: "Ethan's Sudowoodo" },
      { card: 'Artazon', when: { turn: { min: 4 } } },
      { card: MEGA, when: noneInPlay('Snorunt') },
    ],
    target: SMALL_TARGETS,
  },
};
