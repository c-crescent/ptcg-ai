import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import {
  applyAction,
  canPlayTrainer,
  createInitialState,
  trainerUnavailableReason,
} from './actions';
import { abilityUnavailableReason } from './abilities';
import { chooseAction, runBotSearch } from '../ai/bot';
import { searchChoices } from './search';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
  withHand,
  cardNamed as named,
} from './testUtils';
import type { CardDef, GameState, PlayerId } from './types';

const fire = basicEnergyOf('Fire')!;
const metal = basicEnergyOf('Metal')!;
const lightning = basicEnergyOf('Lightning')!;
const tank = CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!;

/** The player's turn 4 with an empty hand and deck. */
function turnState(): GameState {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  state.players.player.hand = [];
  state.players.player.deck = [];
  return state;
}

const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const choose = (state: GameState, picks: number[], player: PlayerId = 'player') =>
  applyAction(state, { type: 'ResolveChoice', player, picks });
const mon = (name: string, overrides = {}) => makeMon(named(name), overrides);

describe('the play zone', () => {
  it('holds an Item that needs a choice until it is resolved, then discards it', () => {
    const sw = named('Switch');
    let state = withBench(withHand(turnState(), 'player', [sw.id]), 'player', [
      mon('Solrock'),
      mon('Lunatone'),
    ]);
    state = play(state, sw.id);
    expect(state.pendingChoice).not.toBeNull();
    expect(state.playZone).toEqual({ player: 'player', cardId: sw.id });
    expect(state.players.player.hand).toEqual([]);
    expect(state.players.player.discard).not.toContain(sw.id);
    state = choose(state, [1]);
    expect(state.playZone).toBeNull();
    expect(state.players.player.discard).toContain(sw.id);
  });

  it('discards a card with no choices straight away', () => {
    const judge = named('Judge');
    const state = play(withHand(turnState(), 'player', [judge.id]), judge.id);
    expect(state.playZone).toBeNull();
    expect(state.players.player.discard).toContain(judge.id);
  });

  it('blocks everything else while a choice is pending', () => {
    const sw = named('Switch');
    const state = play(
      withBench(withHand(turnState(), 'player', [sw.id]), 'player', [
        mon('Solrock'),
        mon('Lunatone'),
      ]),
      sw.id,
    );
    expect(applyAction(state, { type: 'EndTurn', player: 'player' })).toBe(state);
    expect(choose(state, [5])).toBe(state); // no such option
    expect(choose(state, [0, 1])).toBe(state); // too many
    expect(choose(state, [], 'player')).toBe(state); // too few
    expect(choose(state, [0], 'bot')).toBe(state); // not your choice
  });
});

describe("Switch and Boss's Orders", () => {
  it('Switch needs a Benched Pokémon and a forced choice happens at once', () => {
    const sw = named('Switch');
    const base = withHand(turnState(), 'player', [sw.id]);
    expect(trainerUnavailableReason(withBench(base, 'player', []), 'player', sw.id)).toContain(
      'no Benched',
    );
    const lone = play(withBench(base, 'player', [mon('Solrock')]), sw.id);
    expect(lone.pendingChoice).toBeNull(); // only one choice: made for you
    expect(lone.players.player.active!.card.name).toBe('Solrock');
    expect(lone.players.player.bench).toHaveLength(1);
  });

  it('Switch puts the old Active on the Bench without its Special Conditions', () => {
    const sw = named('Switch');
    let state = withActive(turnState(), 'player', mon('Charcadet', { status: ['Poisoned'] }));
    state = withBench(withHand(state, 'player', [sw.id]), 'player', [
      mon('Solrock'),
      mon('Lunatone'),
    ]);
    state = choose(play(state, sw.id), [1]);
    expect(state.players.player.active!.card.name).toBe('Lunatone');
    expect(state.players.player.bench.map((p) => p.card.name)).toEqual(['Solrock', 'Charcadet']);
    expect(state.players.player.bench[1].status).toEqual([]);
  });

  it("Boss's Orders brings a chosen Benched Pokémon of the opponent to the Active spot", () => {
    const boss = named("Boss's Orders");
    let state = withHand(turnState(), 'player', [boss.id]);
    state = withActive(state, 'bot', mon('Charcadet'));
    expect(trainerUnavailableReason(withBench(state, 'bot', []), 'player', boss.id)).toContain(
      'no Benched',
    );
    state = withBench(state, 'bot', [mon('Solrock'), mon('Lunatone')]);
    state = play(state, boss.id);
    expect(state.pendingChoice!.options).toHaveLength(2);
    state = choose(state, [1]);
    expect(state.players.bot.active!.card.name).toBe('Lunatone');
    expect(state.players.bot.bench.map((p) => p.card.name)).toEqual(['Solrock', 'Charcadet']);
    expect(state.turnFlags.supporterPlayed).toBe(true);
  });

  it("the bot uses Boss's Orders on the Pokémon with the least HP left", () => {
    const boss = named("Boss's Orders");
    let state = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    expect(state.turn).toBe('bot');
    state = withHand(state, 'bot', [boss.id]);
    state = withBench(state, 'player', [mon('Solrock'), mon('Lunatone', { damageCounters: 5 })]);
    const asked = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: boss.id });
    expect(asked.pendingChoice?.player).toBe('bot');
    const done = runBotSearch(asked);
    expect(done.pendingChoice).toBeNull();
    expect(done.players.player.active!.card.name).toBe('Lunatone');
  });
});

