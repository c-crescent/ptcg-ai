import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, attackUnavailableReason } from './actions';
import { botTakesAddon } from './effects';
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

/** Batch K1: attacks that draw cards or search the deck. */

const wall = (): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type: 'Water',
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 900,
});

type Tweak = (state: GameState) => void;

function setUp(key: string, tweak?: Tweak, turn = 4): { state: GameState; index: number } {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(turn === 1 ? mainState('player') : advanceTo(mainState('bot'), turn));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
  );
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  tweak?.(state);
  return { state, index };
}

function attackWith(key: string, tweak?: Tweak, addon?: boolean): GameState {
  const { state, index } = setUp(key, tweak);
  return applyAction(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: index,
    ...(addon !== undefined ? { addon } : {}),
  });
}

const handOf = (state: GameState) => state.players.player.hand;
const fire = basicEnergyOf('Fire')!.id;
/** A deck of these cards (top first). */
const deck =
  (...ids: string[]): Tweak =>
  (s) =>
    (s.players.player.deck = [...ids]);
const filler = (n: number) => Array(n).fill(fire);

describe('draw', () => {
  const rows: [string, number][] = [
    ['Binacle|Double Draw', 2],
    ['Bisharp|Rapid Draw', 2],
    ['Chi-Yu|Allure', 2],
    ["Hop's Pincurchin ex|Spiky Thunder", 2],
    ['Latias|Allure', 2],
    ['Magearna|Spike Draw', 2],
    ['Mega Sharpedo ex|Greedy Fang', 2],
    ['Seaking|Rapid Draw', 2],
    ['Cottonee|Collect', 1],
    ['Electabuzz|Collect', 1],
    ['Electrike|Collect', 1],
    ['Froakie|Collect', 1],
    ['Ralts|Collect', 1],
    ['Rellor|Collect', 1],
    ['Torchic|Collect', 1],
    ['Yungoos|Collect', 1],
    ['Galarian Meowth|Pay Day', 1],
    ["Marnie's Impidimp|Filch", 1],
    ['Rowlet|Add On', 1],
  ];
  it('draws the stated number of cards', () =>
    eachRow(rows, (key, count) => {
      const state = attackWith(key, (s) => (s.players.player.hand = []));
      // The bot's turn starts after the attack; the player's hand only holds what was drawn.
      expect(handOf(state)).toHaveLength(count);
    }));

  it('Comfey: each player draws 3', () => {
    const { state: before } = setUp('Comfey|Flower Shower');
    const botHand = before.players.bot.hand.length;
    const state = attackWith('Comfey|Flower Shower', (s) => (s.players.player.hand = []));
    expect(handOf(state)).toHaveLength(3);
    // The bot also drew 1 for its turn.
    expect(state.players.bot.hand.length).toBe(botHand + 3 + 1);
  });

  it('draws until 7 cards in hand', () =>
    eachRow(
      [
        ['Decidueye|Stock Up on Feathers', 7],
        ['Jirachi ex|Wish Granter', 7],
      ],
      (key, size) => {
        const state = attackWith(key, (s) => (s.players.player.hand = [fire, fire]));
        expect(handOf(state)).toHaveLength(size);
        expect(attackWith(key, (s) => (s.players.player.hand = filler(9)))).toBeTruthy();
      },
    ));

  it('"you may" draw until N, asked first', () =>
    eachRow(
      [
        ['Blissey ex|Return', 6],
        ["Cynthia's Garchomp ex|Corkscrew Dive", 6],
        ['Tornadus|Corkscrew Dive', 6],
        ['Mismagius ex|Hexa-Magic', 6],
        ['Deoxys|Psyspeed', 5],
      ],
      (key, size) => {
        const asked = attackWith(key, (s) => (s.players.player.hand = [fire]));
        expect(asked.pendingConfirm).toBeTruthy();
        // The bot takes the free draw, but not into a deck it would empty.
        const takes = (cards: number) => {
          const state = attackWith(key, (s) => {
            s.players.player.hand = [fire];
            s.players.player.deck = filler(cards);
          });
          return botTakesAddon(state, 'player', state.pendingConfirm!.attack!);
        };
        expect([takes(10), takes(4)]).toEqual([true, false]);
        expect(handOf(attackWith(key, (s) => (s.players.player.hand = [fire]), true))).toHaveLength(
          size,
        );
        expect(
          handOf(attackWith(key, (s) => (s.players.player.hand = [fire]), false)),
        ).toHaveLength(1);
      },
    ));

  it('discards the hand and draws 6 or 5', () =>
    eachRow(
      [
        ['Raging Bolt ex|Burst Roar', 6],
        ['Tapu Koko|Fast Flight', 5],
      ],
      (key, count) => {
        const state = attackWith(key, (s) => {
          s.players.player.hand = [named('Ultra Ball').id];
          s.players.player.discard = [];
        });
        expect(handOf(state)).toHaveLength(count);
        expect(state.players.player.discard).toContain(named('Ultra Ball').id);
      },
    ));
});

