import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState, type Action } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { actingPlayer, chooseAction, choosePromotion, chooseSetupAction } from './bot';
import { boardSlots } from './plan';
import { canSpare } from './moves';
import { neededCard } from './sequence';
import { megaLucario } from './strategy/megaLucario';
import { holds } from './conditions';
import { GENERAL_STRATEGY } from './strategy/general';
import { cardNamed } from '../engine/testUtils';

const RIOLU = 'MEG-76';
const LUCARIO = 'MEG-77';
const SOLROCK = 'MEG-75';
const MAKUHITA = 'MEG-72';
const HARIYAMA = 'MEG-73';
const LUNATONE = 'MEG-74';
const ENERGY = 'SVE-6';
const BALLOON = 'BLK-79';
const MOUNTAIN = 'SSP-177';
const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const JUDGE = named('Judge');
const BOSS = named("Boss's Orders");
const PPP = named('Premium Power Pro');
const WALLY = named("Wally's Compassion");
const CIPHER = named("Ciphermaniac's Codebreaking");
const ULTRA = named('Ultra Ball');
const SWITCH = named('Switch');
const LILLIE = named("Lillie's Determination");
const POKE_PAD = named('Poké Pad');

const mon = (id: string, energy = 0, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(CARD_DB[id], { energyCards: Array(energy).fill(ENERGY), ...extra });
const dummy = (hp: number, extra: Partial<CardDef> = {}) =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    type: 'Colorless',
    prizeValue: 1,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    tags: undefined,
    attacks: [],
    ...extra,
  } as CardDef);

interface Setup {
  active?: PokemonInPlay;
  bench?: PokemonInPlay[];
  hand?: string[];
  theirs?: PokemonInPlay;
  theirBench?: PokemonInPlay[];
  turn?: number;
  discard?: string[];
}

/** The bot's turn (its `turn`th), playing Mega Lucario, with the Energy not yet attached. */
function game({
  active = mon(SOLROCK),
  bench = [],
  hand = [],
  theirs = dummy(990),
  theirBench = [dummy(990)],
  turn = 3,
  discard = [],
}: Setup = {}): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 2 * turn - 1));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', theirBench);
  state.players.bot.discard = discard;
  return state;
}
const move = (setup: Setup) => chooseAction(game(setup), 'bot');
const attackName = (state: GameState) => {
  const action = chooseAction(state, 'bot');
  return action.type === 'Attack'
    ? state.players.bot.active!.card.attacks![action.attackIndex].name
    : action.type;
};

describe('Judge or Lillie\'s Determination', () => {
  const played = (theirHand: number, theirDeck?: string, theirs = dummy(990)) => {
    const state = game({ active: mon(LUCARIO, 2), bench: [mon(RIOLU)], hand: [LILLIE, JUDGE], theirs });
    state.turnFlags.energyAttached = true;
    if (theirDeck) state.deckNames!.player = theirDeck;
    state.players.player.hand = Array(theirHand).fill(ENERGY);
    const action = chooseAction(state, 'bot');
    return action.type === 'UseTrainer' ? CARD_DB[action.cardId].name : action.type;
  };

  it('is Judge into 10 cards or more', () => {
    expect(played(10)).toBe('Judge');
    expect(played(9)).toBe("Lillie's Determination");
  });

  it("is Judge into 7 that an Alakazam's Powerful Hand counts", () => {
    const alakazam = makeMon(cardNamed('Alakazam'));
    expect(played(7, 'Alakazam Dudunsparce', alakazam)).toBe('Judge');
    expect(played(6, 'Alakazam Dudunsparce', alakazam)).toBe("Lillie's Determination");
  });
});