describe('Energy Switch', () => {
  it('moves a chosen basic Energy to another of your Pokémon in two steps', () => {
    const card = named('Energy Switch');
    let state = withActive(
      turnState(),
      'player',
      mon('Charcadet', { energyCards: [fire.id, metal.id] }),
    );
    state = withBench(withHand(state, 'player', [card.id]), 'player', [
      mon('Solrock'),
      mon('Lunatone'),
    ]);
    state = play(state, card.id);
    expect(state.pendingChoice!.options).toHaveLength(2); // both Energy cards
    state = choose(state, [1]); // the Metal Energy
    expect(state.playZone).not.toBeNull(); // still resolving
    expect(state.pendingChoice!.options).toHaveLength(2); // any Pokémon but the source
    state = choose(state, [1]);
    expect(state.players.player.active!.energyCards).toEqual([fire.id]);
    expect(state.players.player.bench[1].energyCards).toEqual([metal.id]);
    expect(state.playZone).toBeNull();
  });

  it('cannot be played without an Energy to move or a Pokémon to move it to', () => {
    const card = named('Energy Switch');
    const state = withHand(turnState(), 'player', [card.id]);
    expect(canPlayTrainer(state, 'player', card.id)).toBe(false);
  });
});

describe('Ultra Ball', () => {
  it('needs 2 other cards, discards the 2 you choose, then searches for a Pokémon', () => {
    const ball = named('Ultra Ball');
    const target = named('Solrock');
    const trainer = named('Judge');
    let state = withHand(turnState(), 'player', [ball.id, fire.id, trainer.id, metal.id]);
    state.players.player.deck = [lightning.id, target.id];
    state = play(state, ball.id);
    expect(state.pendingChoice!.options).toHaveLength(3);
    state = choose(state, [0, 2]); // discard the two Energy cards
    expect(state.players.player.hand).toEqual([trainer.id]);
    expect(state.players.player.discard).toEqual(expect.arrayContaining([fire.id, metal.id]));
    expect(state.playZone).not.toBeNull(); // the search is still to come
    expect(state.pendingSearch).not.toBeNull();
    state = applyAction(state, { type: 'ResolveSearch', player: 'player', picks: [1] });
    expect(state.players.player.hand).toEqual([trainer.id, target.id]);
    expect(state.playZone).toBeNull();
    expect(state.players.player.discard).toContain(ball.id);
  });

  it('cannot be played with fewer than 2 other cards in hand', () => {
    const ball = named('Ultra Ball');
    const state = withHand(turnState(), 'player', [ball.id, fire.id]);
    expect(trainerUnavailableReason(state, 'player', ball.id)).toContain('2 other cards');
  });
});

describe('Rare Candy', () => {
  const beldum = () => mon('Beldum');
  it('evolves a Basic Pokémon into a Stage 2 card from the hand, skipping Stage 1', () => {
    const candy = named('Rare Candy');
    const metagross = named('Metagross');
    let state = withActive(turnState(), 'player', beldum());
    state = withHand(state, 'player', [candy.id, metagross.id, fire.id]);
    state.players.player.active!.energyCards = [metal.id];
    state = play(state, candy.id); // one Basic, one Stage 2: both forced
    expect(state.pendingChoice).toBeNull();
    const active = state.players.player.active!;
    expect(active.card.name).toBe('Metagross');
    expect(active.evolvedFrom).toHaveLength(1);
    expect(active.energyCards).toEqual([metal.id]);
    expect(state.players.player.hand).toEqual([fire.id]);
  });

  it("can't be used on a Pokémon played this turn, on the first turn, or without a Stage 2", () => {
    const candy = named('Rare Candy');
    const metagross = named('Metagross');
    const fresh = withActive(turnState(), 'player', makeMon(named('Beldum'), { turnPlayed: 4 }));
    expect(
      canPlayTrainer(withHand(fresh, 'player', [candy.id, metagross.id]), 'player', candy.id),
    ).toBe(false);
    const noStage2 = withActive(turnState(), 'player', beldum());
    expect(canPlayTrainer(withHand(noStage2, 'player', [candy.id]), 'player', candy.id)).toBe(
      false,
    );
    const early = withActive(mainState('player'), 'player', beldum());
    expect(
      trainerUnavailableReason(
        withHand(early, 'player', [candy.id, metagross.id]),
        'player',
        candy.id,
      ),
    ).toBeTruthy();
  });
});

