import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, canPlayTrainer, trainerUnavailableReason } from './actions';
import { abilityUnavailableReason } from './abilities';
import { searchChoices } from './search';
import { chooseAction } from '../ai/bot';
import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  isBasicPokemon,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
  withHand,
  cardNamed,
  cardNamed as card,
} from './testUtils';
import type { CardDef, GameState, PlayerId } from './types';

const fire = basicEnergyOf('Fire')!;
const lightning = basicEnergyOf('Lightning')!;
const darkness = basicEnergyOf('Darkness')!;
const metal = basicEnergyOf('Metal')!;
const other = (id: PlayerId): PlayerId => (id === 'player' ? 'bot' : 'player');

/** The player's turn 4 (Supporters, evolving and attacking are all legal), with a chosen deck. */
function turnState(deck: string[] = []): GameState {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  expect(state.turn).toBe('player');
  state.players.player.deck = deck;
  state.players.player.hand = [];
  return state;
}

const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const answer = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
const withCardInHand = (state: GameState, cardId: string) => withHand(state, 'player', [cardId]);
const validNames = (state: GameState) =>
  searchChoices(state, state.pendingSearch!)
    .filter((choice) => choice.valid)
    .map((choice) => CARD_DB[choice.cardId].name);

describe('search Trainers', () => {
  it("Team Rocket's Petrel: any Trainer, revealed", () => {
    const petrel = card("Team Rocket's Petrel");
    const ball = card('Ultra Ball');
    const deck = [fire.id, ball.id, card('Solrock').id];
    let state = play(withCardInHand(turnState(deck), petrel.id), petrel.id);
    // The card waits in the play zone until the search is answered, then goes to the discard pile.
    expect(state.playZone).toEqual({ player: 'player', cardId: petrel.id });
    expect(state.players.player.discard).not.toContain(petrel.id);
    expect(validNames(state)).toEqual(['Ultra Ball']);
    state = answer(state, [1]);
    expect(state.players.player.hand).toEqual([ball.id]);
    expect(state.playZone).toBeNull();
    expect(state.players.player.discard).toContain(petrel.id);
    expect(state.log.join('\n')).toContain('took 1 card to their hand: Ultra Ball');
    expect(state.log.join('\n')).toContain('shuffled their deck');
  });

  it("Team Rocket's Transceiver: only a Supporter with Team Rocket in its name", () => {
    const transceiver = card("Team Rocket's Transceiver");
    const deck = [card("Team Rocket's Petrel").id, card('Judge').id, card('Ultra Ball').id];
    const state = play(withCardInHand(turnState(deck), transceiver.id), transceiver.id);
    expect(validNames(state)).toEqual(["Team Rocket's Petrel"]);
  });

  it('Buddy-Buddy Poffin: up to 2 Basic Pokémon with 70 HP or less, onto the Bench', () => {
    const poffin = card('Buddy-Buddy Poffin');
    const small = CARD_LIST.filter((c) => isBasicPokemon(c) && (c.hp ?? 999) <= 70).slice(0, 3);
    const big = CARD_LIST.find((c) => isBasicPokemon(c) && (c.hp ?? 0) > 70)!;
    const deck = [big.id, ...small.map((c) => c.id)];
    let state = play(withCardInHand(turnState(deck), poffin.id), poffin.id);
    expect(validNames(state)).toHaveLength(3);
    expect(answer(state, [0])).toBe(state); // too big
    expect(answer(state, [1, 2, 3])).toBe(state); // only 2 allowed
    const benchBefore = state.players.player.bench.length;
    state = answer(state, [1, 2]);
    expect(state.players.player.bench).toHaveLength(benchBefore + 2);
  });

  it('Precious Trolley: any number of Basic Pokémon, limited by the free Bench spots', () => {
    const trolley = card('Precious Trolley');
    const basics = CARD_LIST.filter((c) => isBasicPokemon(c)).slice(0, 8);
    let state = withBench(turnState(basics.map((c) => c.id)), 'player', [makeMon(basics[0])]);
    state = play(withCardInHand(state, trolley.id), trolley.id);
    state = answer(state, [0, 1, 2, 3]); // 1 on the Bench + 4 = 5
    expect(state.players.player.bench).toHaveLength(5);
    expect(state.pendingSearch).toBeNull();
  });

  it('Cyrano: up to 3 Pokémon ex, revealed', () => {
    const cyrano = card('Cyrano');
    const exes = CARD_LIST.filter((c) => (c.tags ?? []).includes('ex')).slice(0, 4);
    const deck = [...exes.map((c) => c.id), card('Ultra Ball').id];
    let state = play(withCardInHand(turnState(deck), cyrano.id), cyrano.id);
    expect(validNames(state)).toHaveLength(4);
    expect(answer(state, [0, 1, 2, 3])).toBe(state);
    state = answer(state, [0, 1, 2]);
    expect(state.players.player.hand).toHaveLength(3);
    expect(state.log.join('\n')).toContain(exes[0].name);
  });

  it('Adventure Lantern: a Basic Fire and a Basic Lightning Energy in one search, then one shuffle', () => {
    const lantern = card('Adventure Lantern');
    const deck = [lightning.id, fire.id, metal.id, fire.id];
    let state = play(withCardInHand(turnState(deck), lantern.id), lantern.id);
    expect(validNames(state).sort()).toEqual(['Fire Energy', 'Fire Energy', 'Lightning Energy']);
    expect(answer(state, [1, 3]).pendingSearch).not.toBeNull(); // two Fire Energy are refused
    state = answer(state, [0, 1]);
    expect(state.players.player.hand.sort()).toEqual([fire.id, lightning.id].sort());
    expect(state.pendingSearch).toBeNull();
    expect(state.log.join('\n')).toContain('shuffled their deck');
  });
});

