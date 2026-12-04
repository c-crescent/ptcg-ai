import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import {
  applyAction,
  attackUnavailableReason,
  canAttachTool,
  canPlayBasicToBench,
} from './actions';
import { abilityUnavailableReason } from './abilities';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  attackCostOf,
  attackLockReason,
  damageBonus,
  effectiveHp,
  playLockReason,
  retreatCostOf,
  toolAttacks,
  weaknessFactorOf,
} from './passives';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from './types';

/** Batch W: Abilities that are passive modifiers (HP, Retreat Cost, attack cost, damage, locks). */

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 100,
  type: 'Colorless',
  weakness: undefined,
  resistance: undefined,
  retreat: 2,
  abilities: undefined,
  tags: undefined,
  evolvesFrom: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 10 }],
};
const named = (name: string, ability: string): CardDef =>
  CARD_LIST.find((c) => c.name === name && (c.abilities ?? []).some((a) => a.name === ability))!;
const mon = (name: string, ability: string, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(named(name, ability), { turnPlayed: 1, ...extra });
const energy = (type: EnergyType) => basicEnergyOf(type)!.id;
const special = CARD_LIST.find(
  (c) => c.supertype === 'Energy' && !c.subtypes?.includes('Basic'),
)!.id;
const dummy = (extra: Partial<CardDef> = {}) => makeMon({ ...plain, ...extra }, { turnPlayed: 1 });

/** The player's turn 4: `active` and `bench` for the player, `foe` as the bot's Active (and `foeBench`). */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[] = [],
  foe: PokemonInPlay = dummy(),
  foeBench: PokemonInPlay[] = [],
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', bench);
  state = withActive(state, 'bot', foe);
  return withBench(state, 'bot', foeBench);
}
const bonus = (state: GameState, attacker = state.players.player.active!) =>
  damageBonus(state, attacker, state.players.bot.active!);
const retreat = (state: GameState, pokemon = state.players.player.active!) =>
  retreatCostOf(state, 'player', pokemon).cost;
const takePrizes = (state: GameState, who: PlayerId, count: number): GameState => {
  state.players[who].prizes = state.players[who].prizes.slice(count);
  return state;
};
const ex = { tags: ['ex'] };

describe('Passive Abilities: HP', () => {
  it('Scale Up, Resilient Soul, Vibrant Dance, Adrena-Power, Tyrannically Gutsy', () => {
    const exeggutor = mon('Alolan Exeggutor', 'Scale Up', {
      energyCards: Array(6).fill(energy('Grass')),
    });
    const base = exeggutor.card.hp!;
    expect(effectiveHp(game(exeggutor), exeggutor)).toBe(base + 250);
    const five = mon('Alolan Exeggutor', 'Scale Up', {
      energyCards: Array(5).fill(energy('Grass')),
    });
    expect(effectiveHp(game(five), five)).toBe(base);

    const bramble = mon('Brambleghast', 'Resilient Soul');
    const afterThree = takePrizes(game(dummy(), [bramble], bramble), 'bot', 3);
    // The opponent is the bot; its Prize cards taken count for the player's Brambleghast.
    expect(effectiveHp(afterThree, bramble)).toBe(bramble.card.hp! + 150);

    const plainMon = dummy();
    const dance = game(plainMon, [
      mon('Ludicolo', 'Vibrant Dance'),
      mon('Ludicolo', 'Vibrant Dance'),
    ]);
    expect(effectiveHp(dance, plainMon)).toBe(140);

    const okidogi = mon('Okidogi', 'Adrena-Power', { energyCards: [energy('Darkness')] });
    expect(effectiveHp(game(okidogi), okidogi)).toBe(okidogi.card.hp! + 100);
    const bare = mon('Okidogi', 'Adrena-Power');
    expect(effectiveHp(game(bare), bare)).toBe(bare.card.hp);

    const rex = mon('Tyrantrum', 'Tyrannically Gutsy', { energyCards: [special] });
    expect(effectiveHp(game(rex), rex)).toBe(rex.card.hp! + 150);
    const rexBasic = mon('Tyrantrum', 'Tyrannically Gutsy', { energyCards: [energy('Fighting')] });
    expect(effectiveHp(game(rexBasic), rexBasic)).toBe(rexBasic.card.hp);
  });
});

