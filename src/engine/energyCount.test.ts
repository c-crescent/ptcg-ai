import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { eachRow } from '../eachRow';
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
import type { CardDef, EnergyType, GameState } from './types';

/** Batch L: attacks that count Energy, and attacks that take a Pokémon out of play. */

const wall = (overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type: 'Colorless',
  abilities: undefined,
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});
type Tweak = (state: GameState) => void;

function attackWith(key: string, tweak?: Tweak, addon?: boolean): GameState {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
  );
  state = withBench(state, 'player', [makeMon(named('Solrock'))]);
  state = withActive(state, 'bot', makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  tweak?.(state);
  return applyAction(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: index,
    ...(addon !== undefined ? { addon } : {}),
  });
}
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;
const printed = (key: string) => {
  const [cardName, attackName] = key.split('|');
  return named(cardName, attackName).attacks!.find((a) => a.name === attackName)!.damage;
};
const E = (type: EnergyType) => basicEnergyOf(type)!.id;
const me = (s: GameState) => s.players.player;
const foe = (s: GameState) => s.players.bot;
/** Replace the attacker's Energy with these cards (they still pay the cost: the attacks here cost few). */
const selfEnergy =
  (...ids: string[]): Tweak =>
  (s) =>
    (me(s).active!.energyCards = [...ids]);

