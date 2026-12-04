import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, attackUnavailableReason, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { attackCostOf, retreatCostOf } from './passives';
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

describe('Batch O, part 2: lasting effects that need their own mechanisms', () => {
  /** A real attacker with no Weakness and plenty of HP, so the numbers are the attack's own. */
  const sturdy = (name: string, move: string, extra: string[] = []) => {
    const mon = holder(name, move, extra);
    mon.card = { ...mon.card, hp: 990, weakness: undefined, resistance: undefined };
    return mon;
  };
  const cast = (name: string, move: string, rng?: 'heads' | 'tails', defender = makeMon(plain)) => {
    const state = game(sturdy(name, move), defender);
    if (rng) state.rngState = rngFor(rng);
    return { state, done: attack(state, move) };
  };
  /** The damage the Defending Pokémon's `Hit` does to the player's Pokémon on the bot's next turn. */
  const hitsFor = (state: GameState) => dealtToPlayer(attack(state, 'Hit', 'bot'));
  /** What the player's Pokémon does to the bot's Active, with `Hit` (turn two on from the cast). */
  const botHit = (state: GameState) => state.players.bot.active!.damageCounters * 10;
  const later = (state: GameState) => nextTurn(nextTurn(state));
  const canRetreat = (state: GameState, who: 'player' | 'bot') =>
    applyAction(state, { type: 'Retreat', player: who, benchIndex: 0 }) !== state;

  it("G: the Defending Pokémon can't attack next turn, then can; Sand Attack flips", () => {
    eachRow(
      [
        ['Aurorus', 'Freezing Chill'],
        ['Cubchoo', 'Snotted Up'],
        ['Masquerain', 'Frightening Pattern'],
        ["N's Vanillish", 'Sheer Cold'],
      ],
      (name, move) => {
        const { done } = cast(name, move);
        expect(applyAction(done, { type: 'Attack', player: 'bot', attackIndex: 0 })).toBe(done);
        // (Aurorus's own Tundra Wall takes the 50 off: it has the [W] Energy it attacked with.)
        expect(hitsFor(later(done))).toBe(name === 'Aurorus' ? 0 : 50);
      },
    );
    // Sand Attack: tails and the attack doesn't happen (and the turn ends), heads and it does.
    const tails = cast('Sandygast', 'Sand Attack').done;
    tails.rngState = rngFor('tails');
    const missed = attack(tails, 'Hit', 'bot');
    expect(dealtToPlayer(missed)).toBe(0);
    expect(missed.turn).toBe('player');
    const heads = cast('Sandygast', 'Sand Attack').done;
    heads.rngState = rngFor('heads');
    expect(hitsFor(heads)).toBe(50);
    expect(hitsFor(later(cast('Sandygast', 'Sand Attack').done))).toBe(50);
  });

  it("G: Memory Lock and Torment let the attacker choose, and the bot's answer is legal", () => {
    // A real card with two attacks (the choice reads the card data); the bot locks the one with the most damage.
    const twoAttacks = cardNamed('Bagon', 'Reckless Charge');
    const strongest = [...twoAttacks.attacks!].sort((x, y) => y.damage - x.damage)[0].name;
    expect(twoAttacks.attacks!.length).toBeGreaterThan(1);
    eachRow(
      [
        ['Klefki', 'Memory Lock'],
        ["Team Rocket's Murkrow", 'Torment'],
      ],
      (name, move) => {
        const state = game(sturdy(name, move), makeMon({ ...twoAttacks, hp: 990 }));
        const asked = attack(state, move);
        expect(asked.pendingChoice?.handler).toBe('lockAttack');
        expect(asked.pendingChoice!.options).toHaveLength(twoAttacks.attacks!.length);
        // The bot's answer (the player here, as the engine only needs a legal one) locks the highest damage.
        const action = chooseAction(asked, 'player');
        expect(action).toMatchObject({ type: 'ResolveChoice' });
        const done = act(asked, action);
        expect(done.pendingChoice).toBeNull();
        const locked = done.players.bot.active!.effects!;
        expect(locked).toMatchObject([{ kind: 'cantUseAttack', attack: strongest }]);
        const next = done; // the attack ended the turn: it is the bot's
        const index = (n: string) => twoAttacks.attacks!.findIndex((a) => a.name === n);
        const locked_ = attackUnavailableReason(next, 'bot', index(strongest));
        expect(locked_).toBe(`Can't use ${strongest} this turn`);
        const free = twoAttacks.attacks!.find((a) => a.name !== strongest)!.name;
        expect(attackUnavailableReason(next, 'bot', index(free)) ?? '').not.toContain("Can't use");
        expect(done.players.bot.active!.effects).toHaveLength(1);
        expect(later(done).players.bot.active!.effects).toEqual([]);
      },
    );
  });

  it('H: Screech and Pouncing Trap add damage after Weakness on the next turn of the attacker only', () => {
    const { done: screeched } = cast('Vibrava', 'Screech');
    // The effect starts on the attacker's next turn: the opponent's turn in between is untouched.
    expect(screeched.players.bot.active!.effects![0]).toMatchObject({ from: 6, until: 6 });
    const turn = nextTurn(screeched);
    turn.players.player.active!.card = {
      ...turn.players.player.active!.card,
      attacks: [{ name: 'Hit', cost: [], damage: 50 }],
    };
    expect(botHit(attack(turn, 'Hit'))).toBe(100);
    expect(later(turn).players.bot.active!.effects).toEqual([]);

    const { done: trapped } = cast('Stunfisk', 'Pouncing Trap');
    expect(canRetreat(trapped, 'bot')).toBe(false);
    expect(trapped.players.bot.active!.effects!.map((e) => e.kind).sort()).toEqual([
      'cantRetreat',
      'extraDamageTaken',
    ]);
    // After Weakness: 50 x 2 = 100, then +100.
    const weakTurn = nextTurn(trapped);
    weakTurn.players.bot.active!.card = {
      ...weakTurn.players.bot.active!.card,
      weakness: 'Fire',
    };
    weakTurn.players.player.active!.card = {
      ...weakTurn.players.player.active!.card,
      type: 'Fire',
      attacks: [{ name: 'Hit', cost: [], damage: 50 }],
    };
    expect(botHit(attack(weakTurn, 'Hit')) - botHit(weakTurn)).toBe(200);
  });

  it('M: Metal Defender removes Weakness next turn only', () => {
    const state = game(sturdy('Archaludon ex', 'Metal Defender'));
    const mon = state.players.player.active!;
    mon.card = { ...mon.card, weakness: 'Fire' };
    state.players.bot.active!.card = { ...plain, type: 'Fire' };
    const done = attack(state, 'Metal Defender');
    expect(hitsFor(done)).toBe(50);
    const again = later(done);
    again.players.player.active!.card = { ...again.players.player.active!.card, weakness: 'Fire' };
    expect(hitsFor(again)).toBe(100);
  });

  it("E2: damage from the named kind of attacker is prevented next turn only, other attackers aren't", () => {
    const evolved: CardDef = { ...plain, subtypes: ['Stage 1'], evolvesFrom: 'X' };
    const withAbility: CardDef = { ...plain, abilities: [{ name: 'A', effect: '' }] };
    const exCard: CardDef = { ...plain, tags: ['ex'] };
    const colorless: CardDef = { ...plain, type: 'Colorless' };
    const fire: CardDef = { ...plain, type: 'Fire' };
    eachRow(
      [
        ['Manectric', 'Flashing Barrier', evolved, plain],
        ['Deoxys', 'Psy Protection', withAbility, plain],
        ['Terapagos ex', 'Crown Opal', fire, colorless],
        ['Miraidon', 'C.O.D.E.: Protect', exCard, plain],
      ],
      (name, move, stopped, notStopped) => {
        const { done } = cast(name, move);
        const swap = (card: CardDef) => {
          const copy = structuredClone(done);
          copy.players.bot.active!.card = card;
          return copy;
        };
        expect(hitsFor(swap(stopped))).toBe(0);
        expect(hitsFor(swap(notStopped))).toBe(50);
        expect(hitsFor(later(swap(stopped)))).toBe(50);
      },
    );
  });

  it('E2: C.O.D.E.: Protect covers every Future Pokémon while Miraidon is Active, and ends when it leaves', () => {
    const { done } = cast('Miraidon', 'C.O.D.E.: Protect');
    const future = makeMon({ ...plain, name: 'Iron Hands', hp: 990 });
    done.players.player.bench = [future];
    const exAttacker: CardDef = { ...plain, tags: ['ex'] };
    const struck = (state: GameState, target: 'active' | 'bench') => {
      const copy = structuredClone(state);
      copy.players.bot.active!.card = exAttacker;
      if (target === 'bench') {
        copy.players.player.active = copy.players.player.bench.shift()!;
        copy.players.player.bench = [state.players.player.active!];
        // Iron Hands is Active, Miraidon on the Bench: Miraidon's effect was cleared by moving, so build it again.
        copy.players.player.bench[0].effects = state.players.player.active!.effects;
      }
      return dealtToPlayer(attack(copy, 'Hit', 'bot'));
    };
    expect(struck(done, 'active')).toBe(0); // Miraidon itself
    // Iron Hands in the Active Spot while Miraidon's effect still sits on the Bench: not "while Active".
    expect(struck(done, 'bench')).toBe(50);
    // A non-Future Pokémon is not covered.
    const plainActive = structuredClone(done);
    plainActive.players.player.active = makeMon({ ...plain, hp: 990 });
    plainActive.players.player.bench = [done.players.player.active!];
    plainActive.players.bot.active!.card = exAttacker;
    expect(dealtToPlayer(attack(plainActive, 'Hit', 'bot'))).toBe(50);
  });

  it('F: damage is prevented on heads (Shell Smack) and always (Chaos Crawler), effects are not', () => {
    expect(hitsFor(cast('Shelmet', 'Shell Smack', 'heads').done)).toBe(0);
    expect(hitsFor(cast('Shelmet', 'Shell Smack', 'tails').done)).toBe(50);
    const { done } = cast('Giratina', 'Chaos Crawler');
    expect(hitsFor(done)).toBe(0);
    expect(hitsFor(later(done))).toBe(50);
  });

  it("F: Chaos Crawler can't be used on the turn after one of your Pokémon used it", () => {
    const first = cast('Giratina', 'Chaos Crawler').done;
    const nextMine = nextTurn(first);
    expect(reason(nextMine, 'Chaos Crawler')).toBe('Chaos Crawler was used during your last turn');
    expect(reason(later(nextMine), 'Chaos Crawler')).toBeNull();
    expect(first.attackLog).toEqual([{ player: 'player', name: 'Chaos Crawler', turn: 4 }]);
  });

  it('D: Drum Beating makes attacks and the Retreat Cost cost [C] more, and the engine and bot agree', () => {
    const priced: CardDef = {
      ...plain,
      retreat: 1,
      attacks: [{ name: 'Hit', cost: ['Colorless'], damage: 50 }],
    };
    const defender = makeMon(priced, { energyCards: energyFor(['Colorless']) });
    const { done } = cast('Rillaboom', 'Drum Beating', undefined, defender);
    const bot = done.players.bot.active!;
    // One Energy paid the printed cost of Hit and Retreat Cost 1; now both cost 2.
    expect(attackCostOf(done, bot, priced.attacks![0])).toHaveLength(2);
    expect(retreatCostOf(done, 'bot', bot).cost).toBe(2);
    expect(attackUnavailableReason(done, 'bot', 0)).toBe('Not enough Energy');
    expect(applyAction(done, { type: 'Attack', player: 'bot', attackIndex: 0 })).toBe(done);
    expect(canRetreat(done, 'bot')).toBe(false);
    // The bot sees the same: it does not pick the attack or the retreat.
    expect(['Attack', 'Retreat']).not.toContain(chooseAction(done, 'bot').type);
    // With a second Energy both work, and the cost is back to normal a turn later.
    const rich = structuredClone(done);
    rich.players.bot.active!.energyCards = energyFor(['Colorless', 'Colorless']);
    expect(attackUnavailableReason(rich, 'bot', 0)).toBeNull();
    expect(canRetreat(rich, 'bot')).toBe(true);
    const over = later(done);
    expect(attackCostOf(over, over.players.bot.active!, priced.attacks![0])).toHaveLength(1);
    expect(retreatCostOf(over, 'bot', over.players.bot.active!).cost).toBe(1);
  });

  it('B2: Blaze Blitz is locked until Gouging Fire leaves the Active Spot, and the lock clears on retreat', () => {
    const { done } = cast('Gouging Fire ex', 'Blaze Blitz');
    let state = nextTurn(done);
    for (let turn = 0; turn < 3; turn += 1) {
      expect(reason(state, 'Blaze Blitz')).toBe("Can't use Blaze Blitz this turn");
      state = later(state);
    }
    state.players.player.active!.card = { ...state.players.player.active!.card, retreat: 0 };
    const retreated = act(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(retreated.players.player.bench.at(-1)!.effects).toEqual([]);
    // Back in the Active Spot it can use it again.
    const back = structuredClone(retreated);
    const gouging = back.players.player.bench.pop()!;
    back.players.player.bench.push(back.players.player.active!);
    back.players.player.active = gouging;
    expect(reason(back, 'Blaze Blitz')).toBeNull();
  });

  it('J: the next-turn boosts reach only that turn, and Rampardos boosts every attack', () => {
    eachRow(
      [
        ['Meloetta ex', 'Echoed Voice', 80],
        ['Pecharunt', 'Mochi Rush', 50],
      ],
      (name, move, more) => {
        const { done } = cast(name, move);
        const mine = nextTurn(done);
        const base = mine.players.player.active!.card.attacks!.find((a) => a.name === move)!.damage;
        expect(botHit(attack(mine, move)) - botHit(mine)).toBe(base + more);
        const over = later(mine);
        expect(botHit(attack(over, move)) - botHit(over)).toBe(base);
      },
    );
    const { done } = cast('Rampardos ex', 'Rowdy Hammer');
    const mine = nextTurn(done);
    mine.players.player.active!.card = {
      ...mine.players.player.active!.card,
      attacks: [{ name: 'Hit', cost: [], damage: 50 }],
    };
    expect(botHit(attack(mine, 'Hit')) - botHit(mine)).toBe(200);
  });

  it("J: 'Knocked Out last turn' revenge attacks add their damage only after a KO by an attack", () => {
    eachRow(
      [
        ["Ethan's Pinsir", 'Rallying Horn', "Ethan's Quilava", 100],
        ["Hop's Trevenant", 'Horrifying Revenge', "Hop's Wooloo", 100],
        ['Iron Leaves', 'Avenging Edge', 'Anything', 60],
        ['Koraidon ex', 'Orichalcum Fang', 'Anything', 120],
        ['Terrakion', 'Retaliate', 'Anything', 80],
      ],
      (name, move, lost, more) => {
        const state = game(sturdy(name, move));
        const base = state.players.player.active!.card.attacks!.find(
          (a) => a.name === move,
        )!.damage;
        const hit = (s: GameState) => botHit(attack(s, move));
        expect(hit(state)).toBe(base);
        const log = (turn: number, byAttack: boolean, player: 'player' | 'bot' = 'player') => {
          const copy = structuredClone(state);
          copy.knockedOutNames = [
            { player, name: lost, turn, ...(byAttack ? { byAttack: true } : {}) },
          ];
          return copy;
        };
        expect(hit(log(3, true))).toBe(base + more);
        expect(hit(log(3, false))).toBe(base); // by an effect
        expect(hit(log(1, true))).toBe(base); // not the opponent's last turn
        expect(hit(log(3, true, 'bot'))).toBe(base); // the opponent's Pokémon
      },
    );
    // Named variants ignore a Pokémon of another trainer.
    const other = game(sturdy("Ethan's Pinsir", 'Rallying Horn'));
    other.knockedOutNames = [{ player: 'player', name: "Hop's Wooloo", turn: 3, byAttack: true }];
    expect(botHit(attack(other, 'Rallying Horn'))).toBe(70);
  });

  it("J: a real KO by an attack on the opponent's turn is recorded as one", () => {
    const state = game(makeMon({ ...plain, hp: 60 }, { damageCounters: 2 })); // one Hit to go
    const struck = attack(nextTurn(state), 'Hit', 'bot');
    expect(struck.knockedOutNames).toMatchObject([{ player: 'player', byAttack: true, turn: 5 }]);
  });

  it('J: Juggernaut Horn adds the damage this Pokémon took from attacks last turn', () => {
    const state = game(sturdy('Mega Heracross ex', 'Juggernaut Horn'));
    const base = 100;
    expect(botHit(attack(state, 'Juggernaut Horn'))).toBe(base);
    const struck = attack(nextTurn(state), 'Hit', 'bot'); // the bot hits the player's Active for 50 on turn 5
    expect(struck.players.player.active!.attackDamageTaken).toEqual({ turn: 5, amount: 50 });
    const mine = struck;
    expect(botHit(attack(mine, 'Juggernaut Horn'))).toBe(base + 50);
    const stale = later(mine);
    expect(botHit(attack(stale, 'Juggernaut Horn'))).toBe(base);
  });
});