describe('Passive Abilities: Retreat Cost', () => {
  it('Cottony Carrier, Metal Bridge, Agile, Melt Away, Punk Out, Big Net, Binding Flame', () => {
    const carrier = game(dummy(), [mon('Altaria', 'Cottony Carrier')]);
    expect(retreat(carrier)).toBe(0);
    const evolved = dummy({ evolvesFrom: 'Something', subtypes: ['Stage 1'] });
    expect(retreat(game(evolved, [mon('Altaria', 'Cottony Carrier')]))).toBe(2);

    const metal = dummy({ type: 'Metal' });
    metal.energyCards = [energy('Metal')];
    expect(retreat(game(metal, [mon('Archaludon', 'Metal Bridge')]))).toBe(0);
    expect(retreat(game(dummy(), [mon('Archaludon', 'Metal Bridge')]))).toBe(2);

    for (const [name, ability] of [
      ['Charmander', 'Agile'],
      ['Ethan’s Magcargo', 'Melt Away'],
    ] as const) {
      const card = CARD_LIST.find(
        (c) => c.name.replace("'", '’') === name && c.abilities?.some((a) => a.name === ability),
      )!;
      const bare = makeMon({ ...card, retreat: 2 }, { turnPlayed: 1 });
      expect(retreat(game(bare), bare)).toBe(0);
      const charged = makeMon(
        { ...card, retreat: 2 },
        { turnPlayed: 1, energyCards: [energy('Fire')] },
      );
      expect(retreat(game(charged), charged)).toBe(2);
    }

    const wimpod = makeMon({ ...named('Wimpod', 'Punk Out'), retreat: 2 }, { turnPlayed: 1 });
    expect(retreat(game(wimpod, [], dummy(ex)))).toBe(0);
    expect(retreat(game(wimpod, [], dummy()))).toBe(2);

    // The opponent's Active only: Big Net for Evolution Pokémon, Binding Flame for any.
    const net = game(dummy(), [], dummy({ evolvesFrom: 'Something' }));
    net.players.bot.active = { ...net.players.bot.active! };
    net.turn = 'bot';
    const mine = (state: GameState, ability: string, name: string) =>
      withBench(state, 'player', [mon(name, ability)]);
    const bigNet = mine(net, 'Big Net', 'Ariados');
    expect(retreatCostOf(bigNet, 'bot', bigNet.players.bot.active!).cost).toBe(3);
    const flame = mine(game(dummy(), [], dummy()), 'Binding Flame', 'Mega Chandelure ex');
    expect(retreatCostOf(flame, 'bot', flame.players.bot.active!).cost).toBe(3);
    expect(retreat(flame)).toBe(2);
  });
});

describe('Passive Abilities: attack cost', () => {
  it('Seasoned Skill, Food Prep, Sniper’s Eye, Incarnate Solidarity', () => {
    const cost = (
      state: GameState,
      pokemon = state.players.player.active!,
      attack = pokemon.card.attacks![0],
    ) => attackCostOf(state, pokemon, attack);
    const moon = mon('Bloodmoon Ursaluna ex', 'Seasoned Skill');
    const blood = moon.card.attacks!.find((a) => a.name === 'Blood Moon')!;
    expect(cost(game(moon), moon, blood)).toEqual(blood.cost);
    const taken = takePrizes(game(moon), 'bot', 2);
    expect(cost(taken, moon, blood).length).toBe(blood.cost.length - 2);

    for (const [name, ability] of [
      ['Crabominable', 'Food Prep'],
      ['Veluza', 'Food Prep'],
    ] as const) {
      const pokemon = mon(name, ability);
      const state = game(pokemon);
      const kofu = cardNamed('Kofu').id;
      state.players.player.discard = [kofu, kofu];
      const attack = pokemon.card.attacks![0];
      const less = attack.cost.filter((t) => t === 'Colorless').length;
      expect(cost(state, pokemon, attack).filter((t) => t === 'Colorless').length).toBe(
        Math.max(0, less - 2),
      );
    }

    const decidueye = mon('Decidueye ex', "Sniper's Eye");
    const attack = decidueye.card.attacks!.find((a) => a.cost.includes('Colorless'))!;
    const foeHand = (count: number) => {
      const state = game(decidueye);
      state.players.bot.hand = state.players.bot.deck.slice(0, count);
      return state;
    };
    expect(cost(foeHand(4), decidueye, attack)).not.toContain('Colorless');
    expect(cost(foeHand(5), decidueye, attack)).toContain('Colorless');

    const four = ['Tornadus', 'Thundurus', 'Landorus', 'Enamorus'].map((name) =>
      mon(name, 'Incarnate Solidarity'),
    );
    const togetherAttack = four[0].card.attacks!.find((a) => a.cost.includes('Colorless'))!;
    expect(cost(game(four[0], four.slice(1)), four[0], togetherAttack)).not.toContain('Colorless');
    expect(cost(game(four[0], four.slice(1, 3)), four[0], togetherAttack)).toContain('Colorless');
  });
});

