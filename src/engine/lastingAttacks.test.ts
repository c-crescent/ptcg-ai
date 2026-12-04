import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, attackUnavailableReason, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  nextTurn,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  retreat: 0,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 50 }],
};

const indexOf = (card: CardDef, name: string) => card.attacks!.findIndex((a) => a.name === name);
const holder = (name: string, attack: string, extra: string[] = []) => {
  const card = cardNamed(name, attack);
  const energyCards = [...energyFor(card.attacks![indexOf(card, attack)].cost), ...extra];
  return makeMon(card, { energyCards });
};
function game(active: PokemonInPlay, defender = makeMon(plain)): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', [makeMon(plain)]);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', [makeMon(plain)]);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState, name: string, player: 'player' | 'bot' = 'player') =>
  act(state, {
    type: 'Attack',
    player,
    attackIndex: indexOf(state.players[player].active!.card, name),
  });
const reason = (state: GameState, name: string) =>
  attackUnavailableReason(state, 'player', indexOf(state.players.player.active!.card, name));
const dealtToPlayer = (state: GameState) => state.players.player.active!.damageCounters * 10;

describe('Growl (Chikorita)', () => {
  const growl = (defender = makeMon(plain)) =>
    attack(game(holder('Chikorita', 'Growl'), defender), 'Growl');

  it("the Defending Pokémon's attacks do 20 less next turn only", () => {
    const state = growl();
    expect(dealtToPlayer(attack(state, 'Hit', 'bot'))).toBe(30);
    const later = nextTurn(nextTurn(state));
    expect(dealtToPlayer(attack(later, 'Hit', 'bot'))).toBe(50);
  });

  it('is taken off before Weakness', () => {
    const state = growl();
    const grass = state.players.player.active!.card.type!;
    state.players.player.active!.card = { ...state.players.player.active!.card, weakness: grass };
    state.players.bot.active!.card = { ...plain, type: grass };
    state.players.player.active!.card.weakness = grass;
    expect(dealtToPlayer(attack(state, 'Hit', 'bot'))).toBe(60); // (50 - 20) x 2
  });

  it('ends when the Defending Pokémon leaves the Active Spot', () => {
    const state = growl();
    const retreated = act(state, { type: 'Retreat', player: 'bot', benchIndex: 0 });
    expect(retreated.players.bot.bench.at(-1)!.effects).toEqual([]);
  });

  it('is stopped by Mist Energy', () => {
    const mist = cardNamed('Mist Energy').id;
    const state = growl(makeMon(plain, { energyCards: [mist] }));
    expect(dealtToPlayer(attack(state, 'Hit', 'bot'))).toBe(50);
  });
});