describe('setting up', () => {
  it('goes first, and starts Riolu with Mega Lucario in hand, Solrock with Lunatone', () => {
    const setup = (hand: string[]) => {
      let state = createInitialState(5, { deckNames: { bot: 'Mega Lucario' } });
      state.setup!.coinWinner = 'bot';
      expect(chooseSetupAction(state, 'bot')).toMatchObject({ type: 'ChooseFirst', first: 'bot' });
      state = applyAction(state, { type: 'ChooseFirst', player: 'bot', first: 'bot' });
      state.players.bot.hand = hand;
      state.players.bot.active = null;
      state.setup!.stage.bot = 'place';
      return chooseSetupAction(state, 'bot');
    };
    expect(setup([SOLROCK, RIOLU, LUCARIO])).toMatchObject({ cardId: RIOLU });
    expect(setup([RIOLU, SOLROCK, LUNATONE])).toMatchObject({ cardId: SOLROCK });
  });

  it('looks for Solrock and Lunatone before more Riolu and Makuhita', () => {
    expect(move({ active: mon(RIOLU), hand: [MAKUHITA, RIOLU, LUNATONE] })).toMatchObject({
      cardId: LUNATONE,
    });
  });

  it('keeps a second Riolu and a Makuhita ready to evolve', () => {
    const kept = move({ active: mon(LUCARIO, 2), bench: [mon(RIOLU)], hand: [LUCARIO] });
    expect(kept.type).not.toBe('Evolve');
    const needed = move({ active: mon(RIOLU), hand: [LUCARIO] });
    expect(needed).toMatchObject({ type: 'Evolve', cardId: LUCARIO });
    expect(
      move({ active: mon(LUCARIO, 2), bench: [mon(MAKUHITA)], hand: [HARIYAMA] }).type,
    ).not.toBe('Evolve');
  });

  it('evolves Hariyama for a gust worth it, or when its 210 is what Knocks Out', () => {
    const gust = (prizeValue: number) =>
      move({
        active: mon(LUCARIO, 2),
        bench: [mon(MAKUHITA)],
        hand: [HARIYAMA],
        // (A name nothing evolves from: a gust onto an evolving 1-Prize Pokemon is worth it.)
        theirBench: [dummy(200, { prizeValue, name: 'Test Dummy' })],
      });
    expect(gust(1).type).not.toBe('Evolve');
    expect(gust(2)).toMatchObject({ type: 'Evolve', cardId: HARIYAMA });
    expect(move({ active: mon(MAKUHITA, 3), hand: [HARIYAMA], theirs: dummy(200) })).toMatchObject({
      type: 'Evolve',
    });
  });

  it("doesn't set up a third Mega Lucario", () => {
    const state = game({ active: mon(RIOLU), hand: [LUCARIO] });
    state.knockedOutNames = [
      { player: 'bot', name: 'Mega Lucario ex' },
      { player: 'bot', name: 'Mega Lucario ex' },
    ];
    expect(chooseAction(state, 'bot').type).not.toBe('Evolve');
    expect(boardSlots(megaLucario, state, 'bot').map((s) => s.card)).not.toContain(
      'Mega Lucario ex',
    );
  });
});