describe('Passive Abilities: damage', () => {
  it('bonuses added before Weakness', () => {
    const foeEvolved = dummy({ evolvesFrom: 'Something', abilities: [{ name: 'X', effect: 'x' }] });
    const carra = mon('Carracosta', 'Primal Knowledge');
    expect(bonus(game(dummy(), [carra], foeEvolved))).toBe(30);
    expect(bonus(game(dummy(), [carra], dummy()))).toBe(0);

    const cynthia = dummy({ name: "Cynthia's Garchomp" });
    expect(bonus(game(cynthia, [mon("Cynthia's Roserade", 'Cheer On to Glory')]))).toBe(30);
    expect(bonus(game(dummy(), [mon("Cynthia's Roserade", 'Cheer On to Glory')]))).toBe(0);

    const galvantula = mon('Galvantula', 'Compound Eyes');
    expect(bonus(game(galvantula, [], foeEvolved))).toBe(50);
    expect(bonus(game(galvantula))).toBe(0);

    const fighter = dummy({ type: 'Fighting' });
    expect(bonus(game(fighter, [mon('Garganacl', 'Powerful a-Salt')]))).toBe(30);

    const hop = dummy({ name: "Hop's Zacian" });
    const snorlax = mon("Hop's Snorlax", 'Extra Helpings');
    // "Doesn't stack": two Snorlax give 30 once.
    expect(bonus(game(hop, [snorlax, mon("Hop's Snorlax", 'Extra Helpings')]))).toBe(30);

    const crown = mon('Iron Crown ex', 'Cobalt Command');
    const future = dummy({ name: 'Iron Valiant' });
    expect(bonus(game(future, [crown]))).toBe(20);
    expect(bonus(game(crown))).toBe(0);

    const kingambit = mon('Kingambit', 'Supreme Overlord');
    expect(bonus(takePrizes(game(kingambit), 'bot', 3))).toBe(90);

    const grass = dummy({ type: 'Grass' });
    const fire = dummy({ type: 'Fire' });
    const water = dummy({ type: 'Water' });
    const lilligant = mon('Lilligant', 'Sunny Day');
    expect(bonus(game(grass, [lilligant]))).toBe(20);
    expect(bonus(game(fire, [lilligant]))).toBe(20);
    expect(bonus(game(water, [lilligant]))).toBe(0);

    const okidogi = mon('Okidogi', 'Adrena-Power', { energyCards: [energy('Darkness')] });
    expect(bonus(game(okidogi))).toBe(100);

    expect(bonus(game(dummy(), [mon('Serperior ex', 'Regal Cheer')]))).toBe(20);

    const seviper = mon('Seviper', 'Excited Power');
    const megaDark = makeMon(
      { ...plain, name: 'Mega Absol ex', type: 'Darkness', tags: ['ex', 'Mega Evolution'] },
      { turnPlayed: 1 },
    );
    expect(bonus(game(seviper, [megaDark]))).toBe(120);
    expect(bonus(game(seviper))).toBe(0);
  });

  it('Illumise: Weakness is x3 with Volbeat in play', () => {
    const illumise = mon('Illumise', 'Supereffective Pheromones');
    const volbeat = dummy({ name: 'Volbeat' });
    expect(weaknessFactorOf(game(illumise, [volbeat]))).toBe(3);
    expect(weaknessFactorOf(game(illumise))).toBe(2);
    // Either player's Illumise changes it for both Active Pokémon.
    expect(weaknessFactorOf(game(dummy(), [], illumise, [volbeat]))).toBe(3);
  });

  it('Torrential Heart: 5 counters on itself for 120 more damage this turn', () => {
    const feraligatr = mon('Feraligatr', 'Torrential Heart');
    const state = game(feraligatr);
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toBeNull();
    const next = applyAction(state, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: 0,
    });
    expect(next.players.player.active!.damageCounters).toBe(5);
    expect(bonus(next)).toBe(120);
    expect(bonus(state)).toBe(0);
    // It lasts for this turn only.
    expect(bonus({ ...next, turn: 'bot' }, next.players.player.active!)).toBe(0);
  });
});

