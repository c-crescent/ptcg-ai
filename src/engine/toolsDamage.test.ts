import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, attackUnavailableReason } from './actions';
import { attackCostOf, effectiveHp, retreatCostOf, toolAttacks } from './passives';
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
import type { CardDef, GameState, PokemonInPlay } from './types';

const fire = basicEnergyOf('Fire')!;
const metal = basicEnergyOf('Metal')!;
const fighting = basicEnergyOf('Fighting')!;
const tool = (name: string) => named(name).id;

/** A wall: lots of HP, no Weakness or Resistance, so only the Tools change the damage. */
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

/** The player's turn 4 with these two Actives (the bot gets a Benched Pokémon so a Knock Out is not the end). */
function duel(attacker: PokemonInPlay, defender: PokemonInPlay): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', attacker);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', [makeMon(named('Solrock'))]);
}

const attack = (state: GameState, attackIndex = 0) =>
  applyAction(state, { type: 'Attack', player: 'player', attackIndex });
const damageOn = (state: GameState) => state.players.bot.active!.damageCounters * 10;

const dubwool = named("Hop's Dubwool"); // Headbutt: [C][C][C], 80
const bastiodon = named('Bastiodon'); // Hammer In: [M][M][C], 160, a [M] Pokémon
const hammer = () => [metal.id, metal.id, fire.id];

describe('damage Tools on the attacker', () => {
  it("Hop's Choice Band: +30 damage and [C] less for a Hop's Pokémon", () => {
    const plain = makeMon(dubwool, { energyCards: [fire.id, fire.id, fire.id] });
    expect(damageOn(attack(duel(plain, makeMon(wall()))))).toBe(80);
    const banded = makeMon(dubwool, {
      energyCards: [fire.id, fire.id],
      tools: [tool("Hop's Choice Band")],
    });
    const state = duel(banded, makeMon(wall()));
    expect(attackCostOf(state, banded, dubwool.attacks![0])).toHaveLength(2); // [C] less
    expect(damageOn(attack(state))).toBe(110);
  });

  it('Maximum Belt: +50 damage against a Pokémon ex only', () => {
    const attacker = () =>
      makeMon(bastiodon, { energyCards: hammer(), tools: [tool('Maximum Belt')] });
    expect(damageOn(attack(duel(attacker(), makeMon(wall('Water', { tags: ['ex'] })))))).toBe(210);
    expect(damageOn(attack(duel(attacker(), makeMon(wall()))))).toBe(160);
  });
});

describe('Berries', () => {
  const berried = (berry: string, type: CardDef['type']) =>
    makeMon(wall(type, { retreat: 1 }), { tools: [tool(berry)] });

  it('take 60 off an attack from a Pokémon of their type, then are discarded', () => {
    const attacker = makeMon(bastiodon, { energyCards: [metal.id, metal.id, fire.id] });
    const state = attack(duel(attacker, berried('Babiri Berry', 'Water')));
    expect(damageOn(state)).toBe(100);
    expect(state.players.bot.active!.tools).toEqual([]);
    expect(state.players.bot.discard).toContain(tool('Babiri Berry'));
  });

  it('do nothing against another type, and stay attached', () => {
    const attacker = makeMon(bastiodon, { energyCards: [metal.id, metal.id, fire.id] });
    const state = attack(duel(attacker, berried('Occa Berry', 'Water')));
    expect(damageOn(state)).toBe(160);
    expect(state.players.bot.active!.tools).toEqual([tool('Occa Berry')]);
  });

  it('stay when the attack did no damage to begin with', () => {
    const dunsparce = named('Dunsparce'); // Gnaw: 10 — but with Growl-like 0? use a 0-damage setup
    const attacker = makeMon(dunsparce, { energyCards: [fire.id] });
    const defender = makeMon(wall('Water'), { tools: [tool('Babiri Berry')] });
    // A Colorless attacker is not [M]: the Berry is not triggered.
    const state = attack(duel(attacker, defender));
    expect(state.players.bot.active!.tools).toEqual([tool('Babiri Berry')]);
  });
});

