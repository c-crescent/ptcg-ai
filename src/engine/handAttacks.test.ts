import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { chooseAction } from '../ai/bot';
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

/** Batch K2: attacks that use the hand, or put cards back into it. */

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
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  state.players.player.hand = [];
  state.players.player.discard = [];
  tweak?.(state);
  return applyAction(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: index,
    ...(addon !== undefined ? { addon } : {}),
  });
}
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: 'player', picks });
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;
const printed = (key: string): number => {
  const [cardName, attackName] = key.split('|');
  return named(cardName, attackName).attacks!.find((a) => a.name === attackName)!.damage;
};
const me = (state: GameState) => state.players.player;
const hand =
  (...ids: string[]): Tweak =>
  (s) =>
    (s.players.player.hand = [...ids]);
const E = (type: Parameters<typeof basicEnergyOf>[0]) => basicEnergyOf(type)!.id;
const item = named('Ultra Ball').id;

describe('the size of the hands', () => {
  it('Galarian Meowth: 10 for each card in hand', () => {
    expect(dealt(attackWith('Galarian Meowth|Treasure Rush', hand(item, item, item, item)))).toBe(
      40,
    );
  });
  it('Alolan Dugtrio: only with exactly 3 cards', () => {
    const key = 'Alolan Dugtrio|Trio-Cheehoo';
    expect(dealt(attackWith(key, hand(item, item, item)))).toBe(printed(key));
    expect(dealt(attackWith(key, hand(item, item)))).toBe(0);
    expect(dealt(attackWith(key, hand(item, item, item, item)))).toBe(0);
  });
  it('Gothitelle: 90 more with as many cards as the opponent', () => {
    const key = 'Gothitelle|Synchro Shot';
    const same = (s: GameState) =>
      (s.players.player.hand = Array(s.players.bot.hand.length).fill(item));
    expect(dealt(attackWith(key, same))).toBe(printed(key) + 90);
    expect(dealt(attackWith(key, hand(item)))).toBe(printed(key));
  });
  it('Iron Boulder: nothing unless the hands are the same size', () => {
    const key = 'Iron Boulder|Adjusted Horn';
    const same = (s: GameState) =>
      (s.players.player.hand = Array(s.players.bot.hand.length).fill(item));
    expect(dealt(attackWith(key, same))).toBe(printed(key));
    expect(dealt(attackWith(key, hand(item)))).toBe(0);
  });
  it('Slowbro: 160 more with an empty hand', () => {
    const key = 'Slowbro|All Out';
    expect(dealt(attackWith(key))).toBe(printed(key) + 160);
    expect(dealt(attackWith(key, hand(item)))).toBe(printed(key));
  });
  it('Doublade: 60 for each Honedge, Doublade and Aegislash in hand', () => {
    const swords = ['Honedge', 'Doublade', 'Aegislash'].map((n) => named(n).id);
    expect(dealt(attackWith('Doublade|Weaponized Swords', hand(...swords, item)))).toBe(180);
  });
  it("Team Rocket's Kangaskhan ex: 100 more after a Team Rocket Supporter this turn", () => {
    const key = "Team Rocket's Kangaskhan ex|Wicked Impact";
    expect(
      dealt(attackWith(key, (s) => (s.turnFlags.supporterName = "Team Rocket's Ariana"))),
    ).toBe(printed(key) + 100);
    expect(dealt(attackWith(key, (s) => (s.turnFlags.supporterName = 'Iono')))).toBe(printed(key));
  });
});

