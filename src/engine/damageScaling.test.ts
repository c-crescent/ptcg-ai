import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';
import { eachRow } from '../eachRow';

/** Batch H: damage that depends on the board. Every attack is played once with its condition false and once true. */

const wall = (overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type: 'Water',
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});

type Tweak = (state: GameState) => void;

function attackWith(
  key: string,
  tweak?: Tweak,
  options: { addon?: boolean | undefined; bare?: boolean } = {},
): GameState {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: options.bare ? [] : energyFor(card.attacks![index].cost) }),
  );
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  state.stadium = null;
  state.stadiumOwner = null;
  state.players.player.prizes = state.players.player.prizes.slice(0, 6);
  state.players.bot.prizes = state.players.bot.prizes.slice(0, 6);
  tweak?.(state);
  return applyAction(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: index,
    ...(options.addon !== undefined ? { addon: options.addon } : {}),
  });
}
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;
const printed = (key: string): number => {
  const [cardName, attackName] = key.split('|');
  return named(cardName, attackName).attacks!.find((a) => a.name === attackName)!.damage;
};

const me = (state: GameState) => state.players.player;
const foe = (state: GameState) => state.players.bot;
const defender = (state: GameState, overrides: Partial<CardDef>) => {
  foe(state).active = makeMon(wall(overrides));
};
const foeEnergy = (state: GameState, n: number) => {
  foe(state).active!.energyCards.push(...Array(n).fill(basicEnergyOf('Fire')!.id));
};
const addBench = (state: GameState, ...cards: CardDef[]) => {
  me(state).bench.push(...cards.map((c) => makeMon(c)));
};
const prizesLeft = (state: GameState, player: 'player' | 'bot', left: number) => {
  state.players[player].prizes = state.players[player].prizes.slice(0, left);
};
const stadium = (state: GameState, name: string) => {
  state.stadium = named(name).id;
  state.stadiumOwner = 'bot';
};
const status = (state: GameState, ...s: ('Poisoned' | 'Burned' | 'Asleep')[]) => {
  foe(state).active!.status = [...s];
};
const first = (test: (c: CardDef) => boolean): CardDef =>
  CARD_LIST.find((c) => c.supertype === 'Pokemon' && test(c))!;
const tera = first((c) => (c.tags ?? []).includes('Tera') && (c.subtypes ?? []).includes('Basic'));
const future = first((c) => c.name.startsWith('Iron ') && (c.subtypes ?? []).includes('Basic'));
const metal = first((c) => c.type === 'Metal' && (c.subtypes ?? []).includes('Basic'));
const stage2Dark = first((c) => c.type === 'Darkness' && (c.subtypes ?? []).includes('Stage 2'));