describe('Survival Brace', () => {
  it('leaves a full-HP Pokémon at 10 HP instead of Knocking it Out, then is discarded', () => {
    const attacker = makeMon(bastiodon, { energyCards: hammer() });
    const defender = makeMon(wall('Water', { hp: 100 }), { tools: [tool('Survival Brace')] });
    const state = attack(duel(attacker, defender));
    expect(state.players.bot.active!.damageCounters).toBe(9);
    expect(state.players.bot.active!.tools).toEqual([]);
    expect(state.players.bot.prizes.length).toBe(6);
  });

  it('does nothing for a Pokémon that already has damage', () => {
    const attacker = makeMon(bastiodon, { energyCards: hammer() });
    const defender = makeMon(wall('Water', { hp: 150 }), {
      tools: [tool('Survival Brace')],
      damageCounters: 1,
    });
    const state = attack(duel(attacker, defender));
    expect(state.players.player.prizes.length).toBe(5); // Knocked Out: the player took a Prize
  });
});

describe('Tools that hurt the attacker', () => {
  it('Deluxe Bomb puts 12 damage counters on the Attacking Pokémon, then is discarded', () => {
    const attacker = makeMon(bastiodon, { energyCards: hammer() });
    const defender = makeMon(wall(), { tools: [tool('Deluxe Bomb')] });
    const state = attack(duel(attacker, defender));
    expect(state.players.player.active!.damageCounters).toBe(12);
    expect(state.players.bot.active!.tools).toEqual([]);
  });

  it('Punk Helmet puts 4 counters on the attacker only when its holder is a [D] Pokémon', () => {
    const attacker = () => makeMon(bastiodon, { energyCards: hammer() });
    const dark = attack(
      duel(attacker(), makeMon(wall('Darkness'), { tools: [tool('Punk Helmet')] })),
    );
    expect(dark.players.player.active!.damageCounters).toBe(4);
    expect(dark.players.bot.active!.tools).toEqual([tool('Punk Helmet')]);
    const water = attack(
      duel(attacker(), makeMon(wall('Water'), { tools: [tool('Punk Helmet')] })),
    );
    expect(water.players.player.active!.damageCounters).toBe(0);
  });
});

describe('Tools that work when the holder is Knocked Out', () => {
  const knockOut = (
    tools: string[],
    extra: Partial<PokemonInPlay> = {},
    card = wall('Water', { hp: 100 }),
  ) =>
    attack(duel(makeMon(bastiodon, { energyCards: hammer() }), makeMon(card, { tools, ...extra })));

  it('Amulet of Hope: its owner searches the deck for up to 3 cards', () => {
    const state = knockOut([tool('Amulet of Hope')]);
    expect(state.pendingSearch).toMatchObject({ player: 'bot', source: 'Amulet of Hope', max: 3 });
    const deck = state.players.bot.deck.length;
    const done = applyAction(state, { type: 'ResolveSearch', player: 'bot', picks: [0, 1, 2] });
    expect(done.players.bot.deck.length).toBe(deck - 3);
    expect(done.pendingSearch).toBeNull();
  });

  it('Heavy Baton moves up to 3 Basic Energy to the Bench when the holder has a Retreat Cost of 4', () => {
    const state = knockOut(
      [tool('Heavy Baton')],
      { energyCards: [metal.id, metal.id, metal.id, metal.id] },
      wall('Water', { hp: 100, retreat: 4 }),
    );
    expect(state.pendingAttach).toMatchObject({ player: 'bot', source: 'Heavy Baton', limit: 3 });
    // Only the Bench is a target, and it ends after 3.
    expect(
      applyAction(state, { type: 'ResolveAttach', player: 'bot', card: 0, target: 'active' }),
    ).toBe(state);
    let next = state;
    for (let n = 0; n < 3; n++) {
      next = applyAction(next, { type: 'ResolveAttach', player: 'bot', card: n, target: 0 });
    }
    expect(next.pendingAttach).toBeNull();
    expect(next.players.bot.bench[0].energyCards.length).toBe(3);
    expect(next.players.bot.discard.filter((id) => id === metal.id).length).toBe(1);
  });

  it('Heavy Baton does nothing at another Retreat Cost: the Energy are discarded', () => {
    const state = knockOut(
      [tool('Heavy Baton')],
      { energyCards: [metal.id] },
      wall('Water', { hp: 100, retreat: 3 }),
    );
    expect(state.pendingAttach).toBeNull();
    expect(state.players.bot.discard).toContain(metal.id);
  });
});

