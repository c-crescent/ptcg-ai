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

/** Batch J: attacks that count or use the discard pile. */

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

function attackWith(key: string, tweak?: Tweak, bench: string[] = []): GameState {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
  );
  state = withBench(
    state,
    'player',
    bench.map((n) => makeMon(named(n))),
  );
  state = withActive(state, 'bot', makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  state.players.player.discard = [];
  state.players.bot.discard = [];
  tweak?.(state);
  return applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
}
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;
const printed = (key: string): number => {
  const [cardName, attackName] = key.split('|');
  return named(cardName, attackName).attacks!.find((a) => a.name === attackName)!.damage;
};
const ids = (...names: string[]) => names.map((n) => named(n).id);
const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;

describe('damage from the discard pile', () => {
  // [key, what is in the discard pile (yours, then the opponent's), expected damage as a function of the printed]
  const rows: [string, string[], string[], (base: number) => number][] = [
    ['Ceruledge ex|Abyssal Flames', [fire, water, named('Ultra Ball').id], [], (b) => b + 40],
    ['Lunala|Midnight Ray', [fire, fire, fire], [], (b) => b + 60],
    ['Dartrix|United Wings', ids('Dartrix', 'Decidueye', 'Solrock'), [], () => 0],
    [
      'Roaring Moon|Vengeance Fletching',
      ids('Great Tusk', 'Roaring Moon', 'Solrock'),
      [],
      (b) => b + 20,
    ],
    [
      "Team Rocket's Porygon-Z|R Command",
      ids("Team Rocket's Ariana", "Team Rocket's Giovanni", 'Ultra Ball'),
      [],
      () => 40,
    ],
    ["Team Rocket's Porygon2|R Command", ids("Team Rocket's Ariana", 'Ultra Ball'), [], () => 20],
    [
      'Tirtouga|Ancient Seaweed',
      ids('Ultra Ball'),
      ids('Ultra Ball', 'Ultra Ball', "Team Rocket's Ariana"),
      () => 60,
    ],
    ['Kyogre|Riptide', [water, water, fire], [], () => 40],
    // 30 for each [N] Pokémon: Gible and Gabite count, Solrock and the Item don't.
    [
      'Mega Garchomp Z ex|Dragon Avenger',
      ids('Gible', 'Gabite', 'Solrock', 'Ultra Ball'),
      ids('Gible'),
      () => 60,
    ],
  ];
  it('damage counted from the discard piles', () =>
    eachRow(rows, (key, mine, theirs, expected) => {
      const state = attackWith(key, (s) => {
        s.players.player.discard = [...mine];
        s.players.bot.discard = [...theirs];
      });
      const base = printed(key);
      expect(dealt(state)).toBe(expected(base));
    }));

  it('Dartrix: 20 for each Pokémon in the discard pile that has United Wings', () => {
    const carrier = CARD_LIST.find((c) =>
      (c.attacks ?? []).some((a) => a.name === 'United Wings'),
    )!;
    const state = attackWith('Dartrix|United Wings', (s) => {
      s.players.player.discard = [carrier.id, carrier.id, named('Solrock').id];
    });
    expect(dealt(state)).toBe(40);
  });

  it("Dhelmise: 140 more only with 4 or more Hide 'n' Sneak Pokémon in the discard pile", () => {
    const key = 'Dhelmise|Vengeful Anchor';
    const sneaks = ['Shuppet', 'Banette', 'Poltchageist', 'Sinistcha'].map(
      (name) =>
        CARD_LIST.find(
          (c) => c.name === name && (c.abilities ?? []).some((a) => a.name === "Hide 'n' Sneak"),
        )!.id,
    );
    const four = attackWith(key, (s) => (s.players.player.discard = sneaks));
    expect(dealt(four)).toBe(printed(key) + 140);
    const three = attackWith(key, (s) => (s.players.player.discard = sneaks.slice(0, 3)));
    expect(dealt(three)).toBe(printed(key));
  });

  it('Kyogre: the Basic [W] Energy cards are shuffled into the deck afterwards', () => {
    const state = attackWith(
      'Kyogre|Riptide',
      (s) => (s.players.player.discard = [water, water, fire]),
    );
    expect(state.players.player.discard).toEqual([fire]);
    const deckBefore = advanceTo(mainState('bot'), 4).players.player.deck.length;
    expect(state.players.player.deck.length).toBeGreaterThanOrEqual(deckBefore);
  });
});