describe('Energy and attacking', () => {
  const both = (theirs: PokemonInPlay) =>
    move({ active: mon(SOLROCK), bench: [mon(LUNATONE), mon(RIOLU)], hand: [ENERGY], theirs });

  it('prepares Riolu, unless arming Solrock gets a Knock Out now', () => {
    expect(both(dummy(990))).toMatchObject({ type: 'AttachEnergy', target: 1 });
    expect(both(dummy(70))).toMatchObject({ type: 'AttachEnergy', target: 'active' });
  });

  it('uses Aura Jab to get Energy to the others, and gives it to them', () => {
    let state = game({
      active: mon(LUCARIO, 2),
      bench: [mon(SOLROCK, 1), mon(RIOLU), mon(MAKUHITA)],
      discard: [ENERGY, ENERGY, ENERGY],
    });
    expect(attackName(state)).toBe('Aura Jab');
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(chooseAction(state, 'bot')).toMatchObject({ picks: [1] }); // the Riolu first
    // Then Makuhita (Wild Press costs 3) before a Solrock with none, which attacks with 1.
    let charge = game({
      active: mon(LUCARIO, 2),
      bench: [mon(SOLROCK), mon(MAKUHITA)],
      discard: [ENERGY, ENERGY],
    });
    charge = applyAction(charge, chooseAction(charge, 'bot'));
    expect(chooseAction(charge, 'bot')).toMatchObject({ picks: [1] });
    charge = applyAction(charge, chooseAction(charge, 'bot'));
    expect(chooseAction(charge, 'bot')).toMatchObject({ picks: [1] });
    state.players.bot.discard = [];
    expect(attackName(game({ active: mon(LUCARIO, 2), bench: [mon(RIOLU)] }))).toBe('Mega Brave');
    // Only for 2 Energy into a Pokemon that needs them (the Aura Jabs above): one Energy, or only a Solrock to
    // take them, is not worth the 140 damage Mega Brave adds.
    const jab = (bench: PokemonInPlay[], energy: number) =>
      attackName(game({ active: mon(LUCARIO, 2), bench, discard: Array(energy).fill(ENERGY) }));
    expect(jab([mon(RIOLU), mon(MAKUHITA)], 1)).toBe('Mega Brave');
    expect(jab([mon(SOLROCK), mon(SOLROCK), mon(LUNATONE)], 3)).toBe('Mega Brave');
    expect(jab([mon(RIOLU, 1), mon(SOLROCK)], 3)).toBe('Mega Brave'); // Riolu is 1 short
  });

  it('swaps a damaged Mega Lucario for a healthy one that can attack', () => {
    const hurt = mon(LUCARIO, 2, { damageCounters: 20 });
    expect(move({ active: hurt, bench: [mon(LUCARIO, 2)] })).toMatchObject({ type: 'Retreat' });
    expect(move({ active: hurt, bench: [mon(LUCARIO)] }).type).not.toBe('Retreat');
  });

  it('plays Switch only when retreating can’t do it', () => {
    const trapped = mon(MAKUHITA, 0);
    expect(move({ active: trapped, bench: [mon(LUCARIO, 2)], hand: [SWITCH] })).toMatchObject({
      type: 'UseTrainer',
      cardId: SWITCH,
    });
    expect(move({ active: mon(MAKUHITA, 2), bench: [mon(LUCARIO, 2)], hand: [SWITCH] }).type).toBe(
      'Retreat',
    );
  });

  it('promotes the main attacker, else one that retreats for free', () => {
    const promote = (bench: PokemonInPlay[]) => {
      const state = game({ bench });
      state.phase = 'promotion';
      state.pendingPromotions = ['bot'];
      return choosePromotion(state, 'bot');
    };
    const balloon = mon(MAKUHITA, 0, { tools: [BALLOON] });
    expect(promote([mon(SOLROCK, 1), balloon, mon(LUCARIO, 1)])).toMatchObject({ benchIndex: 2 });
    expect(promote([mon(SOLROCK, 1), balloon, mon(RIOLU)])).toMatchObject({ benchIndex: 1 });
  });
});