describe('Energy counted for damage', () => {
  it('this Pokémon, any Energy and one type (every row: printed + per × count, or per × count)', () =>
    eachRow(
      [
        // [key, energy on the attacker, per, count, adds the printed damage]
        ['Cinccino ex|Energized Slap', [E('Metal'), E('Fire'), E('Water')], 40, 3, false],
        ['Dewott|Energized Shell', [E('Water'), E('Water')], 30, 2, false],
        ['Fezandipiti|Energy Feather', [E('Psychic'), E('Fire'), E('Fire')], 30, 3, false],
        ['Lapras ex|Power Splash', [E('Water'), E('Water'), E('Water'), E('Fire')], 40, 4, false],
        ['Tyranitar ex|Grind', [E('Fighting'), E('Fire'), E('Fire')], 50, 3, false],
        ['Samurott|Energized Slash', [E('Water'), E('Water'), E('Fire')], 50, 3, true],
        ['Azumarill ex|Energized Balloon', [E('Psychic'), E('Psychic'), E('Fire')], 40, 2, true],
        ['Golduck|Hydro Pump', [E('Water'), E('Water'), E('Water')], 20, 3, true],
        ['Kingdra ex|Hydro Pump', [E('Water'), E('Water'), E('Fire')], 50, 2, true],
        ['Wailord|Hydro Pump', [E('Water'), E('Water'), E('Water'), E('Fire')], 50, 3, true],
        ["Marnie's Morpeko|Spiky Wheel", [E('Darkness'), E('Darkness'), E('Fire')], 40, 2, true],
        [
          'Mega Meganium ex|Giant Bouquet',
          [E('Grass'), E('Grass'), E('Grass'), E('Fire')],
          50,
          3,
          true,
        ],
        [
          'Mega Zeraora ex|Thunderous Fist',
          [E('Lightning'), E('Lightning'), E('Fire')],
          60,
          2,
          false,
        ],
        ['Palkia|Space Crash', [E('Grass'), E('Water'), E('Fire')], 40, 3, false],
      ] as [string, string[], number, number, boolean][],
      (key, energy, per, count, adds) => {
        expect(dealt(attackWith(key, selfEnergy(...energy)))).toBe(
          (adds ? printed(key) : 0) + per * count,
        );
      },
    ));

  it('Energy on other Pokémon', () => {
    const twoOnFoe: Tweak = (s) => {
      foe(s).active!.energyCards = [E('Fire'), E('Fire')];
      foe(s).bench[0].energyCards = [E('Water')];
    };
    // Delphox: all Pokémon; the attacker's own Energy count too.
    const delphox = attackWith('Delphox|Energized Storm', twoOnFoe);
    const own = named('Delphox', 'Energized Storm').attacks!.find(
      (a) => a.name === 'Energized Storm',
    )!.cost.length;
    expect(dealt(delphox)).toBe(30 * (3 + own));
    expect(dealt(attackWith('Leafeon ex|Verdant Storm', twoOnFoe))).toBe(180);
    expect(dealt(attackWith('Pincurchin|Energy Crush', twoOnFoe))).toBe(60);
    expect(dealt(attackWith('Rotom|Energy Short', twoOnFoe))).toBe(40);
    expect(dealt(attackWith('Mega Audino ex|Ear Force', twoOnFoe))).toBe(
      printed('Mega Audino ex|Ear Force') + 160,
    );
    expect(dealt(attackWith('Tinkaton|Windup Swing', twoOnFoe))).toBe(
      Math.max(0, printed('Tinkaton|Windup Swing') - 120),
    );
    expect(dealt(attackWith('Tinkaton|Windup Swing'))).toBe(printed('Tinkaton|Windup Swing'));
  });

  it("[P] Energy on all your Pokémon, Iono's [L] Energy, Special Energy, Basic Energy types, Tools", () => {
    // The attacker keeps the Energy that pays for the attack; 1 more [P] on the Bench.
    const psychic: Tweak = (s) => {
      me(s).bench[0].energyCards = [E('Psychic'), E('Fire')];
    };
    const pInCost = (key: string) =>
      named(key.split('|')[0], key.split('|')[1])
        .attacks!.find((a) => a.name === key.split('|')[1])!
        .cost.filter((t) => t === 'Psychic').length;
    expect(dealt(attackWith('Mega Gardevoir ex|Mega Symphonia', psychic))).toBe(
      50 * (pInCost('Mega Gardevoir ex|Mega Symphonia') + 1),
    );
    expect(dealt(attackWith('Xerneas|Geo Storm', psychic))).toBe(
      30 * (pInCost('Xerneas|Geo Storm') + 1),
    );
    const iono = CARD_LIST.find(
      (c) =>
        c.name.startsWith("Iono's ") && c.supertype === 'Pokemon' && c.name !== "Iono's Voltorb",
    )!;
    const voltorb = attackWith("Iono's Voltorb|Voltaic Chain", (s) => {
      me(s).active!.energyCards = [E('Lightning'), E('Lightning')];
      me(s).bench = [
        makeMon(iono, { energyCards: [E('Lightning'), E('Lightning')] }),
        makeMon(named('Solrock'), { energyCards: [E('Lightning')] }),
      ];
    });
    // 2 on Iono's Voltorb, 2 on the other Iono's Pokémon; Solrock's is not counted.
    expect(dealt(voltorb)).toBe(printed("Iono's Voltorb|Voltaic Chain") + 80);
    const special = CARD_LIST.find(
      (c) => c.supertype === 'Energy' && (c.subtypes ?? []).includes('Special'),
    )!.id;
    expect(
      dealt(
        attackWith('Diancie|Diffuse Reflection', (s) => {
          foe(s).active!.energyCards = [special, E('Fire')];
          foe(s).bench[0].energyCards = [special];
        }),
      ),
    ).toBe(80);
    expect(
      dealt(attackWith('Cinccino|Special Roll', selfEnergy(special, special, E('Fire')))),
    ).toBe(140);
    const sylveonCost = named('Sylveon ex', 'Colorful Harmony').attacks!.find(
      (a) => a.name === 'Colorful Harmony',
    )!.cost;
    expect(
      dealt(
        attackWith('Sylveon ex|Colorful Harmony', (s) => {
          me(s).active!.energyCards = [...energyFor(sylveonCost), E('Fire'), E('Water')];
          me(s).bench[0].energyCards = [E('Psychic')];
        }),
      ),
    ).toBe(50 * new Set([...energyFor(sylveonCost), E('Fire'), E('Water'), E('Psychic')]).size);
    const tool = named("Hero's Cape").id;
    for (const key of ['Mow Rotom|Gadget Show', 'Rotom|Gadget Show']) {
      expect(
        dealt(
          attackWith(key, (s) => {
            me(s).active!.tools = [tool];
            me(s).bench[0].tools = [tool];
          }),
        ),
      ).toBe(60);
    }
  });

  it('bonuses when the Energy is there', () =>
    eachRow(
      [
        // [key, bonus, energy that gives it, energy that doesn't]
        ['Galvantula|Shocking Web', 80, [E('Lightning')], [E('Fire')]],
        ['Reshiram|Laser Flame', 80, [E('Lightning'), E('Fire')], [E('Fire'), E('Fire')]],
        [
          "Team Rocket's Articuno|Dark Frost",
          60,
          [named("Team Rocket's Energy").id, E('Water')],
          [E('Water'), E('Water')],
        ],
        [
          "Team Rocket's Zapdos|Wicked Thunder",
          60,
          [named("Team Rocket's Energy").id, E('Lightning')],
          [E('Lightning'), E('Lightning')],
        ],
      ] as [string, number, string[], string[]][],
      (key, bonus, yes, no) => {
        expect(dealt(attackWith(key, (s) => me(s).active!.energyCards.push(...yes)))).toBe(
          printed(key) + bonus,
        );
        expect(
          dealt(
            attackWith(
              key,
              selfEnergy(
                ...no,
                ...energyFor(
                  named(key.split('|')[0], key.split('|')[1]).attacks!.find(
                    (a) => a.name === key.split('|')[1],
                  )!.cost,
                ),
              ),
            ),
          ),
        ).toBe(printed(key));
      },
    ));

  it('2 extra Energy beyond the cost; Voltaic Lightning Energy', () => {
    eachRow(
      [
        ['Electivire ex|High-Voltage Press', 100],
        ['Jellicent ex|Power Press', 80],
      ] as [string, number][],
      (key, bonus) => {
        expect(
          dealt(attackWith(key, (s) => me(s).active!.energyCards.push(E('Fire'), E('Fire')))),
        ).toBe(printed(key) + bonus);
        expect(dealt(attackWith(key, (s) => me(s).active!.energyCards.push(E('Fire'))))).toBe(
          printed(key),
        );
      },
    );
    const key = 'Vikavolt|Giga Railgun';
    expect(dealt(attackWith(key))).toBe(0);
    expect(
      dealt(
        attackWith(key, (s) =>
          me(s).active!.energyCards.push(named('Voltaic Lightning Energy').id),
        ),
      ),
    ).toBeGreaterThanOrEqual(printed(key));
  });

  it('a coin for each Energy', () => {
    const brambleghast = attackWith('Brambleghast|Powerful Needles', (s) =>
      me(s).active!.energyCards.push(E('Fire')),
    );
    const flips = brambleghast.coinFlips ?? [];
    expect(flips).toHaveLength(me(brambleghast).active!.energyCards.length);
    expect(dealt(brambleghast)).toBe(80 * flips.filter((f) => f === 'heads').length);
    const volcanion = attackWith(
      'Volcanion|Powerful Steam',
      (s) =>
        (me(s).active!.energyCards = [
          ...me(s).active!.energyCards,
          E('Water'),
          E('Water'),
          E('Fire'),
        ]),
    );
    const waters = me(volcanion).active!.energyCards.filter((id) => id === E('Water')).length;
    expect(volcanion.coinFlips).toHaveLength(waters);
  });
});

