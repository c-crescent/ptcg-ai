import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import {
  applyAction,
  attackUnavailableReason,
  canEvolve,
  canPlayBasicToBench,
  canSetActive,
  type Action,
} from './actions';
import { abilityUnavailableReason, handAbilityUnavailableReason } from './abilities';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import { abilityWorking, attackCostOf, typesOf } from './passives';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, EnergyType, GameState, PokemonInPlay } from './types';

/** Batch X: the Abilities that were left over. */

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  type: 'Colorless',
  weakness: undefined,
  resistance: undefined,
  retreat: 0,
  abilities: undefined,
  tags: undefined,
  evolvesFrom: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 10 }],
};
const named = (name: string, ability: string): CardDef =>
  CARD_LIST.find((c) => c.name === name && (c.abilities ?? []).some((a) => a.name === ability))!;
const mon = (name: string, ability: string, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(named(name, ability), { turnPlayed: 1, ...extra });
const dummy = (extra: Partial<CardDef> = {}) => makeMon({ ...plain, ...extra }, { turnPlayed: 1 });
const energy = (type: EnergyType) => basicEnergyOf(type)!.id;

function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[] = [],
  foe: PokemonInPlay = dummy(),
  foeBench: PokemonInPlay[] = [],
  turn = 4,
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), turn));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', bench);
  state = withActive(state, 'bot', foe);
  return withBench(state, 'bot', foeBench);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const use = (state: GameState, ability: string, name?: string) => {
  const side = state.players.player;
  const holder = [side.active!, ...side.bench].find((p) =>
    (p.card.abilities ?? []).some((a) => a.name === ability),
  )!;
  expect(name ?? holder.card.name).toBe(holder.card.name);
  return act(state, {
    type: 'UseAbility',
    player: 'player',
    target: side.active === holder ? 'active' : side.bench.indexOf(holder),
    abilityIndex: holder.card.abilities!.findIndex((a) => a.name === ability),
  });
};
const reason = (state: GameState, ability: string) => {
  const side = state.players.player;
  const holder = [side.active!, ...side.bench].find((p) =>
    (p.card.abilities ?? []).some((a) => a.name === ability),
  )!;
  return abilityUnavailableReason(
    state,
    'player',
    side.active === holder ? 'active' : side.bench.indexOf(holder),
    holder.card.abilities!.findIndex((a) => a.name === ability),
  );
};
function settle(state: GameState): GameState {
  let next = state;
  for (let i = 0; i < 8 && (next.pendingChoice || next.pendingConfirm); i++) {
    next = applyAction(next, chooseAction(next, next.pendingChoice?.player ?? 'player'));
  }
  return next;
}