describe('Golden Flame', () => {
  it("attaches up to 2 Fire Energy from hand to a Benched Ethan's Pokémon", () => {
    const hooh = named("Ethan's Ho-Oh ex");
    let state = withActive(turnState(), 'player', makeMon(hooh));
    state = withBench(withHand(state, 'player', [fire.id, fire.id, metal.id]), 'player', [
      makeMon(hooh),
      mon('Solrock'),
    ]);
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toBeNull();
    state = applyAction(state, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: 0,
    });
    expect(state.pendingChoice!.options).toHaveLength(2); // the 2 Fire Energy, not the Metal
    state = choose(state, [0, 1]); // one Ethan's Pokémon on the Bench: the target is forced
    expect(state.pendingChoice).toBeNull();
    expect(state.players.player.bench[0].energyCards).toEqual([fire.id, fire.id]);
    expect(state.players.player.hand).toEqual([metal.id]);
  });

  it("is unavailable without a Benched Ethan's Pokémon or Fire Energy in hand", () => {
    const hooh = named("Ethan's Ho-Oh ex");
    const base = withHand(withActive(turnState(), 'player', makeMon(hooh)), 'player', [fire.id]);
    expect(abilityUnavailableReason(base, 'player', 'active', 0)).toContain("Ethan's");
    const noEnergy = withHand(withBench(base, 'player', [makeMon(hooh)]), 'player', [metal.id]);
    expect(abilityUnavailableReason(noEnergy, 'player', 'active', 0)).toContain('Fire Energy');
  });
});

describe('attacks that choose a target', () => {
  function setup(name: string, attackName: string, energy: string[]) {
    const attacker = named(name, attackName);
    let state = turnState();
    state.players.player.deck = [lightning.id];
    state = withActive(state, 'player', makeMon(attacker, { energyCards: energy }));
    state = withActive(state, 'bot', makeMon({ ...tank, weakness: undefined }));
    return { state, attacker };
  }
  const attack = (state: GameState, attacker: CardDef, attackName: string) =>
    applyAction(state, {
      type: 'Attack',
      player: 'player',
      attackIndex: attacker.attacks!.findIndex((a) => a.name === attackName),
    });

  it('Cruel Arrow: 100 to the chosen Pokémon, then the turn ends', () => {
    const { state, attacker } = setup('Fezandipiti ex', 'Cruel Arrow', [fire.id, fire.id, fire.id]);
    const benched = withBench(state, 'bot', [mon('Solrock'), mon('Lunatone')]);
    let after = attack(benched, attacker, 'Cruel Arrow');
    expect(after.pendingChoice!.options).toHaveLength(3); // their Active and 2 Benched
    expect(after.turn).toBe('player'); // not over yet
    after = choose(after, [2]);
    expect(after.players.bot.bench[1].damageCounters).toBe(10);
    expect(after.turn).toBe('bot');
  });

  it('Cruel Arrow can Knock Out a Benched Pokémon and takes its Prize cards', () => {
    const { state, attacker } = setup('Fezandipiti ex', 'Cruel Arrow', [fire.id, fire.id, fire.id]);
    const weak = makeMon({ ...named('Solrock'), hp: 70 });
    const benched = withBench(state, 'bot', [weak, mon('Lunatone')]);
    const prizes = benched.players.player.prizes.length;
    const after = choose(attack(benched, attacker, 'Cruel Arrow'), [1]);
    expect(after.players.bot.bench.map((p) => p.card.name)).toEqual(['Lunatone']);
    expect(after.players.player.prizes.length).toBe(prizes - 1);
    expect(after.log.join('\n')).toContain('Solrock was knocked out');
  });

  it('with only an Active Pokémon to hit, the target is chosen for you', () => {
    const { state, attacker } = setup('Fezandipiti ex', 'Cruel Arrow', [fire.id, fire.id, fire.id]);
    const after = attack(withBench(state, 'bot', []), attacker, 'Cruel Arrow');
    expect(after.pendingChoice).toBeNull();
    expect(after.players.bot.active!.damageCounters).toBe(10);
    expect(after.turn).toBe('bot');
  });

  it('Sonic Ripper: shuffles its Energy into the deck, then 220 to the chosen Pokémon', () => {
    const { state, attacker } = setup('Mega Skarmory ex', 'Sonic Ripper', [
      metal.id,
      metal.id,
      metal.id,
    ]);
    const benched = withBench(state, 'bot', [mon('Solrock')]);
    let after = attack(benched, attacker, 'Sonic Ripper');
    expect(after.players.player.active!.energyCards).toEqual([]);
    expect(after.players.player.deck).toHaveLength(4);
    after = choose(after, [0]); // their Active
    expect(after.players.bot.active!.damageCounters).toBe(22);
  });
});

describe('Energy Recycler (a choice among discarded cards)', () => {
  it('shuffles up to 5 chosen basic Energy cards from the discard pile into the deck', () => {
    const recycler = named('Energy Recycler');
    let state = withHand(turnState(), 'player', [recycler.id]);
    state.players.player.discard = [fire.id, named('Judge').id, metal.id, fire.id];
    state.players.player.deck = [lightning.id];
    expect(trainerUnavailableReason(state, 'player', recycler.id)).toBeNull();
    state = play(state, recycler.id);
    // Only the Energy cards can be picked, and they are options of the discard pile.
    expect(state.pendingChoice!.options.map((o) => o.kind)).toEqual([
      'discard',
      'discard',
      'discard',
    ]);
    expect(state.pendingChoice!.max).toBe(5);
    state = choose(state, [0, 2]); // a Fire and the other Fire
    expect(state.players.player.discard).toEqual([named('Judge').id, metal.id, recycler.id]);
    expect(state.players.player.deck).toHaveLength(3);
    expect(state.playZone).toBeNull();
  });

  it('cannot be played with no basic Energy in the discard pile', () => {
    const recycler = named('Energy Recycler');
    const state = withHand(turnState(), 'player', [recycler.id]);
    state.players.player.discard = [named('Judge').id];
    expect(canPlayTrainer(state, 'player', recycler.id)).toBe(false);
  });
});