describe('hand Trainers', () => {
  const filler = (count: number) => Array.from({ length: count }, () => fire.id);

  it("Lillie's Determination: shuffle the hand into the deck, draw 6 (8 with exactly 6 Prizes)", () => {
    const lillie = card("Lillie's Determination");
    let state = withHand(turnState(filler(20)), 'player', [lillie.id, fire.id, lightning.id]);
    state.players.player.prizes = filler(5);
    state = play(state, lillie.id);
    expect(state.players.player.hand).toHaveLength(6);
    expect(state.players.player.deck).toHaveLength(22 - 6 + 0); // 20 + 2 hand cards - 6 drawn

    let six = withHand(turnState(filler(20)), 'player', [lillie.id]);
    six.players.player.prizes = filler(6);
    six = play(six, lillie.id);
    expect(six.players.player.hand).toHaveLength(8);
  });

  it('Judge: both players shuffle their hand into the deck and draw 4', () => {
    const judge = card('Judge');
    let state = withHand(turnState(filler(10)), 'player', [judge.id, fire.id, fire.id]);
    state.players.bot.hand = filler(7);
    state.players.bot.deck = filler(10);
    state = play(state, judge.id);
    expect(state.players.player.hand).toHaveLength(4);
    expect(state.players.bot.hand).toHaveLength(4);
    expect(state.players.bot.deck).toHaveLength(13);
  });

  it('Unfair Stamp: only after one of your Pokémon was Knocked Out; you draw 5, they draw 2', () => {
    const stamp = card('Unfair Stamp');
    let state = withHand(turnState(filler(10)), 'player', [stamp.id, fire.id]);
    state.players.bot.hand = filler(5);
    state.players.bot.deck = filler(10);
    expect(canPlayTrainer(state, 'player', stamp.id)).toBe(false);
    state.knockedOutTurn.player = state.turnNumber - 1;
    expect(canPlayTrainer(state, 'player', stamp.id)).toBe(true);
    state = play(state, stamp.id);
    expect(state.players.player.hand).toHaveLength(5);
    expect(state.players.bot.hand).toHaveLength(2);
  });

  it('Special Red Card: only against 3 or fewer Prizes; their hand goes to the bottom, they draw 3', () => {
    const red = card('Special Red Card');
    let state = withHand(turnState(filler(5)), 'player', [red.id]);
    state.players.bot.hand = [lightning.id, lightning.id];
    state.players.bot.deck = filler(10);
    state.players.bot.prizes = filler(4);
    expect(trainerUnavailableReason(state, 'player', red.id)).toContain('3 or fewer');
    state.players.bot.prizes = filler(3);
    state = play(state, red.id);
    expect(state.players.bot.hand).toHaveLength(3);
    expect(state.players.bot.deck).toHaveLength(9); // 10 + 2 put on the bottom - 3 drawn
    expect(state.players.bot.deck.slice(-2)).toEqual([lightning.id, lightning.id]);
  });

  it('Jumbo Ice Cream: heals 80 from an Active Pokémon with 3 or more Energy', () => {
    const cream = card('Jumbo Ice Cream');
    const big = CARD_LIST.find((c) => isBasicPokemon(c) && (c.hp ?? 0) >= 200)!;
    let state = withCardInHand(turnState(), cream.id);
    state = withActive(
      state,
      'player',
      makeMon(big, { damageCounters: 12, energyCards: [fire.id] }),
    );
    expect(canPlayTrainer(state, 'player', cream.id)).toBe(false);
    state = withActive(
      state,
      'player',
      makeMon(big, { damageCounters: 12, energyCards: [fire.id, fire.id, fire.id] }),
    );
    state = play(state, cream.id);
    expect(state.players.player.active!.damageCounters).toBe(4);
  });

  it('a Trainer with no implemented effect says so in the log', () => {
    // Every Item in the pool has an effect by now: a stand-in, removed again (test files share the card database).
    const unbuilt: CardDef = {
      id: 'TEST-UNBUILT-ITEM',
      name: 'Test Unbuilt Item',
      supertype: 'Trainer',
      subtypes: ['Item'],
      text: 'Something not built.',
    };
    CARD_LIST.push(unbuilt);
    CARD_DB[unbuilt.id] = unbuilt;
    try {
      const state = play(withCardInHand(turnState(), unbuilt.id), unbuilt.id);
      expect(state.log.at(-1)).toContain('not implemented yet');
    } finally {
      CARD_LIST.splice(CARD_LIST.indexOf(unbuilt), 1);
      delete CARD_DB[unbuilt.id];
    }
  });
});