describe('discarding from the hand', () => {
  it('Ceruledge and Decidueye discard Basic Energy, or do nothing', () =>
    eachRow(
      [
        ['Ceruledge|Infernal Slash', 4, 'Fire'],
        ['Decidueye|Power Shot', 1, 'Grass'],
      ] as const,
      (key, count, type) => {
        const ok = attackWith(key, hand(...Array(count + 1).fill(E(type))));
        expect(dealt(ok)).toBe(printed(key));
        expect(me(ok).hand).toHaveLength(1);
        expect(me(ok).discard.filter((id) => id === E(type))).toHaveLength(count);
        const short = attackWith(key, hand(...Array(count - 1).fill(E(type))));
        expect(dealt(short)).toBe(0);
        expect(me(short).hand).toHaveLength(count - 1);
      },
    ));

  it('Hydrapple: 6 Basic [G] Energy Knock Out the Defending Pokémon; 5 do nothing', () => {
    const ko = attackWith('Hydrapple|Hydra Breath', hand(...Array(6).fill(E('Grass'))));
    expect(ko.players.bot.discard).toContain(wall().id);
    const short = attackWith('Hydrapple|Hydra Breath', hand(...Array(5).fill(E('Grass'))));
    expect(short.players.bot.active?.card.id).toBe(wall().id);
    expect(me(short).hand).toHaveLength(5);
  });

  it('Mega Clefable ex: up to 4 Energy, chosen before the attack, 40 more each', () => {
    const key = 'Mega Clefable ex|Shooting Moons';
    const asked = attackWith(key, hand(...Array(5).fill(E('Fire')), item));
    expect(asked.pendingChoice).toMatchObject({ min: 0, max: 4 });
    expect(asked.pendingChoice!.options).toHaveLength(5); // the item isn't offered
    expect(choose(asked, [0, 1, 2, 3, 4])).toBe(asked);
    const two = choose(asked, [0, 3]);
    expect(dealt(two)).toBe(printed(key) + 80);
    expect(me(two).hand).toHaveLength(4);
    const none = choose(asked, []);
    expect(dealt(none)).toBe(printed(key));
    expect(me(none).hand).toHaveLength(6);
  });

  it("Team Rocket's Honchkrow: 60 for each Team Rocket Supporter discarded", () => {
    const key = "Team Rocket's Honchkrow|Rocket Feathers";
    const ariana = named("Team Rocket's Ariana").id;
    const asked = attackWith(key, hand(ariana, ariana, named('Ultra Ball').id));
    expect(asked.pendingChoice?.max).toBe(2);
    const both = choose(asked, [0, 1]);
    expect(dealt(both)).toBe(120);
    expect(me(both).hand).toEqual([named('Ultra Ball').id]);
    expect(dealt(choose(asked, [1]))).toBe(60);
    // The bot can't Knock Out the 900 HP wall, even in two attacks, so it keeps them.
    expect(dealt(applyAction(asked, chooseAction(asked, 'player')))).toBe(0);
  });

  it('Rocket Feathers without a Knock Out: the bot keeps an Ariana for next turn', () => {
    const [ariana, proton, archer, petrel] = ['Ariana', 'Proton', 'Archer', 'Petrel'].map(
      (n) => named(`Team Rocket's ${n}`).id,
    );
    const giovanni = named("Team Rocket's Giovanni").id;
    let prizes = 6;
    const left = (hp: number, prizeValue: number, ...ids: string[]) => {
      const asked = attackWith("Team Rocket's Honchkrow|Rocket Feathers", (s) => {
        hand(...ids)(s);
        s.players.bot.active!.card = { ...wall({ hp }), prizeValue };
        s.players.player.prizes = s.players.player.prizes.slice(0, prizes);
      });
      return me(applyAction(asked, chooseAction(asked, 'player'))).hand;
    };
    // 180 of 330 would take all three: 120, and she draws next turn.
    expect(left(330, 3, ariana, proton, archer)).toEqual([ariana]);
    // Another Supporter goes in her place, and a second Ariana too.
    expect(left(330, 3, ariana, ariana, proton, archer)).toEqual([ariana]);
    // Miracle Headset takes her back.
    expect(left(330, 3, ariana, proton, archer, named('Miracle Headset').id)).toHaveLength(1);
    // Giovanni goes in her place, but not near our last Prizes.
    expect(left(330, 3, ariana, giovanni, proton, archer)).toEqual([ariana]);
    prizes = 3;
    expect(left(330, 3, ariana, giovanni, proton, archer)).toEqual([ariana, giovanni]);
    prizes = 6;
    // The only Supporter against a 1-Prize Pokemon stays, and a Knock Out still takes her.
    expect(left(110, 1, ariana)).toEqual([ariana]);
    expect(left(180, 3, ariana, proton, petrel)).not.toContain(ariana);
  });

  it('the bot discards only what Knocks Out (Shooting Moons)', () => {
    const key = 'Mega Clefable ex|Shooting Moons';
    const asked = attackWith(key, (s) => {
      hand(...Array(4).fill(E('Fire')))(s);
      s.players.bot.active!.card = wall({ hp: printed(key) + 40 });
    });
    const done = applyAction(asked, chooseAction(asked, 'player'));
    expect(me(done).discard).toEqual([E('Fire')]); // one is enough (the hand also got a Prize card)
    const tough = attackWith(key, hand(...Array(4).fill(E('Fire'))));
    expect(me(applyAction(tough, chooseAction(tough, 'player'))).hand).toHaveLength(4);
  });

  it('Slowpoke: any number of cards, chosen after the attack', () => {
    const asked = attackWith('Slowpoke|All-You-Can-Yeet', hand(item, item, E('Fire')));
    expect(asked.pendingChoice?.max).toBe(3);
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 2] });
    expect(me(done).hand).toEqual([item]);
    expect(me(done).discard).toHaveLength(2);
  });
});