describe('a bonus when a condition holds', () => {
  const rows: [string, number, Tweak][] = [
    ['Amoonguss|Dangerous Reaction', 120, (s) => status(s, 'Poisoned')],
    ['Walking Wake ex|Catharsis Roar', 120, (s) => status(s, 'Burned')],
    ['Bronzor|Mirror Attack', 30, (s) => defender(s, { type: 'Psychic' })],
    ['Enamorus|Rising Heart', 100, (s) => defender(s, { tags: ['ex'] })],
    ['Eternatus|Dyna-Blast', 80, (s) => defender(s, { tags: ['ex'] })],
    ["Marnie's Purrloin|Pointy Nails", 40, (s) => defender(s, { tags: ['ex'] })],
    ['Miraidon ex|Hadron Spark', 120, (s) => defender(s, { tags: ['ex'] })],
    ['Galvantula ex|Charged Web', 110, (s) => defender(s, { tags: ['ex'] })],
    ['Haxorus|Cross-Cut', 80, (s) => defender(s, { subtypes: ['Stage 1'] })],
    ['Paldean Tauros|Spirited Tackle', 90, (s) => defender(s, { subtypes: ['Stage 1'] })],
    ['Regirock ex|Giant Rock', 140, (s) => defender(s, { subtypes: ['Stage 2'] })],
    ['Regigigas|Jewel Breaker', 230, (s) => defender(s, { tags: ['Tera'] })],
    ['Slither Wing|Iron Smasher', 120, (s) => foe(s).bench.push(makeMon(future))],
    ['Dhelmise|Steel Anchor', 80, (s) => addBench(s, metal)],
    ['Ho-Oh|Shining Blaze', 100, (s) => addBench(s, tera)],
    ['Sableye|Cocky Claw', 70, (s) => addBench(s, stage2Dark)],
    ['Volbeat|Coordinated Strike', 60, (s) => addBench(s, named('Illumise'))],
    ['Enamorus|Love Resonance', 120, (s) => defender(s, { type: named('Enamorus').type })],
    ['Carbink|Counter Jewel', 100, (s) => prizesLeft(s, 'bot', 2)],
    ['Gouging Fire|Blazing Charge', 70, (s) => prizesLeft(s, 'bot', 4)],
    ['Zacian|Limit Break', 90, (s) => prizesLeft(s, 'bot', 3)],
    ['Steelix|Welcoming Tail', 200, () => undefined],
    ['Vivillon|Blow Through', 60, (s) => stadium(s, 'Community Center')],
    ['Chi-Yu|Ground Melter', 60, (s) => stadium(s, 'Community Center')],
    ['Mamoswine|Wreck', 120, (s) => stadium(s, 'Community Center')],
    ['Mega Hawlucha ex|Somersault Dive', 140, (s) => stadium(s, 'Community Center')],
    ['Groudon|Brutal Lands', 170, (s) => stadium(s, 'Legendary Trench')],
    ['Keldeo ex|Gale Thrust', 90, (s) => (me(s).active!.movedActiveTurn = s.turnNumber)],
    ['Rayquaza|Breakthrough Assault', 90, (s) => (me(s).active!.movedActiveTurn = s.turnNumber)],
    ['Revavroom ex|Accelerator Flash', 120, (s) => (me(s).active!.movedActiveTurn = s.turnNumber)],
    ['Lurantis ex|Lively Cutter', 200, (s) => (me(s).active!.healedTurn = s.turnNumber)],
    ['Weavile|Retaliatory Claw', 170, (s) => (me(s).active!.damageCounters = 7)],
    [
      'Koraidon|Unrelenting Onslaught',
      150,
      (s) => {
        addBench(s, named('Great Tusk'));
        me(s).bench[0].attackedTurn = s.turnNumber - 2;
      },
    ],
    [
      'Gholdengo|Strike It Rich',
      90,
      (s) => {
        me(s).active!.evolvedFrom = [named('Gimmighoul').id];
        me(s).active!.turnPlayed = s.turnNumber;
      },
    ],
    [
      'Sandy Shocks|Magnetic Burst',
      70,
      (s) => {
        me(s).active!.energyCards.push(...Array(3).fill(basicEnergyOf('Fighting')!.id));
      },
    ],
  ];
  it('no bonus when false, the bonus when true', () =>
    eachRow(rows, (key, bonus, tweak) => {
      const base = printed(key);
      const isSteelix = key.startsWith('Steelix');
      // Steelix is the other way round: the bonus is there at 6 Prize cards and gone at 5.
      const off = dealt(attackWith(key, isSteelix ? (s) => prizesLeft(s, 'player', 5) : undefined));
      const on = dealt(attackWith(key, tweak));
      expect(off).toBe(base);
      expect(on).toBe(base + bonus);
    }));

  it('Sandy Shocks: Weakness does not apply, with or without the bonus', () => {
    const weak = (s: GameState) => defender(s, { weakness: 'Fighting' as never });
    expect(dealt(attackWith('Sandy Shocks|Magnetic Burst', weak))).toBe(
      printed('Sandy Shocks|Magnetic Burst'),
    );
  });

  it('Weavile: 50 HP left is enough, 60 is not', () => {
    const hp = (left: number) => (s: GameState) => {
      me(s).active!.damageCounters = (named('Weavile').hp! - left) / 10;
    };
    const base = printed('Weavile|Retaliatory Claw');
    expect(dealt(attackWith('Weavile|Retaliatory Claw', hp(50)))).toBe(base + 170);
    expect(dealt(attackWith('Weavile|Retaliatory Claw', hp(60)))).toBe(base);
  });
});

