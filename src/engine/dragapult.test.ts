import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { handLockReason } from './lasting';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { chooseAction, runBotSearch } from '../ai/bot';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { GameState, PlayerId } from './types';

const turnState = (): GameState => {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  state.players.player.hand = [];
  return state;
};
const mon = (name: string, overrides = {}) => makeMon(named(name), overrides);
const energy = (type: Parameters<typeof basicEnergyOf>[0]) => basicEnergyOf(type)!.id;
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const choose = (state: GameState, picks: number[], player: PlayerId = 'player') =>
  applyAction(state, { type: 'ResolveChoice', player, picks });
const attack = (state: GameState, name: string, player: PlayerId = 'player'): GameState => {
  const card = state.players[player].active!.card;
  return applyAction(state, {
    type: 'Attack',
    player,
    attackIndex: card.attacks!.findIndex((a) => a.name === name),
  });
};
const TANK = CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340 && !c.weakness)!;
const filler = (n: number) => Array.from({ length: n }, () => named('Shaymin').id);

describe('Phantom Dive', () => {
  const setup = (benchCount: number) => {
    let state = withActive(
      turnState(),
      'player',
      mon('Dragapult ex', { energyCards: [energy('Fire'), energy('Psychic')] }),
    );
    state = withActive(state, 'bot', mon('Solrock'));
    return withBench(
      state,
      'bot',
      Array.from({ length: benchCount }, () => mon('Lunatone')),
    );
  };

  it('does 200 and then asks, one counter at a time, where the 6 counters go', () => {
    let state = setup(2);
    state.players.bot.active = mon('Empoleon ex');
    state = attack(state, 'Phantom Dive');
    expect(state.players.bot.active?.damageCounters).toBe(20);
    let asked = 0;
    while (state.pendingChoice) {
      asked += 1;
      state = choose(state, [asked % 2]); // alternate between the two Benched Pokémon
    }
    expect(asked).toBe(6);
    const [a, b] = state.players.bot.bench.map((p) => p.damageCounters);
    expect(a + b).toBe(6);
    expect(a).toBe(3);
  });

  it('puts all 6 counters on a lone Benched Pokémon without asking, and Knocks It Out', () => {
    let state = setup(1);
    state.players.bot.active = mon('Empoleon ex');
    state.players.bot.bench = [mon('Budew')]; // 30 HP: 6 counters is enough
    state = attack(state, 'Phantom Dive');
    expect(state.pendingChoice).toBeNull();
    expect(state.players.bot.bench).toHaveLength(0);
  });

  it('lets all 6 counters go on one 30 HP Pokémon; it is Knocked Out only when the attack has fully resolved', () => {
    let state = setup(0);
    state.players.bot.active = mon('Empoleon ex');
    state.players.bot.bench = [mon('Budew'), mon('Lunatone')]; // Budew has 30 HP
    state = attack(state, 'Phantom Dive');
    for (let i = 0; i < 5; i += 1) {
      state = choose(state, [0]); // always Budew
      expect(state.players.bot.bench[0].card.name).toBe('Budew'); // still in play at 0 HP and beyond
    }
    expect(state.players.bot.bench[0].damageCounters).toBe(5);
    state = choose(state, [0]);
    expect(state.pendingChoice).toBeNull();
    expect(state.players.bot.bench.map((p) => p.card.name)).toEqual(['Lunatone']);
  });

  it('takes the Prize cards for the Active and Benched Knock Outs together', () => {
    let state = setup(0);
    state.players.bot.active = mon('Alakazam', { damageCounters: 0 }); // 140 HP: the 200 Knocks it Out
    state.players.bot.bench = [mon('Budew'), mon('Lunatone')];
    const prizes = state.players.player.prizes.length;
    state = attack(state, 'Phantom Dive');
    // The Active Pokémon is not Knocked Out while counters are still being placed
    expect(state.players.bot.active?.card.name).toBe('Alakazam');
    expect(state.players.player.prizes).toHaveLength(prizes);
    for (let i = 0; i < 6; i += 1) state = choose(state, [0]);
    expect(state.players.player.prizes).toHaveLength(prizes - 2); // Alakazam (1) + Budew (1)
    expect(state.players.bot.active).toBeNull();
  });

  it('Battle Cage stops the counters', () => {
    let state = setup(1);
    state.players.bot.active = mon('Empoleon ex');
    state.stadium = named('Battle Cage').id;
    state.stadiumOwner = 'bot';
    state = attack(state, 'Phantom Dive');
    expect(state.players.bot.bench[0].damageCounters).toBe(0);
  });
});