describe('Energy from the hand', () => {
  it('Alolan Exeggutor ex: any number of Basic Energy, one by one', () => {
    const asked = attackWith(
      'Alolan Exeggutor ex|Tropical Frenzy',
      hand(E('Fire'), E('Water'), item),
    );
    expect(asked.pendingAttach?.cards).toHaveLength(2);
    expect(asked.pendingAttach?.count).toBe('any');
    expect(me(asked).hand).toEqual([item]);
    const stop = applyAction(asked, { type: 'FinishAttach', player: 'player' });
    expect(me(stop).hand).toHaveLength(3);
  });

  it('Chansey: one Basic Energy', () => {
    const asked = attackWith('Chansey|Lucky Attachment', hand(E('Fire'), E('Water')));
    expect(asked.pendingAttach?.count).toBe('one');
    const before = me(asked).active!.energyCards.length;
    const done = applyAction(asked, {
      type: 'ResolveAttach',
      player: 'player',
      card: 1,
      target: 'active',
    });
    expect(me(done).active!.energyCards.length).toBe(before + 1);
    expect(me(done).hand).toEqual([E('Fire')]);
  });

  it('Gorebyss: attaching the [W] Energy in hand first raises the damage', () => {
    const key = 'Gorebyss|Crescendo Wave';
    const water = named('Gorebyss', 'Crescendo Wave')
      .attacks!.find((a) => a.name === 'Crescendo Wave')!
      .cost.filter((t) => t === 'Water').length;
    const asked = attackWith(key, hand(E('Water'), E('Fire'), E('Water')));
    expect(asked.pendingChoice).toMatchObject({ min: 0, max: 2 });
    expect(dealt(choose(asked, []))).toBe(30 * water);
    const one = choose(asked, [1]);
    expect(dealt(one)).toBe(30 * (water + 1));
    expect(me(one).hand).toEqual([E('Water'), E('Fire')]);
    expect(dealt(applyAction(asked, chooseAction(asked, 'player')))).toBe(30 * (water + 2));
  });
});

describe('back into the hand', () => {
  it('Combee Fade Out: Combee and its cards go to the hand', () => {
    const state = attackWith(
      'Combee|Fade Out',
      (s) => (s.players.player.bench = [makeMon(named('Solrock'))]),
    );
    expect(me(state).hand).toContain(named('Combee').id);
    expect(me(state).active?.card.name).not.toBe('Combee');
  });

  it("Team Rocket's Crobat ex: back to the hand when chosen, its Energy discarded", () => {
    const key = "Team Rocket's Crobat ex|Assassin's Return";
    const bench = (s: GameState) => (s.players.player.bench = [makeMon(named('Solrock'))]);
    const yes = attackWith(key, bench, true);
    expect(me(yes).hand).toContain(named("Team Rocket's Crobat ex").id);
    expect(
      me(yes).hand.some((id) => CARD_LIST.find((c) => c.id === id)?.supertype === 'Energy'),
    ).toBe(false);
    expect(me(yes).discard.length).toBeGreaterThan(0);
    const no = attackWith(key, bench, false);
    expect(me(no).active?.card.name).toBe("Team Rocket's Crobat ex");
  });

  it('Shiftry: an attached Energy into the hand', () => {
    const asked = attackWith('Shiftry|Energy Loop');
    const before = me(asked).active!.energyCards.length;
    const done = asked.pendingChoice
      ? applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0] })
      : asked;
    expect(me(done).active!.energyCards.length).toBe(before - (asked.pendingChoice ? 1 : 0));
    expect(me(done).hand.length).toBe(1);
  });

  it('Volcanion: 2 [R] Energy into the hand', () => {
    const asked = attackWith('Volcanion|Backfire', (s) =>
      s.players.player.active!.energyCards.push(E('Fire'), E('Fire'), E('Fire')),
    );
    const fires = (s: GameState) =>
      me(s).active!.energyCards.filter((id) => id === E('Fire')).length;
    const done = asked.pendingChoice
      ? applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] })
      : asked;
    expect(me(done).hand.filter((id) => id === E('Fire'))).toHaveLength(2);
    expect(fires(done)).toBe(fires(asked) - (asked.pendingChoice ? 2 : 0));
  });

  it('Mega Greninja ex: a [W] Energy to the hand for 80 more', () => {
    const key = 'Mega Greninja ex|Ninja Spinner';
    const yes = attackWith(key, undefined, true);
    expect(dealt(yes)).toBe(printed(key) + 80);
    expect(me(yes).hand).toEqual([E('Water')]);
    expect(dealt(attackWith(key, undefined, false))).toBe(printed(key));
  });

  it('Zarude: all its Energy to the hand for 80 more', () => {
    const key = 'Zarude|Jungle Whip';
    const yes = attackWith(key, undefined, true);
    expect(dealt(yes)).toBe(printed(key) + 80);
    expect(me(yes).active!.energyCards).toEqual([]);
  });
});

describe('from the discard pile', () => {
  it('Dedenne: a Trainer card', () => {
    const state = attackWith(
      'Dedenne|Electromagnetic Sonar',
      (s) => (s.players.player.discard = [item, E('Fire')]),
    );
    expect(me(state).hand).toEqual([item]);
  });
  it('Iron Leaves: up to 2 Pokémon', () => {
    const solrock = named('Solrock').id;
    const asked = attackWith(
      'Iron Leaves|Recovery Net',
      (s) => (s.players.player.discard = [solrock, solrock, solrock, item]),
    );
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] });
    expect(me(done).hand).toEqual([solrock, solrock]);
  });
});