describe('Passive Abilities: locks', () => {
  it('attack locks: Restricted Activation, Born to Slack, Power Saver', () => {
    const hand = (state: GameState, count: number) => {
      state.players.player.hand = state.players.player.deck.slice(0, count);
      return state;
    };
    const golurk = mon('Mega Golurk ex', 'Restricted Activation');
    expect(attackLockReason(hand(game(golurk), 9), 'player', golurk)).not.toBeNull();
    expect(attackLockReason(hand(game(golurk), 10), 'player', golurk)).toBeNull();

    const slaking = mon('Slaking ex', 'Born to Slack');
    const lonely = game(slaking, [], dummy());
    expect(attackLockReason(lonely, 'player', slaking)).not.toBeNull();
    expect(attackUnavailableReason(lonely, 'player', 0)).toMatch(/Born to Slack/);
    expect(attackLockReason(game(slaking, [], dummy(ex)), 'player', slaking)).toBeNull();
    expect(
      attackLockReason(
        game(slaking, [], dummy(), [dummy({ name: 'Pikachu V' })]),
        'player',
        slaking,
      ),
    ).toBeNull();

    const mewtwo = mon("Team Rocket's Mewtwo ex", 'Power Saver');
    const rocket = () => dummy({ name: "Team Rocket's Grunt" });
    expect(attackLockReason(game(mewtwo, [rocket(), rocket()]), 'player', mewtwo)).not.toBeNull();
    expect(
      attackLockReason(game(mewtwo, [rocket(), rocket(), rocket()]), 'player', mewtwo),
    ).toBeNull();
  });

  it('play locks: Oceanic Curse, Daunting Gaze, Potent Glare', () => {
    const item = CARD_LIST.find(
      (c) =>
        c.supertype === 'Trainer' &&
        !c.subtypes?.some((s) => ['Supporter', 'Stadium', 'Tool'].includes(s)),
    )!;
    const tool = CARD_LIST.find((c) => c.supertype === 'Trainer' && c.subtypes?.includes('Tool'))!;
    const withAbilityMon = CARD_LIST.find(
      (c) =>
        c.supertype === 'Pokemon' &&
        c.subtypes?.includes('Basic') &&
        c.abilities?.length &&
        !c.name.startsWith("Team Rocket's "),
    )!;
    const rocketAbility = CARD_LIST.find(
      (c) =>
        c.supertype === 'Pokemon' &&
        c.subtypes?.includes('Basic') &&
        c.abilities?.length &&
        c.name.startsWith("Team Rocket's "),
    )!;
    const noAbility = CARD_LIST.find(
      (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic') && !c.abilities?.length,
    )!;
    const against = (name: string, ability: string) => game(dummy(), [], mon(name, ability));
    const reasons = (state: GameState) =>
      [item, tool, withAbilityMon, rocketAbility, noAbility].map(
        (c) => playLockReason(state, 'player', c) !== null,
      );

    expect(reasons(against('Jellicent ex', 'Oceanic Curse'))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(reasons(against('Tyranitar', 'Daunting Gaze'))).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(reasons(against('Team Rocket’s Arbok'.replace('’', "'"), 'Potent Glare'))).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(reasons(game(dummy()))).toEqual([false, false, false, false, false]);

    // The rules that play cards honour it.
    const state = against('Tyranitar', 'Daunting Gaze');
    state.players.player.hand = [item.id, withAbilityMon.id];
    expect(applyAction(state, { type: 'UseTrainer', player: 'player', cardId: item.id })).toBe(
      state,
    );
    const arbok = against("Team Rocket's Arbok", 'Potent Glare');
    arbok.players.player.hand = [withAbilityMon.id, tool.id];
    expect(canPlayBasicToBench(arbok, 'player', withAbilityMon.id)).toBe(false);
    const jelly = against('Jellicent ex', 'Oceanic Curse');
    jelly.players.player.hand = [tool.id];
    expect(canAttachTool(jelly, 'player', tool.id, 'active')).toBe(false);
    // An Ability that is switched off locks nothing: only the Active Spot counts.
    const benched = game(dummy(), [], dummy(), [mon('Tyranitar', 'Daunting Gaze')]);
    expect(playLockReason(benched, 'player', item)).toBeNull();
  });
});

describe('Memory Dive', () => {
  it('evolved Pokémon can use the attacks of their previous Evolutions', () => {
    const base = cardNamed('Honedge');
    const mid = cardNamed('Doublade');
    const top = cardNamed('Aegislash');
    const evolved = makeMon(top, { turnPlayed: 1, evolvedFrom: [base.id, mid.id] });
    const dive = mon('Relicanth', 'Memory Dive');
    const state = game(evolved, [dive]);
    const offered = toolAttacks(state, evolved);
    const expected = [...(base.attacks ?? []), ...(mid.attacks ?? [])].map((a) => a.name);
    expect(offered.map((entry) => entry.attack.name)).toEqual(expected);
    expect(offered.map((entry) => entry.index)).toEqual(
      expected.map((_, at) => (top.attacks?.length ?? 0) + at),
    );
    expect(toolAttacks(game(evolved), evolved)).toEqual([]);
    // They can be used, given the Energy: the cost is the previous card's.
    const charged = makeMon(top, {
      turnPlayed: 1,
      evolvedFrom: [base.id, mid.id],
      energyCards: Array(5).fill(energy('Metal')),
    });
    const ready = game(charged, [dive]);
    ready.players.bot.active = dummy({ hp: 990 });
    expect(attackUnavailableReason(ready, 'player', offered[0].index)).toBeNull();
    const next = applyAction(ready, {
      type: 'Attack',
      player: 'player',
      attackIndex: offered[0].index,
    });
    expect(next).not.toBe(ready);
  });
});

describe('Spiteful Evolution', () => {
  it('evolves Phantump from the hand and puts 2 counters on it', () => {
    const phantump = mon('Phantump', 'Spiteful Evolution');
    const trevenant = CARD_LIST.find(
      (c) => c.evolvesFrom === 'Phantump' && c.supertype === 'Pokemon',
    )!;
    const state = game(phantump);
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toMatch(/No card/);
    state.players.player.hand = [trevenant.id];
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toBeNull();
    let next = applyAction(state, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: 0,
    });
    for (let i = 0; i < 4 && next.pendingChoice; i++) {
      next = applyAction(next, chooseAction(next, 'player'));
    }
    const evolved = next.players.player.active!;
    expect(evolved.card.id).toBe(trevenant.id);
    expect(evolved.damageCounters).toBe(2);
    expect(next.players.player.hand).toEqual([]);
    // A Phantump played this turn can't use it.
    const fresh = game(makeMon(named('Phantump', 'Spiteful Evolution'), { turnPlayed: 4 }));
    fresh.players.player.hand = [trevenant.id];
    expect(abilityUnavailableReason(fresh, 'player', 'active', 0)).not.toBeNull();
  });
});