describe('Munkidori', () => {
  it('Mind Bend does 60 and Confuses the Defending Pokémon', () => {
    let state = withActive(
      turnState(),
      'player',
      mon('Munkidori', { energyCards: [energy('Psychic'), energy('Psychic')] }),
    );
    state = withActive(state, 'bot', mon('Solrock'));
    state = attack(state, 'Mind Bend');
    expect(state.players.bot.active?.status).toContain('Confused');
  });

  const adrena = (state: GameState) =>
    applyAction(state, { type: 'UseAbility', player: 'player', target: 0, abilityIndex: 0 });

  // One damaged Pokémon of yours is picked automatically; two targets make the click matter.
  const setupAdrena = (counters: number, bot = [mon('Lunatone')]) => {
    let state = withActive(turnState(), 'player', mon('Solrock', { damageCounters: counters }));
    state = withBench(state, 'player', [mon('Munkidori', { energyCards: [energy('Darkness')] })]);
    state = withActive(state, 'bot', mon('Empoleon ex'));
    return withBench(state, 'bot', bot);
  };

  it('Adrena-Brain: each click on an opposing Pokémon moves 10 damage, up to 30', () => {
    let state = adrena(setupAdrena(5));
    expect(state.pendingChoice?.handler).toBe('adrenaTarget');
    expect(state.pendingChoice?.min).toBe(1); // at least 10
    state = choose(state, [0]); // click the Active Empoleon
    expect(state.players.player.active?.damageCounters).toBe(4);
    expect(state.players.bot.active?.damageCounters).toBe(1);
    expect(state.pendingChoice?.min).toBe(0); // Done is now allowed
    state = choose(state, [0]);
    state = choose(state, [0]);
    expect(state.players.player.active?.damageCounters).toBe(2);
    expect(state.players.bot.active?.damageCounters).toBe(3);
    expect(state.pendingChoice).toBeNull(); // 30 is the limit
  });

  it('asks which of your damaged Pokémon first when there are several', () => {
    let state = setupAdrena(3);
    state.players.player.bench[0].damageCounters = 2;
    state = adrena(state);
    expect(state.pendingChoice?.handler).toBe('adrenaSource');
    state = choose(state, [1]); // Munkidori itself (2 counters)
    state = choose(state, [0]);
    state = choose(state, [0]);
    expect(state.players.player.bench[0].damageCounters).toBe(0);
    expect(state.pendingChoice).toBeNull(); // it only had 20 to move
  });

  it('can stop early with Done, and is limited by the damage the Pokémon has', () => {
    let state = adrena(setupAdrena(5));
    state = choose(state, [0]);
    state = choose(state, []); // Done after 10
    expect(state.players.player.active?.damageCounters).toBe(4);
    expect(state.pendingChoice).toBeNull();
    let two = adrena(setupAdrena(2));
    two = choose(two, [0]);
    two = choose(two, [0]);
    expect(two.players.player.active?.damageCounters).toBe(0);
    expect(two.pendingChoice).toBeNull(); // only 20 was there to move
  });

  it('moves all of it to 1 opposing Pokémon: after the first click only that one can be clicked', () => {
    let state = adrena(setupAdrena(3));
    expect(state.pendingChoice?.options).toHaveLength(2); // the Active and the Benched Lunatone
    state = choose(state, [1]); // Benched Lunatone
    expect(state.pendingChoice?.options).toEqual([{ kind: 'pokemon', owner: 'bot', slot: 0 }]);
    state = choose(state, [0]);
    state = choose(state, [0]);
    expect(state.players.bot.active?.damageCounters).toBe(0);
    expect(state.players.bot.bench[0].damageCounters).toBe(3);
  });

  it('Battle Cage stops the counters landing on a Benched Pokémon, but the damage is still healed', () => {
    let state = setupAdrena(3);
    state.stadium = named('Battle Cage').id;
    state.stadiumOwner = 'bot';
    state = adrena(state);
    state = choose(state, [1]); // the Benched Lunatone
    expect(state.players.player.active?.damageCounters).toBe(2);
    expect(state.players.bot.bench[0].damageCounters).toBe(0);
  });

  it('needs Darkness Energy on Munkidori and a damaged Pokémon of yours', () => {
    let state = withActive(turnState(), 'player', mon('Solrock', { damageCounters: 5 }));
    state = withBench(state, 'player', [mon('Munkidori', { energyCards: [energy('Psychic')] })]);
    expect(adrena(state)).toBe(state);
    state = withBench(withActive(turnState(), 'player', mon('Solrock')), 'player', [
      mon('Munkidori', { energyCards: [energy('Darkness')] }),
    ]);
    expect(adrena(state)).toBe(state);
  });
});