describe('damage for each thing', () => {
  // [key, per, how many, set-up, whether the printed damage is added]
  const rows: [string, number, number, Tweak, boolean][] = [
    ['Cradily|Miasma Wind', 100, 2, (s) => status(s, 'Poisoned', 'Burned'), false],
    [
      "Team Rocket's Muk|Hazardous Venom",
      100,
      3,
      (s) => status(s, 'Poisoned', 'Burned', 'Asleep'),
      false,
    ],
    [
      'Beedrill ex|Rumbling Bees',
      110,
      3,
      (s) => addBench(s, named('Beedrill ex'), named('Beedrill ex')),
      false,
    ],
    [
      'Beheeyem|Cosmic Beatdown',
      20,
      3,
      (s) => addBench(s, named('Solrock'), named('Solrock')),
      false,
    ],
    [
      "Erika's Victreebel|Flower Garden Rondo",
      40,
      2,
      (s) => addBench(s, named("Erika's Oddish"), named('Solrock')),
      false,
    ],
    [
      'Farigiraf|One-derful Rumble',
      40,
      2,
      (s) => addBench(s, named('Farigiraf'), named('Solrock')),
      false,
    ],
    [
      'Koraidon|Primordial Beatdown',
      30,
      3,
      (s) => addBench(s, named('Great Tusk'), named('Roaring Moon')),
      false,
    ],
    [
      "Team Rocket's Spidops|Rocket Rush",
      30,
      2,
      (s) => addBench(s, named("Team Rocket's Spidops"), named('Solrock')),
      false,
    ],
    [
      'Mamoswine ex|Rumbling March',
      40,
      2,
      (s) => addBench(s, named('Mamoswine ex'), named('Mamoswine ex'), named('Solrock')),
      true,
    ],
    [
      'Vikavolt|Circuit Cannon',
      80,
      2,
      (s) => addBench(s, named('Charjabug'), named('Charjabug'), named('Solrock')),
      true,
    ],
    ['Durant ex|Vengeful Crush', 30, 4, (s) => prizesLeft(s, 'bot', 2), true],
    ['Luxray|Incessant Onslaught', 70, 3, (s) => prizesLeft(s, 'player', 3), false],
    ['Mega Mawile ex|Gobble Down', 80, 2, (s) => prizesLeft(s, 'player', 4), false],
    ['Zekrom ex|Voltage Burst', 50, 3, (s) => prizesLeft(s, 'bot', 3), true],
    [
      'Okidogi|Settle the Score',
      60,
      2,
      (s) => {
        s.prizeLog = [
          { player: 'bot', turn: s.turnNumber - 1, count: 2 },
          { player: 'bot', turn: s.turnNumber - 3, count: 5 },
          { player: 'player', turn: s.turnNumber - 1, count: 4 },
        ];
      },
      true,
    ],
    [
      'Ariados|String Bind',
      30,
      2,
      (s) => defender(s, { retreat: 2, evolvesFrom: undefined }),
      true,
    ],
    ['Alakazam|Psychic', 50, 2, (s) => foeEnergy(s, 2), true],
    ['Beheeyem|Psychic', 30, 2, (s) => foeEnergy(s, 2), true],
    ['Rabsca|Psychic', 30, 2, (s) => foeEnergy(s, 2), true],
    // (Its own Binding Flame makes the Defending Pokémon's Retreat Cost [C] more.)
    ['Mega Chandelure ex|Phantom Maze', 50, 4, (s) => defender(s, { retreat: 3 }), true],
  ];
  it('damage for each counted thing', () =>
    eachRow(rows, (key, per, n, tweak, adds) => {
      const base = adds ? printed(key) : 0;
      expect(dealt(attackWith(key, tweak))).toBe(base + per * n);
    }));

  it('Beheeyem counts every Pokémon in play, Active included; none else gives 20', () => {
    expect(dealt(attackWith('Beheeyem|Cosmic Beatdown'))).toBe(20);
  });
  it('Okidogi: nothing taken last turn is the printed damage', () => {
    expect(dealt(attackWith('Okidogi|Settle the Score'))).toBe(printed('Okidogi|Settle the Score'));
  });
});