describe('Passive rules of the leftover Abilities', () => {
  it('Double Type, Midnight Fluttering, Sticky Bind', () => {
    const carbink = mon('Carbink', 'Double Type');
    expect(typesOf(game(carbink), carbink)).toEqual(['Fighting', 'Psychic']);
    expect(typesOf(game(dummy()), dummy())).toEqual(['Colorless']);
    const scovillain = mon('Scovillain ex', 'Double Type');
    expect(typesOf(game(scovillain), scovillain)).toEqual(['Grass', 'Fire']);

    // Midnight Fluttering: only the opponent's Active Pokémon, and not Flutter Mane's own Ability.
    const abilityMon = () => mon('Meloetta ex', 'Debut Performance');
    const mane = mon('Flutter Mane', 'Midnight Fluttering');
    const state = game(abilityMon(), [], mane);
    expect(abilityWorking(state, state.players.player.active!, 'Debut Performance')).toBe(false);
    expect(abilityWorking(state, mane, 'Midnight Fluttering')).toBe(true);
    const benched = game(dummy(), [abilityMon()], mane);
    expect(abilityWorking(benched, benched.players.player.bench[0], 'Debut Performance')).toBe(
      true,
    );
    const benchedMane = game(abilityMon(), [], dummy(), [mane]);
    expect(
      abilityWorking(benchedMane, benchedMane.players.player.active!, 'Debut Performance'),
    ).toBe(true);

    // Sticky Bind: Benched Stage 2 Pokémon of both players.
    const stage2 = CARD_LIST.find((c) => c.subtypes?.includes('Stage 2') && c.abilities?.length)!;
    const bound = makeMon(stage2, { turnPlayed: 1 });
    const gastrodon = mon('Gastrodon', 'Sticky Bind');
    const name = stage2.abilities![0].name;
    const working = (state: GameState, side: 'player' | 'bot', slot: 'active' | number) => {
      const pokemon =
        slot === 'active' ? state.players[side].active! : state.players[side].bench[slot];
      return abilityWorking(state, pokemon, name);
    };
    expect(working(game(dummy(), [gastrodon, bound]), 'player', 1)).toBe(false);
    const foeGlued = game(dummy(), [gastrodon], dummy(), [bound]);
    expect(working(foeGlued, 'bot', 0)).toBe(false);
    // Active Stage 2 Pokémon keep their Abilities, and Gastrodon must be Benched.
    expect(working(game(bound, [gastrodon]), 'player', 'active')).toBe(true);
    expect(working(game(gastrodon, [bound]), 'player', 0)).toBe(true);
  });

  it('Glistening Bubbles: Double-Edge costs [P] with a Tera Pokémon in play', () => {
    const azumarill = mon('Azumarill', 'Glistening Bubbles');
    const attack = azumarill.card.attacks![0];
    const tera = dummy({ tags: ['Tera'] });
    expect(attackCostOf(game(azumarill, [tera]), azumarill, attack)).toEqual(['Psychic']);
    expect(attackCostOf(game(azumarill, [dummy()]), azumarill, attack)).toEqual(attack.cost);
  });

  it('Boosted Evolution, Fighting Roar, Rainbow DNA: early evolving', () => {
    const eevee = mon('Eevee', 'Boosted Evolution', { turnPlayed: 4 });
    const evolution = CARD_LIST.find(
      (c) => c.evolvesFrom === 'Eevee' && c.supertype === 'Pokemon',
    )!;
    const evolve = (state: GameState, cardId: string, target: 'active' | number = 'active') =>
      canEvolve(withHand(state, 'player', [cardId]), 'player', cardId, target);
    // Played this turn, in the Active Spot: yes; on the Bench: no.
    expect(evolve(game(eevee), evolution.id)).toBe(true);
    expect(evolve(game(dummy(), [eevee]), evolution.id, 0)).toBe(false);
    // The first turn (turn 1, the first player).
    const first = game(mon('Eevee', 'Boosted Evolution'), [], dummy(), [], 1);
    first.turn = 'player';
    expect(evolve(first, evolution.id)).toBe(true);
    expect(evolve(game(makeMon(cardNamed('Eevee'), { turnPlayed: 4 })), evolution.id)).toBe(false);

    const luxray = CARD_LIST.find((c) => c.evolvesFrom === 'Luxio')!;
    const luxio = mon('Luxio', 'Fighting Roar', { turnPlayed: 4 });
    expect(evolve(game(luxio, [], dummy({ tags: ['ex'] })), luxray.id)).toBe(true);
    expect(evolve(game(luxio, [], dummy()), luxray.id)).toBe(false);

    // Rainbow DNA: any Pokémon ex that evolves from Eevee.
    const eeveeEx = mon('Eevee ex', 'Rainbow DNA');
    const exEvolution = CARD_LIST.find(
      (c) => c.evolvesFrom === 'Eevee' && c.tags?.includes('ex') && c.supertype === 'Pokemon',
    )!;
    expect(evolve(game(eeveeEx), exEvolution.id)).toBe(true);
    expect(evolve(game(eeveeEx), evolution.id === exEvolution.id ? 'x' : evolution.id)).toBe(
      evolution.tags?.includes('ex') ?? false,
    );
    expect(evolve(game(makeMon(cardNamed('Eevee'), { turnPlayed: 1 })), exEvolution.id)).toBe(true);
  });

  it('Debut Performance: attacks on the first turn', () => {
    const meloetta = mon('Meloetta ex', 'Debut Performance', { energyCards: [energy('Psychic')] });
    const first = game(meloetta, [], dummy(), [], 1);
    first.turn = 'player';
    expect(attackUnavailableReason(first, 'player', 0)).toBeNull();
    const other = game(
      makeMon({ ...plain, attacks: [{ name: 'Hit', cost: [], damage: 10 }] }),
      [],
      dummy(),
      [],
      1,
    );
    other.turn = 'player';
    expect(attackUnavailableReason(other, 'player', 0)).toMatch(/first player/);
  });

  it('Hero’s Spirit and Explosiveness: where a Pokémon may be put', () => {
    const palafin = named('Palafin ex', "Hero's Spirit");
    const state = withHand(game(dummy()), 'player', [palafin.id]);
    expect(canPlayBasicToBench(state, 'player', palafin.id)).toBe(false);
    const cinderace = named('Cinderace', 'Explosiveness');
    const setup = structuredClone(mainState('player'));
    expect(canSetActive(withHand(setup, 'player', [cinderace.id]), 'player', cinderace.id)).toBe(
      false,
    );
  });
});

