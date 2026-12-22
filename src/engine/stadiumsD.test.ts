import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { discardOptions } from './choice';
import { evolveInPlay } from './effects';
import { effectiveHp } from './passives';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';

const fire = basicEnergyOf('Fire')!;
const metal = basicEnergyOf('Metal')!;
const lightning = basicEnergyOf('Lightning')!;

const wall = (type: CardDef['type'] = 'Water', overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type,
  weakness: undefined,
  resistance: undefined,
  tags: [],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});

/** The player's turn 4, with `stadium` in play. */
function turn(stadium: string | null): GameState {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  if (stadium) {
    state.stadium = named(stadium).id;
    state.stadiumOwner = 'bot';
  }
  return state;
}

const bastiodon = named('Bastiodon'); // Hammer In: [M][M][C], 160, a [M] Pokémon
const dubwool = named("Hop's Dubwool"); // Headbutt: [C][C][C], 80

function duel(
  stadium: string | null,
  attacker: ReturnType<typeof makeMon>,
  defender: ReturnType<typeof makeMon>,
) {
  let state = turn(stadium);
  state = withActive(state, 'player', attacker);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', [makeMon(named('Solrock'))]);
}
const hit = (state: GameState) =>
  applyAction(state, { type: 'Attack', player: 'player', attackIndex: 0 });
const damageOn = (state: GameState) => state.players.bot.active!.damageCounters * 10;
const use = (state: GameState, player: 'player' | 'bot' = 'player') =>
  applyAction(state, { type: 'UseStadium', player });
const hammer = () => makeMon(bastiodon, { energyCards: [metal.id, metal.id, fire.id] });

describe('Stadiums that change damage', () => {
  it('Full Metal Lab: [M] Pokémon take 30 less from attacks', () => {
    expect(damageOn(hit(duel('Full Metal Lab', hammer(), makeMon(wall('Metal')))))).toBe(130);
    expect(damageOn(hit(duel('Full Metal Lab', hammer(), makeMon(wall('Water')))))).toBe(160);
    expect(damageOn(hit(duel(null, hammer(), makeMon(wall('Metal')))))).toBe(160);
  });

  it("Granite Cave: Steven's Pokémon take 30 less", () => {
    const steven = wall('Water', { name: "Steven's Metagross ex" });
    expect(damageOn(hit(duel('Granite Cave', hammer(), makeMon(steven))))).toBe(130);
    expect(damageOn(hit(duel('Granite Cave', hammer(), makeMon(wall()))))).toBe(160);
  });

  it("Postwick: Hop's Pokémon do 30 more to the Active Pokémon", () => {
    const attacker = () => makeMon(dubwool, { energyCards: [fire.id, fire.id, fire.id] });
    expect(damageOn(hit(duel('Postwick', attacker(), makeMon(wall()))))).toBe(110);
    expect(damageOn(hit(duel(null, attacker(), makeMon(wall()))))).toBe(80);
    expect(damageOn(hit(duel('Postwick', hammer(), makeMon(wall()))))).toBe(160);
  });

  it('Lively Stadium: Basic Pokémon get +30 HP, Evolutions do not', () => {
    const state = turn('Lively Stadium');
    expect(effectiveHp(state, makeMon(named('Solrock')))).toBe(named('Solrock').hp! + 30);
    const evolution = CARD_LIST.find((c) => (c.subtypes ?? []).includes('Stage 1'))!;
    expect(effectiveHp(state, makeMon(evolution))).toBe(evolution.hp);
  });

  it('Neutralization Zone: no damage to Pokémon without a Rule Box from ex attackers', () => {
    const exAttacker = () =>
      makeMon({ ...bastiodon, tags: ['ex'] }, { energyCards: hammer().energyCards });
    expect(damageOn(hit(duel('Neutralization Zone', exAttacker(), makeMon(wall()))))).toBe(0);
    expect(
      damageOn(
        hit(duel('Neutralization Zone', exAttacker(), makeMon(wall('Water', { tags: ['ex'] })))),
      ),
    ).toBe(160);
    expect(damageOn(hit(duel('Neutralization Zone', hammer(), makeMon(wall()))))).toBe(160);
  });

  it("Neutralization Zone can't be put into the hand from the discard pile", () => {
    const state = turn(null);
    state.players.player.discard = [named('Neutralization Zone').id, named('Postwick').id];
    const options = discardOptions(state, 'player');
    expect(options.map((o) => (o.kind === 'discard' ? o.cardId : ''))).toEqual([
      named('Postwick').id,
    ]);
  });

  it('Legendary Summit: a [C] Pokémon Knocked Out by an attack gives 1 fewer Prize card', () => {
    const state = duel('Legendary Summit', hammer(), makeMon(wall('Colorless', { hp: 100 })));
    const after = hit(state);
    expect(after.players.player.prizes.length).toBe(6); // took none
    const other = hit(duel('Legendary Summit', hammer(), makeMon(wall('Water', { hp: 100 }))));
    expect(other.players.player.prizes.length).toBe(5);
  });
});