describe('"if you can\'t, nothing" and the all-or-nothing attacks', () => {
  it("Hop's Cramorant: only with exactly 3 or 4 Prize cards left", () => {
    const key = "Hop's Cramorant|Fickle Spitting";
    for (const left of [1, 2, 5, 6]) {
      expect(dealt(attackWith(key, (s) => prizesLeft(s, 'bot', left)))).toBe(0);
    }
    for (const left of [3, 4]) {
      expect(dealt(attackWith(key, (s) => prizesLeft(s, 'bot', left)))).toBe(printed(key));
    }
  });

  it('Eternatus World Ender: 230 and the Stadium is discarded; without a Stadium nothing', () => {
    const key = 'Eternatus|World Ender';
    expect(dealt(attackWith(key))).toBe(0);
    const state = attackWith(key, (s) => stadium(s, 'Community Center'));
    expect(dealt(state)).toBe(printed(key));
    expect(state.stadium).toBeNull();
    expect(state.players.bot.discard).toContain(named('Community Center').id);
  });

  it('Chi-Yu, Mamoswine and Mega Hawlucha ex discard the Stadium after the bonus', () =>
    eachRow(
      [['Chi-Yu|Ground Melter'], ['Mamoswine|Wreck'], ['Mega Hawlucha ex|Somersault Dive']],
      (key) => {
        expect(attackWith(key, (s) => stadium(s, 'Community Center')).stadium).toBeNull();
        expect(attackWith(key).stadium).toBeNull();
      },
    ));

  it('Vivillon leaves the Stadium', () => {
    expect(attackWith('Vivillon|Blow Through', (s) => stadium(s, 'Community Center')).stadium).toBe(
      named('Community Center').id,
    );
  });

  it('Haxorus Axe Blast: a Basic Active is Knocked Out, an Evolution is not', () => {
    const basic = attackWith('Haxorus|Axe Blast');
    expect(basic.players.bot.discard).toContain(wall().id);
    const stage = attackWith('Haxorus|Axe Blast', (s) => defender(s, { subtypes: ['Stage 1'] }));
    expect(stage.players.bot.active?.card.id).toBe(wall().id);
    expect(stage.players.bot.active?.damageCounters).toBe(0);
  });

  it('Mega Darkrai ex Abyss Eye: Knocked Out only when affected by a Special Condition', () => {
    const none = attackWith('Mega Darkrai ex|Abyss Eye');
    expect(none.players.bot.active?.damageCounters).toBe(0);
    const hit = attackWith('Mega Darkrai ex|Abyss Eye', (s) => status(s, 'Poisoned'));
    expect(hit.players.bot.discard).toContain(wall().id);
  });

  it("N's Sigilyph: wins the game only with exactly 1 Prize card left", () => {
    const key = "N's Sigilyph|Victory Symbol";
    expect(attackWith(key, (s) => prizesLeft(s, 'player', 1)).winner).toBe('player');
    for (const left of [2, 6]) {
      const state = attackWith(key, (s) => prizesLeft(s, 'player', left));
      expect(state.winner).toBeNull();
    }
  });

  it('Unown: a Knock Out by its damage takes 1 more Prize card; no Knock Out, no extra', () => {
    const key = 'Unown|Mysterious Signal';
    const before = (s: GameState) => me(s).prizes.length;
    let start = 0;
    const ko = attackWith(key, (s) => {
      defender(s, { hp: 30 });
      start = before(s);
    });
    expect(ko.players.player.prizes.length).toBe(start - 2);
    const miss = attackWith(key);
    expect(miss.players.player.prizes.length).toBe(6);
  });
});

describe('add-ons and self damage', () => {
  it('Cetitan ex: +140 and the Stadium goes only when taken', () => {
    const key = 'Cetitan ex|Crushing Press';
    const yes = attackWith(key, (s) => stadium(s, 'Community Center'), { addon: true });
    expect(dealt(yes)).toBe(printed(key) + 140);
    expect(yes.stadium).toBeNull();
    const no = attackWith(key, (s) => stadium(s, 'Community Center'), { addon: false });
    expect(dealt(no)).toBe(printed(key));
    expect(no.stadium).toBe(named('Community Center').id);
  });

  it('Gurdurr: +30 and 30 to itself only when taken', () => {
    const key = 'Gurdurr|Superpower';
    const yes = attackWith(key, undefined, { addon: true });
    expect(dealt(yes)).toBe(printed(key) + 30);
    expect(yes.players.player.active?.damageCounters).toBe(3);
    const no = attackWith(key, undefined, { addon: false });
    expect(dealt(no)).toBe(printed(key));
    expect(no.players.player.active?.damageCounters).toBe(0);
  });

  it('Zekrom ex: 30 damage to itself', () => {
    expect(attackWith('Zekrom ex|Voltage Burst').players.player.active?.damageCounters).toBe(3);
  });

  it('Conkeldurr Gutsy Swing: no Energy needed while affected by a Special Condition', () => {
    const key = 'Conkeldurr|Gutsy Swing';
    const hurt = attackWith(key, (s) => (me(s).active!.status = ['Poisoned']), { bare: true });
    expect(dealt(hurt)).toBe(printed(key));
    const fine = attackWith(key, undefined, { bare: true });
    expect(dealt(fine)).toBe(0);
  });
});

describe('Bug Out', () => {
  it('each Bug Out attack: 50 for each Bug Out Pokémon in the bottom 7 cards, Pokémon back in the deck, the rest discarded', () =>
    eachRow(['Combee', 'Masquerain', 'Sizzlipede', 'Spinarak'], (name) => {
      const energy = basicEnergyOf('Grass')!.id;
      const key = `${name}|Bug Out`;
      let discardBefore = 0;
      const state = attackWith(key, (s) => {
        me(s).deck = [
          energy,
          energy,
          energy,
          named('Combee').id,
          named('Spinarak').id,
          named('Solrock').id,
          energy,
          energy,
          energy,
          named('Masquerain').id,
        ];
        discardBefore = me(s).discard.length;
      });
      expect(dealt(state)).toBe(150);
      expect(state.players.player.discard.length).toBe(discardBefore + 3);
      expect(state.players.player.deck).toHaveLength(7);
      expect(state.players.player.deck).toEqual(expect.arrayContaining([named('Solrock').id]));
    }));
});