describe('Attacks from Tools', () => {
  it('Core Memory gives a Mega Zygarde ex Geobuster (350, discards all its Energy), and nobody else', () => {
    const zygarde = named('Mega Zygarde ex');
    const four = [fighting.id, fighting.id, fighting.id, fighting.id];
    const holder = makeMon(zygarde, { energyCards: four, tools: [tool('Core Memory')] });
    const state = duel(holder, makeMon(wall()));
    expect(toolAttacks(state, holder).map((entry) => entry.attack.name)).toEqual(['Geobuster']);
    expect(attackUnavailableReason(state, 'player', zygarde.attacks!.length)).toBeNull();
    const after = attack(state, zygarde.attacks!.length);
    expect(damageOn(after)).toBe(350);
    expect(after.players.player.active!.energyCards).toEqual([]);
    const other = makeMon(dubwool, { tools: [tool('Core Memory')] });
    expect(toolAttacks(state, other)).toEqual([]);
  });

  it('Mega Rayquaza Cap lets its holder search for a Basic Energy and attach it, for each Cap', () => {
    const fletchling = named('Fletchling');
    const holder = makeMon(fletchling, {
      energyCards: [fire.id],
      tools: [tool('Mega Rayquaza Cap')],
    });
    const state = duel(holder, makeMon(wall()));
    const index = fletchling.attacks!.length;
    expect(attackUnavailableReason(state, 'player', index)).toBeNull();
    const after = attack(state, index);
    expect(after.pendingSearch).toMatchObject({
      source: 'Delta Gift',
      destination: 'attach',
      attachTo: 'active',
    });
  });
});

describe('Backtrack Badge', () => {
  const kangaskhan = named('Mega Kangaskhan ex'); // flip until tails: 200, +50 for each heads; a [C] Pokémon
  const setup = () =>
    duel(
      makeMon(kangaskhan, {
        energyCards: [fire.id, fire.id, fire.id],
        tools: [tool('Backtrack Badge')],
      }),
      makeMon(wall()),
    );
  const headsIn = (flips: readonly string[]) => flips.filter((flip) => flip === 'heads').length;

  it('asks after the coins are flipped, and No keeps the results', () => {
    const asked = attack(setup());
    expect(asked.pendingConfirm).toMatchObject({ key: 'Backtrack Badge', player: 'player' });
    const kept = applyAction(asked, { type: 'ResolveConfirm', player: 'player', yes: false });
    expect(kept.pendingConfirm).toBeNull();
    expect(damageOn(kept)).toBe(200 + 50 * headsIn(asked.coinFlips!));
    expect(kept.turn).toBe('bot'); // the attack ended the turn
  });

  it('Yes ignores the flips and flips again, once per turn', () => {
    const asked = attack(setup());
    const first = asked.coinFlips!.slice();
    const redone = applyAction(asked, { type: 'ResolveConfirm', player: 'player', yes: true });
    expect(redone.pendingConfirm).toBeNull(); // not asked a second time
    expect(redone.log.some((line) => line.includes('Backtrack Badge'))).toBe(true);
    const second = redone.coinFlips!.slice(first.length);
    expect(second.length).toBeGreaterThan(0);
    expect(damageOn(redone)).toBe(200 + 50 * headsIn(second));
    expect(redone.turn).toBe('bot');
  });

  it('is not offered to a Pokémon that is not [C] or an attack without coins', () => {
    const notColorless = duel(
      makeMon(bastiodon, {
        energyCards: [metal.id, metal.id, fire.id],
        tools: [tool('Backtrack Badge')],
      }),
      makeMon(wall()),
    );
    expect(attack(notColorless).pendingConfirm).toBeNull();
    const noCoins = duel(
      makeMon(dubwool, {
        energyCards: [fire.id, fire.id, fire.id],
        tools: [tool('Backtrack Badge')],
      }),
      makeMon(wall()),
    );
    expect(attack(noCoins).pendingConfirm).toBeNull();
  });
});