describe('attacks', () => {
  const sturdy = CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!;
  const big = CARD_LIST.find((c) => isBasicPokemon(c) && (c.hp ?? 0) >= 300)!;

  /** The player's Active (with `energy`) attacks the bot's Active; returns the state before. */
  function setup(
    attackerName: string,
    attackName: string,
    energy: string[],
    defender: CardDef = big,
  ) {
    const attacker = cardNamed(attackerName, attackName);
    let state = turnState([fire.id, fire.id]);
    state = withActive(state, 'player', makeMon(attacker, { energyCards: energy }));
    state = withActive(state, 'bot', makeMon({ ...defender, weakness: undefined }));
    return { state, attacker };
  }
  const attack = (state: GameState, name: string, attacker: CardDef) =>
    applyAction(state, {
      type: 'Attack',
      player: 'player',
      attackIndex: attacker.attacks!.findIndex((a) => a.name === name),
    });

  it('Iron Tackle: also does 10 damage to the attacker', () => {
    const { state, attacker } = setup('Beldum', 'Iron Tackle', [metal.id, metal.id, metal.id]);
    const after = attack(state, 'Iron Tackle', attacker);
    expect(after.players.player.active!.damageCounters).toBe(1);
    expect(after.players.bot.active!.damageCounters).toBe(5);
  });

  it('Maximum Drilling: +130 damage with at least 2 extra Energy', () => {
    const cost = [metal.id, metal.id, metal.id];
    const base = setup('Mega Excadrill ex', 'Maximum Drilling', cost, sturdy);
    expect(
      attack(base.state, 'Maximum Drilling', base.attacker).players.bot.active!.damageCounters,
    ).toBe(20);
    const extra = setup(
      'Mega Excadrill ex',
      'Maximum Drilling',
      [...cost, metal.id, metal.id],
      sturdy,
    );
    expect(
      attack(extra.state, 'Maximum Drilling', extra.attacker).players.bot.active!.damageCounters,
    ).toBe(33);
  });

  it('Storm Emerald: 50 for each Fire and Lightning Energy on all your Pokémon', () => {
    const setupResult = setup('Mega Rayquaza ex', 'Storm Emerald', [
      fire.id,
      lightning.id,
      metal.id,
    ]);
    const { attacker } = setupResult;
    let { state } = setupResult;
    state = withBench(state, 'player', [
      makeMon(card('Solrock'), { energyCards: [fire.id, fire.id] }),
    ]);
    const after = attack(state, 'Storm Emerald', attacker);
    expect(after.players.bot.active!.damageCounters).toBe(20); // 4 Energy x 50 = 200
  });

  it('Rapid-Fire Combo: flips until tails, +50 per heads, and logs every flip', () => {
    const { state, attacker } = setup('Mega Kangaskhan ex', 'Rapid-Fire Combo', [
      fire.id,
      fire.id,
      fire.id,
    ]);
    state.rngState = rngFor('tails');
    const none = attack(state, 'Rapid-Fire Combo', attacker);
    expect(none.players.bot.active!.damageCounters).toBe(20);
    expect(none.log.filter((line) => line.startsWith('Coin flip'))).toEqual(['Coin flip: tails.']);
  });

  it('Undermine: discards the top 2 cards of the opponent deck', () => {
    const { state, attacker } = setup('Mega Excadrill ex', 'Undermine', [metal.id, metal.id]);
    state.players.bot.deck = [fire.id, lightning.id, metal.id];
    state.players.bot.discard = [];
    const after = attack(state, 'Undermine', attacker);
    expect(after.players.bot.discard).toEqual([fire.id, lightning.id]);
    expect(after.players.bot.deck).toEqual([]); // the last card was drawn for the bot's turn
  });

  it("Ethan's Ho-Oh ex: Shining Feathers heals 50 from each of your Pokémon", () => {
    const setupResult = setup("Ethan's Ho-Oh ex", 'Shining Feathers', [
      fire.id,
      fire.id,
      fire.id,
      fire.id,
    ]);
    const { attacker } = setupResult;
    let { state } = setupResult;
    state.players.player.active!.damageCounters = 8;
    state = withBench(state, 'player', [makeMon(card('Solrock'), { damageCounters: 3 })]);
    const after = attack(state, 'Shining Feathers', attacker);
    expect(after.players.player.active!.damageCounters).toBe(3);
    expect(after.players.player.bench[0].damageCounters).toBe(0);
  });

  it('Call for Family: the search comes first, and the turn ends once it is answered', () => {
    const { state, attacker } = setup('Toxel', 'Call for Family', [darkness.id]);
    const basics = CARD_LIST.filter((c) => isBasicPokemon(c)).slice(0, 3);
    state.players.player.deck = basics.map((c) => c.id);
    let after = attack(state, 'Call for Family', attacker);
    expect(after.pendingSearch?.destination).toBe('bench');
    expect(after.turn).toBe('player'); // not over yet
    after = answer(after, [0, 1]);
    expect(after.players.player.bench).toHaveLength(2);
    expect(after.turn).toBe('bot'); // the turn ended after the search was answered
  });

  it('Tuck Tail: the Pokémon and its cards go to the hand and a new Active is chosen', () => {
    const setupResult = setup('Meowth ex', 'Tuck Tail', [fire.id, fire.id, fire.id]);
    const { attacker } = setupResult;
    let { state } = setupResult;
    state = withBench(state, 'player', [makeMon(card('Solrock'))]);
    const after = attack(state, 'Tuck Tail', attacker);
    expect(after.players.player.active).toBeNull();
    expect(after.players.player.hand).toEqual(
      expect.arrayContaining([attacker.id, fire.id, fire.id, fire.id]),
    );
    expect(after.phase).toBe('promotion');
    expect(after.pendingPromotions).toEqual(['player']);
  });

  it('Tuck Tail with nothing on the Bench loses the game', () => {
    const { state, attacker } = setup('Meowth ex', 'Tuck Tail', [fire.id, fire.id, fire.id]);
    state.players.player.bench = [];
    const after = attack(state, 'Tuck Tail', attacker);
    expect(after.phase).toBe('game-over');
    expect(after.winner).toBe(other('player'));
  });
});