describe('"If you go first, you can use this attack during your first turn"', () => {
  it('these attacks can be used on turn 1', () =>
    eachRow(
      [
        'Tapu Koko|Fast Flight',
        'Delibird|Quick Gift',
        'Exeggcute|Precocious Evolution',
        'Raikou ex|Thunder-Clad',
        'Volbeat|Quick Sign',
      ],
      (key) => {
        const { state, index } = setUp(key, undefined, 1);
        expect(state.turnNumber).toBe(1);
        expect(attackUnavailableReason(state, 'player', index)).toBeNull();
      },
    ));

  it('other attacks still cannot', () => {
    const { state, index } = setUp('Binacle|Double Draw', undefined, 1);
    expect(attackUnavailableReason(state, 'player', index)).toMatch(/first turn/);
  });
});

describe('searches into the hand', () => {
  // [key, max, a card that may be taken, a card that may not (or null), reveal]
  const pokemon = named('Solrock').id;
  const item = named('Ultra Ball').id;
  const supporter = named("Team Rocket's Ariana").id;
  const darkMon = CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.type === 'Darkness')!.id;
  const fireMon = CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.type === 'Fire')!.id;
  const fResist = CARD_LIST.find(
    (c) => c.supertype === 'Pokemon' && c.resistance === 'Fighting',
  )!.id;
  const rows: [string, number, string, string | null][] = [
    ['Applin|Find a Friend', 1, pokemon, fire],
    ['Rowlet|Find a Friend', 1, pokemon, fire],
    ['Togedemaru|Find a Friend', 1, pokemon, fire],
    ['Axew|Gather Strength', 2, fire, pokemon],
    ['Charcadet|Gather Strength', 2, fire, pokemon],
    ['Gimmighoul|Minor Errand-Running', 2, fire, pokemon],
    ['Eevee|Colorful Catch', 3, fire, pokemon],
    ['Fletchling|Chirp', 2, fResist, pokemon],
    ['Frogadier|Summoning Jutsu', 3, pokemon, fire],
    ['Kirlia|Call Sign', 3, pokemon, fire],
    ['Purrloin|Invite Evil', 3, darkMon, pokemon],
    ['Heatmor|Licking Catch', 3, fireMon, pokemon],
    ["Team Rocket's Mareep|Procurement", 1, item, supporter],
    ['Wiglett|Lucky Find', 1, item, supporter],
    ["Team Rocket's Murkrow|Deceit", 1, supporter, item],
    ['Banette|Puppet Pull', 1, item, null],
    ['Greninja ex|Shinobi Blade', 1, item, null],
    ['Salazzle ex|Nasty Plot', 2, item, null],
    ['Serperior ex|Command the Grass', 3, item, null],
    ['Delibird|Quick Gift', 1, item, null],
  ];
  it('into the hand: the right cards, up to the limit', () =>
    eachRow(rows, (key, max, good, bad) => {
      const cards = [good, ...(bad ? [bad] : []), ...filler(3)];
      const asked = attackWith(key, deck(...cards));
      expect(asked.pendingSearch?.max).toBe(max);
      expect(asked.pendingSearch?.destination).toBe('hand');
      const hand = asked.players.player.hand.length;
      const index = asked.players.player.deck.indexOf(good);
      const done = applyAction(asked, { type: 'ResolveSearch', player: 'player', picks: [index] });
      expect(done.players.player.hand).toHaveLength(hand + 1);
      if (bad) {
        const refused = applyAction(asked, {
          type: 'ResolveSearch',
          player: 'player',
          picks: [asked.players.player.deck.indexOf(bad)],
        });
        expect(refused.pendingSearch).not.toBeNull();
      }
    }));

  it('Heatmor takes [R] Basic Energy as well', () => {
    const asked = attackWith('Heatmor|Licking Catch', deck(fire, named('Solrock').id));
    const done = applyAction(asked, {
      type: 'ResolveSearch',
      player: 'player',
      picks: [asked.players.player.deck.indexOf(fire)],
    });
    expect(done.pendingSearch).toBeNull();
  });
});

