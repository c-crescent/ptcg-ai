import type { DeckStrategy } from '../types';
import { heldBack, inPlay, lineSearch, machineFor, noneInPlay } from './common';

const ZARD = 'Charizard ex';
const Y = 'Mega Charizard Y ex';
const PIDGEOT = 'Pidgeot ex';
const ZARDS = [ZARD, Y];

/** ASC format. Pidgeot ex finds the card each turn needs, and Charizard ex hits harder the more Prizes it has lost. */
export const charizardPidgeot: DeckStrategy = {
  deck: 'Charizard Pidgeot',
  plan: 'Infernal Reign loads the board; Quick Search finds the missing card; Burning Darkness grows with their Prizes.',
  goFirst: true,
  opening: ['Buddy-Buddy Poffin', 'Ultra Ball'],
  board: [{ card: ZARD }, { card: PIDGEOT }, { card: ZARD }],
  attackers: { main: [ZARD, Y], secondary: [PIDGEOT, 'Chi-Yu'] },
  setUpAtMost: { [PIDGEOT]: 1 },
  candyForKnockOut: true,
  keepsLines: 2,
  tries: ['Counter Catcher', "Professor Turo's Scenario", 'Technical Machine: Evolution'],
  benchOnly: heldBack([
    { card: 'Tatsugiri', when: { count: {}, in: 'play', max: 1 } },
    { card: 'Psyduck', when: { count: ['Dusclops', 'Dusknoir'], in: 'remaining', of: 'opponent' } },
    { card: 'Chi-Yu', when: inPlay(ZARD) },
  ]),
  noEnergy: ['Pidgey', 'Pidgeotto', 'Psyduck'],
  attach: [{ card: 'Maximum Belt', to: ZARD, upTo: 1 }],
  uses: [
    {
      card: 'Arven',
      use: 'prefer',
      when: { all: [{ settingUp: true }, { handSize: { min: 4 } }] },
    },
    { card: 'Dawn', use: 'prefer', when: { settingUp: true } },
  ],
  priorities: {
    setupActive: [
      { card: 'Tatsugiri' },
      { card: 'Psyduck' },
      { card: 'Chi-Yu' },
      { card: 'Pidgey' },
      { card: 'Charmander' },
    ],
    search: [
      machineFor(
        'Technical Machine: Evolution',
        ['Charmander', 'Pidgey'],
        ['Charmeleon', 'Pidgeotto', ...ZARDS, PIDGEOT],
      ),
      {
        card: 'Rare Candy',
        from: ['Arven', 'Quick Search'],
        first: true,
        when: {
          all: [
            inPlay('Charmander'),
            noneInPlay(ZARDS),
            { count: ZARDS, in: 'hand' },
            { count: 'Rare Candy', in: 'hand', max: 0 },
          ],
        },
      },
      {
        card: 'Charmander',
        first: true,
        when: { count: ['Charmander', 'Charmeleon', ...ZARDS], in: 'play', max: 1 },
      },
      {
        card: 'Pidgey',
        first: true,
        when: { all: [{ turn: { max: 3 } }, noneInPlay(['Pidgey', 'Pidgeotto', PIDGEOT])] },
      },
      ...lineSearch('Charmander', 'Charmeleon', ZARD),
      // (One Pidgeot ex is enough.)
      ...lineSearch('Pidgey', 'Pidgeotto', PIDGEOT).map((entry) => ({
        ...entry,
        when: { all: [noneInPlay(PIDGEOT), entry.when!] },
      })),
    ],
    keep: [
      { card: ZARD },
      { card: 'Rare Candy', when: noneInPlay(ZARDS) },
      { card: PIDGEOT, when: noneInPlay(PIDGEOT) },
      { card: 'Counter Catcher' },
      { card: 'Maximum Belt' },
    ],
    discard: [
      { card: ['Psyduck', 'Tatsugiri'] },
      { card: 'Battle Cage', when: { count: 'Battle Cage', in: 'hand', min: 2 } },
      { card: 'Buddy-Buddy Poffin', when: { turn: { min: 4 } } },
      { card: 'Technical Machine: Evolution', when: inPlay([ZARD, PIDGEOT]) },
    ],
    target: [{ card: { ex: true } }],
  },
};