describe('Abilities and Stadiums', () => {
  it('Metallic Signal: search for up to 2 Evolution [M] Pokémon, revealed', () => {
    const genesect = card('Genesect ex');
    const metang = card('Metang');
    const beldum = card('Beldum');
    let state = withActive(turnState([beldum.id, metang.id, fire.id]), 'player', makeMon(genesect));
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toBeNull();
    state = applyAction(state, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: 0,
    });
    expect(validNames(state)).toEqual(['Metang']);
    state = answer(state, [1]);
    expect(state.players.player.hand).toEqual([metang.id]);
    expect(state.log.join('\n')).toContain('Metang');
  });

  it('Legendary Pyroduct: Evolution Pokémon have no Abilities', () => {
    const state = withActive(turnState(), 'player', makeMon(card('Lunatone'), { evolvedFrom: [] }));
    const metang = makeMon(card('Metang'));
    const withStadium = withBench(state, 'player', [metang]);
    expect(abilityUnavailableReason(withStadium, 'player', 0, 0)).not.toContain('Pyroduct');
    withStadium.stadium = card('Legendary Pyroduct').id;
    expect(abilityUnavailableReason(withStadium, 'player', 0, 0)).toContain('Pyroduct');
    // A Basic Pokémon is unaffected.
    const kanga = withActive(withStadium, 'player', makeMon(card('Mega Kangaskhan ex')));
    expect(abilityUnavailableReason(kanga, 'player', 'active', 0)).toBeNull();
  });
});