describe('Stadiums that change checkup, healing and Confusion', () => {
  it('Perilous Jungle: 2 more counters on a Poisoned non-[D] Pokémon at Checkup', () => {
    const poisoned = (type: CardDef['type']) => {
      const state = withActive(
        turn('Perilous Jungle'),
        'bot',
        makeMon(wall(type), { status: ['Poisoned'] }),
      );
      return applyAction(state, { type: 'EndTurn', player: 'player' }).players.bot.active!
        .damageCounters;
    };
    expect(poisoned('Water')).toBe(3);
    expect(poisoned('Darkness')).toBe(1);
  });

  it('Legendary Trench: healing is doubled', () => {
    const state = withActive(
      turn('Legendary Trench'),
      'player',
      makeMon(wall(), { damageCounters: 10 }),
    );
    const healed = applyAction(
      {
        ...state,
        players: {
          ...state.players,
          player: { ...state.players.player, hand: [named('Potion').id] },
        },
      },
      { type: 'UseTrainer', player: 'player', cardId: named('Potion').id },
    );
    // Potion: heal 30, doubled to 60 (one choice may be needed for the target).
    const target = healed.pendingChoice
      ? applyAction(healed, { type: 'ResolveChoice', player: 'player', picks: [0] })
      : healed;
    expect(target.players.player.active!.damageCounters).toBe(4);
  });

  it('Dizzying Valley: a Confused Pokémon stays Confused when it evolves, other conditions end', () => {
    const basic = named('Chikorita');
    const stage1 = named('Bayleef');
    const make = (stadium: string | null) => {
      const state = withActive(turn(stadium), 'player', makeMon(basic, { status: ['Confused'] }));
      evolveInPlay(state, 'player', 'active', stage1.id, 'test');
      return state.players.player.active!.status;
    };
    expect(make('Dizzying Valley')).toEqual(['Confused']);
    expect(make(null)).toEqual([]);
  });
});

