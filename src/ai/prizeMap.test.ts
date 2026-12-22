import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { actingPlayer, chooseAction, chooseChoiceAction, choosePromotion } from './bot';
import { applyAction } from '../engine/actions';
import { setSwitches } from './exp';
import { bestLine, lineMove, routeChoice } from './koPlan';
import { abilityNeeded, mayBench } from './needs';
import { unseenCards } from './knowledge';
import {
  criticalSlots,
  theirGustWait,
  gustWait,
  isExposed,
  prizeRoute,
  turnsToWin,
} from './prizeMap';
import { megaLucario } from './strategy/megaLucario';

const LUCARIO = 'MEG-77';
const SOLROCK = 'MEG-75';
const HARIYAMA = 'MEG-73';
const ENERGY = 'SVE-6';
const BOSS = CARD_LIST.find((c) => c.name === "Boss's Orders")!.id;

const mon = (id: string, energy = 0) =>
  makeMon(CARD_DB[id], { energyCards: Array(energy).fill(ENERGY) });
const dummy = (hp: number, prizeValue = 1, extra: Partial<CardDef> = {}) =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    type: 'Colorless',
    prizeValue,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    tags: undefined,
    attacks: [],
    ...extra,
  } as CardDef);

function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  theirs: PokemonInPlay,
  theirBench: PokemonInPlay[],
  hand: string[] = [BOSS],
  prizes = 6,
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', theirBench);
  state.players.bot.prizes = state.players.bot.prizes.slice(0, prizes);
  return state;
}