describe('Excited Dive (an Ability used from the hand)', () => {
  const talonflame = card('Talonflame ex');
  const kangaskhan = card('Mega Kangaskhan ex'); // a Colorless Mega Evolution Pokémon ex
  const use = (state: GameState) =>
    applyAction(state, { type: 'UseAbilityFromHand', player: 'player', cardId: talonflame.id });
  const ready = () =>
    withActive(withHand(turnState(), 'player', [talonflame.id]), 'player', makeMon(kangaskhan));

  it('puts Talonflame ex from the hand onto the Bench when a Colorless Mega ex is in play', () => {
    const state = use(ready());
    expect(state.players.player.hand).toEqual([]);
    expect(state.players.player.bench.map((p) => p.card.name)).toEqual(['Talonflame ex']);
    expect(state.log.at(-1)).toContain('used Excited Dive');
    expect(state.pendingChoice).toBeNull(); // no prompt
  });

  it('works with the Colorless Mega ex on the Bench too, and not for other Pokémon', () => {
    const benched = withBench(
      withActive(
        withHand(turnState(), 'player', [talonflame.id]),
        'player',
        makeMon(card('Solrock')),
      ),
      'player',
      [makeMon(kangaskhan)],
    );
    expect(use(benched).players.player.bench).toHaveLength(2);
    const none = withActive(
      withHand(turnState(), 'player', [talonflame.id]),
      'player',
      makeMon(card('Solrock')),
    );
    expect(use(none)).toBe(none);
    // Not a Colorless Mega: a non-Mega Colorless ex does not count.
    const plain = withActive(none, 'player', makeMon(card('Meowth ex')));
    expect(use(plain)).toBe(plain);
  });

  it("is refused with a full Bench, on the other player's turn, or for a card not in hand", () => {
    const full = withBench(
      ready(),
      'player',
      Array.from({ length: 5 }, () => makeMon(card('Solrock'))),
    );
    expect(use(full)).toBe(full);
    const empty = withHand(ready(), 'player', []);
    expect(use(empty)).toBe(empty);
    const botTurn = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    const wrongTurn = withHand(withActive(botTurn, 'player', makeMon(kangaskhan)), 'player', [
      talonflame.id,
    ]);
    expect(use(wrongTurn)).toBe(wrongTurn);
  });

  it('tells you it only works from the hand when Talonflame ex is already in play', () => {
    const state = withActive(turnState(), 'player', makeMon(talonflame));
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toBe(
      'Can only be used from your hand',
    );
  });

  it('the bot uses it before anything else, and it can be played by dropping the card on the Bench', () => {
    let state = structuredClone(advanceTo(mainState('player'), 4));
    state = withActive(withHand(state, 'bot', [talonflame.id]), 'bot', makeMon(kangaskhan));
    expect(chooseAction(state, 'bot')).toEqual({
      type: 'UseAbilityFromHand',
      player: 'bot',
      cardId: talonflame.id,
    });
  });
});

describe('Trembling Wings (Vibrava, an Ability used from the hand)', () => {
  const vibrava = card('Vibrava', 'Sand Spray');
  const use = (state: GameState) =>
    applyAction(state, { type: 'UseAbilityFromHand', player: 'player', cardId: vibrava.id });

  it('discards the Vibrava from the hand and shows the top card, once per copy, only on your turn', () => {
    const state = withHand(turnState(['x', 'y']), 'player', [vibrava.id, vibrava.id]);
    const looking = use(state);
    expect(looking.log.some((line) => line.includes('used Trembling Wings'))).toBe(true);
    expect(looking.pendingSearch).toMatchObject({ max: 0, scope: { kind: 'top', count: 1 } });
    const look = (picks: number[]) =>
      applyAction(looking, { type: 'ResolveSearch', player: 'player', picks });
    expect(look([0])).toBe(looking); // nothing can be taken
    const once = look([]);
    expect(once.players.player.hand).toEqual([vibrava.id]);
    expect(once.players.player.discard).toEqual([vibrava.id]);
    expect(once.players.player.deck).toEqual(['x', 'y']); // looking at the top card changes nothing
    expect(once.pendingChoice).toBeNull();
    expect(use(once).players.player.hand).toEqual([]);
    expect(
      applyAction(state, { type: 'UseAbilityFromHand', player: 'bot', cardId: vibrava.id }),
    ).toBe(state);
  });
});
