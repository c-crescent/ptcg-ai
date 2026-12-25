import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST } from '../cards/data';
import { applyAction } from '../engine/actions';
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
import { planFor } from './plan';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const KANG = 'Mega Kangaskhan ex';
const TEAL = 'Teal Mask Ogerpon ex';
const mon = (name: string, energy: string[] = []) => makeMon(named(name), { energyCards: energy });

function board(hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Basic Box' };
  return withHand(state, 'bot', hand.map(id));
}

/** The bot's moves up to its attack or end of turn. */
function turn(state: GameState): GameState {
  for (let i = 0; i < 30; i += 1) {
    const action = chooseAction(state, 'bot');
    const next = applyAction(state, action);
    expect(next).not.toBe(state);
    state = next;
    if (action.type === 'Attack' || action.type === 'EndTurn') break;
  }
  return state;
}

describe('Basic Box bot', () => {
  it('brings Iron Leaves ex down for a Knock Out with the Energy in play', () => {
    const grass = id('Grass Energy');
    let state = board(['Iron Leaves ex']);
    state = withActive(state, 'bot', mon('Latias ex', [grass]));
    state = withBench(state, 'bot', [mon(TEAL, [grass, grass])]);
    state = withActive(state, 'player', mon('Fezandipiti ex'));
    state = withBench(state, 'player', [mon('Riolu')]);
    // 180 on a 210 HP Fezandipiti ex needs the damage.
    state.players.player.active!.damageCounters = 5;
    const after = turn(state);
    expect(after.players.bot.active!.card.name).toBe('Iron Leaves ex');
    expect(after.players.player.discard.length).toBeGreaterThan(0);
  });

  it("counts the turn's attachment from the hand toward Prism Edge", () => {
    const grass = id('Grass Energy');
    let state = board(['Iron Leaves ex', 'Grass Energy']);
    state = withActive(state, 'bot', mon('Latias ex', [grass]));
    state = withBench(state, 'bot', [mon('Latias ex', [id('Water Energy')])]);
    state = withActive(state, 'player', mon('Fezandipiti ex'));
    state = withBench(state, 'player', [mon('Riolu')]);
    state.players.player.active!.damageCounters = 5;
    const after = turn(state);
    expect(after.players.bot.active!.card.name).toBe('Iron Leaves ex');
    expect(after.players.bot.active!.energyCards).toHaveLength(3);
    expect(after.players.player.discard.length).toBeGreaterThan(0);
  });

  it('counts Crispin and the attachment together toward Prism Edge', () => {
    let state = board(['Iron Leaves ex', 'Crispin']);
    state = withActive(state, 'bot', mon('Latias ex', [id('Water Energy')]));
    state = withBench(state, 'bot', [mon('Latias ex')]);
    state.players.bot.deck.push(id('Grass Energy'), id('Grass Energy'), id('Psychic Energy'));
    // 1 Energy in play: Prism Edge needs both Crispin's Grass and the Grass in hand.
    state = withHand(state, 'bot', ['Iron Leaves ex', 'Crispin', 'Grass Energy'].map(id));
    state = withActive(state, 'player', mon('Fezandipiti ex'));
    state = withBench(state, 'player', [mon('Riolu')]);
    state.players.player.active!.damageCounters = 5;
    const after = turn(state);
    expect(after.players.bot.active!.card.name).toBe('Iron Leaves ex');
    expect(after.players.player.discard.length).toBeGreaterThan(0);
  });

  it('picks the Crispin type a Knock Out needs from four in the deck', () => {
    let state = board([]);
    state = withActive(state, 'bot', mon("Lillie's Clefairy ex", [id('Water Energy')]));
    state = withBench(state, 'bot', [mon(TEAL)]);
    const types = ['Fighting', 'Grass', 'Water', 'Psychic'].map((t) => id(`${t} Energy`));
    state.players.bot.deck.unshift(...types);
    state = withHand(state, 'bot', [id('Crispin')]);
    state = withActive(state, 'player', mon('Fezandipiti ex'));
    state = withBench(state, 'player', [mon('Riolu')]);
    state.players.player.active!.damageCounters = 16;
    expect(turn(state).players.player.discard.length).toBeGreaterThan(0);
  });

  it('pays the retreat to Kangaskhan on the first turn, and draws', () => {
    let state = board(['Psychic Energy']);
    state.turnNumber = 1;
    state = withActive(state, 'bot', mon('Moltres'));
    state = withBench(state, 'bot', [mon('Mega Kangaskhan ex')]);
    expect(turn(state).players.bot.active!.card.name).toBe('Mega Kangaskhan ex');
  });

  it('keeps a second Kangaskhan back once one is down and they have 3 Prizes left', () => {
    const grass = id('Grass Energy');
    let state = board([]);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex', [grass, grass, grass]));
    state = withBench(state, 'bot', [mon("Lillie's Clefairy ex", [id('Psychic Energy'), grass])]);
    state.players.bot.discard.push(id('Mega Kangaskhan ex'));
    state.players.player.prizes = state.players.player.prizes.slice(0, 3);
    // Nothing Kangaskhan's 200 Knocks Out.
    state = withActive(state, 'player', mon('Mega Lucario ex'));
    expect(turn(state).players.bot.active!.card.name).toBe("Lillie's Clefairy ex");
  });

  it('sheds a badly damaged Kangaskhan with Chien-Pao, spares going with it', () => {
    let state = board(['Chien-Pao']);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
    state = withBench(
      state,
      'bot',
      [TEAL, 'Latias ex', 'Iron Leaves ex', TEAL, 'Wellspring Mask Ogerpon ex'].map((n) => mon(n)),
    );
    const hurt = mon('Mega Kangaskhan ex');
    hurt.damageCounters = 22;
    state.players.bot.bench.push(hurt);
    state.stadium = id('Area Zero Underdepths');
    state.stadiumOwner = 'bot';
    state.players.bot.benchLimit = 8;
    const { bench } = turn(state).players.bot;
    expect(bench.map((p) => p.damageCounters)).not.toContain(22);
    expect(bench.map((p) => p.card.name)).toEqual(expect.arrayContaining([TEAL, 'Latias ex']));
  });

  it("holds Kangaskhan back at 2 Prizes only for a Clefairy with Lillie's Pearl", () => {
    // (The prize-mapped strategy has no drawer.)
    const mapped = (hand: string[]) => {
      const state = withBench(board(hand), 'bot', [mon("Lillie's Clefairy ex")]);
      state.players.bot.discard.push(id('Mega Kangaskhan ex'));
      state.players.player.prizes = state.players.player.prizes.slice(0, 2);
      return planFor(state, 'bot')!.drawer === undefined;
    };
    expect(mapped([])).toBe(false);
    expect(mapped(["Lillie's Pearl"])).toBe(true);
  });

  it('discards its own Area Zero with Chien-Pao to shed two Meowth ex, not one', () => {
    const left = (fifth: string) => {
      let state = board(['Chien-Pao']);
      state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
      state = withBench(
        state,
        'bot',
        [TEAL, 'Latias ex', "Lillie's Clefairy ex", 'Meowth ex', fifth].map((n) => mon(n)),
      );
      state.stadium = id('Area Zero Underdepths');
      state.stadiumOwner = 'bot';
      state.players.bot.benchLimit = 8;
      return turn(state).players.bot.bench.filter((p) => p.card.name === 'Meowth ex').length;
    };
    expect(left('Mega Kangaskhan ex')).toBe(1);
    expect(left('Meowth ex')).toBe(0);
  });

  it('makes room with Area Zero before benching Meowth ex for the gust (seed 1102 vs Dragapult)', () => {
    // Their Benched Meowth ex is 2 Prizes, through Energy Switch, Area Zero over Risky Ruins, a retreat, and Meowth ex
    // fetching the Boss's Orders. Meowth ex went onto the full Bench first, and the engine refused it.
    const [grass, psychic, fighting, fire] = ['Grass', 'Psychic', 'Fighting', 'Fire'].map((t) =>
      id(`${t} Energy`),
    );
    const hand = [
      'Chien-Pao',
      'Energy Switch',
      'Area Zero Underdepths',
      'Ultra Ball',
      'Meowth ex',
      'Crispin',
    ];
    let state = board(hand);
    state = withActive(state, 'bot', mon('Raging Bolt ex', [fighting]));
    state = withBench(state, 'bot', [
      mon('Mega Kangaskhan ex', [grass, psychic]),
      mon(TEAL, [grass]),
      mon('Latias ex'),
      mon("Lillie's Clefairy ex"),
      mon('Wellspring Mask Ogerpon ex'),
    ]);
    state.players.bot.deck.push(id("Boss's Orders"));
    state.turnFlags.energyAttached = true;
    state = withActive(state, 'player', mon('Munkidori', [psychic]));
    state = withBench(state, 'player', [
      mon('Munkidori'),
      mon('Budew'),
      mon('Meowth ex'),
      mon('Dreepy', [fire]),
      mon('Dreepy'),
    ]);
    state.stadium = id('Risky Ruins');
    state.stadiumOwner = 'player';
    // (`turn` fails on any action the engine refuses.)
    const after = turn(state);
    expect(after.players.bot.prizes.length).toBe(4);
  });

  it('retreats from a Confused Kangaskhan to a sure Knock Out', () => {
    let state = board([]);
    const confused = mon('Mega Kangaskhan ex', Array(3).fill(id('Grass Energy')));
    confused.status = ['Confused'];
    state = withActive(state, 'bot', confused);
    const armed = mon("Lillie's Clefairy ex", [id('Psychic Energy'), id('Grass Energy')]);
    state = withBench(state, 'bot', [
      armed,
      ...['Latias ex', TEAL, TEAL, TEAL, TEAL].map((n) => mon(n)),
    ]);
    state = withActive(state, 'player', mon('Munkidori'));
    const after = turn(state);
    expect(after.players.bot.active!.card.name).toBe("Lillie's Clefairy ex");
    expect(after.winner).toBe('bot');
  });

  it('plays Cyrano rather than Ultra Ball with two board Pokemon missing', () => {
    let state = board(['Cyrano', 'Ultra Ball', 'Energy Switch', 'Energy Switch']);
    state = withActive(state, 'bot', mon('Moltres'));
    state = withBench(state, 'bot', [mon('Iron Leaves ex')]);
    state.players.bot.deck.push(...['Mega Kangaskhan ex', 'Latias ex', TEAL].map(id));
    const { discard } = turn(state).players.bot;
    // Played first, not paid to Ultra Ball.
    expect(discard[0]).toBe(id('Cyrano'));
  });

  it('puts an Energy nobody can use on the Active, toward its retreat', () => {
    let state = board(['Fighting Energy']);
    state = withActive(state, 'bot', mon('Moltres'));
    state = withBench(state, 'bot', [mon('Iron Leaves ex')]);
    expect(turn(state).players.bot.active!.energyCards).toHaveLength(1);
  });

  it('keeps the Energy off a doomed Active that could not use it', () => {
    let state = board(['Grass Energy']);
    const dying = mon('Mega Kangaskhan ex');
    dying.damageCounters = 20;
    state = withActive(state, 'bot', dying);
    state = withBench(state, 'bot', [mon('Mega Kangaskhan ex')]);
    state = withActive(state, 'player', mon('Mega Lucario ex', [id('Fighting Energy')]));
    expect(turn(state).players.bot.active!.energyCards).toHaveLength(0);
  });

  it('draws with Fezandipiti ex late when another 2-Prize Pokemon is already Benched', () => {
    let state = board(['Fezandipiti ex']);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
    state = withBench(state, 'bot', [mon(TEAL), mon('Latias ex')]);
    state.knockedOutTurn.bot = state.turnNumber - 1;
    state.players.player.prizes = state.players.player.prizes.slice(0, 2);
    const names = turn(state).players.bot.bench.map((p) => p.card.name);
    expect(names).toContain('Fezandipiti ex');
  });

  it('feeds Kangaskhan first against Dragapult, Clefairy first and one Kangaskhan against Lucario', () => {
    const against = (theirs: string) => {
      let state = board(['Psychic Energy']);
      state.deckNames = { bot: 'Basic Box', player: theirs };
      // Latias ex's free retreat, so the Energy isn't spent on getting Kangaskhan up.
      state = withActive(state, 'bot', mon('Latias ex'));
      state = withBench(state, 'bot', [mon('Mega Kangaskhan ex'), mon("Lillie's Clefairy ex")]);
      const them = theirs === 'Dragapult' ? 'Dragapult ex' : 'Mega Lucario ex';
      state = withActive(state, 'player', mon(them));
      state.players.player.deck.push(id(them));
      const { active, bench } = turn(state).players.bot;
      return [active!, ...bench].find((p) => p.energyCards.length > 0)?.card.name;
    };
    expect(against('Dragapult')).toBe('Mega Kangaskhan ex');
    expect(against('Mega Lucario')).toBe("Lillie's Clefairy ex");

    let state = board(['Mega Kangaskhan ex']);
    state = withActive(state, 'bot', mon(TEAL));
    state = withBench(state, 'bot', [mon('Latias ex')]);
    state = withActive(state, 'player', mon('Mega Lucario ex'));
    state.players.bot.discard.push(id('Mega Kangaskhan ex'));
    expect(turn(state).players.bot.hand).toContain(id('Mega Kangaskhan ex'));
  });

  it('wins with the attachment, Energy Switch and a free retreat together', () => {
    let state = board(['Psychic Energy', 'Energy Switch']);
    state = withActive(state, 'bot', mon('Latias ex'));
    const holder = mon(TEAL, [id('Grass Energy')]);
    state = withBench(state, 'bot', [mon("Lillie's Clefairy ex"), holder, mon(TEAL), mon(TEAL)]);
    state = withActive(state, 'player', mon('Dragapult ex'));
    state = withBench(
      state,
      'player',
      ['Dreepy', 'Dreepy', 'Dreepy', 'Dreepy'].map((n) => mon(n)),
    );
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 2);
    expect(turn(state).winner).toBe('bot');
  });

  it('retreats a Kangaskhan worth their last Prizes', () => {
    let state = board([]);
    const hurt = mon('Mega Kangaskhan ex');
    hurt.damageCounters = 20;
    state = withActive(state, 'bot', hurt);
    state = withBench(state, 'bot', [mon('Latias ex'), mon(TEAL)]);
    state = withActive(state, 'player', mon('Mega Lucario ex', [id('Fighting Energy')]));
    state.players.player.prizes = state.players.player.prizes.slice(0, 3);
    expect(turn(state).players.bot.active!.card.name).not.toBe('Mega Kangaskhan ex');
  });

  it('uses no Energy Switch to enable Sob', () => {
    let state = board(['Energy Switch']);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex', [id('Fighting Energy')]));
    state = withBench(state, 'bot', [mon('Wellspring Mask Ogerpon ex'), mon('Latias ex')]);
    state = withActive(state, 'player', mon('Mega Lucario ex'));
    expect(turn(state).players.bot.hand).toContain(id('Energy Switch'));
  });

  it('switches with Iron Leaves ex to clear Confusion and come straight back', () => {
    let state = board(['Iron Leaves ex']);
    const confused = mon('Mega Kangaskhan ex', Array(3).fill(id('Grass Energy')));
    confused.status = ['Confused'];
    state = withActive(state, 'bot', confused);
    state = withBench(state, 'bot', [mon('Latias ex')]);
    state = withActive(state, 'player', mon('Mega Lucario ex'));
    const { active } = turn(state).players.bot;
    expect(active!.card.name).toBe('Mega Kangaskhan ex');
    expect(active!.status).toEqual([]);
    // (An Energy drawn on the way may join them: nobody else in play takes one.)
    expect(active!.energyCards.filter((card) => card === id('Grass Energy'))).toHaveLength(3);
  });

  it("recovers the matchup's attacker with Night Stretcher, and keeps it otherwise", () => {
    const after = (discard: string) => {
      let state = board(['Night Stretcher']);
      state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
      state = withBench(state, 'bot', [mon('Latias ex'), mon(TEAL)]);
      state = withActive(state, 'player', mon('Mega Lucario ex'));
      state.players.bot.discard.push(id(discard));
      return turn(state).players.bot;
    };
    // In play: on the Bench, or Active once Kangaskhan has drawn and stepped aside.
    const { active, bench } = after("Lillie's Clefairy ex");
    expect([active!, ...bench].map((p) => p.card.name)).toContain("Lillie's Clefairy ex");
    expect(after('Chien-Pao').hand).toContain(id('Night Stretcher'));
  });

  it('takes back with Night Stretcher the Energy a Knock Out needs', () => {
    let state = board(['Night Stretcher']);
    state = withActive(state, 'bot', mon("Lillie's Clefairy ex", [id('Water Energy')]));
    state = withBench(state, 'bot', [mon(TEAL)]);
    state.players.bot.discard.push(id('Grass Energy'), id('Psychic Energy'));
    state = withActive(state, 'player', mon('Fezandipiti ex'));
    state = withBench(state, 'player', [mon('Riolu')]);
    state.players.player.active!.damageCounters = 16;
    expect(turn(state).players.player.discard.length).toBeGreaterThan(0);
  });

  it('benches Meowth ex late in the game too, for the Supporter it finds (the user)', () => {
    let state = board(['Meowth ex']);
    state = withActive(state, 'bot', mon('Passimian'));
    state = withBench(state, 'bot', [mon('Passimian')]);
    state = withActive(
      state,
      'player',
      mon('Mega Lucario ex', [id('Fighting Energy'), id('Fighting Energy')]),
    );
    state.players.bot.deck.push(id('Cyrano'));
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 5);
    state.players.player.prizes = state.players.player.prizes.slice(0, 2);
    expect(turn(state).players.bot.bench.map((p) => p.card.name)).toContain('Meowth ex');
  });

  it('gives Latias ex Energy only for an attack that wins the game (the user)', () => {
    for (const [prizes, energy] of [
      [6, 2],
      [3, 2],
      [2, 3],
    ]) {
      let state = board(['Psychic Energy']);
      state = withActive(
        state,
        'bot',
        mon('Latias ex', [id('Psychic Energy'), id('Water Energy')]),
      );
      state = withBench(state, 'bot', [mon(TEAL)]);
      state = withActive(state, 'player', mon('Fezandipiti ex'));
      state = withBench(state, 'player', [mon('Riolu')]);
      state.players.bot.prizes = state.players.bot.prizes.slice(0, prizes);
      state.players.player.active!.damageCounters = 1;
      const after = turn(state);
      const { active, bench } = after.players.bot;
      const latias = [active!, ...bench].find((p) => p.card.name === 'Latias ex');
      expect(latias!.energyCards).toHaveLength(energy);
      expect(after.phase === 'game-over').toBe(prizes === 2);
    }
  });

  it('keeps Cyrano that would find nothing to put into play', () => {
    let state = board(['Cyrano']);
    state = withActive(state, 'bot', mon('Mega Kangaskhan ex'));
    state = withBench(state, 'bot', [mon(TEAL), mon('Latias ex')]);
    state.players.bot.deck = state.players.bot.deck.filter((c) => !c.includes('Meowth'));
    state.players.bot.deck.push(id('Meowth ex'));
    expect(turn(state).players.bot.hand).toContain(id('Cyrano'));
  });

  it('Knocks Out with Bellowing Thunder, from Crispin and the attachment', () => {
    let state = board([]);
    state = withActive(state, 'bot', mon('Raging Bolt ex'));
    state = withBench(state, 'bot', [mon(TEAL)]);
    state.players.bot.deck.push(id('Lightning Energy'), id('Fighting Energy'));
    state = withHand(state, 'bot', [id('Crispin')]);
    const theirs = mon('Mega Excadrill ex');
    theirs.damageCounters = (theirs.card.hp! - 140) / 10;
    state = withActive(state, 'player', theirs);
    state = withBench(state, 'player', [mon('Beldum')]);
    let after = turn(state);
    // The attack asks which Energy to discard: 140 takes two.
    if (after.pendingChoice) after = applyAction(after, chooseAction(after, 'bot'));
    expect(after.players.bot.prizes.length).toBeLessThan(state.players.bot.prizes.length);
    expect(after.players.bot.active!.energyCards).toHaveLength(0);
  });

  it('powers up a Benched attacker for a big hit rather than Sob', () => {
    let state = board(['Psychic Energy']);
    state = withActive(state, 'bot', mon('Wellspring Mask Ogerpon ex', [id('Water Energy')]));
    state = withBench(state, 'bot', [
      mon('Latias ex'),
      mon("Lillie's Clefairy ex", [id('Grass Energy')]),
    ]);
    state = withActive(state, 'player', mon('Mega Lucario ex'));
    state = withBench(
      state,
      'player',
      ['Riolu', 'Solrock', 'Lunatone', 'Riolu'].map((n) => mon(n)),
    );
    const after = turn(state);
    expect(after.players.bot.active!.card.name).toBe("Lillie's Clefairy ex");
    expect(after.players.player.active!.damageCounters).toBeGreaterThanOrEqual(15);
  });

  it('attacks with the fresh Kangaskhan, not the one about to fall', () => {
    const grass = id('Grass Energy');
    let state = board(['Grass Energy']);
    const hurt = { ...mon(KANG, [grass, grass, grass]), damageCounters: 25 };
    state = withActive(state, 'bot', mon('Chien-Pao'));
    state = withBench(state, 'bot', [mon('Latias ex'), hurt, mon(KANG, [grass, grass])]);
    state = withActive(
      state,
      'player',
      mon('Mega Lopunny ex', [id('Water Energy'), id('Water Energy'), id('Water Energy')]),
    );
    const after = turn(state);
    expect(after.players.bot.active!.damageCounters).toBe(0);
    expect(after.players.player.active!.damageCounters).toBeGreaterThanOrEqual(20);
  });

  it('attaches the other Energy from Crispin and keeps the Grass for Teal Dance', () => {
    let state = board(['Crispin']);
    state = withActive(state, 'bot', mon('Raging Bolt ex', [id('Fighting Energy')]));
    state = withBench(state, 'bot', [mon(TEAL)]);
    state.players.bot.deck.push(id('Grass Energy'), id('Lightning Energy'));
    state = withActive(state, 'player', mon('Mega Excadrill ex'));
    const after = turn(state);
    expect(after.players.bot.active!.energyCards).toContain(id('Lightning Energy'));
    expect(after.players.bot.bench[0].energyCards).toEqual([id('Grass Energy')]);
  });

  it('puts Glass Trumpet on Mega Kangaskhan ex first', () => {
    let state = board(['Glass Trumpet']);
    state = withActive(state, 'bot', mon('Latias ex'));
    state = withBench(state, 'bot', [mon('Meowth ex'), mon(TEAL), mon('Mega Kangaskhan ex')]);
    state.players.bot.discard.push(id('Grass Energy'));
    state = withActive(state, 'player', mon('Mega Lucario ex'));
    expect(turn(state).players.bot.bench[2].energyCards).toContain(id('Grass Energy'));
  });
});