describe('Drakloak: Recon Directive', () => {
  it('looks at the top 2, puts 1 in hand and the other on the bottom', () => {
    let state = withActive(turnState(), 'player', mon('Drakloak', { turnPlayed: 1 }));
    state.players.player.deck = [named('Abra').id, named('Solrock').id, ...filler(5)];
    state = applyAction(state, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: 0,
    });
    expect(state.pendingSearch?.scope).toEqual({ kind: 'top', count: 2 });
    state = applyAction(state, { type: 'ResolveSearch', player: 'player', picks: [1] });
    expect(state.players.player.hand.map((id) => CARD_DB[id].name)).toEqual(['Solrock']);
    expect(state.players.player.deck.at(-1)).toBe(named('Abra').id);
    expect(state.players.player.deck).toHaveLength(6);
  });
});

describe('Budew: Itchy Pollen', () => {
  it('stops the opponent playing Items during their next turn only', () => {
    let state = withActive(turnState(), 'player', mon('Budew'));
    state = withActive(state, 'bot', mon('Empoleon ex'));
    state = attack(state, 'Itchy Pollen');
    expect(handLockReason(state, 'bot', 'Item')).toMatch(/Itchy Pollen/); // the turn passed to the bot
    // bot's turn
    const hammer = named('Crushing Hammer').id;
    state = withHand(state, 'bot', [hammer]);
    expect(chooseAction(state, 'bot')).not.toEqual({
      type: 'UseTrainer',
      player: 'bot',
      cardId: hammer,
    });
    const blocked = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: hammer });
    expect(blocked).toBe(state);
  });
});

describe('Dunsparce: Dig', () => {
  const dig = (flip: 'heads' | 'tails') => {
    let state = withActive(
      turnState(),
      'player',
      makeMon(named('Dunsparce', 'Dig'), { energyCards: [energy('Fire'), energy('Fire')] }),
    );
    state = withActive(state, 'bot', mon('Empoleon ex'));
    state.rngState = rngFor(flip);
    return attack(state, 'Dig');
  };

  it('on heads prevents all damage and effects of attacks to it during the opponent’s next turn', () => {
    const state = dig('heads');
    expect(state.players.player.active?.effects?.map((e) => e.kind)).toEqual(['preventAll']);
    const attackerCard = named('Solrock');
    let next = structuredClone(state);
    next = applyAction(next, { type: 'EndTurn', player: 'player' });
    next = runBotSearch(next);
    next = withActive(
      next,
      'bot',
      makeMon(attackerCard, { energyCards: [energy('Fighting'), energy('Fighting')] }),
    );
    const before = next.players.player.active!.damageCounters;
    next = attack(next, attackerCard.attacks![0].name, 'bot');
    expect(next.players.player.active?.damageCounters).toBe(before);
  });

  it('on tails does nothing special', () => {
    expect(dig('tails').players.player.active?.effects ?? []).toEqual([]);
  });
});

describe('Dudunsparce ex', () => {
  it('Tenacious Tail does 60 for each opposing Pokémon ex in play (Bench too)', () => {
    let state = withActive(
      turnState(),
      'player',
      mon('Dudunsparce ex', { energyCards: [energy('Fire')] }),
    );
    state = withActive(state, 'bot', mon('Empoleon ex'));
    state = withBench(state, 'bot', [mon('Meowth ex'), mon('Solrock')]);
    state = attack(state, 'Tenacious Tail');
    expect(state.players.bot.active?.damageCounters).toBe(12);
  });

  it('Destructive Drill ignores effects on the Defending Pokémon but Weakness still applies', () => {
    const e = [energy('Fire'), energy('Fire'), energy('Fire')];
    let state = withActive(turnState(), 'player', mon('Dudunsparce ex', { energyCards: e }));
    const target = makeMon(TANK);
    target.effects = [
      { kind: 'damageReduction', amount: 30, source: 'test', from: 1, until: 99 },
      { kind: 'preventAll', source: 'test', from: 1, until: 99 },
    ];
    state = withActive(state, 'bot', target);
    state = attack(state, 'Destructive Drill');
    expect(state.players.bot.active?.damageCounters).toBe(15);
  });
});