describe("attacks that can't be used again", () => {
  it('the attack is blocked next turn, the other attacks are not', () =>
    eachRow(
      [
        ['Mega Lucario ex', 'Mega Brave'],
        ['Riolu', 'Accelerating Stab'],
      ],
      (name, move) => {
        const done = attack(game(holder(name, move)), move);
        const later = nextTurn(done);
        expect(reason(later, move)).toBe(`Can't use ${move} this turn`);
        const other = later.players.player.active!.card.attacks!.find((a) => a.name !== move);
        if (other) expect(reason(later, other.name) ?? '').not.toContain("Can't use");
        expect(reason(nextTurn(nextTurn(later)), move)).toBeNull();
      },
    ));

  it('the bot picks something else instead of getting stuck', () => {
    const done = attack(game(holder('Mega Lucario ex', 'Mega Brave')), 'Mega Brave');
    const later = nextTurn(done);
    later.players.player.hand = [];
    later.turnFlags.energyAttached = true;
    const action = chooseAction(later, 'player');
    expect(applyAction(later, action)).not.toBe(later);
  });

  it('Retreating lifts it', () => {
    const done = nextTurn(attack(game(holder('Riolu', 'Accelerating Stab')), 'Accelerating Stab'));
    done.players.player.active!.card = { ...done.players.player.active!.card, retreat: 0 };
    const benched = act(done, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(benched.players.player.bench.at(-1)!.effects).toEqual([]);
  });

  it("Prism Edge: Iron Leaves ex can't attack at all next turn", () => {
    const grass = basicEnergyOf('Grass')!.id;
    const done = attack(game(holder('Iron Leaves ex', 'Prism Edge', [grass])), 'Prism Edge');
    expect(reason(nextTurn(done), 'Prism Edge')).toBe("Can't attack (Prism Edge)");
  });
});

describe('Batch O, part 1: lasting effects (next turn)', () => {
  /** A real attacker with no Weakness and plenty of HP, so the numbers are the attack's own. */
  const sturdy = (name: string, move: string) => {
    const mon = holder(name, move);
    mon.card = { ...mon.card, hp: 990, weakness: undefined, resistance: undefined };
    return mon;
  };
  const cast = (name: string, move: string, rng?: 'heads' | 'tails') => {
    const state = game(sturdy(name, move));
    if (rng) state.rngState = rngFor(rng);
    return { state, done: attack(state, move) };
  };
  const hitsFor = (state: GameState) => dealtToPlayer(attack(state, 'Hit', 'bot'));

  it("A: the Defending Pokémon can't retreat on its next turn, then can", () =>
    eachRow(
      [
        ['Bulbasaur', 'Bind Down'],
        ['Hydreigon ex', 'Dark Bite'],
        ['Yveltal', 'Clutch'],
        ["Hop's Trevenant", 'Corner'],
      ],
      (name, move) => {
        const { done } = cast(name, move);
        expect(applyAction(done, { type: 'Retreat', player: 'bot', benchIndex: 0 })).toBe(done);
        const later = nextTurn(nextTurn(done));
        expect(applyAction(later, { type: 'Retreat', player: 'bot', benchIndex: 0 })).not.toBe(
          later,
        );
      },
    ));

  it("B1: this Pokémon can't attack next turn, then can", () =>
    eachRow(
      [
        ['Archaludon', 'Iron Blaster'],
        ['Aegislash', 'Metal Slash'],
        ['Flareon ex', 'Carnelian'],
        ['Palafin ex', 'Giga Impact'],
      ],
      (name, move) => {
        const { done } = cast(name, move);
        expect(reason(nextTurn(done), move)).toBe(`Can't attack (${move})`);
        expect(reason(nextTurn(nextTurn(nextTurn(done))), move)).toBeNull();
      },
    ));

  it("B1: Raikou ex's lock is only on tails", () => {
    expect(reason(nextTurn(cast('Raikou ex', 'Power Rush', 'tails').done), 'Power Rush')).toBe(
      "Can't attack (Power Rush)",
    );
    expect(
      reason(nextTurn(cast('Raikou ex', 'Power Rush', 'heads').done), 'Power Rush'),
    ).toBeNull();
  });

  it("B2: the named attack can't be used next turn, then can", () =>
    eachRow(
      [
        ['Scyther', 'Slashing Strike'],
        ['Koraidon ex', 'Impact Blow'],
        ['Feraligatr', 'Giant Wave'],
        ['Zacian ex', 'Slashing Strike'],
      ],
      (name, move) => {
        const { done } = cast(name, move);
        expect(reason(nextTurn(done), move)).toBe(`Can't use ${move} this turn`);
        expect(reason(nextTurn(nextTurn(nextTurn(done))), move)).toBeNull();
      },
    ));

  it('C: this Pokémon takes less damage on the next turn only', () =>
    eachRow(
      [
        ['Clamperl', 'Shell Press', 10],
        ['Aggron', 'Guard Claw', 50],
        ['Cosmoem', 'Stiffen', 60],
        ['Varoom', 'Rigidify', 30],
      ],
      (name, move, amount) => {
        const { done } = cast(name, move);
        expect(hitsFor(done)).toBe(Math.max(0, 50 - amount));
        expect(hitsFor(nextTurn(nextTurn(done)))).toBe(50);
      },
    ));

  it("D: the Defending Pokémon's attacks do less damage on its next turn only", () =>
    eachRow(
      [
        ['Nidoran♀', 'Growl', 30],
        ['Marowak', 'Growl', 40],
        ['Mega Pyroar ex', 'Ferocious Bellow', 50],
        ['Sylveon ex', 'Magical Charm', 100],
      ],
      (name, move, amount) => {
        const { done } = cast(name, move);
        expect(hitsFor(done)).toBe(Math.max(0, 50 - amount));
        expect(hitsFor(nextTurn(nextTurn(done)))).toBe(50);
      },
    ));

  it('E: damage from Basic Pokémon is prevented next turn only', () =>
    eachRow(
      [
        ['Archaludon', 'Coated Attack'],
        ['Golbat', 'Covert Flight'],
        ['Mega Manectric ex', 'Flash Ray'],
      ],
      (name, move) => {
        const { done } = cast(name, move);
        expect(hitsFor(done)).toBe(0);
        expect(hitsFor(nextTurn(nextTurn(done)))).toBe(50);
      },
    ));

  it('F: heads prevents all damage next turn, tails does not; Trumbeak does nothing on tails', () => {
    eachRow(
      [
        ['Marill', 'Hide'],
        ["Hop's Phantump", 'Splashing Dodge'],
        ['Trumbeak', 'Fly'],
      ],
      (name, move) => {
        expect(hitsFor(cast(name, move, 'heads').done)).toBe(0);
        expect(hitsFor(cast(name, move, 'tails').done)).toBe(50);
      },
    );
    const heads = cast('Trumbeak', 'Fly', 'heads').done;
    expect(heads.players.bot.active!.damageCounters).toBe(3);
    expect(cast('Trumbeak', 'Fly', 'tails').done.players.bot.active!.damageCounters).toBe(0);
  });

  it("K: Slakoth heals 60 and can't retreat on its next turn", () => {
    const slakoth = sturdy('Slakoth', 'Take It Easy');
    slakoth.damageCounters = 8;
    const done = attack(game(slakoth), 'Take It Easy');
    expect(done.players.player.active!.damageCounters).toBe(2);
    const later = nextTurn(done);
    later.players.player.active!.card = { ...later.players.player.active!.card, retreat: 0 };
    expect(applyAction(later, { type: 'Retreat', player: 'player', benchIndex: 0 })).toBe(later);
    const after = nextTurn(nextTurn(later));
    after.players.player.active!.card = { ...after.players.player.active!.card, retreat: 0 };
    expect(applyAction(after, { type: 'Retreat', player: 'player', benchIndex: 0 })).not.toBe(
      after,
    );
  });

  it('L: Tyrogue adds 30 for each heads before the first tails', () => {
    const { done } = cast('Tyrogue', 'Pow-Pow Punching');
    const dealt = done.players.bot.active!.damageCounters * 10;
    expect(dealt >= 10 && (dealt - 10) % 30 === 0).toBe(true);
  });
});