describe('cards', () => {
  /** `others`: how many other cards (Boss's Orders, useless here) are in hand. */
  const lunar = (turn: number, energy: number, others = 4) => {
    const state = game({
      active: mon(SOLROCK, 1),
      bench: [mon(LUNATONE)],
      hand: [...Array(energy).fill(ENERGY), ...Array(others).fill(BOSS)],
      theirBench: [],
      turn,
    });
    state.turnFlags.energyAttached = true;
    return chooseAction(state, 'bot').type;
  };

  it('draws with Lunar Cycle freely early, and keeps an Energy later', () => {
    expect(lunar(2, 1)).toBe('UseAbility');
    expect(lunar(5, 1)).not.toBe('UseAbility');
    expect(lunar(5, 2)).toBe('UseAbility');
    expect(lunar(5, 1, 0)).toBe('UseAbility'); // nothing planned for next turn
  });

  it("plays Ciphermaniac's Codebreaking before Lunar Cycle, and draws what it stacked", () => {
    let state = game({
      active: mon(LUCARIO, 2),
      bench: [mon(SOLROCK, 1), mon(LUNATONE), mon(RIOLU), mon(MAKUHITA)],
      hand: [CIPHER, ENERGY],
      turn: 2,
    });
    state.turnFlags.energyAttached = true;
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: CIPHER });
    state = applyAction(state, chooseAction(state, 'bot'));
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseAbility' });
  });

  it('does not spend the last Bench spaces on Shaymin while the board still wants Pokemon', () => {
    const shaymin = CARD_LIST.find((c) => c.name === 'Shaymin' && c.abilities?.length)!.id;
    const sniper = () => makeMon(cardNamed('Cacturne', 'Linear Attack'));
    const bench = (extra: PokemonInPlay[]) => {
      const state = game({
        active: mon(SOLROCK),
        bench: [mon(LUNATONE), mon(RIOLU), ...extra],
        hand: [shaymin],
        theirs: sniper(),
        turn: 1,
      });
      state.turnFlags.energyAttached = true;
      return chooseAction(state, 'bot').type;
    };
    expect(bench([])).not.toBe('PlayBasicToBench'); // Makuhita and a second Riolu still to come
    expect(bench([mon(RIOLU), mon(MAKUHITA)])).not.toBe('PlayBasicToBench'); // the last space stays open
    expect(bench([mon(RIOLU)])).not.toBe('PlayBasicToBench');
  });

  it('does not fetch a Basic it has no room to bench', () => {
    const state = game({
      active: mon(SOLROCK),
      bench: [mon(LUNATONE), mon(RIOLU), mon(RIOLU), mon(MAKUHITA), mon(SOLROCK)],
      hand: [named('Fighting Gong')],
      turn: 2,
    });
    state.turnFlags.energyAttached = true;
    let next = applyAction(state, {
      type: 'UseTrainer',
      player: 'bot',
      cardId: named('Fighting Gong'),
    });
    expect(next.pendingSearch).toBeTruthy();
    next = applyAction(next, chooseAction(next, 'bot'));
    const taken = next.players.bot.hand.map((id) => CARD_DB[id]);
    expect(taken.some((card) => card.supertype === 'Pokemon' && !card.evolvesFrom)).toBe(false);
  });

  it('keeps the Energy attachment for last, unless a Supporter would shuffle it away', () => {
    const GONG = named('Fighting Gong');
    const setup = { active: mon(RIOLU), bench: [mon(SOLROCK)] };
    expect(move({ ...setup, hand: [ENERGY, GONG] })).toMatchObject({ cardId: GONG });
    expect(move({ ...setup, hand: [ENERGY, LILLIE] })).toMatchObject({ type: 'AttachEnergy' });
    // ...and with nothing left to play it is attached before attacking or passing.
    expect(move({ ...setup, hand: [ENERGY] })).toMatchObject({ type: 'AttachEnergy' });
  });

  it('Gravity Mountain is dead only against a deck with no Stage 2 left, not one not yet in play', () => {
    const stage2 = (cards: string[]) =>
      cards.some((id) => CARD_DB[id].subtypes?.includes('Stage 2'));
    const [withStage2, without] = [true, false].map((has) =>
      OPPONENT_DECKS.find((deck) => stage2(deck.cards) === has)!,
    );
    const dead = (deck: { cards: string[] }) => {
      const state = game({ hand: [MOUNTAIN, ENERGY, ENERGY, ENERGY, ENERGY] });
      state.deckLists = { player: deck.cards, bot: [] };
      const rule = GENERAL_STRATEGY.priorities.discard!.find((r) => r.card === 'Gravity Mountain')!;
      return holds(state, 'bot', megaLucario, rule.when);
    };
    expect(dead(withStage2)).toBe(false); // none on the board does not make it dead
    expect(dead(without)).toBe(true);
  });

  it('considers Meowth ex with Ultra Ball when no Supporter is in hand to set up with', () => {
    const fetched = (hand: string[]) => {
      let state = game({
        active: mon(RIOLU, 1),
        bench: [mon(SOLROCK), mon(LUNATONE), mon(MAKUHITA)],
        hand,
        turn: 2,
      });
      state.turnFlags.energyAttached = true;
      state.turnFlags.supporterPlayed = true;
      const inHand = new Set(hand);
      state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === 'Mega Lucario')!.cards.filter(
        (id) => !inHand.has(id),
      );
      state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: ULTRA });
      state = applyAction(state, chooseAction(state, 'bot'));
      state = applyAction(state, chooseAction(state, 'bot'));
      return state.players.bot.hand.map((id) => CARD_DB[id].name);
    };
    const filler = [ENERGY, ENERGY, MOUNTAIN];
    expect(fetched([ULTRA, LUCARIO, ...filler])).toContain('Meowth ex');
    expect(fetched([ULTRA, LUCARIO, LILLIE, ...filler])).not.toContain('Meowth ex');
  });

  it('saves an Ultra Ball whose find it could not use this turn, unless Items may be locked', () => {
    const locks = (deck: { cards: string[] }) =>
      deck.cards.some((id) =>
        CARD_DB[id].attacks?.some((attack) => /can't play any Item cards/.test(attack.text ?? '')),
      );
    const [locking, free] = [true, false].map((has) =>
      OPPONENT_DECKS.find((d) => locks(d) === has)!,
    );
    const plays = (deck: { cards: string[] }) => {
      const hand = [ULTRA, ENERGY, ENERGY, MOUNTAIN];
      let state = game({
        active: mon(RIOLU, 1),
        bench: [mon(SOLROCK), mon(LUNATONE), mon(MAKUHITA), mon(RIOLU), mon(RIOLU)],
        hand,
        turn: 1,
      });
      state.turnFlags.energyAttached = true;
      state.deckLists = { player: deck.cards, bot: [] };
      const inHand = new Set(hand);
      state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === 'Mega Lucario')!.cards.filter(
        (id) => !inHand.has(id),
      );
      let action = chooseAction(state, 'bot');
      while (action.type === 'UseAbility') {
        state = applyAction(state, action); // (Lunar Cycle draws first; what is played after it is the question)
        action = chooseAction(state, 'bot');
      }
      return action.type === 'UseTrainer' && action.cardId === ULTRA;
    };
    expect(plays(free)).toBe(false);
    expect(plays(locking)).toBe(true);
  });

  it('sacrifices the easiest to replace when nothing can attack, never an unready Mega Lucario ex', () => {
    const promote = (bench: PokemonInPlay[], deck: string[]) => {
      const state = game({ active: mon(SOLROCK), bench, turn: 2 });
      state.players.bot.deck = deck;
      state.phase = 'promotion';
      state.pendingPromotions = ['bot'];
      const action = choosePromotion(state, 'bot');
      return action?.type === 'Promote' ? bench[action.benchIndex].card.name : null;
    };
    const lunatone = [mon(LUNATONE), mon(SOLROCK), mon(LUCARIO)];
    // More Solrock than Lunatone left to find: Solrock is the one to give up (Bench order does not decide).
    expect(promote(lunatone, [SOLROCK, SOLROCK, LUNATONE])).toBe('Solrock');
    expect(promote(lunatone.slice().reverse(), [SOLROCK, SOLROCK, LUNATONE])).toBe('Solrock');
    // More Lunatone left: then it is Lunatone.
    expect(promote(lunatone, [SOLROCK, LUNATONE, LUNATONE])).toBe('Lunatone');
    // Equal copies: the less important attacker, Hariyama, before the rest.
    expect(promote([mon(SOLROCK), mon(HARIYAMA), mon(LUCARIO)], [SOLROCK, HARIYAMA])).toBe(
      'Hariyama',
    );
  });

  it('benches nothing during setup after the Active', () => {
    let state = createInitialState(5, { deckNames: { bot: 'Mega Lucario' } });
    state.setup!.coinWinner = 'bot';
    state = applyAction(state, { type: 'ChooseFirst', player: 'bot', first: 'bot' });
    state.players.bot.hand = [RIOLU, SOLROCK, LUNATONE, MAKUHITA, LUCARIO];
    state.players.bot.active = null;
    state.setup!.stage.bot = 'place';
    state = applyAction(state, chooseSetupAction(state, 'bot')!);
    expect(state.players.bot.active).not.toBeNull();
    expect(chooseSetupAction(state, 'bot')).toMatchObject({ type: 'ConfirmSetup' });
  });

  it('uses Premium Power Pro only for a Knock Out', () => {
    const power = (hp: number) => move({ active: mon(LUCARIO, 1), hand: [PPP], theirs: dummy(hp) });
    expect(power(150)).toMatchObject({ cardId: PPP }); // 130 + 30
    expect(power(200).type).toBe('Attack');
  });

  it('attaches Air Balloon to Makuhita or Solrock, and to Mega Lucario late', () => {
    const setup = { active: mon(LUCARIO, 2), bench: [mon(MAKUHITA)], hand: [BALLOON] };
    expect(move(setup)).toMatchObject({ type: 'AttachTool', target: 0 });
    const late = game(setup);
    late.players.bot.prizes = late.players.bot.prizes.slice(0, 3);
    expect(chooseAction(late, 'bot')).toMatchObject({ type: 'AttachTool', target: 'active' });
  });

  it('plays Gravity Mountain only against a Stage 2', () => {
    const stage2 = mon(CARD_LIST.find((c) => c.name === 'Alakazam')!.id);
    const setup = { active: mon(LUCARIO, 2), hand: [MOUNTAIN] };
    expect(move(setup).type).toBe('Attack');
    expect(move({ ...setup, theirs: stage2 })).toMatchObject({ cardId: MOUNTAIN });
  });

  it("plays Wally's Compassion only when the healed Pokémon survives the next hit", () => {
    const hitter = (damage: number) => dummy(990, { attacks: [{ name: 'Hit', cost: [], damage }] });
    const setup = (damage: number, hurt = 20) => ({
      active: mon(LUCARIO, 2, { damageCounters: hurt }),
      hand: [WALLY],
      theirs: hitter(damage),
    });
    expect(move(setup(200))).toMatchObject({ cardId: WALLY });
    expect((move(setup(340)) as { cardId?: string }).cardId).not.toBe(WALLY);
    expect((move(setup(200, 5)) as { cardId?: string }).cardId).not.toBe(WALLY); // not low
  });

  it('plays Judge against a large hand or from a hand that cannot attack, and only with no better Supporter', () => {
    const play = (hand: string[], theirHand: number, armed = true) => {
      const state = game({
        active: mon(SOLROCK, armed ? 1 : 0),
        bench: [mon(LUNATONE)],
        hand,
        theirBench: [],
      });
      state.turnFlags.energyAttached = true;
      state.players.player.hand = Array(theirHand).fill(ENERGY);
      return chooseAction(state, 'bot') as { cardId?: string };
    };
    expect(play([JUDGE], 8).cardId).toBe(JUDGE);
    expect(play([JUDGE, ...Array(5).fill(ENERGY)], 3).cardId).not.toBe(JUDGE);
    // A small hand of our own (5 or fewer, no Lillie's): Judge as a draw.
    expect(play([JUDGE], 3).cardId).toBe(JUDGE);
    expect(play([JUDGE, LILLIE], 8).cardId).toBe(LILLIE);
    // A dead hand: no attack and no Energy in hand. A new 4 beats it, whatever the opponent holds.
    expect(play([JUDGE, PPP], 3, false).cardId).toBe(JUDGE);
  });

  it('puts Air Balloon on a stuck Active when a Benched attacker is ready', () => {
    const state = game({
      active: mon(RIOLU, 0, { damageCounters: 7 }),
      bench: [mon(SOLROCK, 1), mon(LUNATONE)],
      hand: [BALLOON],
      turn: 4,
    });
    state.turnFlags.energyAttached = true;
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'AttachTool',
      cardId: BALLOON,
      target: 'active',
    });
  });

  it('keeps Mega Lucario ex and one Premium Power Pro, and pays for Ultra Ball with the second', () => {
    // Ultra Ball for a Riolu: Mega Lucario ex waits for it, and only one boost is held.
    let state = game({
      active: mon(SOLROCK, 1),
      bench: [mon(LUNATONE)],
      hand: [ULTRA, MOUNTAIN, PPP, PPP, LUCARIO],
      turn: 2,
    });
    state.players.bot.deck = [RIOLU, ...state.players.bot.deck];
    state.turnFlags.energyAttached = true;
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: ULTRA });
    state = applyAction(state, chooseAction(state, 'bot'));
    const gone = state.players.bot.discard.map((id) => CARD_DB[id].name);
    expect(gone).toContain('Gravity Mountain');
    expect(gone).toContain('Premium Power Pro');
    expect(gone).not.toContain('Mega Lucario ex');
    // Two boosts and a lone Judge: the second boost pays for the Ultra Ball with the first.
    const held = game({ active: mon(SOLROCK, 1), hand: [ULTRA, PPP, PPP, JUDGE, POKE_PAD] });
    expect(canSpare(held, 'bot', megaLucario, ULTRA)).toBe(true);
  });

  it('discards spare setup pieces and Energy early, keeping what it needs', () => {
    let state = game({
      active: mon(SOLROCK),
      bench: [mon(LUNATONE), mon(RIOLU), mon(RIOLU), mon(MAKUHITA)],
      hand: [ULTRA, LUCARIO, BOSS, LUNATONE, ENERGY, ENERGY],
      turn: 2,
    });
    state.turnFlags.energyAttached = true;
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: ULTRA });
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.discard).not.toContain(LUCARIO);
    expect(state.players.bot.discard).not.toContain(BOSS);
    expect(state.players.bot.discard).toContain(LUNATONE);
  });
});

