import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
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
import type { GameState, PokemonInPlay } from '../engine/types';
import { chooseAction, choosePromotion } from './bot';
import { planFor } from './plan';
import { DECK_STRATEGIES } from './strategy/decks';
import type { Condition } from './strategy/types';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string, over: Partial<PokemonInPlay> = {}) =>
  makeMon(CARD_DB[named(name)], { turnPlayed: 0, ...over });
const mist = { energyCards: [named('Mist Energy')] };

/** The bot's 3rd turn, Mega Lopunny against Mega Lucario ex (340 HP: no Knock Out), with an empty hand. */
function game(active: PokemonInPlay, bench: PokemonInPlay[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Lopunny', player: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', []);
  state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === 'Mega Lopunny')!.cards.slice(
    0,
    30,
  );
  state.turnFlags.energyAttached = true;
  return withActive(state, 'player', mon('Mega Lucario ex'));
}

describe('Mega Lopunny: Gale Thrust pivots', () => {
  it('brings the Active Lopunny back up through a Benched Dudunsparce', () => {
    // It attacked last turn: retreat for free (Air Balloon) into Dudunsparce, Run Away Draw, promote it again.
    const stuck = mon('Mega Lopunny ex', { ...mist, tools: [named('Air Balloon')] });
    let state = game(stuck, [mon('Buneary'), mon('Dudunsparce')]);
    const retreat = chooseAction(state, 'bot');
    expect(retreat).toMatchObject({ type: 'Retreat', benchIndex: 1 });
    state = applyAction(state, retreat);
    const draw = chooseAction(state, 'bot');
    expect(draw).toMatchObject({ type: 'UseAbility', target: 'active' });
    state = applyAction(state, draw);
    const back = state.players.bot.bench.findIndex((p) => p.card.name === 'Mega Lopunny ex');
    expect(choosePromotion(state, 'bot')).toMatchObject({ benchIndex: back });
  });

  it('benches a held Fan Rotom before Poffin on its first turn', () => {
    const state = game(mon('Psyduck'), [mon('Snorunt')]);
    state.turnNumber = 1;
    const hand = withHand(state, 'bot', [named('Buddy-Buddy Poffin'), named('Fan Rotom')]);
    expect(chooseAction(hand, 'bot')).toMatchObject({
      type: 'PlayBasicToBench',
      cardId: named('Fan Rotom'),
    });
  });

  it('takes Fan Rotom with its first-turn Poffin', () => {
    let state = game(mon('Psyduck'), []);
    state.turnNumber = 1;
    state = withHand(state, 'bot', [named('Buddy-Buddy Poffin')]);
    state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === 'Mega Lopunny')!.cards;
    state = applyAction(state, chooseAction(state, 'bot'));
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.bench.map((p) => p.card.name)).toContain('Fan Rotom');
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseAbility' });
  });

  it('leaves Fan Rotom in the deck under Watchtower with no Battle Cage', () => {
    let state = game(mon('Psyduck'), []);
    state.turnNumber = 1;
    state.stadium = named("Team Rocket's Watchtower");
    state.stadiumOwner = 'player';
    state = withHand(state, 'bot', [named('Buddy-Buddy Poffin')]);
    state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === 'Mega Lopunny')!.cards;
    state = applyAction(state, chooseAction(state, 'bot'));
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.bench.length).toBeGreaterThan(0);
    expect(state.players.bot.bench.map((p) => p.card.name)).not.toContain('Fan Rotom');
  });

  it('never Teleports a lone Active Abra away (that loses the game)', () => {
    const state = game(mon('Abra', { card: CARD_DB['TWM-80'] }), []);
    expect(chooseAction(state, 'bot')).not.toMatchObject({ type: 'UseAbility' });
  });

  it('makes Froslass the main attacker only against Fighting mains', () => {
    const state = game(mon('Dudunsparce'), []);
    expect(planFor(state, 'bot')?.attackers?.main).toEqual(['Mega Froslass ex']);
    state.deckNames = { bot: 'Mega Lopunny', player: 'Mega Excadrill' };
    expect(planFor(state, 'bot')?.attackers?.main).toEqual(['Mega Lopunny ex', 'Mega Froslass ex']);
  });

  it("keeps a set-up Knock Out over Wally's Compassion", () => {
    // 90 HP left on Lucario: Spiky Hopper's 160 takes it, and healing would take the Energy back.
    const two = { energyCards: [named('Mist Energy'), named('Mist Energy')], damageCounters: 20 };
    let state = game(mon('Mega Lopunny ex', two), [mon('Buneary')]);
    state = withActive(state, 'player', mon('Mega Lucario ex', { damageCounters: 25 }));
    state = withHand(state, 'bot', [named("Wally's Compassion")]);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Attack', attackIndex: 1 });
  });

  it("plays Lucian into a big hand by the plan's rule, with a full hand of its own", () => {
    let state = game(mon('Fan Rotom'), []);
    state = withHand(state, 'bot', [named('Lucian'), ...Array(5).fill(named('Psyduck'))]);
    state = withHand(state, 'player', Array(8).fill(named('Psyduck')));
    state.turnFlags.supporterPlayed = false;
    state.players.bot.bench = Array(5).fill(mon('Fan Rotom'));
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: named('Lucian'),
    });
  });

  it('retreats a damaged Lopunny they can Knock Out rather than chip with it', () => {
    // Mega Brave's 270 takes the 130 HP left; 60 damage takes no Prize.
    let state = game(mon('Mega Lopunny ex', { ...mist, damageCounters: 20 }), [mon('Dudunsparce')]);
    state = withActive(
      state,
      'player',
      mon('Mega Lucario ex', { energyCards: Array(2).fill('MEE-6') }),
    );
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Retreat', benchIndex: 0 });
  });

  it('draws with its only Dudunsparce when nothing can attack', () => {
    const state = game(mon('Fan Rotom'), [mon('Dudunsparce'), mon('Abra')]);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseAbility', target: 0 });
    // But never down to a lone Pokemon.
    const alone = game(mon('Fan Rotom'), [mon('Dudunsparce')]);
    expect(chooseAction(alone, 'bot')).not.toMatchObject({ type: 'UseAbility' });
  });

  it("puts Hero's Cape on a Benched Froslass", () => {
    let state = game(mon('Fan Rotom'), [mon('Mega Froslass ex')]);
    state = withHand(state, 'bot', [named("Hero's Cape")]);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'AttachTool', target: 0 });
  });

  it("never discards Hero's Cape for Ultra Ball", () => {
    // Only the Cape and one other card to pay with: Ultra Ball waits.
    let state = game(mon('Dudunsparce'), [mon('Buneary')]);
    state = withHand(state, 'bot', [named('Ultra Ball'), named("Hero's Cape"), named('Psyduck')]);
    expect(chooseAction(state, 'bot')).not.toMatchObject({ cardId: named('Ultra Ball') });
  });

  it('gives a Froslass holding Mist its first Water', () => {
    let state = game(mon('Fan Rotom'), [mon('Mega Froslass ex', mist), mon('Snorunt')]);
    state = withHand(state, 'bot', [named('Water Energy')]);
    state.turnFlags.energyAttached = false;
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 0 });
  });

  it('holds Battle Cage against a Dragapult deck rather than pay Ultra Ball with it', () => {
    let state = game(mon('Fan Rotom'), [mon('Buneary')]);
    state.deckNames = { bot: 'Mega Lopunny', player: 'Dragapult' };
    state = withActive(state, 'player', mon('Dragapult ex'));
    state = withHand(state, 'bot', [
      named('Ultra Ball'),
      named('Battle Cage'),
      named('Battle Cage'),
    ]);
    expect(chooseAction(state, 'bot')).not.toMatchObject({ cardId: named('Ultra Ball') });
  });

  it('keeps the Knock Out Resentful Refrain has over Lucian', () => {
    let state = game(mon('Mega Froslass ex', { energyCards: [named('Water Energy')] }), [
      mon('Buneary'),
    ]);
    state = withHand(state, 'bot', [named('Lucian')]);
    state = withHand(state, 'player', Array(8).fill(named('Psyduck')));
    state.turnFlags.supporterPlayed = false;
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Attack' });
  });

  it('benches nothing their counters can take toward their last 2 Prizes', () => {
    let state = game(mon('Fan Rotom'), [mon('Mega Lopunny ex')]);
    state.deckNames = { bot: 'Mega Lopunny', player: 'Dragapult' };
    state = withActive(state, 'player', mon('Dragapult ex'));
    state.players.player.prizes = state.players.player.prizes.slice(0, 2);
    state = withHand(state, 'bot', [named('Abra')]);
    expect(chooseAction(state, 'bot')).not.toMatchObject({ type: 'PlayBasicToBench' });
  });

  it('does not bring a doomed Lopunny back up when its Knock Out loses the game', () => {
    const hurt = { ...mist, damageCounters: 20, tools: [named('Air Balloon')] };
    let state = game(mon('Mega Lopunny ex', hurt), [mon('Dudunsparce'), mon('Fan Rotom')]);
    state = withActive(
      state,
      'player',
      mon('Mega Lucario ex', { energyCards: Array(2).fill('MEE-6') }),
    );
    state.players.player.prizes = state.players.player.prizes.slice(0, 2);
    // It steps back behind Dudunsparce, which then stays: no Run Away Draw that brings Lopunny up again.
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.active?.card.name).toBe('Dudunsparce');
    const next = chooseAction(state, 'bot');
    if (next.type === 'UseAbility') {
      state = applyAction(state, next);
      const up = choosePromotion(state, 'bot') as { benchIndex: number };
      expect(state.players.bot.bench[up.benchIndex].card.name).toBe('Fan Rotom');
    }
  });

  it('heals a Benched Mega while the Active one keeps its Knock Out', () => {
    const two = { energyCards: Array(2).fill(named('Mist Energy')), damageCounters: 1 };
    let state = game(mon('Mega Lopunny ex', two), [
      mon('Mega Froslass ex', { damageCounters: 20 }),
    ]);
    state = withActive(state, 'player', mon('Mega Lucario ex', { damageCounters: 25 }));
    state = withHand(state, 'bot', [named("Wally's Compassion")]);
    state.turnFlags.supporterPlayed = false;
    state = applyAction(state, chooseAction(state, 'bot'));
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.bench[0].damageCounters).toBe(0);
    expect(state.players.bot.active?.energyCards).toHaveLength(2);
  });

  it('plays Lucian out of a dead hand of 2 other cards', () => {
    let state = game(mon('Fan Rotom'), [mon('Buneary')]);
    state = withHand(state, 'bot', [
      named('Lucian'),
      named('Psyduck'),
      named("Wally's Compassion"),
    ]);
    state.turnFlags.supporterPlayed = false;
    state.players.bot.bench = Array(5).fill(mon('Buneary'));
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: named('Lucian'),
    });
  });

  it('lets Fan Rotom take the Knock Out it already has', () => {
    const two = { energyCards: Array(2).fill(named('Mist Energy')) };
    let state = game(mon('Fan Rotom', two), [mon('Mega Lopunny ex', two)]);
    state = withActive(state, 'player', mon('Budew'));
    state.stadium = named('Battle Cage');
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Attack' });
  });

  it('heals the Benched Lopunny before bringing it back up', () => {
    const hurt = { ...mist, damageCounters: 20 };
    let state = game(mon('Dudunsparce'), [mon('Mega Lopunny ex', hurt)]);
    state = withHand(state, 'bot', [named("Wally's Compassion")]);
    state.turnFlags.supporterPlayed = false;
    state.turnFlags.energyAttached = false;
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: named("Wally's Compassion"),
    });
  });

  it('pivots Lopunny up for 230 and puts a pivot in front between turns', () => {
    // Run Away Draw from the Active, then Lopunny is promoted (its 230 beats Dudunsparce's Land Crush).
    const lucario = game(mon('Dudunsparce'), [mon('Dunsparce'), mon('Mega Lopunny ex', mist)]);
    const dudu = withActive(lucario, 'player', mon('Mega Starmie ex'));
    const draw = chooseAction(dudu, 'bot');
    expect(draw).toMatchObject({ type: 'UseAbility', target: 'active' });
    const promoting = applyAction(dudu, draw);
    expect(choosePromotion(promoting, 'bot')).toMatchObject({ benchIndex: 1 });
    // The owner: against Mega Lucario ex it goes up only for a Knock Out.
    const up = applyAction(lucario, draw);
    expect(choosePromotion(up, 'bot')).toMatchObject({ benchIndex: 0 });

    // Balloon swap: the Active Lopunny retreats for free into the Benched one.
    const ballooned = mon('Mega Lopunny ex', { ...mist, tools: [named('Air Balloon')] });
    const swap = game(ballooned, [mon('Buneary'), mon('Mega Lopunny ex', mist)]);
    expect(chooseAction(swap, 'bot')).toMatchObject({ type: 'Retreat', benchIndex: 1 });

    // Between turns, Dudunsparce goes in front of the waiting Lopunny, not Lopunny itself.
    const between = game(mon('Buneary'), [mon('Mega Lopunny ex', mist), mon('Dudunsparce')]);
    between.players.bot.active = null;
    between.phase = 'promotion';
    between.pendingPromotions = ['bot'];
    between.turn = 'player';
    expect(choosePromotion(between, 'bot')).toMatchObject({ benchIndex: 1 });

    // No Stadium: Assault Landing does nothing, so the Mist goes to the Benched Lopunny, not to Fan Rotom.
    const rotom = game(mon('Fan Rotom'), [mon('Mega Lopunny ex')]);
    rotom.turnFlags.energyAttached = false;
    rotom.players.bot.hand = [named('Mist Energy')];
    expect(chooseAction(rotom, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 0 });
    // No Mega yet: the Mist readies the Benched Buneary.
    const early = game(mon('Fan Rotom'), [mon('Dunsparce'), mon('Buneary')]);
    early.turnFlags.energyAttached = false;
    early.players.bot.hand = [named('Mist Energy')];
    expect(chooseAction(early, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 1 });
  });

  it('finds a plan for every pair of decks, a deck against itself too', () => {
    const state = game(mon('Buneary'), []);
    const names = DECK_STRATEGIES.map((strategy) => strategy.deck);
    for (const bot of names)
      for (const player of names)
        expect(() => planFor({ ...state, deckNames: { bot, player } }, 'bot'), player).not.toThrow();
  });

  it('asks for the plan of its own deck across the table without going round, whatever its `later` asks', () => {
    const state = { ...game(mon('Buneary'), []), deckNames: { bot: 'Mega Lopunny', player: 'Mega Lopunny' } };
    const later = DECK_STRATEGIES.find((strategy) => strategy.deck === 'Mega Lopunny')!.later!;
    const { when } = later;
    const asking: Condition[] = [
      { opponentMainType: 'Fighting' },
      { opponentMainHp: { min: 1000 } },
      { handAttackLoaded: true },
    ];
    try {
      for (const condition of asking) {
        later.when = condition;
        expect(planFor(state, 'bot')!.attackers!.main[0], JSON.stringify(condition)).toBe('Mega Lopunny ex');
      }
    } finally {
      later.when = when;
    }
  });
});