describe('Crispin (a search that holds Energy to attach)', () => {
  const crispin = named('Crispin');
  const deckOf = [fire.id, fire.id, lightning.id, metal.id];
  const start = () => {
    let state = withActive(turnState(), 'player', mon('Charcadet'));
    state = withBench(withHand(state, 'player', [crispin.id]), 'player', [mon('Solrock')]);
    state.players.player.deck = [...deckOf];
    return play(state, crispin.id);
  };
  const answerSearch = (state: GameState, picks: number[]) =>
    applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
  const attach = (state: GameState, card: number, target: 'active' | number) =>
    applyAction(state, { type: 'ResolveAttach', player: 'player', card, target });

  it('does not allow two Energy cards of the same type', () => {
    const state = start();
    expect(state.pendingSearch!.distinct).toBe('type');
    expect(answerSearch(state, [0, 1])).toBe(state); // two Fire
    expect(answerSearch(state, [0, 2])).not.toBe(state); // Fire + Lightning
  });

  it('holds two different Energy cards until one is attached and the other goes to the hand', () => {
    let state = answerSearch(start(), [1, 3]); // Fire + Metal
    expect(state.pendingAttach!.cards).toEqual([fire.id, metal.id]);
    expect(state.players.player.hand).toEqual([]);
    expect(state.playZone).not.toBeNull(); // Crispin is still resolving
    expect(state.log.join('\n')).toContain('Fire Energy, Metal Energy'); // revealed
    // Nothing else can happen meanwhile, and illegal answers are refused.
    expect(applyAction(state, { type: 'EndTurn', player: 'player' })).toBe(state);
    expect(attach(state, 5, 'active')).toBe(state);
    expect(attach(state, 0, 3)).toBe(state); // no such Pokémon
    state = attach(state, 1, 0); // the Metal Energy goes on the Benched Solrock
    expect(state.players.player.bench[0].energyCards).toEqual([metal.id]);
    expect(state.players.player.hand).toEqual([fire.id]);
    expect(state.pendingAttach).toBeNull();
    expect(state.playZone).toBeNull();
    expect(state.players.player.discard).toContain(crispin.id);
    // The attachment is an effect: it does not use up the turn's Energy attachment.
    expect(state.turnFlags.energyAttached).toBe(false);
  });

  it('with only one Energy found, it goes straight to the hand', () => {
    const state = answerSearch(start(), [2]);
    expect(state.pendingAttach).toBeNull();
    expect(state.players.player.hand).toEqual([lightning.id]);
    expect(state.playZone).toBeNull();
  });

  it('the bot attaches the first held Energy to its Active Pokémon', () => {
    let state = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    state = withActive(withHand(state, 'bot', [crispin.id]), 'bot', mon('Charcadet'));
    state.players.bot.deck = [...deckOf];
    state = runBotSearch(
      applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: crispin.id }),
    );
    expect(state.pendingSearch).toBeNull();
    expect(state.pendingAttach).toBeNull();
    expect(state.players.bot.active!.energyCards).toHaveLength(1);
    expect(state.players.bot.hand).toHaveLength(1);
  });
});

