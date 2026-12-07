import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState } from '../engine/types';
import { chooseAction } from './bot';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const supporters = (...names: string[]) => names.map((n) => id(`Team Rocket's ${n}`));

/** A deck with these cards in it, deep enough to draw and search from. */
const deep = (cards: string[]) => [...cards, ...Array<string>(8).fill(id('Solrock'))];

/** The bot's turn with a powered Honchkrow, against `theirs` Active and Bench. */
function table(hand: string[], theirs: string, bench: string[] = ['Solrock']): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: "Rocket's Honchkrow" };
  const krow = makeMon(named("Team Rocket's Honchkrow"), {
    energyCards: [id("Team Rocket's Energy")],
  });
  state = withActive(state, 'bot', krow);
  state = withBench(state, 'bot', [makeMon(named("Team Rocket's Murkrow"))]);
  state = withActive(state, 'player', makeMon(named(theirs)));
  state = withBench(
    state,
    'player',
    bench.map((n) => makeMon(named(n))),
  );
  return withHand(state, 'bot', hand);
}

/** The bot's moves until its turn ends. */
function play(state: GameState): GameState {
  for (let i = 0; i < 30 && state.turn === 'bot' && state.phase === 'main'; i += 1) {
    const next = applyAction(state, chooseAction(state, 'bot'));
    if (next === state) throw new Error('refused move');
    state = next;
  }
  return state;
}