describe('Knock Out, discard and shuffle away', () => {
  const special = () =>
    CARD_LIST.find((c) => c.supertype === 'Energy' && (c.subtypes ?? []).includes('Special'))!.id;

  it('Haxorus Bring Down the Axe: only with Special Energy on the Defending Pokémon', () => {
    const ko = attackWith(
      'Haxorus|Bring Down the Axe',
      (s) => (foe(s).active!.energyCards = [special()]),
    );
    expect(foe(ko).discard).toContain(wall().id);
    const none = attackWith(
      'Haxorus|Bring Down the Axe',
      (s) => (foe(s).active!.energyCards = [E('Fire')]),
    );
    expect(foe(none).active?.card.id).toBe(wall().id);
  });

  it('Lokix and Revavroom ex leave play with their cards; nobody takes a Prize card', () => {
    const lokix = attackWith('Lokix|Jumping Shot');
    expect(me(lokix).deck).toContain(named('Lokix').id);
    expect(lokix.pendingPromotions).toContain('player');
    const revavroom = attackWith('Revavroom ex|Shattering Speed');
    expect(me(revavroom).discard).toContain(named('Revavroom ex').id);
    expect(foe(revavroom).prizes).toHaveLength(6);
  });

  it('Gholdengo and Poliwrath: only when chosen', () => {
    expect(me(attackWith('Gholdengo|Surf Back', undefined, true)).deck).toContain(
      named('Gholdengo').id,
    );
    expect(me(attackWith('Gholdengo|Surf Back', undefined, false)).active?.card.name).toBe(
      'Gholdengo',
    );
    const key = 'Poliwrath|Jumping Uppercut';
    const yes = attackWith(key, undefined, true);
    expect(dealt(yes)).toBe(printed(key) + 120);
    expect(me(yes).deck).toContain(named('Poliwrath').id);
    const no = attackWith(key, undefined, false);
    expect(dealt(no)).toBe(printed(key));
    expect(me(no).active?.card.name).toBe('Poliwrath');
  });

  it('Dialga: its Energy into the deck for 80 more', () => {
    const key = 'Dialga|Chrono Burst';
    const yes = attackWith(key, undefined, true);
    expect(dealt(yes)).toBe(printed(key) + 80);
    expect(me(yes).active!.energyCards).toEqual([]);
    expect(dealt(attackWith(key, undefined, false))).toBe(printed(key));
  });

  it("Jynx and Team Rocket's Grimer: the Defending Pokémon is discarded at the end of the next turn, unless it left the Active Spot", () =>
    eachRow(['Jynx|Intense Kiss', "Team Rocket's Grimer|Corrosive Sludge"], (key) => {
      const hit = attackWith(key);
      expect(hit.turn).toBe('bot');
      expect(foe(hit).active?.effects?.some((e) => e.kind === 'discardAtEndOfTurn')).toBe(true);
      const ended = applyAction(hit, { type: 'EndTurn', player: 'bot' });
      expect(foe(ended).discard).toContain(wall().id);
      expect(foe(ended).prizes).toHaveLength(6);
      expect(me(ended).prizes).toHaveLength(6);
      // Retreated first: the effect ends with it leaving the Active Spot.
      const moved = structuredClone(hit);
      const defender = foe(moved).active!;
      foe(moved).active = foe(moved).bench[0];
      foe(moved).bench = [{ ...defender, effects: [] }];
      const kept = applyAction(moved, { type: 'EndTurn', player: 'bot' });
      expect(foe(kept).bench.some((p) => p.card.id === wall().id)).toBe(true);
    }));

  it("Team Rocket's Moltres ex: discards a Team Rocket's Energy, then the Defending Pokémon", () => {
    const key = "Team Rocket's Moltres ex|Evil Incineration";
    const tre = named("Team Rocket's Energy").id;
    const yes = attackWith(key, (s) => me(s).active!.energyCards.push(tre));
    expect(foe(yes).discard).toContain(wall().id);
    expect(me(yes).discard).toContain(tre);
    expect(me(yes).prizes).toHaveLength(6);
    const no = attackWith(key);
    expect(foe(no).active?.card.id).toBe(wall().id);
  });
});