describe('Metal Maker (look at the top 4, attach any number of Basic Metal Energy)', () => {
  const metang = named('Metang');
  const activateMetalMaker = (state: GameState) =>
    applyAction(state, { type: 'UseAbility', player: 'player', target: 'active', abilityIndex: 0 });
  const attach = (state: GameState, card: number, target: 'active' | number) =>
    applyAction(state, { type: 'ResolveAttach', player: 'player', card, target });
  const done = (state: GameState) => applyAction(state, { type: 'FinishAttach', player: 'player' });
  const start = (top: string[], rest: string[] = [lightning.id, lightning.id]) => {
    let state = withActive(turnState(), 'player', makeMon(metang));
    state = withBench(state, 'player', [mon('Solrock')]);
    state.players.player.deck = [...top, ...rest];
    return activateMetalMaker(state);
  };

  it('takes the top 4 cards aside; only Basic Metal Energy can be attached', () => {
    const state = start([metal.id, fire.id, named('Judge').id, metal.id]);
    const held = state.pendingAttach!;
    expect(held.cards).toEqual([metal.id, fire.id, named('Judge').id, metal.id]);
    expect(held.count).toBe('any');
    expect(state.players.player.deck).toHaveLength(2);
    expect(attach(state, 1, 'active')).toBe(state); // Fire Energy
    expect(attach(state, 2, 'active')).toBe(state); // a Trainer
    expect(applyAction(state, { type: 'EndTurn', player: 'player' })).toBe(state);
  });

  it('attaches the Metal Energy one by one to chosen Pokémon and ends when none are left', () => {
    let state = start([metal.id, fire.id, metal.id, lightning.id]);
    state = attach(state, 0, 'active');
    expect(state.pendingAttach).not.toBeNull();
    expect(attach(state, 0, 0)).toBe(state); // the same card twice
    state = attach(state, 2, 0); // the Benched Solrock
    expect(state.pendingAttach).toBeNull(); // nothing valid left: the effect is over
    expect(state.players.player.active!.energyCards).toEqual([metal.id]);
    expect(state.players.player.bench[0].energyCards).toEqual([metal.id]);
    // The 2 other looked-at cards went to the bottom of the deck.
    const deck = state.players.player.deck;
    expect(deck).toHaveLength(4);
    expect(deck.slice(0, 2)).toEqual([lightning.id, lightning.id]);
    expect([...deck.slice(2)].sort()).toEqual([fire.id, lightning.id].sort());
  });

  it('attaches several (or all) of them to one Pokémon in one action', () => {
    const state = start([metal.id, fire.id, metal.id, metal.id]);
    const several = (cards: number[], target: 'active' | number = 0, from = state) =>
      applyAction(from, {
        type: 'ResolveAttach',
        player: 'player',
        card: cards[0],
        target,
        others: cards.slice(1),
      });
    const two = several([0, 3]);
    expect(two.players.player.bench[0].energyCards).toEqual([metal.id, metal.id]);
    expect(two.pendingAttach).not.toBeNull(); // the third can still go elsewhere
    expect(attach(two, 2, 'active').players.player.active!.energyCards).toEqual([metal.id]);
    const all = several([0, 2, 3]);
    expect(all.players.player.bench[0].energyCards).toHaveLength(3);
    expect(all.pendingAttach).toBeNull();
    expect(several([0, 1])).toBe(state); // the Fire Energy can't be: nothing is attached
    expect(several([0, 0])).toBe(state); // the same card twice
    const limited = structuredClone(state);
    limited.pendingAttach!.limit = 2;
    expect(several([0, 2, 3], 0, limited)).toBe(limited);
    const one = structuredClone(state);
    one.pendingAttach!.count = 'one';
    expect(several([0, 2], 0, one)).toBe(one);
  });

  it('can be ended early with Done: unattached Metal Energy also goes to the bottom', () => {
    let state = start([metal.id, metal.id, fire.id, lightning.id]);
    state = attach(state, 0, 'active');
    state = done(state);
    expect(state.pendingAttach).toBeNull();
    expect(state.players.player.active!.energyCards).toEqual([metal.id]);
    expect(state.players.player.deck).toHaveLength(5); // 2 in the deck + the 3 not attached
    expect(state.players.player.deck.slice(2)).toContain(metal.id);
  });

  it('with no Metal Energy found it still shows the cards, and Done puts them all on the bottom', () => {
    let state = start([fire.id, lightning.id, named('Judge').id, fire.id]);
    expect(state.pendingAttach).not.toBeNull();
    expect(
      state.pendingAttach!.cards.some((_, i) => i >= 0 && attach(state, i, 'active') !== state),
    ).toBe(false);
    state = done(state);
    expect(state.pendingAttach).toBeNull();
    expect(state.players.player.deck).toHaveLength(6);
    expect(state.log.join('\n')).toContain('4 cards on the bottom');
  });

  it('can be used once per turn, and Done is refused for effects that must attach one (Crispin)', () => {
    const state = done(start([metal.id, fire.id, fire.id, fire.id]));
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toBe('Already used this turn');
    const crispin = named('Crispin');
    let held = withHand(turnState(), 'player', [crispin.id]);
    held.players.player.deck = [fire.id, metal.id];
    held = applyAction(play(held, crispin.id), {
      type: 'ResolveSearch',
      player: 'player',
      picks: [0, 1],
    });
    expect(done(held)).toBe(held);
  });
});