describe('boards reviewed by the player', () => {
  /** Let the bot play out its turn; the moves it made and the game after. */
  function playTurn(state: GameState) {
    const moves: Action[] = [];
    let current = state;
    for (let i = 0; i < 40 && current.phase === 'main' && current.turn === 'bot'; i += 1) {
      if (actingPlayer(current) !== 'bot') break;
      const action = chooseAction(current, 'bot');
      moves.push(action);
      const next = applyAction(current, action);
      expect(next, JSON.stringify(action)).not.toBe(current);
      current = next;
    }
    return { moves, end: current };
  }
  const taken = (before: GameState, end: GameState) =>
    before.players.bot.prizes.length - end.players.bot.prizes.length;
  const dragapult = (name: string, extra: Partial<PokemonInPlay> = {}) =>
    makeMon(
      CARD_LIST.find((c) => c.name === name && c.attacks?.length)!,
      extra,
    );

  it('evolves the spare Riolu that Phantom Dive would Knock Out, fetching Mega Lucario ex for it', () => {
    const state = game({
      active: mon(LUCARIO, 2),
      bench: [mon(SOLROCK, 1), mon(LUNATONE), mon(RIOLU, 2, { damageCounters: 3 })],
      hand: [ULTRA, named('Genesect'), named('Shaymin'), JUDGE],
      theirs: dragapult('Dragapult ex'),
      theirBench: [dragapult('Drakloak')],
      turn: 5,
    });
    state.players.bot.deck = [LUCARIO, ENERGY, ENERGY, ENERGY];
    // (With a Mega Lucario ex already in play, the search still looks for one for the Riolu.)
    expect(neededCard(state, 'bot', megaLucario)?.kind).toBe('evolution');
    const bench = playTurn(state).end.players.bot.bench.map((p) => p.card.name);
    expect(bench).toContain('Mega Lucario ex');
  });
  const MEOWTH = named('Meowth ex');
  const FEZ = () => dragapult('Fezandipiti ex');

  it('1: opens by searching for free, keeping the draw Supporter and Meowth ex', () => {
    let state = game({
      active: mon(RIOLU),
      hand: [SOLROCK, MEOWTH, ENERGY, ULTRA, POKE_PAD, LILLIE, BALLOON],
      turn: 1,
    });
    state = structuredClone({ ...state, turnNumber: 1, firstPlayer: 'bot' as const });
    state.players.bot.deck = [LUNATONE, BOSS, RIOLU, MAKUHITA, LUCARIO, ENERGY, ENERGY];
    const { moves, end } = playTurn(state);
    expect(moves).not.toContainEqual(expect.objectContaining({ cardId: MEOWTH }));
    expect(end.players.bot.discard).not.toContain(LILLIE);
    expect(end.players.bot.bench.map((p) => p.card.id)).toContain(LUNATONE);
  });

  it('2: moves up Mega Lucario and gusts for 2 Prizes, not 1 with the Active', () => {
    const state = game({
      active: mon(SOLROCK, 1),
      bench: [mon(LUNATONE), mon(RIOLU, 1)],
      hand: [LUCARIO, ENERGY, ENERGY, PPP, BOSS, MAKUHITA],
      theirs: dragapult('Drakloak'),
      theirBench: [dragapult('Dreepy'), FEZ()],
    });
    const { end } = playTurn(state);
    expect(taken(state, end)).toBe(2);
  });

  it('3: heals the damaged Mega Lucario and feeds the backup', () => {
    const state = game({
      active: mon(LUCARIO, 2, { damageCounters: 20 }),
      bench: [mon(RIOLU), mon(LUNATONE), mon(SOLROCK, 1), mon(MAKUHITA)],
      hand: [LUCARIO, ENERGY, WALLY, SWITCH],
      discard: [ENERGY, ENERGY],
      theirs: dragapult('Dragapult ex'),
      theirBench: [dragapult('Dreepy'), dragapult('Drakloak')],
      turn: 5,
    });
    const { end } = playTurn(state);
    expect(end.players.bot.active!.damageCounters).toBe(0);
    expect(end.players.bot.bench[0].card.id).toBe(LUCARIO);
    expect(end.players.bot.bench[0].energyCards.length).toBeGreaterThan(0);
  });

  it('4: fetches Boss with Meowth ex to win', () => {
    const state = game({
      active: mon(LUCARIO, 2),
      bench: [mon(SOLROCK), mon(LUNATONE)],
      hand: [MEOWTH, JUDGE, ENERGY],
      theirs: dragapult('Dragapult ex'),
      theirBench: [dragapult('Fezandipiti ex', { damageCounters: 6 }), dragapult('Dreepy')],
      turn: 6,
    });
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 2);
    state.players.bot.deck.push(BOSS);
    expect(playTurn(state).end.winner).toBe('bot');
  });

  it('5: takes 2 Prizes, keeping the cards that do it', () => {
    const state = game({
      active: mon(LUCARIO, 1),
      bench: [mon(MAKUHITA, 1), mon(LUNATONE), mon(SOLROCK)],
      hand: [HARIYAMA, PPP, PPP, MOUNTAIN, ENERGY, ULTRA],
      theirs: dragapult('Dragapult ex'),
      theirBench: [dragapult('Fezandipiti ex', { damageCounters: 5 }), dragapult('Munkidori')],
    });
    const { end } = playTurn(state);
    expect(taken(state, end)).toBe(2);
  });

  it('5, without Hariyama: Gravity Mountain and a Premium Power Pro Knock Out Dragapult ex', () => {
    const state = game({
      active: mon(LUCARIO, 1),
      bench: [mon(LUNATONE), mon(SOLROCK)],
      hand: [PPP, PPP, MOUNTAIN, ENERGY, ULTRA],
      theirs: dragapult('Dragapult ex'),
      theirBench: [dragapult('Munkidori')],
    });
    const { end } = playTurn(state);
    expect(taken(state, end)).toBe(2);
    expect(end.players.bot.hand).toContain(PPP); // only one was needed
  });

  it('6: draws with the only Energy when there is no plan for the next turn', () => {
    const state = game({
      active: mon(LUNATONE),
      bench: [mon(RIOLU), mon(SOLROCK)],
      hand: [ENERGY],
      turn: 4,
    });
    expect(chooseAction(state, 'bot').type).toBe('UseAbility');
  });
});