describe('Swirling Prose', () => {
  it('a Pokémon that retreats during its turn gets a Confused replacement', () => {
    const state = game(dummy(), [dummy()], mon('Mismagius ex', 'Swirling Prose'));
    const next = act(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(next.players.player.active!.status).toContain('Confused');
    const without = game(dummy(), [dummy()]);
    expect(
      act(without, { type: 'Retreat', player: 'player', benchIndex: 0 }).players.player.active!
        .status,
    ).toEqual([]);
  });
});

describe('Move Energy Abilities', () => {
  it('Bubble Gathering, Wash Out, Happy Switch, Solar Transfer, Lustrous Assist', () => {
    const energies = (...types: EnergyType[]) => types.map(energy);
    const enter = (state: GameState) => settle(state);

    // Bubble Gathering: any Energy from another Pokémon to this one, as often as you like.
    const bubbles = mon('Azumarill ex', 'Bubble Gathering');
    const side = dummy();
    side.energyCards = energies('Water', 'Fire');
    let state = game(bubbles, [side]);
    state = enter(use(state, 'Bubble Gathering'));
    state = enter(use(state, 'Bubble Gathering'));
    expect(state.players.player.active!.energyCards).toHaveLength(2);
    expect(reason(state, 'Bubble Gathering')).not.toBeNull();

    // Wash Out: [W] Energy from the Bench to the Active Pokémon only.
    const dewgong = mon('Dewgong', 'Wash Out');
    const wet = dummy();
    wet.energyCards = energies('Water', 'Fire');
    const washed = enter(use(game(dummy(), [dewgong, wet]), 'Wash Out'));
    expect(washed.players.player.active!.energyCards).toEqual(energies('Water'));
    expect(reason(game(dewgong, [dummy()]), 'Wash Out')).not.toBeNull();

    // Happy Switch (Basic Energy) and Solar Transfer (Basic [G] Energy): to the Pokémon chosen.
    const blissey = mon('Blissey ex', 'Happy Switch', { energyCards: energies('Fire') });
    const happy = enter(use(game(blissey, [dummy()]), 'Happy Switch'));
    expect(happy.players.player.bench[0].energyCards).toEqual(energies('Fire'));
    const venusaur = mon('Mega Venusaur ex', 'Solar Transfer', { energyCards: energies('Fire') });
    expect(reason(game(venusaur, [dummy()]), 'Solar Transfer')).not.toBeNull();
    const green = mon('Mega Venusaur ex', 'Solar Transfer', {
      energyCards: energies('Grass', 'Fire'),
    });
    const solar = enter(use(game(green, [dummy()]), 'Solar Transfer'));
    expect(solar.players.player.bench[0].energyCards).toEqual(energies('Grass'));

    // Lustrous Assist: when Mega Latias ex moves from the Bench to the Active Spot.
    const latias = makeMon(cardNamed('Mega Latias ex'), { turnPlayed: 1 });
    const latios = mon('Latios', 'Lustrous Assist');
    const stocked = dummy();
    stocked.energyCards = energies('Psychic', 'Fire');
    const board = game(dummy(), [latias, latios, stocked]);
    const switched = act(board, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(switched.pendingConfirm?.source).toBe('Lustrous Assist');
    const yes = act(switched, { type: 'ResolveConfirm', player: 'player', yes: true });
    expect(yes.pendingChoice?.handler).toBe('lustrousAssist');
    const done = act(yes, {
      type: 'ResolveChoice',
      player: 'player',
      picks: yes.pendingChoice!.options.map((_, i) => i),
    });
    expect(done.players.player.active!.energyCards).toHaveLength(2);
  });
});

describe('Abilities that affect the opponent', () => {
  it('Scalding Steam, Torrid Scales, Selective Slime', () => {
    const steam = game(mon('Volcanion ex', 'Scalding Steam'));
    expect(use(steam, 'Scalding Steam').players.bot.active!.status).toContain('Burned');
    expect(
      reason(game(dummy(), [mon('Volcanion ex', 'Scalding Steam')]), 'Scalding Steam'),
    ).not.toBeNull();

    const scales = withHand(game(mon('Volcarona', 'Torrid Scales')), 'player', []);
    expect(reason(scales, 'Torrid Scales')).not.toBeNull();
    const fire = energy('Fire');
    const paid = settle(use(withHand(scales, 'player', [fire]), 'Torrid Scales'));
    expect(paid.players.bot.active!.status).toContain('Burned');
    expect(paid.players.player.hand).toEqual([]);
    expect(paid.players.player.discard).toContain(fire);

    const slime = game(mon('Cradily', 'Selective Slime'));
    const heads = structuredClone(slime);
    heads.rngState = rngFor('heads');
    const chosen = settle(use(heads, 'Selective Slime'));
    expect(chosen.players.bot.active!.status.length).toBe(1);
    const tails = structuredClone(slime);
    tails.rngState = rngFor('tails');
    expect(use(tails, 'Selective Slime').players.bot.active!.status).toEqual([]);
  });

  it('Sky Hunt, Destructive Headbutting, Look for Prey, Ancient Wing', () => {
    const cards = (state: GameState) => state.players.bot.deck.slice(0, 3);
    const hunt = game(mon('Talonflame', 'Sky Hunt'));
    hunt.players.bot.hand = cards(hunt);
    hunt.rngState = rngFor('heads');
    expect(use(hunt, 'Sky Hunt').players.bot.hand).toHaveLength(2);
    const miss = structuredClone(hunt);
    miss.rngState = rngFor('tails');
    expect(use(miss, 'Sky Hunt').players.bot.hand).toHaveLength(3);

    const foe = dummy();
    foe.energyCards = [energy('Fire')];
    const headbutt = game(mon('Rampardos ex', 'Destructive Headbutting'), [], foe);
    headbutt.rngState = rngFor('heads');
    expect(
      settle(use(headbutt, 'Destructive Headbutting')).players.bot.active!.energyCards,
    ).toEqual([]);
    expect(
      reason(
        game(mon('Rampardos ex', 'Destructive Headbutting'), [], dummy()),
        'Destructive Headbutting',
      ),
    ).not.toBeNull();

    // Look for Prey: a Basic Pokémon with 70 HP or less goes from their hand to their Bench.
    const small = CARD_LIST.find(
      (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic') && (c.hp ?? 0) <= 70,
    )!;
    const big = CARD_LIST.find(
      (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic') && (c.hp ?? 0) > 70,
    )!;
    const prey = game(mon('Mandibuzz', 'Look for Prey'));
    prey.players.bot.hand = [big.id, small.id];
    const preyed = settle(use(prey, 'Look for Prey'));
    expect(preyed.players.bot.bench.map((p) => p.card.id)).toEqual([small.id]);
    expect(preyed.players.bot.hand).toEqual([big.id]);

    // Ancient Wing: the highest Stage Evolution card goes to their hand.
    const top = cardNamed('Aegislash');
    const evolved = makeMon(top, {
      turnPlayed: 1,
      evolvedFrom: [cardNamed('Honedge').id, cardNamed('Doublade').id],
    });
    const wing = game(mon('Archeops', 'Ancient Wing'), [], evolved);
    const devolved = settle(use(wing, 'Ancient Wing'));
    expect(devolved.players.bot.active!.card.name).toBe('Doublade');
    expect(devolved.players.bot.hand).toContain(top.id);
    expect(
      reason(game(mon('Archeops', 'Ancient Wing'), [], dummy()), 'Ancient Wing'),
    ).not.toBeNull();
  });

  it('Emergency Rotation: from the hand when the opponent has a Stage 2', () => {
    const klinklang = named('Klinklang', 'Emergency Rotation');
    const stage2 = makeMon(
      CARD_LIST.find((c) => c.subtypes?.includes('Stage 2'))!,
      { turnPlayed: 1 },
    );
    const no = withHand(game(dummy()), 'player', [klinklang.id]);
    expect(handAbilityUnavailableReason(no, 'player', klinklang.id)).not.toBeNull();
    const yes = withHand(game(dummy(), [], stage2), 'player', [klinklang.id]);
    expect(handAbilityUnavailableReason(yes, 'player', klinklang.id)).toBeNull();
    const next = act(yes, { type: 'UseAbilityFromHand', player: 'player', cardId: klinklang.id });
    expect(next.players.player.bench.map((p) => p.card.name)).toEqual(['Klinklang']);
  });
});