describe('Abilities that trigger when a Pokémon is played (yes / no)', () => {
  const meowth = named('Meowth ex');
  const rayquaza = named('Mega Rayquaza ex');
  const bench = (state: GameState, cardId: string) =>
    applyAction(state, { type: 'PlayBasicToBench', player: 'player', cardId });
  const confirm = (state: GameState, yes: boolean, player: PlayerId = 'player') =>
    applyAction(state, { type: 'ResolveConfirm', player, yes });
  const supporter = named('Judge');

  it('asks before using Last-Ditch Catch; "no" does nothing and keeps the use available', () => {
    let state = withHand(turnState(), 'player', [meowth.id, meowth.id]);
    state.players.player.deck = [supporter.id, fire.id];
    state = bench(state, meowth.id);
    expect(state.pendingConfirm).toMatchObject({ source: 'Last-Ditch Catch', player: 'player' });
    expect(state.pendingConfirm!.prompt).toContain('Supporter');
    expect(applyAction(state, { type: 'EndTurn', player: 'player' })).toBe(state); // must answer first
    state = confirm(state, false);
    expect(state.pendingConfirm).toBeNull();
    expect(state.pendingSearch).toBeNull();
    expect(state.log.at(-1)).toContain('chose not to use Last-Ditch Catch');
    state = bench(state, meowth.id); // declining did not use it up: asked again
    expect(state.pendingConfirm).not.toBeNull();
  });

  it('"yes" searches for a Supporter (which can be failed), and only one Last-Ditch per turn', () => {
    let state = withHand(turnState(), 'player', [meowth.id, meowth.id]);
    state.players.player.deck = [supporter.id, fire.id];
    state = confirm(bench(state, meowth.id), true);
    expect(state.log.join('\n')).toContain('used Last-Ditch Catch');
    expect(state.pendingSearch!.filter.subtype).toBe('Supporter');
    expect(state.pendingSearch!.min).toBe(0); // "Take nothing" is the done button
    state = applyAction(state, { type: 'ResolveSearch', player: 'player', picks: [0] });
    expect(state.players.player.hand).toContain(supporter.id);
    state = bench(state, meowth.id); // a second Meowth the same turn: no question
    expect(state.pendingConfirm).toBeNull();
  });

  it('does not ask while setting up the game', () => {
    let state = createInitialState(11);
    state = applyAction(state, {
      type: 'ChooseFirst',
      player: state.setup!.coinWinner,
      first: state.setup!.coinWinner,
    });
    state = withHand(state, 'player', [meowth.id]);
    state = bench(state, meowth.id);
    expect(state.pendingConfirm).toBeNull();
    expect(state.players.player.bench.map((p) => p.card.name)).toEqual(['Meowth ex']);
  });

  it("Ruler's Roar: look at the top 4, one click attaches a Basic Energy to it, the rest go to the bottom", () => {
    let state = withHand(turnState(), 'player', [rayquaza.id]);
    state.players.player.deck = [
      named('Judge').id,
      fire.id,
      lightning.id,
      named('Solrock').id,
      metal.id,
    ];
    state = confirm(bench(state, rayquaza.id), true);
    const held = state.pendingAttach!;
    expect(held.cards).toHaveLength(4);
    expect(held.fixedTarget).toBe(0); // the Mega Rayquaza ex just benched
    expect(held.count).toBe('one');
    const attach = (index: number) =>
      applyAction(state, { type: 'ResolveAttach', player: 'player', card: index, target: 0 });
    expect(attach(0)).toBe(state); // a Trainer
    expect(attach(3)).toBe(state); // a Pokémon
    state = attach(2); // the Lightning Energy
    expect(state.players.player.bench[0].energyCards).toEqual([lightning.id]);
    expect(state.pendingAttach).toBeNull(); // done after one
    const deck = state.players.player.deck;
    expect(deck).toHaveLength(4); // the Metal Energy + the 3 cards looked at and not taken
    expect(deck[0]).toBe(metal.id);
  });

  it("Ruler's Roar can be failed with Done: nothing is attached and all 4 go to the bottom", () => {
    let state = withHand(turnState(), 'player', [rayquaza.id]);
    state.players.player.deck = [fire.id, fire.id, fire.id, fire.id, metal.id];
    state = confirm(bench(state, rayquaza.id), true);
    state = applyAction(state, { type: 'FinishAttach', player: 'player' });
    expect(state.pendingAttach).toBeNull();
    expect(state.players.player.bench[0].energyCards).toEqual([]);
    expect(state.players.player.deck).toHaveLength(5);
    expect(state.players.player.deck[0]).toBe(metal.id);
  });

  it('the bot says yes, takes a Supporter, and attaches the Energy found to Mega Rayquaza ex', () => {
    let state = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    state = withHand(state, 'bot', [rayquaza.id]);
    state.players.bot.deck = [fire.id, supporter.id, supporter.id, supporter.id, supporter.id];
    state = runBotSearch(
      applyAction(state, { type: 'PlayBasicToBench', player: 'bot', cardId: rayquaza.id }),
    );
    expect(state.pendingConfirm).toBeNull();
    expect(state.pendingAttach).toBeNull();
    const placed = state.players.bot.bench.find((p) => p.card.name === 'Mega Rayquaza ex')!;
    expect(placed.energyCards).toEqual([fire.id]);
  });
});

describe("Brock's Scouting (up to 2 Basic Pokémon or 1 Evolution Pokémon)", () => {
  const brock = named("Brock's Scouting");
  const basics2 = [named('Beldum'), named('Solrock')];
  const stage1 = named('Metang');
  const stage2 = named('Metagross');
  const deck = [basics2[0].id, stage1.id, basics2[1].id, stage2.id, fire.id];
  const start = () => {
    let state = withHand(turnState(), 'player', [brock.id]);
    state.players.player.deck = [...deck];
    state = play(state, brock.id);
    return state;
  };
  const take = (state: GameState, picks: number[]) =>
    applyAction(state, { type: 'ResolveSearch', player: 'player', picks });

  it('shows Basic and Evolution Pokémon as valid and everything else as invalid', () => {
    const state = start();
    expect(state.pendingSearch!.modes).toHaveLength(2);
    const search = state.pendingSearch!;
    const valid = (cardId: string) =>
      !!searchChoices(state, search).find((c) => c.cardId === cardId)?.valid;
    expect(valid(basics2[0].id) && valid(stage1.id) && valid(stage2.id)).toBe(true);
    expect(valid(fire.id)).toBe(false);
  });

  it('allows up to 2 Basic Pokémon, or 1 Evolution, but not a mix', () => {
    const state = start();
    expect(take(state, [0, 2])).not.toBe(state); // 2 Basic
    expect(take(state, [1])).not.toBe(state); // 1 Evolution
    expect(take(state, [3])).not.toBe(state); // 1 Stage 2 (an Evolution too)
    expect(take(state, [0, 1])).toBe(state); // Basic + Evolution
    expect(take(state, [1, 3])).toBe(state); // 2 Evolution
    expect(take(state, [0, 2, 4])).toBe(state); // a non-Pokémon
    const done = take(state, [0, 2]);
    expect(done.players.player.hand).toEqual([basics2[0].id, basics2[1].id]);
    expect(done.log.join('\n')).toContain('Beldum, Solrock');
  });

  it('the bot takes 2 Basic Pokémon, or whichever kind fits first', () => {
    let state = structuredClone(advanceTo(mainState('player'), 4));
    state = withHand(state, 'bot', [brock.id]);
    state.players.bot.deck = [stage1.id, basics2[0].id, basics2[1].id];
    state = runBotSearch(
      applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: brock.id }),
    );
    expect(state.pendingSearch).toBeNull();
    expect(state.players.bot.hand).toEqual([stage1.id]); // it saw the Evolution first: 1 only
  });
});