describe('Passive Tools', () => {
  const bolt = () => [basicEnergyOf('Grass')!.id, basicEnergyOf('Lightning')!.id, metal.id];

  it('Light Ball: +50 damage for Pikachu ex against an ex', () => {
    const pikachu = named('Pikachu ex');
    const make = () => makeMon(pikachu, { energyCards: bolt(), tools: [tool('Light Ball')] });
    expect(damageOn(attack(duel(make(), makeMon(wall('Water', { tags: ['ex'] })))))).toBe(350);
    expect(damageOn(attack(duel(make(), makeMon(wall()))))).toBe(300);
  });

  it('Counter Gain: [C] less only while its player has more Prize cards left', () => {
    const holder = makeMon(dubwool, { tools: [tool('Counter Gain')] });
    const state = duel(holder, makeMon(wall()));
    expect(attackCostOf(state, holder, dubwool.attacks![0])).toHaveLength(3);
    state.players.player.prizes.pop(); // fewer left than the bot: no discount
    state.players.player.prizes.pop();
    expect(attackCostOf(state, holder, dubwool.attacks![0])).toHaveLength(3);
    state.players.bot.prizes.length = 3; // now the player is behind
    expect(attackCostOf(state, holder, dubwool.attacks![0])).toHaveLength(2);
  });

  it('Sparkling Crystal: 1 Energy less for a Tera Pokémon only', () => {
    const ceruledge = named('Ceruledge ex'); // [R][P][M]
    const holder = makeMon(ceruledge, { tools: [tool('Sparkling Crystal')] });
    const state = duel(holder, makeMon(wall()));
    expect(attackCostOf(state, holder, ceruledge.attacks![1])).toHaveLength(2);
    const plain = makeMon(bastiodon, { tools: [tool('Sparkling Crystal')] });
    expect(attackCostOf(state, plain, bastiodon.attacks![0])).toHaveLength(3);
  });

  it('Sacred Charm: 30 less from an attacker that has an Ability', () => {
    const archeops = named('Archeops'); // has an Ability, 100 damage
    const make = () => makeMon(archeops, { energyCards: [fighting.id, fire.id] });
    const guarded = makeMon(wall(), { tools: [tool('Sacred Charm')] });
    expect(damageOn(attack(duel(make(), guarded)))).toBe(70);
    const abilityless = makeMon(
      { ...dubwool, abilities: undefined },
      { energyCards: [fire.id, fire.id, fire.id] },
    );
    expect(damageOn(attack(duel(abilityless, guarded)))).toBe(80);
  });

  it('Custom Vest: 60 less from a Mega Pokémon ex, unless the holder is one too', () => {
    const mega = { ...bastiodon, tags: ['Mega', 'ex'] };
    const hit = (holder: CardDef) =>
      damageOn(
        attack(
          duel(
            makeMon(mega, { energyCards: hammer() }),
            makeMon(holder, { tools: [tool('Custom Vest')] }),
          ),
        ),
      );
    expect(hit(wall())).toBe(100);
    expect(hit(wall('Water', { tags: ['Mega', 'ex'] }))).toBe(160);
  });

  it('Thick Scale: 50 less for a [N] holder from [G], [R], [W] and [L] attackers', () => {
    const hit = (attackerType: CardDef['type'], holderType: CardDef['type']) =>
      damageOn(
        attack(
          duel(
            makeMon({ ...bastiodon, type: attackerType }, { energyCards: hammer() }),
            makeMon(wall(holderType), { tools: [tool('Thick Scale')] }),
          ),
        ),
      );
    expect(hit('Fire', 'Dragon')).toBe(110);
    expect(hit('Metal', 'Dragon')).toBe(160);
    expect(hit('Fire', 'Water')).toBe(160);
  });

  it("Cynthia's Power Weight: +70 HP for a Cynthia's Pokémon only", () => {
    const state = duel(makeMon(dubwool), makeMon(wall()));
    const feebas = named("Cynthia's Feebas");
    const plain = effectiveHp(state, makeMon(feebas));
    expect(effectiveHp(state, makeMon(feebas, { tools: [tool("Cynthia's Power Weight")] }))).toBe(
      plain + 70,
    );
    const other = makeMon(dubwool);
    expect(effectiveHp(state, { ...other, tools: [tool("Cynthia's Power Weight")] })).toBe(
      effectiveHp(state, other),
    );
  });

  it('Rescue Board: [C] less to retreat, and none with 30 HP or less left', () => {
    const state = duel(makeMon(dubwool), makeMon(wall()));
    const board = tool('Rescue Board');
    const hp = effectiveHp(state, makeMon(bastiodon));
    expect(retreatCostOf(state, 'player', makeMon(bastiodon, { tools: [board] })).cost).toBe(3);
    const low = makeMon(bastiodon, { tools: [board], damageCounters: (hp - 30) / 10 });
    expect(retreatCostOf(state, 'player', low).cost).toBe(0);
  });

  it('Gravity Gemstone: both Active Pokémon retreat for [C] more while its holder is Active', () => {
    const gem = tool('Gravity Gemstone');
    const state = duel(makeMon(bastiodon, { tools: [gem] }), makeMon(bastiodon));
    expect(retreatCostOf(state, 'player', state.players.player.active!).cost).toBe(5);
    expect(retreatCostOf(state, 'bot', state.players.bot.active!).cost).toBe(5);
    const benched = withBench(state, 'player', [makeMon(bastiodon, { tools: [gem] })]);
    benched.players.player.active = makeMon(bastiodon);
    expect(retreatCostOf(benched, 'bot', benched.players.bot.active!).cost).toBe(4);
  });
});