describe('searches onto the Bench', () => {
  const rows: [string, number, string][] = [
    ['Charjabug|Parallel Placement', 3, 'Charjabug'],
    ['Froakie|Flock', 2, 'Froakie'],
    ['Grubbin|Flock', 2, 'Grubbin'],
    ['Lampent|Spreading Light', 3, 'Lampent'],
    ['Surskit|Multiply', 2, 'Surskit'],
    ['Fidough|Pleasant Aroma', 1, 'Solrock'],
    ['Volbeat|Quick Sign', 2, 'Solrock'],
    ['Rotom|Roto Call', 5, 'Rotom'],
  ];
  it('onto the Bench: up to the limit, Basic Pokémon only', () =>
    eachRow(rows, (key, max, name) => {
      const card =
        CARD_LIST.find((c) => c.name === name && (c.subtypes ?? []).includes('Basic')) ??
        CARD_LIST.find((c) => c.name === name)!;
      const asked = attackWith(key, deck(...Array(6).fill(card.id), ...filler(2)));
      expect(asked.pendingSearch?.destination).toBe('bench');
      const picks = asked.players.player.deck
        .map((id, i) => (id === card.id ? i : -1))
        .filter((i) => i >= 0)
        .slice(0, max);
      const done = applyAction(asked, { type: 'ResolveSearch', player: 'player', picks });
      // Non-Basic Pokémon (Lampent, Charjabug) can't be put onto the Bench by a search.
      const basic = (card.subtypes ?? []).includes('Basic');
      expect(done.players.player.bench).toHaveLength(basic ? max : 0);
    }));
});

describe('evolving this Pokémon from the deck', () => {
  it('evolves this Pokémon from the deck', () =>
    eachRow(
      [
        ['Dwebble|Ascension', 'Crustle'],
        ['Misdreavus|Ascension', 'Mismagius'],
        ["Team Rocket's Pupitar|Explosive Ascension", "Team Rocket's Tyranitar"],
        ['Exeggcute|Precocious Evolution', 'Exeggutor'],
      ],
      (key, into) => {
        const evolution = CARD_LIST.find((c) => c.evolvesFrom === key.split('|')[0])!;
        expect(into).toBeTruthy();
        const asked = attackWith(key, deck(evolution.id, ...filler(3)));
        const done = applyAction(asked, {
          type: 'ResolveSearch',
          player: 'player',
          picks: [asked.players.player.deck.indexOf(evolution.id)],
        });
        expect(done.players.player.active?.card.id).toBe(evolution.id);
      },
    ));
});