describe('Pokémon from the discard pile onto the Bench', () => {
  it('Duskull and Kingdra ex: up to 3, never more', () =>
    eachRow(
      [
        [
          'Duskull|Come and Get You',
          ['Duskull', 'Duskull', 'Duskull', 'Duskull', 'Solrock'],
          'Duskull',
        ],
        ["Kingdra ex|King's Order", ['Kyogre', 'Kyogre', 'Kyogre', 'Kyogre', 'Solrock'], 'Kyogre'],
      ],
      (key, discard, name) => {
        const asked = attackWith(key, (s) => (s.players.player.discard = ids(...discard)));
        expect(asked.pendingChoice?.max).toBe(3);
        const all = asked.pendingChoice!.options.map((_, i) => i);
        const done = applyAction(asked, {
          type: 'ResolveChoice',
          player: 'player',
          picks: all.slice(0, 3),
        });
        expect(done.players.player.bench.map((p) => p.card.name)).toEqual([name, name, name]);
        expect(done.players.player.discard).toHaveLength(2);
      },
    ));

  it('Salamence ex: [N] Pokémon', () => {
    const dragon = CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.type === 'Dragon')!;
    const asked = attackWith(
      'Salamence ex|Booming Call',
      (s) => (s.players.player.discard = [dragon.id, named('Solrock').id]),
    );
    expect(asked.pendingChoice?.options).toHaveLength(1);
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(done.players.player.bench.map((p) => p.card.id)).toEqual([dragon.id]);
  });

  it('only as many as the Bench has room for, and nothing with a full Bench', () => {
    const key = 'Duskull|Come and Get You';
    const four = ['Solrock', 'Solrock', 'Solrock', 'Solrock'];
    const asked = attackWith(
      key,
      (s) => (s.players.player.discard = ids('Duskull', 'Duskull', 'Duskull')),
      four,
    );
    expect(asked.pendingChoice?.max).toBe(1);
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(done.players.player.bench).toHaveLength(5);
    expect(done.players.player.discard).toHaveLength(2);
    const full = attackWith(key, (s) => (s.players.player.discard = ids('Duskull')), [
      ...four,
      'Solrock',
    ]);
    expect(full.pendingChoice).toBeNull();
    expect(full.players.player.discard).toHaveLength(1);
  });
});

describe('Energy from the discard pile', () => {
  it('Regi Charge: up to 2 of its own type, to itself', () =>
    eachRow(
      [
        ['Regice ex|Regi Charge', water, fire],
        ['Regirock ex|Regi Charge', basicEnergyOf('Fighting')!.id, fire],
      ],
      (key, good, bad) => {
        const asked = attackWith(key, (s) => (s.players.player.discard = [good, good, good, bad]));
        expect(asked.pendingChoice?.options).toHaveLength(3);
        expect(asked.pendingChoice?.max).toBe(2);
        const before = asked.players.player.active!.energyCards.length;
        const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] });
        expect(done.players.player.active!.energyCards.length).toBe(before + 2);
        expect(done.players.player.discard).toEqual([good, bad]);
      },
    ));

  it('Morpeko: any Basic Energy, placed one by one on any of your Pokémon', () => {
    const asked = attackWith(
      'Morpeko|Pick and Stick',
      (s) => (s.players.player.discard = [fire, water, fire]),
      ['Solrock'],
    );
    const chosen = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] });
    expect(chosen.pendingAttach?.cards).toEqual([fire, water]);
    const one = applyAction(chosen, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 0,
    });
    expect(one.players.player.bench[0].energyCards).toContain(fire);
    const two = applyAction(one, {
      type: 'ResolveAttach',
      player: 'player',
      card: 1,
      target: 'active',
    });
    expect(two.pendingAttach).toBeNull();
    expect(two.players.player.discard).toEqual([fire]);
  });

  it('Dedenne: as many Lightning Energy as the opponent has Energy in play, only on [L] Pokémon', () => {
    const lightning = basicEnergyOf('Lightning')!.id;
    const lightningMon = CARD_LIST.find(
      (c) =>
        c.supertype === 'Pokemon' && c.type === 'Lightning' && (c.subtypes ?? []).includes('Basic'),
    )!;
    const asked = attackWith('Dedenne|Tail Generator', (s) => {
      s.players.player.discard = [lightning, lightning, lightning, fire];
      s.players.bot.active!.energyCards = [fire, fire];
      s.players.player.bench = [makeMon(named('Solrock')), makeMon(lightningMon)];
    });
    expect(asked.pendingChoice?.max).toBe(2);
    expect(asked.pendingChoice?.options).toHaveLength(3);
    const chosen = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] });
    expect(chosen.pendingAttach?.targetType).toBe('Lightning');
    // Solrock is not [L]: refused, nothing changes.
    const refused = applyAction(chosen, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 0,
    });
    expect(refused.players.player.bench[0].energyCards).toHaveLength(0);
    const ok = applyAction(chosen, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 'active',
    });
    expect(ok.players.player.active!.energyCards).toContain(lightning);
  });

  it('Dedenne: nothing to ask when the opponent has no Energy in play', () => {
    const lightning = basicEnergyOf('Lightning')!.id;
    const state = attackWith(
      'Dedenne|Tail Generator',
      (s) => (s.players.player.discard = [lightning]),
    );
    expect(state.pendingChoice).toBeNull();
    expect(state.pendingAttach).toBeNull();
  });
});