describe('prize map', () => {
  it('takes exactly the Prizes needed, in the fewest attacks', () => {
    // 3 + 2 + 1 wastes nothing for 6; 3 + 3 + ... would overshoot.
    const state = game(mon(LUCARIO, 2), [], dummy(200, 3), [dummy(100, 2), dummy(60, 1)]);
    const { route, overshoot } = prizeRoute(state, 'bot');
    expect(route.map((t) => t.prizes).sort()).toEqual([1, 2, 3]);
    expect(overshoot).toBe(0);
  });

  it('prefers the easy Pokemon over a tanky one worth the same', () => {
    const state = game(
      mon(LUCARIO, 2),
      [],
      dummy(900, 2),
      [dummy(100, 2), dummy(100, 2)],
      [BOSS],
      2,
    );
    const { route } = prizeRoute(state, 'bot');
    expect(route.map((t) => t.slot)).not.toContain('active');
  });

  it('gusts a liability rather than the tanky main attacker for the same Prizes', () => {
    // Lucario's Mega Brave does 270: the 2-Prize Active has 270 HP left, the benched one 100.
    const state = game(mon(LUCARIO, 2), [], dummy(900, 2), [dummy(100, 2)], [BOSS], 2);
    expect(bestLine(state, 'bot')).toMatchObject({ prizes: 2, gust: 0, source: 'boss' });
  });

  it('plays Wondrous Patch in a line, and the line up to a Boss drawn on the way (Alakazam Dudunsparce seed 138)', () => {
    // Wondrous Patch, then Enriching Energy to retreat the Kadabra (it draws the Boss's Orders on top of the deck),
    // then the gust for Full Moon Rondo: the bot played a Boss's Orders it didn't have yet. With one Energy and one
    // Psychic Pokemon Patch asks nothing; with two of each it asks both.
    const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
    const [patch, enriching, psychic] = [
      'Wondrous Patch',
      'Enriching Energy',
      'Psychic Energy',
    ].map(named);
    for (const two of [false, true]) {
      const bench = [makeMon(CARD_DB['JTG-56'], { energyCards: [psychic] })];
      if (two) bench.push(makeMon(CARD_DB['MEG-54']));
      let state = game(
        makeMon(CARD_DB['MEG-55']),
        bench,
        dummy(900, 2),
        [dummy(60, 2)],
        [patch, enriching],
        2,
      );
      state.players.bot.discard = two ? [psychic, psychic] : [psychic];
      state.players.bot.deck = [
        BOSS,
        ...state.players.bot.deck.filter((id) => CARD_DB[id].name !== "Boss's Orders"),
      ];
      expect(bestLine(state, 'bot'), `two: ${two}`).toMatchObject({
        prizes: 2,
        gust: 0,
        source: 'boss',
      });
      expect(lineMove(state, 'bot'), `two: ${two}`).toMatchObject({
        type: 'UseTrainer',
        cardId: patch,
      });
      for (let step = 0; step < 20 && state.phase !== 'game-over'; step += 1)
        state = applyAction(state, chooseAction(state, actingPlayer(state)));
      expect(state.winner, `two: ${two}`).toBe('bot');
    }
  });

  it('does not spend the gust when the Active is the easier of the two', () => {
    const state = game(mon(LUCARIO, 2), [], dummy(100, 2), [dummy(200, 2)], [BOSS], 2);
    expect(bestLine(state, 'bot')?.gust ?? null).toBeNull();
  });

  it('brings up the cheaper attacker when it takes the same Prizes', () => {
    let state = game(mon(SOLROCK, 1), [mon(LUCARIO, 2), mon(HARIYAMA, 4)], dummy(100), [
      dummy(100),
    ]);
    state = { ...state, phase: 'promotion', turn: 'player', pendingPromotions: ['bot'] };
    state.players.bot.active = null;
    expect(choosePromotion(state, 'bot')).toMatchObject({ benchIndex: 1 });
    // With a Knock Out only the Lucario can make, it still goes.
    state = withActive(state, 'player', dummy(270));
    state.players.bot.active = null;
    expect(choosePromotion(state, 'bot')).toMatchObject({ benchIndex: 0 });
  });

  it('is redrawn as the opponent places Pokemon, or the state changes in place', () => {
    const state = game(mon(LUCARIO, 2), [], dummy(900, 3), [], [BOSS], 2);
    expect(prizeRoute(state, 'bot').targets).toHaveLength(1);
    // A new state with a Pokemon benched.
    const placed = withBench(state, 'player', [dummy(100, 2)]);
    expect(prizeRoute(placed, 'bot').targets).toHaveLength(2);
    expect(prizeRoute(placed, 'bot').route.map((t) => t.slot)).toEqual([0]);
    // The same state object changed in place.
    placed.players.player.bench.push(dummy(50, 2));
    expect(prizeRoute(placed, 'bot').targets).toHaveLength(3);
  });

  it('plans the turns to the win: damage on a 3-Prize Pokemon over a 1-Prize Knock Out (routeTurns)', () => {
    // 200 a hit. Their Active is a 1-Prize one it Knocks Out; the 3-Prize one on the Bench takes two hits.
    const hitter = dummy(990, 1, {
      attacks: [{ name: 'Big', cost: [], damage: 200, text: '' }] as CardDef['attacks'],
    });
    // (A deck with no plan of its own: the generic bot.)
    const board = (prizes: number) => ({
      ...game(hitter, [], dummy(100, 1), [dummy(350, 3), dummy(100, 1)], [BOSS], prizes),
      deckNames: {},
    });
    const before = setSwitches(['routeTurns']);
    try {
      // 3 to take: two 1-Prize Knock Outs and one more is 3 attacks, the 3-Prize one is 2.
      const state = board(3);
      expect(bestLine(state, 'bot')).toMatchObject({ prizes: 1, gust: null });
      const ko = turnsToWin(state, 'bot', { slot: 'active', prizes: 1, damage: 0, gusts: false });
      const hit = turnsToWin(state, 'bot', { slot: 0, prizes: 0, damage: 200, gusts: true });
      expect([ko, hit]).toEqual([3, 2]);
      expect(routeChoice(state, 'bot')).toEqual({ gust: 0 });
      // It plays the Boss's Orders, gusts the 3-Prize one and hits it.
      expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: BOSS });
      const asked = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: BOSS });
      const pick = chooseChoiceAction(asked, 'bot');
      const gusted = applyAction(asked, pick!);
      expect(gusted.players.player.active!.card.prizeValue).toBe(3);
      expect(chooseAction(gusted, 'bot')).toMatchObject({ type: 'Attack' });
      // 4 to take: the 1-Prize Knock Out is on a fastest route (it, then the 3-Prize one), so it is taken now.
      expect(routeChoice(board(4), 'bot')).toBeNull();
      // A deck with its own plan only with routeTurnsAll; switch off, the Knock Out as before.
      expect(routeChoice({ ...board(3), deckNames: { bot: 'Mega Lucario' } }, 'bot')).toBeNull();
      setSwitches([]);
      expect(routeChoice(board(3), 'bot')).toBeNull();
    } finally {
      setSwitches(before);
    }
  });

  describe("weighing a liability against the opponent's prize map", () => {
    const fez = CARD_LIST.find((c) => c.name === 'Fezandipiti ex' && c.abilities?.length)!;
    const striker = (damage: number) =>
      dummy(990, 1, {
        attacks: [{ name: 'Big', cost: [], damage, text: '' }] as CardDef['attacks'],
      });
    const setup = (theirs: PokemonInPlay, prizes: number, theirPrizes: number) => {
      const state = game(mon(LUCARIO, 2), [mon(SOLROCK)], theirs, [], [fez.id], prizes);
      state.players.player.prizes = state.players.player.prizes.slice(0, theirPrizes);
      state.knockedOutTurn.bot = state.turnNumber - 1;
      // (Closed lists: they are assumed to have a gust. Open ones are below.)
      delete state.deckLists;
      return state;
    };
    const allowed = (state: GameState) => {
      expect(abilityNeeded(state, 'bot', megaLucario, fez.name)).toBe(true);
      return mayBench(state, 'bot', megaLucario, fez);
    };

    it('does not bench Fezandipiti ex to draw when the opponent could take it and win first', () => {
      // They need 2 Prizes and hit for 300: Fezandipiti ex (210 HP, 2 Prizes) is a one-attack win; I can't
      // finish 990 HP anywhere soon.
      expect(allowed(setup(striker(300), 3, 2))).toBe(false);
    });

    it('benches it when it changes nothing, or the bot wins the race anyway', () => {
      expect(allowed(setup(dummy(990), 3, 2))).toBe(true); // they have nothing to take it with
      // The bot Knocks Out their 3-Prize Active at once, before their Fezandipiti ex Knock Out can matter.
      expect(allowed(setup(dummy(100, 3, { type: 'Colorless' }), 3, 2))).toBe(true);
    });
    it('only keeps a liability out of the way when the race depends on it', () => {
      const meowth = mon(CARD_LIST.find((c) => c.name === 'Meowth ex')!.id);
      const exposed = (theirs: PokemonInPlay) => {
        const state = setup(theirs, 3, 2);
        state.players.bot.bench.push(meowth);
        return isExposed(state, 'bot', megaLucario, meowth);
      };
      expect(exposed(striker(300))).toBe(true);
      expect(exposed(dummy(990))).toBe(false);
    });
  });

  describe('prize modifiers, disruption and gust odds', () => {
    const striker = (hp: number, damage: number, prizeValue = 1) =>
      dummy(hp, prizeValue, {
        attacks: [{ name: 'Big', cost: [], damage, text: '' }] as CardDef['attacks'],
      });

    it("reads the Prizes a Knock Out really gives (Lillie's Pearl takes one off)", () => {
      const lillie = CARD_LIST.find((c) => c.name.startsWith("Lillie's ") && c.prizeValue === 2)!;
      const pearl = CARD_LIST.find((c) => c.name === "Lillie's Pearl")!;
      const state = game(mon(LUCARIO, 2), [], makeMon(lillie, { tools: [pearl.id] }), []);
      expect(prizeRoute(state, 'bot').targets[0].prizes).toBe(1);
    });

    it('goes for their critical attacker over an equal target when they are winning the race', () => {
      // Both are 2-Prize and a Mega Brave (270) takes either; the bot needs 3 Prizes (two Knock Outs), they
      // need 2 and one hit from the striker takes the Mega Lucario ex.
      const race = (state: GameState) => {
        state.players.player.prizes = state.players.player.prizes.slice(0, 2);
        return state;
      };
      const state = race(
        game(mon(LUCARIO, 2), [], striker(200, 400, 2), [dummy(100, 2)], [BOSS], 3),
      );
      expect(criticalSlots(state, 'bot')).toContain('active');
      expect(bestLine(state, 'bot')?.gust ?? null).toBeNull();
      // With the striker on the bench instead, it is the one the Boss goes for.
      const swapped = race(
        game(mon(LUCARIO, 2), [], dummy(100, 2), [striker(200, 400, 2)], [BOSS], 3),
      );
      expect(criticalSlots(swapped, 'bot')).toContain(0);
      expect(bestLine(swapped, 'bot')).toMatchObject({ gust: 0, source: 'boss' });
    });

    it('does not chase their critical Pokemon when the bot is ahead', () => {
      const state = game(mon(LUCARIO, 2), [], dummy(100, 2), [striker(200, 10, 2)], [BOSS], 2);
      expect(criticalSlots(state, 'bot')).toEqual([]);
    });

    it('counts a bench target as costing more without a gust in hand', () => {
      const bench = (hand: string[]) => {
        const state = game(mon(LUCARIO, 2), [], dummy(990, 2), [dummy(100, 2)], hand);
        state.players.bot.deck = [BOSS, ...state.players.bot.deck];
        return prizeRoute(state, 'bot').targets[1];
      };
      expect(bench([BOSS]).hits).toBe(1);
      expect(bench([]).hits).toBeGreaterThan(1);
      // No gust anywhere: out of reach.
      const none = game(mon(LUCARIO, 2), [], dummy(990, 2), [dummy(100, 2)], []);
      none.players.bot.deck = none.players.bot.deck.filter((c) => c !== BOSS);
      expect(gustWait(none, 'bot')).toBeNull();
    });
  });

  describe('open deck lists', () => {
    const fez = CARD_LIST.find((c) => c.name === 'Fezandipiti ex' && c.abilities?.length)!;
    const striker = dummy(990, 1, {
      attacks: [{ name: 'Big', cost: [], damage: 300, text: '' }] as CardDef['attacks'],
    });
    const make = (list: string[]) => {
      const state = game(mon(LUCARIO, 2), [mon(SOLROCK)], striker, [], [fez.id], 3);
      state.players.player.prizes = state.players.player.prizes.slice(0, 2);
      state.knockedOutTurn.bot = state.turnNumber - 1;
      state.deckLists!.player = list;
      return state;
    };
    const filler = Array(50).fill(CARD_LIST.find((c) => c.supertype === 'Energy')!.id);

    it('knows the opponent cannot gust when their list has none', () => {
      const state = make(filler);
      expect(theirGustWait(state, 'bot')).toBeNull();
      // They cannot reach the benched Fezandipiti ex, so benching it changes nothing.
      expect(mayBench(state, 'bot', megaLucario, fez)).toBe(true);
    });

    it('fears the gust when their list has it', () => {
      const state = make([...filler, BOSS, BOSS, BOSS, BOSS]);
      expect(theirGustWait(state, 'bot')).not.toBeNull();
      expect(theirGustWait(state, 'bot')!).toBeLessThan(10);
    });

    it('takes the cards it has seen off the list', () => {
      const state = make([...filler, BOSS]);
      expect(unseenCards(state, 'bot')!.filter((c) => c.id === BOSS)).toHaveLength(1);
      state.players.player.discard = [BOSS];
      expect(unseenCards(state, 'bot')!.filter((c) => c.id === BOSS)).toHaveLength(0);
      state.deckLists = undefined;
      expect(unseenCards(state, 'bot')).toBeNull();
    });
  });
});