describe('Bounce Back (the opponent chooses their new Active during your turn)', () => {
  const attackCard = CARD_LIST.find(
    (c) => c.name === 'Metagross' && (c.attacks ?? []).some((a) => a.name === 'Bounce Back'),
  )!;
  const bounce = (state: GameState, player: PlayerId) =>
    applyAction(state, {
      type: 'Attack',
      player,
      attackIndex: attackCard.attacks!.findIndex((a) => a.name === 'Bounce Back'),
    });
  const energy = [metal.id, metal.id, metal.id];
  /** The player's Metagross (turn 4) attacks a bot with the given Active and Bench. */
  const playerAttacks = (active: CardDef, bench: CardDef[], activeOverrides = {}) => {
    let state = withActive(turnState(), 'player', makeMon(attackCard, { energyCards: energy }));
    state = withActive(state, 'bot', makeMon(active, activeOverrides));
    return bounce(
      withBench(
        state,
        'bot',
        bench.map((c) => makeMon(c)),
      ),
      'player',
    );
  };

  it('asks the opponent to choose, mid-attack, and ends the turn only after they have', () => {
    const asked = playerAttacks(tank, [named('Solrock'), named('Lunatone')]);
    expect(asked.pendingChoice).toMatchObject({ player: 'bot', source: 'Bounce Back' });
    expect(asked.pendingChoice!.options).toHaveLength(2); // their Bench, not the old Active
    expect(asked.turn).toBe('player'); // the player's turn is not over yet
    expect(applyAction(asked, { type: 'EndTurn', player: 'player' })).toBe(asked);
    expect(applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0] })).toBe(asked); // not theirs to answer
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'bot', picks: [1] });
    expect(done.players.bot.active!.card.name).toBe('Lunatone');
    expect(done.players.bot.bench.map((p) => p.card.name)).toEqual(['Solrock', tank.name]);
    expect(done.turn).toBe('bot'); // now the turn passes
  });

  it('moves the old Active to the Bench without its status, and still does the damage', () => {
    const asked = playerAttacks(tank, [named('Solrock'), named('Lunatone')], {
      status: ['Poisoned'],
    });
    expect(asked.players.bot.active!.damageCounters).toBe(6);
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'bot', picks: [0] });
    expect(done.players.bot.bench.find((p) => p.card.name === tank.name)!.status).toEqual([]);
  });

  it('the bot picks its new Active itself (the one with Energy), and with one choice it is automatic', () => {
    const asked = playerAttacks(tank, [named('Solrock'), named('Lunatone')]);
    asked.players.bot.bench[1].energyCards = [fire.id, fire.id];
    const done = runBotSearch(asked);
    expect(done.pendingChoice).toBeNull();
    expect(done.players.bot.active!.card.name).toBe('Lunatone');

    const forced = playerAttacks(tank, [named('Solrock')]);
    expect(forced.pendingChoice).toBeNull();
    expect(forced.players.bot.active!.card.name).toBe('Solrock');
    expect(forced.turn).toBe('bot');
  });

  it('does nothing to a lone Active Pokémon, and a Knocked Out one is handled as a Knock Out', () => {
    const lone = playerAttacks(tank, []);
    expect(lone.pendingChoice).toBeNull();
    expect(lone.players.bot.active!.card.name).toBe(tank.name);
    const weak = { ...named('Charcadet'), hp: 50 };
    const ko = playerAttacks(weak, [named('Solrock'), named('Lunatone')]);
    expect(ko.pendingChoice).toBeNull(); // no switch: the normal replacement after a Knock Out instead
    expect(ko.phase).toBe('promotion');
    expect(ko.pendingPromotions).toEqual(['bot']);
  });

  it("Emperor's Stance prevents the switch", () => {
    const asked = playerAttacks(named('Empoleon ex'), [named('Solrock'), named('Lunatone')]);
    expect(asked.pendingChoice).toBeNull();
    expect(asked.players.bot.active!.card.name).toBe('Empoleon ex');
    expect(asked.log.join('\n')).toContain('was prevented');
  });

  it("when the bot attacks, the player is the one asked, in the middle of the bot's turn", () => {
    let state = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    state = withActive(state, 'bot', makeMon(attackCard, { energyCards: energy }));
    state = withActive(state, 'player', makeMon(tank));
    state = withBench(state, 'player', [makeMon(named('Solrock')), makeMon(named('Lunatone'))]);
    const asked = bounce(state, 'bot');
    expect(asked.pendingChoice).toMatchObject({ player: 'player' });
    expect(asked.turn).toBe('bot');
    expect(chooseAction(asked, 'bot').type).toBe('EndTurn'); // the bot has nothing to do but wait
    const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(done.players.player.active!.card.name).toBe('Solrock');
    expect(done.turn).toBe('player');
  });
});