describe('Once-per-turn Stadium effects', () => {
  it('Champions Festival: with exactly 6 Pokémon in play, heal 10 from each', () => {
    let state = withActive(
      turn('Champions Festival'),
      'player',
      makeMon(wall(), { damageCounters: 3 }),
    );
    state = withBench(
      state,
      'player',
      Array.from({ length: 4 }, () => makeMon(wall(), { damageCounters: 1 })),
    );
    expect(applyAction(state, { type: 'UseStadium', player: 'player' })).toBe(state); // only 5
    state = withBench(
      state,
      'player',
      Array.from({ length: 5 }, () => makeMon(wall(), { damageCounters: 1 })),
    );
    const after = use(state);
    expect(after.players.player.active!.damageCounters).toBe(2);
    expect(after.players.player.bench.every((p) => p.damageCounters === 0)).toBe(true);
    expect(use(after)).toBe(after); // once per turn
  });

  it('Prism Tower: discard 2 cards, draw 1', () => {
    const state = turn('Prism Tower');
    const hand = state.players.player.hand.length;
    const deck = state.players.player.deck.length;
    const asked = use(state);
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] });
    expect(done.players.player.hand.length).toBe(hand - 1);
    expect(done.players.player.deck.length).toBe(deck - 1);
  });

  it('Mystery Garden: discard an Energy, draw up to the number of [P] Pokémon in play', () => {
    let state = turn('Mystery Garden');
    const psychic = wall('Psychic');
    state = withActive(state, 'player', makeMon(psychic));
    state = withBench(state, 'player', [makeMon(psychic), makeMon(psychic)]);
    state.players.player.hand = [fire.id, named('Potion').id];
    const done = applyAction(use(state), { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(done.players.player.hand.length).toBe(3);
    expect(done.players.player.discard).toContain(fire.id);
  });

  it('Levincia: up to 2 Basic [L] Energy from the discard pile to the hand', () => {
    const state = turn('Levincia');
    state.players.player.discard = [lightning.id, lightning.id, lightning.id, fire.id];
    const before = state.players.player.hand.filter((id) => id === lightning.id).length;
    const done = applyAction(use(state), {
      type: 'ResolveChoice',
      player: 'player',
      picks: [0, 1],
    });
    expect(done.players.player.hand.filter((id) => id === lightning.id).length).toBe(before + 2);
  });

  it("Team Rocket's Factory: draw 2 after a Team Rocket Supporter", () => {
    const state = turn("Team Rocket's Factory");
    expect(use(state)).toBe(state);
    state.turnFlags.supporterName = "Team Rocket's Archer";
    const hand = state.players.player.hand.length;
    expect(use(state).players.player.hand.length).toBe(hand + 2);
  });

  it("Spikemuth Gym: search for a Marnie's Pokémon", () => {
    const state = turn('Spikemuth Gym');
    state.players.player.deck = [fire.id, named("Marnie's Impidimp").id];
    const asked = use(state);
    expect(asked.pendingSearch).toMatchObject({ source: 'Spikemuth Gym', destination: 'hand' });
    const done = applyAction(asked, { type: 'ResolveSearch', player: 'player', picks: [1] });
    expect(done.players.player.hand).toContain(named("Marnie's Impidimp").id);
  });

  it('Fossil Quarry: up to 2 Antique Items go onto the Bench as Pokémon', () => {
    const state = turn('Fossil Quarry');
    state.players.player.bench = [];
    state.players.player.deck = [
      named('Antique Jaw Fossil').id,
      named('Antique Sail Fossil').id,
      fire.id,
    ];
    const done = applyAction(use(state), {
      type: 'ResolveSearch',
      player: 'player',
      picks: [0, 1],
    });
    expect(done.players.player.bench.map((p) => p.card.name)).toEqual([
      'Antique Jaw Fossil',
      'Antique Sail Fossil',
    ]);
    expect(done.players.player.bench[0].card.supertype).toBe('Pokemon');
  });

  it('Lumiose City: a Basic Pokémon goes onto the Bench and the turn ends, even if none was found', () => {
    const state = turn('Lumiose City');
    state.players.player.bench = [];
    state.players.player.deck = [fire.id, named('Solrock').id];
    const done = applyAction(use(state), { type: 'ResolveSearch', player: 'player', picks: [1] });
    expect(done.players.player.bench.map((p) => p.card.name)).toEqual(['Solrock']);
    expect(done.turn).toBe('bot');
    const none = applyAction(use(turn('Lumiose City')), {
      type: 'ResolveSearch',
      player: 'player',
      picks: [],
    });
    expect(none.turn).toBe('bot');
  });

  it('Surfing Beach: switch the Active [W] Pokémon with a Benched [W] Pokémon', () => {
    let state = withActive(
      turn('Surfing Beach'),
      'player',
      makeMon(wall('Water', { name: 'Front' })),
    );
    state = withBench(state, 'player', [
      makeMon(wall('Fire', { name: 'Fire one' })),
      makeMon(wall('Water', { name: 'Back' })),
    ]);
    const done = applyAction(use(state), { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(done.players.player.active!.card.name).toBe('Back');
    expect(done.players.player.bench.map((p) => p.card.name)).toContain('Front');
    const notWater = withActive(state, 'player', makeMon(wall('Fire')));
    expect(use(notWater)).toBe(notWater);
  });

  it('Grand Tree: evolves a Basic with a Stage 1, then a Stage 2, from the deck', () => {
    let state = withActive(turn('Grand Tree'), 'player', makeMon(named('Chikorita')));
    state.players.player.deck = [fire.id, named('Bayleef').id, named('Meganium').id];
    const first = use(state);
    expect(first.pendingSearch).toMatchObject({ source: 'Grand Tree', destination: 'evolve' });
    const second = applyAction(first, { type: 'ResolveSearch', player: 'player', picks: [1] });
    expect(second.players.player.active!.card.name).toBe('Bayleef');
    expect(second.pendingSearch).toMatchObject({ destination: 'evolve', attachTo: 'active' });
    const at = second.players.player.deck.indexOf(named('Meganium').id); // the deck was shuffled
    const done = applyAction(second, { type: 'ResolveSearch', player: 'player', picks: [at] });
    expect(done.players.player.active!.card.name).toBe('Meganium');
    // Nothing found for the Stage 1: no Stage 2 search follows.
    state = withActive(turn('Grand Tree'), 'player', makeMon(named('Chikorita')));
    state.players.player.deck = [fire.id, named('Bayleef').id, named('Meganium').id];
    const declined = applyAction(use(state), {
      type: 'ResolveSearch',
      player: 'player',
      picks: [],
    });
    expect(declined.pendingSearch).toBeNull();
    expect(declined.players.player.active!.card.name).toBe('Chikorita');
    // The deck is private: with no Stage 1 in it the search still comes. An empty deck stops it.
    state.players.player.deck = [fire.id];
    expect(use(state).pendingSearch).toMatchObject({ source: 'Grand Tree' });
    state.players.player.deck = [];
    expect(use(state)).toBe(state);
  });

  it("Grand Tree can't evolve a Pokémon put into play this turn", () => {
    const state = withActive(
      turn('Grand Tree'),
      'player',
      makeMon(named('Chikorita'), { turnPlayed: 4 }),
    );
    state.players.player.deck = [named('Bayleef').id];
    expect(use(state)).toBe(state);
  });
});