describe('Crushing Hammer and Rosa’s Encouragement', () => {
  it('Crushing Hammer discards an Energy on heads, nothing on tails', () => {
    const hammer = named('Crushing Hammer').id;
    const base = withActive(withHand(turnState(), 'player', [hammer]), 'player', mon('Abra'));
    const fire = energy('Fire');
    let heads = withActive(base, 'bot', mon('Solrock', { energyCards: [fire, fire] }));
    heads.rngState = rngFor('heads');
    heads = choose(play(heads, hammer), [0]);
    expect(heads.players.bot.active?.energyCards).toHaveLength(1);
    expect(heads.players.bot.discard).toContain(fire);
    let tails = withActive(base, 'bot', mon('Solrock', { energyCards: [fire, fire] }));
    tails.rngState = rngFor('tails');
    tails = play(tails, hammer);
    expect(tails.players.bot.active?.energyCards).toHaveLength(2);
    expect(tails.pendingChoice).toBeNull();
  });

  it('Rosa’s Encouragement needs more Prize cards than the opponent, then attaches up to 2 Energy to a Stage 2', () => {
    const rosa = named("Rosa's Encouragement").id;
    const fire = energy('Fire');
    let state = withActive(withHand(turnState(), 'player', [rosa]), 'player', mon('Dragapult ex'));
    state.players.player.discard = [fire, fire, named('Abra').id];
    state.players.player.prizes = filler(4);
    state.players.bot.prizes = filler(4);
    expect(play(state, rosa)).toBe(state); // not more Prizes
    state.players.player.prizes = filler(5);
    state = play(state, rosa);
    state = choose(state, [0, 1]);
    expect(state.players.player.active?.energyCards).toEqual([fire, fire]);
    expect(state.players.player.discard).toEqual(
      [named('Abra').id, rosa].filter((id) => id !== rosa).concat(rosa),
    );
  });
});

describe('Risky Ruins', () => {
  const ruins = (state: GameState): GameState => {
    const copy = structuredClone(state);
    copy.stadium = named('Risky Ruins').id;
    copy.stadiumOwner = 'bot';
    return copy;
  };

  it('puts 2 damage counters on a Basic non-Darkness Pokémon put onto the Bench', () => {
    const solrock = named('Solrock').id;
    let state = ruins(
      withActive(withHand(turnState(), 'player', [solrock]), 'player', mon('Abra')),
    );
    state = applyAction(state, { type: 'PlayBasicToBench', player: 'player', cardId: solrock });
    expect(state.players.player.bench[0].damageCounters).toBe(2);
  });

  it('does not hurt Darkness Pokémon, and applies to Poffin too', () => {
    const darkId = [...Object.values(CARD_DB)].find(
      (c) =>
        c.supertype === 'Pokemon' && c.type === 'Darkness' && (c.subtypes ?? []).includes('Basic'),
    )!.id;
    let state = ruins(withActive(withHand(turnState(), 'player', [darkId]), 'player', mon('Abra')));
    state = applyAction(state, { type: 'PlayBasicToBench', player: 'player', cardId: darkId });
    expect(state.players.player.bench[0].damageCounters).toBe(0);

    const poffin = named('Buddy-Buddy Poffin').id;
    state = ruins(withActive(withHand(turnState(), 'player', [poffin]), 'player', mon('Abra')));
    state.players.player.deck = [named('Abra').id, ...filler(3)];
    state = play(state, poffin);
    state = applyAction(state, { type: 'ResolveSearch', player: 'player', picks: [0] });
    expect(state.players.player.bench[0].damageCounters).toBe(2);
  });
});

describe('coin flips are recorded for the board to animate', () => {
  it('keeps every logged flip in order', () => {
    let state = withActive(
      turnState(),
      'player',
      makeMon(named('Dunsparce', 'Dig'), { energyCards: [energy('Fire'), energy('Fire')] }),
    );
    state = withActive(state, 'bot', mon('Empoleon ex'));
    state.rngState = rngFor('heads');
    state = attack(state, 'Dig');
    expect(state.coinFlips).toEqual(['heads']);
  });
});