describe('Metallic Hammer (an optional attack add-on)', () => {
  const hammer = CARD_LIST.find(
    (c) => c.name === 'Metagross' && (c.attacks ?? []).some((a) => a.name === 'Metallic Hammer'),
  )!;
  const index = hammer.attacks!.findIndex((a) => a.name === 'Metallic Hammer');
  const attackWith = (energy: string[], defenderHp = 700, player: 'player' | 'bot' = 'player') => {
    let state =
      player === 'player' ? turnState() : structuredClone(advanceTo(mainState('player'), 4));
    state = withActive(state, player, makeMon(hammer, { energyCards: energy }));
    const defenderSide = player === 'player' ? 'bot' : 'player';
    state = withActive(
      state,
      defenderSide,
      makeMon({ ...tank, hp: defenderHp, weakness: undefined }),
    );
    return applyAction(state, { type: 'Attack', player, attackIndex: index });
  };
  const answer = (state: GameState, yes: boolean, player: PlayerId = 'player') =>
    applyAction(state, { type: 'ResolveConfirm', player, yes });
  const fourMetal = [metal.id, metal.id, metal.id, metal.id];

  it('asks first, before anything happens, and nothing else can be done meanwhile', () => {
    const asked = attackWith(fourMetal);
    expect(asked.pendingConfirm).toMatchObject({ source: 'Metallic Hammer', attack: { index } });
    expect(asked.pendingConfirm!.prompt).toContain('150 more damage');
    expect(asked.turnFlags.attacked).toBe(false); // the attack has not happened yet
    expect(asked.turn).toBe('player');
    expect(applyAction(asked, { type: 'EndTurn', player: 'player' })).toBe(asked);
    expect(answer(asked, true, 'bot')).toBe(asked); // not theirs to answer
  });

  it('"yes": discards 3 Metal Energy and does 150 more damage (300), then the turn ends', () => {
    const done = answer(attackWith([...fourMetal, fire.id]), true);
    expect(done.pendingConfirm).toBeNull();
    expect(done.players.bot.active!.damageCounters).toBe(30);
    expect(done.players.player.active!.energyCards).toEqual([metal.id, fire.id]); // 3 of the Metal went
    expect(done.players.player.discard.filter((id) => id === metal.id)).toHaveLength(3);
    expect(done.log.join('\n')).toContain('discarded 3 Metal Energy');
    expect(done.turn).toBe('bot');
  });

  it('"no": the printed 150 damage and nothing discarded', () => {
    const done = answer(attackWith(fourMetal), false);
    expect(done.players.bot.active!.damageCounters).toBe(15);
    expect(done.players.player.active!.energyCards).toEqual(fourMetal);
    expect(done.turn).toBe('bot');
  });

  it('needs 3 Metal Energy on the Pokémon: the attack cost already does, so it is offered whenever it is affordable', () => {
    const asked = attackWith([metal.id, metal.id, metal.id, fire.id]);
    expect(asked.pendingConfirm).not.toBeNull();
    const done = answer(asked, true);
    expect(done.players.player.active!.energyCards).toEqual([fire.id]);
    expect(done.players.bot.active!.damageCounters).toBe(30);
    // Not enough Energy for the attack at all: nothing happens, nothing is asked.
    const cannot = attackWith([metal.id, metal.id, fire.id, fire.id]);
    expect(cannot.pendingConfirm).toBeNull();
    expect(cannot.turnFlags.attacked).toBe(false);
  });

  it('Confused: the add-on is paid only if the flip is heads', () => {
    const confusedAnswer = (flip: 'heads' | 'tails') => {
      const asked = attackWith(fourMetal);
      asked.players.player.active!.status = ['Confused'];
      asked.rngState = rngFor(flip);
      return answer(asked, true);
    };
    // Tails: the attack doesn't happen, so nothing is discarded; Metagross only hurts itself.
    const failed = confusedAnswer('tails');
    expect(failed.players.player.active!.energyCards).toEqual(fourMetal);
    expect(failed.players.player.active!.damageCounters).toBe(3);
    expect(failed.players.bot.active!.damageCounters).toBe(0);
    expect(failed.turn).toBe('bot');
    // Heads: paid as usual, and the 300 damage lands.
    const hit = confusedAnswer('heads');
    expect(hit.players.player.active!.energyCards).toEqual([metal.id]);
    expect(hit.players.bot.active!.damageCounters).toBe(30);
  });

  it('the bot takes it only when it is what Knocks the Defending Pokémon Out', () => {
    // 200 HP: 150 is not enough, 300 is.
    const needed = attackWith(fourMetal, 200, 'bot');
    expect(needed.pendingConfirm?.player).toBe('bot');
    const koed = runBotSearch(needed);
    expect(koed.log.join('\n')).toContain('discarded 3 Metal Energy');
    expect(koed.players.player.discard).toContain(tank.id); // the 300 damage Knocked it Out
    // 700 HP: not worth discarding Energy for.
    const wasteful = runBotSearch(attackWith(fourMetal, 700, 'bot'));
    expect(wasteful.log.join('\n')).not.toContain('discarded 3 Metal Energy');
    expect(wasteful.players.bot.active!.energyCards).toEqual(fourMetal);
  });
});