describe("Rocket's Honchkrow bot", () => {
  it('discards for two hits when it cannot Knock Out, Proton first', () => {
    const done = play(
      table(supporters('Proton', 'Proton', 'Proton', 'Proton', 'Giovanni'), 'Mega Lucario ex', []),
    );
    // One Proton is the turn's Supporter. 340 HP, 4 left: 3 x 60 = 180 is half, and Giovanni is kept.
    expect(done.players.player.active!.damageCounters).toBe(18);
    expect(done.players.bot.hand).toContain(id("Team Rocket's Giovanni"));
  });

  it('gusts with Giovanni for a Knock Out', () => {
    const state = table(supporters('Giovanni', 'Proton', 'Proton'), 'Mega Lucario ex', ['Riolu']);
    // Giovanni switches our Active too: a second powered Honchkrow takes over.
    state.players.bot.bench = [structuredClone(state.players.bot.active!)];
    state.players.bot.bench[0].instanceId = 'second';
    expect(play(state).players.player.discard).toContain(id('Riolu'));
  });

  it('fetches Giovanni with Transceiver for a gust Knock Out', () => {
    const state = table(
      [id("Team Rocket's Transceiver"), ...supporters('Proton', 'Proton', 'Proton')],
      'Mega Lucario ex',
      ['Riolu'],
    );
    state.players.bot.bench = [structuredClone(state.players.bot.active!)];
    state.players.bot.bench[0].instanceId = 'second';
    state.players.bot.deck = deep(supporters('Ariana', 'Giovanni'));
    expect(play(state).players.player.discard).toContain(id('Riolu'));
  });

  it('counts the Supporter Transceiver can fetch toward a Knock Out', () => {
    // 110 HP: 2 cards. One is held, Transceiver brings the second.
    const state = table([id("Team Rocket's Transceiver"), ...supporters('Proton')], 'Solrock');
    state.turnFlags.supporterPlayed = true;
    state.players.bot.deck = deep(supporters('Petrel'));
    expect(play(state).players.player.discard).toContain(id('Solrock'));
  });

  it('plays Roto-Stick first when it could make a Knock Out', () => {
    const state = table([id('Roto-Stick'), ...supporters('Proton')], 'Solrock');
    state.players.bot.deck = supporters('Petrel', 'Archer', ...Array(8).fill('Proton'));
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id('Roto-Stick'),
    });
  });

  it('counts Brave Bangle in a Giovanni Knock Out', () => {
    // 210 HP: 3 cards do 180, Bangle makes it 210.
    const state = table(
      [id('Brave Bangle'), ...supporters('Giovanni', 'Proton', 'Proton', 'Proton')],
      'Mega Lucario ex',
      ['Fezandipiti ex'],
    );
    state.players.bot.bench = [structuredClone(state.players.bot.active!)];
    state.players.bot.bench[0].instanceId = 'second';
    expect(play(state).players.player.discard).toContain(id('Fezandipiti ex'));
  });

  it('plays Ariana before Transceiver and Roto-Stick', () => {
    const state = table(
      [id("Team Rocket's Transceiver"), id('Roto-Stick'), ...supporters('Ariana', 'Proton')],
      'Solrock',
    );
    state.players.bot.deck = supporters('Petrel', 'Archer', ...Array(8).fill('Proton'));
    // A third Pokemon, or Proton would be this turn's Supporter.
    state.players.bot.bench.push(makeMon(named("Team Rocket's Murkrow")));
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id("Team Rocket's Ariana"),
    });
  });

  it('puts Proton ahead of Ariana early with fewer than 3 Pokemon', () => {
    const state = table(supporters('Ariana', 'Proton'), 'Solrock');
    state.players.bot.deck = [
      ...supporters('Petrel', 'Archer', ...Array(8).fill('Proton')),
      id("Team Rocket's Murkrow"),
    ];
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id("Team Rocket's Proton"),
    });
  });

  it('attaches the Energy that stays, and Ignition only to hit', () => {
    const bare = (hand: string[], active: string) =>
      withActive(table(hand, 'Mega Lucario ex'), 'bot', makeMon(named(active)));
    // Ignition first in hand: a Basic still gets Rocket's Energy.
    const early = play(
      bare([id('Ignition Energy'), id("Team Rocket's Energy")], "Team Rocket's Murkrow"),
    );
    expect(early.players.bot.hand).toContain(id('Ignition Energy'));
    expect(early.players.bot.hand).not.toContain(id("Team Rocket's Energy"));
    // No Supporter to discard: Rocket Feathers would do nothing, so Ignition stays.
    const dry = play(bare([id('Ignition Energy')], "Team Rocket's Honchkrow"));
    expect(dry.players.bot.hand).toContain(id('Ignition Energy'));
  });

  it('leaves Articuno and, with no Murkrow left, Proton alone', () => {
    const murkrow = makeMon(named("Team Rocket's Murkrow"), {
      energyCards: [id("Team Rocket's Energy")],
    });
    const state = withActive(table([], 'Mega Lucario ex'), 'bot', murkrow);
    // (A closed list, so no Veil target: the filler deck holds Abra.)
    delete state.deckLists;
    // A third Pokemon: on a thin board both are worth having.
    state.players.bot.bench.push(makeMon(named("Team Rocket's Murkrow")));
    state.players.bot.deck = [
      ...supporters('Proton', 'Ariana'),
      id("Team Rocket's Porygon"),
      id("Team Rocket's Articuno"),
    ];
    const taken = (from: GameState, ask: Action) => {
      const asked = applyAction(from, ask);
      const action = chooseAction(asked, 'bot');
      if (action.type !== 'ResolveSearch') throw new Error(action.type);
      return action.picks.map((i) => asked.players.bot.deck[i]);
    };
    const [proton] = supporters('Proton');
    expect(
      taken(withHand(state, 'bot', [proton]), {
        type: 'UseTrainer',
        player: 'bot',
        cardId: proton,
      }),
    ).toEqual([id("Team Rocket's Porygon")]);
    expect(taken(state, { type: 'Attack', player: 'bot', attackIndex: 0 })).toEqual(
      supporters('Ariana'),
    );
    // Petrel is the Supporter, not a Proton with no Murkrow to find.
    const done = play(withHand(state, 'bot', supporters('Proton', 'Petrel')));
    expect(done.players.bot.discard).toContain(supporters('Petrel')[0]);
  });

  it('benches Articuno against anyone, before Ariana draws', () => {
    const state = table([id("Team Rocket's Articuno"), ...supporters('Ariana')], 'Solrock');
    delete state.deckLists;
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'PlayBasicToBench',
      cardId: id("Team Rocket's Articuno"),
    });
  });

  it('keeps a Supporter instead of Deceit, with the Energy on the Bench', () => {
    const state = withActive(
      table([id("Team Rocket's Energy"), ...supporters('Archer')], 'Solrock'),
      'bot',
      makeMon(named("Team Rocket's Murkrow")),
    );
    state.players.bot.deck = deep(supporters('Proton', 'Ariana'));
    const done = play(state);
    expect(done.players.bot.active!.energyCards).toEqual([]);
    expect(done.players.bot.bench[0].energyCards).toEqual([id("Team Rocket's Energy")]);
    expect(done.players.bot.hand).toEqual(supporters('Archer'));
  });

  it('holds Roto-Stick and Transceiver on a turn with no attack', () => {
    const items = [id('Roto-Stick'), id("Team Rocket's Transceiver")];
    const state = withActive(
      table([...items, ...supporters('Giovanni')], 'Solrock', []),
      'bot',
      makeMon(named("Team Rocket's Porygon")),
    );
    state.players.bot.deck = deep(supporters('Petrel', 'Archer'));
    state.turnFlags.supporterPlayed = true;
    expect(play(state).players.bot.hand).toEqual(expect.arrayContaining(items));
  });

  it('takes the last Bench space for the first Articuno, then Porygon', () => {
    const state = table([id("Team Rocket's Porygon"), id("Team Rocket's Articuno")], 'Solrock');
    const murkrow = () => makeMon(named("Team Rocket's Murkrow"));
    state.players.bot.bench = [murkrow(), murkrow(), murkrow(), murkrow()];
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: id("Team Rocket's Articuno") });
    state.players.bot.bench[3] = makeMon(named("Team Rocket's Articuno"));
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: id("Team Rocket's Porygon") });
  });

  it('takes Ariana back first with Miracle Headset', () => {
    const state = table([id('Miracle Headset')], 'Solrock');
    state.players.bot.discard = supporters('Proton', 'Petrel', 'Ariana');
    const asked = applyAction(state, {
      type: 'UseTrainer',
      player: 'bot',
      cardId: id('Miracle Headset'),
    });
    const done = applyAction(asked, chooseAction(asked, 'bot'));
    expect(done.players.bot.hand).toContain(supporters('Ariana')[0]);
  });

  it('gusts the Pokemon least able to attack when there is no Knock Out', () => {
    const state = table(supporters('Giovanni'), 'Solrock', ['Mega Lucario ex', 'Mega Lucario ex']);
    state.players.player.bench[0].energyCards = [id('Fighting Energy'), id('Fighting Energy')];
    const bare = state.players.player.bench[1].instanceId;
    let at = applyAction(state, {
      type: 'UseTrainer',
      player: 'bot',
      cardId: supporters('Giovanni')[0],
    });
    while (at.pendingChoice) at = applyAction(at, chooseAction(at, 'bot'));
    expect(at.players.player.active!.instanceId).toBe(bare);
  });

  it('fetches Poke Pad with Petrel when a lone Pokemon has no Basic to join it', () => {
    const state = table(supporters('Petrel'), 'Solrock');
    state.players.bot.bench = [];
    state.players.bot.deck = deep([id("Team Rocket's Factory"), id('Poké Pad')]);
    const asked = applyAction(state, {
      type: 'UseTrainer',
      player: 'bot',
      cardId: supporters('Petrel')[0],
    });
    expect(chooseAction(asked, 'bot')).toMatchObject({ picks: [1] });
    // And the Poke Pad takes a Basic, not the Honchkrow.
    state.players.bot.deck = deep([id("Team Rocket's Honchkrow"), id("Team Rocket's Murkrow")]);
    const pad = applyAction(withHand(state, 'bot', [id('Poké Pad')]), {
      type: 'UseTrainer',
      player: 'bot',
      cardId: id('Poké Pad'),
    });
    expect(chooseAction(pad, 'bot')).toMatchObject({ picks: [1] });
  });

  it("uses Transceiver when the Supporters in hand cannot be this turn's", () => {
    const state = withActive(
      table([id("Team Rocket's Transceiver"), ...supporters('Giovanni')], 'Solrock', []),
      'bot',
      makeMon(named("Team Rocket's Murkrow")),
    );
    state.players.bot.deck = deep(supporters('Ariana'));
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: id("Team Rocket's Transceiver"),
    });
  });

  it('attaches for Hammer In only when it takes a Knock Out', () => {
    // 100 damage: enough for Riolu, not for Mega Lucario ex.
    const ignition = id('Ignition Energy');
    expect(play(table([ignition], 'Riolu')).players.player.discard).toContain(id('Riolu'));
    expect(play(table([ignition], 'Mega Lucario ex')).players.bot.hand).toContain(ignition);
  });

  it('holds Brave Bangle until Ariana is about to draw', () => {
    const bangle = id('Brave Bangle');
    expect(play(table([bangle], 'Solrock')).players.bot.hand).toContain(bangle);
    const state = table([bangle, ...supporters('Ariana')], 'Solrock');
    state.players.bot.deck = deep([]);
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'AttachTool',
      target: 'active',
    });
  });

  it('dumps spare Supporters on a multi-Prize wall it cannot take in two, to draw more with Ariana', () => {
    const state = table(supporters('Petrel', 'Ariana'), 'Mega Lucario ex', []);
    state.players.bot.deck = deep(supporters('Giovanni', 'Ariana'));
    state.turnFlags.supporterPlayed = true;
    const done = play(state);
    expect(done.players.bot.hand).toEqual(supporters('Ariana'));
    expect(done.players.player.active!.damageCounters).toBe(6);
  });

  it('finishes with Porygon2 found through Petrel, drawing for a Bangle when just short', () => {
    // R Command: 20 per Rocket Supporter in the discard pile, Petrel included, against 340 HP.
    const finish = (discarded: number, extra: string[]) => {
      const state = withActive(
        table([...supporters('Petrel'), id('Ignition Energy')], 'Mega Lucario ex', ['Solrock']),
        'bot',
        makeMon(named("Team Rocket's Porygon")),
      );
      state.players.bot.discard = Array(discarded).fill(supporters('Archer')[0]);
      state.players.bot.prizes = state.players.bot.prizes.slice(0, 2);
      state.players.bot.deck = [id('Poké Pad'), id("Team Rocket's Porygon2"), ...extra];
      state.stadium = id("Team Rocket's Factory");
      state.stadiumOwner = 'bot';
      return play(state).winner;
    };
    expect(finish(16, [])).toBe('bot'); // 340
    expect(finish(15, [id('Brave Bangle'), id('Brave Bangle')])).toBe('bot'); // 320 + 30
  });

  it("keeps Team Rocket's Energy off Porygon", () => {
    const state = withActive(
      table([id("Team Rocket's Energy")], 'Solrock'),
      'bot',
      makeMon(named("Team Rocket's Porygon")),
    );
    state.players.bot.bench = [];
    expect(play(state).players.bot.hand).toContain(id("Team Rocket's Energy"));
  });

  it('with no Energy, evolves on the Bench and holds Brave Bangle', () => {
    const state = withActive(
      table([id("Team Rocket's Honchkrow"), id('Brave Bangle')], 'Solrock'),
      'bot',
      makeMon(named("Team Rocket's Murkrow")),
    );
    state.players.bot.deck = [];
    const { active, bench } = play(state).players.bot;
    expect([active!.card.name, active!.tools]).toEqual(["Team Rocket's Murkrow", []]);
    expect([bench[0].card.name, bench[0].tools]).toEqual(["Team Rocket's Honchkrow", []]);
  });

  it('holds Honchkrow, and keeps a charged Murkrow back at promotion', () => {
    const krow = id("Team Rocket's Honchkrow");
    const charged = () =>
      makeMon(named("Team Rocket's Murkrow"), { energyCards: [id("Team Rocket's Energy")] });
    const state = withActive(table([krow], 'Solrock'), 'bot', charged());
    state.players.bot.bench = [makeMon(named("Team Rocket's Articuno"))];
    state.players.bot.deck = [];
    expect(play(state).players.bot.hand).toContain(krow);

    const fallen = table([], 'Solrock');
    fallen.players.bot.active = null;
    fallen.players.bot.bench = [charged(), makeMon(named("Team Rocket's Articuno"))];
    fallen.phase = 'promotion';
    fallen.pendingPromotions = ['bot'];
    expect(chooseAction(fallen, 'bot')).toMatchObject({ type: 'Promote', benchIndex: 1 });
  });

  it('plays Proton before Poke Pad or Night Stretcher', () => {
    const state = table(
      [id('Poké Pad'), id('Night Stretcher'), ...supporters('Proton')],
      'Solrock',
    );
    state.players.bot.deck = deep([id("Team Rocket's Murkrow"), id("Team Rocket's Murkrow")]);
    state.players.bot.discard = [id("Team Rocket's Murkrow")];
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: supporters('Proton')[0] });
  });

  it('keeps a Porygon on the Bench, and brings it up as Porygon2 with Giovanni', () => {
    const state = table(
      [...supporters('Giovanni'), id('Ignition Energy'), id('Poké Pad')],
      'Solrock',
      ['Mega Lucario ex'],
    );
    state.players.bot.bench = [makeMon(named("Team Rocket's Porygon"))];
    state.players.bot.deck = [id("Team Rocket's Porygon2")];
    state.players.bot.discard = Array(17).fill(supporters('Archer')[0]);
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 3);
    state.players.bot.active = makeMon(named("Team Rocket's Murkrow"));
    expect(play(state).winner).toBe('bot'); // 18 x 20 = 360 on the gusted 340 HP

    const fallen = table([], 'Solrock');
    fallen.players.bot.bench = [
      makeMon(named("Team Rocket's Porygon")),
      makeMon(named("Team Rocket's Murkrow")),
    ];
    fallen.players.bot.active = null;
    fallen.phase = 'promotion';
    fallen.pendingPromotions = ['bot'];
    expect(chooseAction(fallen, 'bot')).toMatchObject({ type: 'Promote', benchIndex: 1 });
  });

  it('stops drawing before the deck runs out', () => {
    const state = table(supporters('Ariana'), 'Solrock');
    state.players.bot.deck = supporters('Proton', 'Proton', 'Proton', 'Proton');
    expect(play(state).players.bot.deck).toHaveLength(4);

    // Searches too: Roto-Stick could take 4, Petrel only 1 (4 are left after him).
    const search = (card: string) => {
      const low = table([card], 'Mega Lucario ex');
      low.players.bot.deck = [id('Poké Pad'), ...supporters('Proton', 'Proton', 'Proton')];
      return chooseAction(low, 'bot').type;
    };
    expect(search(id('Roto-Stick'))).not.toBe('UseTrainer');
    expect(search(supporters('Petrel')[0])).toBe('UseTrainer');

    // The Energy the last Honchkrow needs to win is down there: drawn anyway.
    const winning = table(supporters('Ariana', 'Proton', 'Proton'), 'Solrock', []);
    winning.players.bot.active!.energyCards = [];
    winning.players.bot.deck = [id('Ignition Energy'), id('Ignition Energy')];
    expect(play(winning).winner).toBe('bot');
  });

  it('leaves a veiled Basic in front of Alakazam, else brings Honchkrow up with Giovanni', () => {
    const stuck = (theirs: string) => {
      const state = table(supporters('Giovanni'), theirs, ['Solrock']);
      state.players.bot.active = makeMon(named("Team Rocket's Articuno"));
      state.players.bot.bench = [
        makeMon(named("Team Rocket's Porygon")),
        makeMon(named("Team Rocket's Honchkrow")),
      ];
      return play(state).players.bot;
    };
    expect(stuck('Alakazam').hand).toEqual(supporters('Giovanni'));
    expect(stuck('Solrock').discard).toContain(supporters('Giovanni')[0]);
  });

  it("stays unevolved under Articuno's Veil, except to attack or to thin the hand for Ariana", () => {
    // (The filler deck holds Abra: the Veil is wanted.)
    const veiled = (hand: string[], energy: string[]) => {
      const state = table([id("Team Rocket's Honchkrow"), ...hand], 'Solrock');
      state.players.bot.active = makeMon(named("Team Rocket's Murkrow"), { energyCards: energy });
      state.players.bot.bench = [
        makeMon(named("Team Rocket's Articuno")),
        makeMon(named("Team Rocket's Murkrow")),
      ];
      state.players.bot.deck = Array(10).fill(id("Team Rocket's Porygon"));
      return state;
    };
    const names = (state: GameState) =>
      [state.players.bot.active!, ...state.players.bot.bench].map((p) => p.card.name);
    const krow = "Team Rocket's Honchkrow";
    expect(names(play(veiled([], [])))).not.toContain(krow);
    expect(names(play(veiled(supporters('Ariana'), [])))).toContain(krow);
    const attack = veiled(supporters('Giovanni', 'Giovanni'), [id("Team Rocket's Energy")]);
    expect(chooseAction(attack, 'bot')).toMatchObject({ type: 'Evolve', target: 'active' });
  });

  it('fills an empty Bench before the turn ends, with whatever can', () => {
    const lone = (hand: string[], deck: string[], discard: string[] = []) => {
      const state = table(hand, 'Mega Lucario ex');
      state.players.bot.bench = [];
      state.players.bot.deck = deep(deck);
      state.players.bot.discard = discard;
      return play(state).players.bot.bench.map((p) => p.card.name);
    };
    const articuno = "Team Rocket's Articuno";
    expect(lone([id('Poké Pad')], [id(articuno)])).toEqual([articuno]);
    expect(lone([id('Night Stretcher')], [], [id("Team Rocket's Porygon")])).toEqual([
      "Team Rocket's Porygon",
    ]);
    expect(lone(supporters('Proton'), [id(articuno)])).toEqual([articuno]);
  });

  it('keeps Bench spaces for the Murkrow still to come', () => {
    const state = table([id("Team Rocket's Porygon"), id("Team Rocket's Articuno")], 'Solrock');
    state.players.bot.bench = [
      makeMon(named("Team Rocket's Murkrow")),
      makeMon(named("Team Rocket's Murkrow")),
    ];
    // 3 spaces, 2 Murkrow left: one other Basic only.
    state.players.bot.deck = deep([id("Team Rocket's Murkrow"), id("Team Rocket's Murkrow")]);
    expect(play(state).players.bot.bench).toHaveLength(3);
  });

  it('wins with a Porygon2 recovered by Night Stretcher', () => {
    const state = withActive(
      table([id('Night Stretcher'), id('Ignition Energy')], 'Mega Lucario ex', ['Solrock']),
      'bot',
      makeMon(named("Team Rocket's Porygon")),
    );
    state.players.bot.discard = [
      ...Array<string>(17).fill(supporters('Archer')[0]),
      id("Team Rocket's Murkrow"),
      id("Team Rocket's Porygon2"),
    ];
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 1);
    state.players.bot.deck = deep([]);
    expect(play(state).winner).toBe('bot');
  });

  it('takes Giovanni back with Miracle Headset for a gust Knock Out', () => {
    const state = table(
      [id('Miracle Headset'), ...supporters('Proton', 'Proton', 'Proton')],
      'Mega Lucario ex',
      ['Riolu'],
    );
    state.players.bot.bench = [structuredClone(state.players.bot.active!)];
    state.players.bot.bench[0].instanceId = 'second';
    state.players.bot.discard = supporters('Giovanni');
    state.players.bot.deck = deep([]);
    expect(play(state).players.player.discard).toContain(id('Riolu'));
  });

  it("pays a Basic's retreat with Ignition to bring up a Knock Out", () => {
    const state = table(
      [id('Ignition Energy'), ...supporters('Proton', 'Proton', 'Proton')],
      'Solrock',
      [],
    );
    state.players.bot.bench = [state.players.bot.active!];
    state.players.bot.active = makeMon(named("Team Rocket's Articuno"));
    state.players.bot.deck = deep([]);
    expect(play(state).winner).toBe('bot');
  });
});