describe('Energy from the deck', () => {
  const take = (state: GameState, ids: string[]) => {
    const used: number[] = [];
    for (const id of ids) {
      used.push(state.players.player.deck.findIndex((card, i) => card === id && !used.includes(i)));
    }
    return applyAction(state, { type: 'ResolveSearch', player: 'player', picks: used });
  };

  it('attaches an Energy of its type to itself', () =>
    eachRow(
      [
        ['Exeggcute|Jam-Packed', 'Grass'],
        ['Quilladin|Leafy Charge', 'Grass'],
        ['Zacian ex|Steel Armament', 'Metal'],
        ['Raikou ex|Thunder-Clad', 'Lightning'],
      ] as const,
      (key, type) => {
        const energy = basicEnergyOf(type)!.id;
        const asked = attackWith(key, deck(energy, ...filler(3)));
        const before = asked.players.player.active!.energyCards.length;
        const done = take(asked, [energy]);
        expect(done.players.player.active!.energyCards.length).toBe(before + 1);
      },
    ));

  it('Okidogi ex: Poisoned only when it attached Energy', () => {
    const dark = basicEnergyOf('Darkness')!.id;
    const asked = attackWith('Okidogi ex|Poisonous Musculature', deck(dark, dark, ...filler(2)));
    const done = take(asked, [dark, dark]);
    expect(done.log.join('\n')).toMatch(/Okidogi ex is now Poisoned/);
    const none = applyAction(asked, { type: 'ResolveSearch', player: 'player', picks: [] });
    expect(none.log.join('\n')).not.toMatch(/is now Poisoned/);
  });

  it('Flareon ex: the deck is searched first, then up to 2 Basic Energy go on the Pokémon chosen', () => {
    const asked = attackWith('Flareon ex|Burning Charge', (s) => {
      deck(fire, fire, named('Solrock').id)(s);
      s.players.player.bench = [makeMon(named('Solrock'))];
    });
    expect(asked.pendingChoice).toBeNull();
    const held = take(asked, [fire, fire]);
    expect(held.pendingAttach).toMatchObject({ allToOne: true, cards: [fire, fire] });
    const done = applyAction(held, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 0,
    });
    expect(done.players.player.bench[0].energyCards).toEqual([fire, fire]);
    expect(done.players.player.active!.energyCards).toEqual(
      asked.players.player.active!.energyCards,
    );
  });

  it('Shaymin: an Energy card to a Benched [G] Pokémon only, chosen after the search; no search without one', () => {
    const grass = CARD_LIST.find(
      (c) =>
        c.supertype === 'Pokemon' && c.type === 'Grass' && (c.subtypes ?? []).includes('Basic'),
    )!;
    const asked = attackWith('Shaymin|Send Flowers', (s) => {
      deck(fire, ...filler(2))(s);
      s.players.player.bench = [makeMon(named('Solrock')), makeMon(grass)];
    });
    const held = take(asked, [fire]);
    expect(held.pendingAttach).toMatchObject({
      allToOne: true,
      benchOnly: true,
      targetType: 'Grass',
    });
    const wrong = applyAction(held, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 0,
    });
    expect(wrong).toBe(held);
    const done = applyAction(held, { type: 'ResolveAttach', player: 'player', card: 0, target: 1 });
    expect(done.players.player.bench[1].energyCards).toEqual([fire]);
    const none = attackWith('Shaymin|Send Flowers', (s) => {
      deck(fire, ...filler(2))(s);
      s.players.player.bench = [makeMon(named('Solrock'))];
    });
    expect(none.pendingSearch).toBeNull();
  });

  it('Whimsicott ex: up to 3 Basic Energy, placed one by one', () => {
    const asked = attackWith('Whimsicott ex|Energy Gift', (s) => {
      deck(fire, fire, fire, named('Solrock').id)(s);
      s.players.player.bench = [makeMon(named('Solrock'))];
    });
    const held = take(asked, [fire, fire, fire]);
    expect(held.pendingAttach?.cards).toHaveLength(3);
  });

  it('Miraidon: only Future Pokémon take the Energy; no search without one', () => {
    const future = CARD_LIST.find(
      (c) => c.name.startsWith('Iron ') && (c.subtypes ?? []).includes('Basic'),
    )!;
    expect(attackWith('Miraidon|Peak Acceleration', deck(fire, fire)).pendingSearch).toBeNull();
    const asked = attackWith('Miraidon|Peak Acceleration', (s) => {
      deck(fire, fire)(s);
      s.players.player.bench = [makeMon(future)];
    });
    const held = take(asked, [fire, fire]);
    expect(held.pendingAttach?.targetRule).toBe('future');
    const before = held.players.player.active!.energyCards.length;
    const refused = applyAction(held, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 'active',
    });
    expect(refused.players.player.active!.energyCards).toHaveLength(before);
    const ok = applyAction(held, { type: 'ResolveAttach', player: 'player', card: 0, target: 0 });
    expect(ok.players.player.bench[0].energyCards).toContain(fire);
  });

  it('Terapagos: Energy of different types, onto Tera Pokémon', () => {
    const tera = CARD_LIST.find(
      (c) => (c.tags ?? []).includes('Tera') && (c.subtypes ?? []).includes('Basic'),
    )!;
    const asked = attackWith('Terapagos|Prism Charge', (s) => {
      deck(fire, fire, basicEnergyOf('Water')!.id)(s);
      s.players.player.bench = [makeMon(tera)];
    });
    expect(asked.pendingSearch).toMatchObject({ distinct: 'type', attachRule: 'tera', max: 3 });
  });

  it('Mega Audino ex: up to 2 Basic Energy for each heads of 3 coins', () => {
    const state = attackWith('Mega Audino ex|Kaleidowaltz', deck(...filler(8)));
    const heads = (state.coinFlips ?? []).filter((f) => f === 'heads').length;
    expect(state.coinFlips).toHaveLength(3);
    if (heads === 0) expect(state.pendingSearch).toBeNull();
    else expect(state.pendingSearch?.max).toBe(2 * heads);
  });

  it('Joltik: a [G] search, then an [L] search, and the attack ends after the second', () => {
    const grass = basicEnergyOf('Grass')!.id;
    const lightning = basicEnergyOf('Lightning')!.id;
    const asked = attackWith('Joltik|Jolting Charge', deck(grass, lightning, ...filler(2)));
    expect(asked.pendingSearch?.filter.type).toBe('Grass');
    const one = take(asked, [grass]);
    // A single card is attached at once to the Pokémon chosen.
    const placed = one.pendingAttach
      ? applyAction(one, { type: 'ResolveAttach', player: 'player', card: 0, target: 'active' })
      : one;
    expect(placed.pendingSearch?.filter.type).toBe('Lightning');
    const two = take(placed, [lightning]);
    const done = two.pendingAttach
      ? applyAction(two, { type: 'ResolveAttach', player: 'player', card: 0, target: 'active' })
      : two;
    expect(done.turn).toBe('bot');
  });
});
