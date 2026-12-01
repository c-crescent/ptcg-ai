import { describe, expect, it } from 'vitest';
import { applyAction, canPlayTrainer, trainerUnavailableReason } from './actions';
import { abilityUnavailableReason } from './abilities';
import { runBotSearch } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState, PlayerId } from './types';

const named = (name: string, attackName?: string): CardDef => {
  const found = CARD_LIST.find(
    (c) => c.name === name && (!attackName || (c.attacks ?? []).some((a) => a.name === attackName)),
  );
  if (!found) throw new Error(`card not found: ${name}`);
  return found;
};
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