describe('misplay review, 2026-12-25', () => {
  /** What Meowth ex fetches, with this many cards in the opponent's hand and Prizes of the bot's left. */
  const fetched = (theirHand: number, prizes = 6) => {
    let state = game({ active: mon(SOLROCK), bench: [mon(RIOLU)], hand: [named('Meowth ex')], turn: 2 });
    state.players.bot.deck = [JUDGE, LILLIE, ENERGY, ENERGY, JUDGE];
    state.players.bot.prizes = state.players.bot.prizes.slice(0, prizes);
    state.players.player.hand = Array(theirHand).fill(ENERGY);
    for (let i = 0; i < 5 && !state.pendingSearch; i += 1) state = applyAction(state, chooseAction(state, 'bot'));
    const pick = chooseAction(state, 'bot');
    return pick.type === 'ResolveSearch' ? state.players.bot.deck[pick.picks[0]] : pick.type;
  };

  it("fetches Lillie's Determination at 6 Prizes, not a Judge that gives the opponent cards", () => {
    expect(fetched(1)).toBe(LILLIE);
    expect(fetched(4)).toBe(LILLIE);
    // (The two rank the same otherwise: deck order.)
    expect(fetched(9)).toBe(JUDGE);
    expect(fetched(1, 5)).toBe(JUDGE);
  });

  it('keeps Mega Brave for a Knock Out that Aura Jab does not make', () => {
    const against = (hp: number) => attackName(game({ active: mon(LUCARIO, 2), theirs: dummy(hp) }));
    expect(against(130)).toBe('Aura Jab');
    expect(against(140)).toBe('Mega Brave');
    expect(against(300)).toBe('Mega Brave');
  });

  it('benches Shaymin first when Jetting Blow would Knock Out a Benched Pokemon', () => {
    const SHAYMIN = CARD_LIST.find((c) => c.name === 'Shaymin' && c.abilities?.length)!.id;
    const WATER = named('Water Energy');
    const starmie = makeMon(cardNamed('Mega Starmie ex'), { energyCards: [WATER] });
    const board = (damageCounters: number, theirs: PokemonInPlay) =>
      move({
        active: mon(LUCARIO, 2),
        bench: [mon(SOLROCK), mon(LUNATONE), mon(RIOLU, 0, { damageCounters })],
        hand: [MAKUHITA, SHAYMIN],
        theirs,
      });
    expect(board(3, starmie)).toMatchObject({ type: 'PlayBasicToBench', cardId: SHAYMIN });
    expect(board(0, starmie)).toMatchObject({ type: 'PlayBasicToBench', cardId: MAKUHITA });
    expect(board(3, dummy(990))).toMatchObject({ type: 'PlayBasicToBench', cardId: MAKUHITA });
  });
});
