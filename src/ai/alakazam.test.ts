import { energyByRule, mayEvolve } from './moves';
import { mistGuard } from './matchup';
import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS, SETTLED_DECKS } from '../opponents';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { chooseAction, choosePromotion, payRetreat, powerFirst } from './bot';
import { mayBench } from './needs';
import { holds } from './conditions';
import {
  candyFirst,
  candyTarget,
  energyRemovalLooms,
  handAttackBlocked,
  knockOutCount,
  mayCandy,
  maySpend,
  mirrorMist,
  shelter,
  stepAside,
} from './handAttack';
import { lineMove } from './koPlan';
import { alakazam } from './strategy/alakazam';

const DECK = 'Alakazam Dudunsparce';
const named = (name: string) =>
  CARD_LIST.find(
    (c) => c.name === name && OPPONENT_DECKS.find((d) => d.name === DECK)!.cards.includes(c.id),
  )?.id ?? CARD_LIST.find((c) => c.name === name)!.id;
const PSYCHIC = named('Psychic Energy');
const mon = (name: string, energy = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: Array(energy).fill(PSYCHIC) });
const dummy = (hp: number): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
  } as CardDef);

function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  theirHp: number,
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', dummy(theirHp));
  state = withBench(state, 'player', [dummy(990)]);
  return state;
}

const BALL = named('Poké Pad');
const DUNSPARCE = named('Dunsparce');

describe('the hand-size Knock Out count (Alakazam Dudunsparce)', () => {
  it('is the cards Powerful Hand needs: HP left / 20, rounded up', () => {
    const state = game(mon('Alakazam', 1), [], [], 130);
    expect(knockOutCount(state, 'bot', alakazam)).toBe(7);
    state.players.player.active!.damageCounters = 4;
    expect(knockOutCount(state, 'bot', alakazam)).toBe(5);
  });

  it('tells when the hand is short of it', () => {
    const hand = Array(5).fill(BALL);
    expect(
      holds(game(mon('Alakazam', 1), [], hand, 100), 'bot', alakazam, {
        handShortOfKnockOut: true,
      }),
    ).toBe(false);
    expect(
      holds(game(mon('Alakazam', 1), [], hand, 140), 'bot', alakazam, {
        handShortOfKnockOut: true,
      }),
    ).toBe(true);
  });

  it('keeps a Basic in hand when benching it would drop below the count', () => {
    const hand = [DUNSPARCE, ...Array(5).fill(PSYCHIC)];
    const tight = game(mon('Alakazam', 1), [], hand, 120); // 6 cards for 120: none to spare
    expect(maySpend(tight, 'bot', alakazam, DUNSPARCE)).toBe(false);
    const loose = game(mon('Alakazam', 1), [], hand, 100);
    expect(maySpend(loose, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('holds the hand for a Knock Out in two attacks, and no more', () => {
    // 340 HP: 17 cards for one attack, 9 for two.
    const nine = game(mon('Alakazam', 1), [], [DUNSPARCE, ...Array(8).fill(PSYCHIC)], 340);
    expect(maySpend(nine, 'bot', alakazam, DUNSPARCE)).toBe(false);
    const ten = game(mon('Alakazam', 1), [], [DUNSPARCE, ...Array(9).fill(PSYCHIC)], 340);
    expect(maySpend(ten, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('builds freely when even two attacks are out of reach', () => {
    const state = game(mon('Alakazam', 1), [], [DUNSPARCE, PSYCHIC], 340);
    expect(maySpend(state, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('has no floor before an Alakazam is in play (setup)', () => {
    const state = game(mon('Abra', 1), [], [DUNSPARCE], 300);
    expect(maySpend(state, 'bot', alakazam, DUNSPARCE)).toBe(true);
  });

  it('always lets cards that refill the hand go', () => {
    const state = game(mon('Alakazam', 1), [], [named('Dawn'), named('Enriching Energy')], 300);
    expect(maySpend(state, 'bot', alakazam, named('Dawn'))).toBe(true);
    expect(maySpend(state, 'bot', alakazam, named('Enriching Energy'))).toBe(true);
  });

  it('attacks for the Knock Out with the whole hand kept', () => {
    const hand = [DUNSPARCE, ...Array(5).fill(PSYCHIC)];
    let state = game(mon('Alakazam', 1), [], hand, 120);
    state.turnFlags.energyAttached = true;
    for (let i = 0; i < 10 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      expect(action.type).not.toBe('PlayBasicToBench');
      state = applyAction(state, action);
      if (action.type === 'Attack') break;
    }
    expect(
      state.players.player.active === null || state.players.player.active.card.hp === 120,
    ).toBe(true);
    expect(state.players.bot.prizes.length).toBeLessThan(6);
  });
});

const CANDY = named('Rare Candy');
const ALAKAZAM = named('Alakazam');
const KADABRA = named('Kadabra');

describe('Rare Candy or Kadabra (Alakazam Dudunsparce)', () => {
  it('Candies the Active Abra when the hand left after Psychic Draw Knocks Out', () => {
    // 6 cards: -Candy -Alakazam +3 drawn = 7 cards, 140 damage.
    const hand = [CANDY, ALAKAZAM, ...Array(4).fill(PSYCHIC)];
    expect(mayCandy(game(mon('Abra', 1), [], hand, 140), 'bot', alakazam)).toBe(true);
    expect(mayCandy(game(mon('Abra', 1), [], hand, 150), 'bot', alakazam)).toBe(false);
  });

  it("counts this turn's Energy when the Abra has none", () => {
    const hand = [CANDY, ALAKAZAM, ...Array(4).fill(PSYCHIC)];
    expect(mayCandy(game(mon('Abra'), [], hand, 120), 'bot', alakazam)).toBe(true);
    expect(mayCandy(game(mon('Abra'), [], hand, 140), 'bot', alakazam)).toBe(false);
  });

  it('evolves into Kadabra instead when Super Psy Bolt Knocks Out', () => {
    const hand = [CANDY, ALAKAZAM, KADABRA, ...Array(6).fill(PSYCHIC)];
    expect(mayCandy(game(mon('Abra', 1), [], hand, 30), 'bot', alakazam)).toBe(false);
    expect(mayCandy(game(mon('Abra', 1), [], hand, 40), 'bot', alakazam)).toBe(true);
  });

  it('plays Candy onto the Active Abra and Knocks Out', () => {
    const hand = [CANDY, ALAKAZAM, ...Array(4).fill(PSYCHIC)];
    let state = game(mon('Abra', 1), [mon('Abra')], hand, 140);
    state.turnFlags.energyAttached = true;
    for (let i = 0; i < 20 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      state = applyAction(state, action);
      if (action.type === 'Attack') break;
    }
    expect(state.players.bot.discard).toContain(CANDY);
    expect(state.players.bot.prizes.length).toBeLessThan(6);
  });

  it('holds the Candy when it would not Knock Out', () => {
    const hand = [CANDY, ALAKAZAM, ...Array(4).fill(PSYCHIC)];
    let state = game(mon('Abra', 1), [], hand, 300);
    state.turnFlags.energyAttached = true;
    for (let i = 0; i < 20 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      expect(action.type === 'UseTrainer' && action.cardId === CANDY).toBe(false);
      state = applyAction(state, action);
      if (action.type === 'Attack' || action.type === 'EndTurn') break;
    }
  });
});

const byId = (id: string, energy = 0): PokemonInPlay =>
  makeMon(CARD_DB[id], { energyCards: Array(energy).fill(PSYCHIC) });

/** Plays the bot's turn until it attacks or ends it, answering promotions. */
function playTurn(start: GameState): GameState {
  let state = start;
  for (let i = 0; i < 30 && state.turn === 'bot'; i += 1) {
    const action =
      state.phase === 'promotion' ? choosePromotion(state, 'bot')! : chooseAction(state, 'bot');
    state = applyAction(state, action);
    if (action.type === 'Attack' || action.type === 'EndTurn') break;
  }
  return state;
}

describe('Rare Candy on a Benched Abra (Alakazam Dudunsparce)', () => {
  const hand = () => [CANDY, ALAKAZAM, ...Array(4).fill(PSYCHIC)];

  it('Candies the Benched Abra when Dudunsparce runs away (and draws 3)', () => {
    // 6 cards: -2 +3 Psychic Draw +3 Run Away Draw = 10 cards, 200 damage.
    const state = game(byId('TEF-129'), [mon('Abra', 1)], hand(), 200);
    expect(candyTarget(state, 'bot', alakazam)).toBe(0);
    expect(candyTarget(game(byId('TEF-129'), [mon('Abra', 1)], hand(), 210), 'bot', alakazam)).toBe(
      null,
    );
  });

  it('Candies the Benched Abra when the Active Abra can Teleport away', () => {
    const state = game(byId('TWM-80'), [mon('Abra', 1)], hand(), 140);
    expect(candyTarget(state, 'bot', alakazam)).toBe(0);
  });

  it('does not when the Active can neither step aside nor retreat', () => {
    // Dunsparce JTG with no Energy can't pay its retreat of 1.
    const state = game(byId('JTG-120'), [mon('Abra', 1)], hand(), 140);
    state.turnFlags.energyAttached = true;
    expect(candyTarget(state, 'bot', alakazam)).toBe(null);
  });

  it('plays it through: Candy on the Bench, Run Away Draw, Alakazam comes up and Knocks Out', () => {
    let state = game(byId('TEF-129'), [mon('Abra', 1), mon('Abra')], hand(), 200);
    state.turnFlags.energyAttached = true;
    state = playTurn(state);
    expect(state.players.bot.discard).toContain(CANDY);
    expect(state.players.bot.prizes.length).toBeLessThan(6);
  });
});

describe('Special Red Card (Alakazam Dudunsparce)', () => {
  const RED = named('Special Red Card');
  const rule = alakazam.uses!.find((r) => r.card === 'Special Red Card')!;
  const at = (prizes: number, hand: number) => {
    const state = game(mon('Alakazam', 1), [], [RED], 300);
    state.players.player.prizes = state.players.player.prizes.slice(0, prizes);
    state.players.player.hand = Array(hand).fill(PSYCHIC);
    return holds(state, 'bot', alakazam, rule.when);
  };

  it('is played once the opponent is down to 3 Prizes, into a hand of 6 or more', () => {
    expect(at(3, 6)).toBe(true);
    expect(at(3, 5)).toBe(false);
    expect(at(4, 6)).toBe(false);
  });

  it('is played by the bot when the rule holds', () => {
    const state = game(mon('Alakazam', 1), [], [RED, ...Array(3).fill(PSYCHIC)], 300);
    state.players.player.prizes = state.players.player.prizes.slice(0, 2);
    state.players.player.hand = Array(6).fill(PSYCHIC);
    state.turnFlags.energyAttached = true;
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: RED });
  });
});

describe('matchup checks (Alakazam Dudunsparce)', () => {
  const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
  const against = (deck: string, theirs: PokemonInPlay[] = [], bench: PokemonInPlay[] = []) => {
    // (A hand that Knocks Out, so only the matchup decides.)
    const state = game(mon('Alakazam', 1), bench, Array(20).fill(PSYCHIC), 300);
    if (theirs.length > 0) state.players.player.bench = theirs;
    state.deckLists = { player: deckOf(deck), bot: deckOf(DECK) };
    return state;
  };
  const benchRule = (card: string) => alakazam.benchOnly!.find((r) => r.card === card)!.when;
  const useRule = (card: string) => alakazam.uses!.find((r) => r.card === card)!.when;
  const decks = SETTLED_DECKS.map((d) => d.name).filter((d) => d !== DECK);
  const where = (when: Parameters<typeof holds>[3]) =>
    decks.filter((deck) => holds(against(deck), 'bot', alakazam, when));

  it('benches Clefairy ex early against big Pokemon Weak to [P]: Dragons (Fairy Zone), Mega Lucario ex, Annihilape', () => {
    expect(where(benchRule("Lillie's Clefairy ex"))).toContain('Dragapult');
    expect(where(benchRule("Lillie's Clefairy ex")).sort()).toEqual([
      'Basic Box', // Raging Bolt ex is a Dragon
      'Dragapult',
      'Mega Garchomp Z', // Mega Garchomp Z ex is a Dragon
      'Mega Lucario',
      'Slowking',
    ]);
  });

  it('plays Battle Cage over a harmful Stadium of theirs', () => {
    const state = against('Mega Rayquaza');
    state.stadium = named('Legendary Pyroduct');
    state.stadiumOwner = 'player';
    expect(holds(state, 'bot', alakazam, useRule('Battle Cage'))).toBe(true);
  });

  it('plays Battle Cage when Adrena-Brain or Phantom Dive could Knock Out a Benched Pokemon', () => {
    const munkidori = makeMon(CARD_DB[named('Munkidori')]);
    const abra = makeMon(CARD_DB[named('Abra')], { damageCounters: 2 }); // 30 HP left
    expect(
      holds(against('N Zoroark', [munkidori], [abra]), 'bot', alakazam, useRule('Battle Cage')),
    ).toBe(true);
    expect(
      holds(
        against('N Zoroark', [munkidori], [mon('Kadabra')]),
        'bot',
        alakazam,
        useRule('Battle Cage'),
      ),
    ).toBe(true); // (Ahead of the counters: Munkidori is in play, `cageAhead`.)
    // (Munkidori still in their list counts too; a deck with no counters to place doesn't.)
    expect(holds(against('N Zoroark', [], [abra]), 'bot', alakazam, useRule('Battle Cage'))).toBe(
      true,
    );
    expect(
      holds(against('Mega Lucario', [], [abra]), 'bot', alakazam, useRule('Battle Cage')),
    ).toBe(false);
    const dragapult = makeMon(CARD_DB[named('Dragapult ex')]);
    // Tera decks too: Phantom Dive's counters are what the Cage stops.
    expect(
      holds(against('Dragapult', [dragapult], [abra]), 'bot', alakazam, useRule('Battle Cage')),
    ).toBe(true);
  });
});

describe("Lillie's Clefairy ex with Lillie's Pearl (Alakazam Dudunsparce)", () => {
  const CLEFAIRY = named("Lillie's Clefairy ex");
  const PEARL = named("Lillie's Pearl");
  const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
  const turn = (hand: string[], hp: number) => {
    const state = game(mon('Alakazam', 1), [mon('Abra')], hand, hp);
    state.deckLists = { player: deckOf('Mega Venusaur'), bot: deckOf(DECK) };
    state.turnFlags.energyAttached = true;
    return state;
  };
  const benches = (state: GameState) => {
    let now = state;
    for (let i = 0; i < 12 && now.turn === 'bot'; i += 1) {
      const action = chooseAction(now, 'bot');
      if (action.type === 'PlayBasicToBench' && action.cardId === CLEFAIRY) return true;
      if (action.type === 'Attack' || action.type === 'EndTurn') return false;
      now = applyAction(now, action);
    }
    return false;
  };

  it('is benched with a Pearl in hand when the hand has cards to spare', () => {
    // 8 cards for 100 HP (5 needed): room for the Clefairy and the Pearl.
    expect(benches(turn([CLEFAIRY, PEARL, ...Array(6).fill(PSYCHIC)], 100))).toBe(true);
  });

  it('is not benched when that would cost the Powerful Hand Knock Out', () => {
    // 8 cards for 160 HP (8 needed): nothing to spare.
    expect(benches(turn([CLEFAIRY, PEARL, ...Array(6).fill(PSYCHIC)], 160))).toBe(false);
  });

  it('is held without a Pearl (against a deck not Weak to [P])', () => {
    expect(benches(turn([CLEFAIRY, ...Array(7).fill(PSYCHIC)], 100))).toBe(false);
  });
});

describe('Sacred Ash (Alakazam Dudunsparce)', () => {
  const ASH = named('Sacred Ash');
  const line = [named('Abra'), named('Kadabra'), ALAKAZAM];
  const rule = alakazam.uses!.find((r) => r.card === 'Sacred Ash')!.when;
  const withDiscard = (discard: string[]) => {
    const state = game(mon('Abra', 1), [], [ASH], 300);
    state.players.bot.discard = discard;
    return state;
  };

  it('waits for 3 Alakazam-line pieces in the discard pile', () => {
    expect(holds(withDiscard(line.slice(0, 2)), 'bot', alakazam, rule)).toBe(false);
    expect(
      holds(withDiscard([...line.slice(0, 2), DUNSPARCE, DUNSPARCE]), 'bot', alakazam, rule),
    ).toBe(false);
    expect(holds(withDiscard(line), 'bot', alakazam, rule)).toBe(true);
  });

  it('shuffles the Alakazam line back first when there are more than 5 Pokemon', () => {
    let state = withDiscard([DUNSPARCE, DUNSPARCE, named('Dudunsparce'), ...line, named('Abra')]);
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: ASH });
    state = applyAction(state, chooseAction(state, 'bot'));
    const left = state.players.bot.discard.map((id) => CARD_DB[id].name);
    expect(left.filter((name) => ['Abra', 'Kadabra', 'Alakazam'].includes(name))).toEqual([]);
  });
});

describe('digging for the Powerful Hand Knock Out (Alakazam Dudunsparce)', () => {
  const ENRICHING = named('Enriching Energy');
  const DAWN = named('Dawn');
  const knocksOut = (state: GameState) => {
    const after = playTurn(state);
    return after.players.bot.prizes.length < state.players.bot.prizes.length;
  };

  it('uses Run Away Draw to reach the count', () => {
    // 5 cards, 140 HP needs 7: Run Away Draw makes 8.
    const state = game(mon('Alakazam', 1), [byId('TEF-129')], Array(5).fill(PSYCHIC), 140);
    state.turnFlags.energyAttached = true;
    expect(knocksOut(state)).toBe(true);
  });

  it('attaches Enriching Energy to the Bench to draw 4', () => {
    // 4 cards (Enriching + 3), 120 HP needs 6: Enriching makes 7.
    const state = game(
      mon('Alakazam', 1),
      [mon('Abra')],
      [ENRICHING, ...Array(3).fill(PSYCHIC)],
      120,
    );
    expect(knocksOut(state)).toBe(true);
  });

  it('evolves with Psychic Draw to reach the count', () => {
    // 5 cards (Kadabra + 4), 120 HP needs 6: Kadabra on the Benched Abra, -1 +2 = 6.
    const state = game(
      mon('Alakazam', 1),
      [mon('Abra')],
      [KADABRA, ...Array(4).fill(PSYCHIC)],
      120,
    );
    state.turnFlags.energyAttached = true;
    expect(knocksOut(state)).toBe(true);
  });

  it('plays Dawn to reach the count, and keeps what it finds', () => {
    // 5 cards (Dawn + 4), 140 HP needs 7: Dawn -1 +3 = 7.
    const state = game(mon('Alakazam', 1), [], [DAWN, ...Array(4).fill(PSYCHIC)], 140);
    state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === DECK)!.cards.slice();
    state.turnFlags.energyAttached = true;
    expect(knocksOut(state)).toBe(true);
  });
});

describe('Hilda (Alakazam Dudunsparce)', () => {
  const HILDA = named('Hilda');
  /** What Hilda takes, by name. */
  const found = (active: PokemonInPlay, bench: PokemonInPlay[]) => {
    let state = game(active, bench, [HILDA], 300);
    state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === DECK)!.cards.slice();
    const before = state.players.bot.hand.length;
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: HILDA });
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.hand.length).toBe(before + 1);
    return state.players.bot.hand.map((id) => CARD_DB[id].name).sort();
  };

  it('takes Enriching Energy once an Alakazam has its Energy', () => {
    expect(found(mon('Alakazam', 1), [byId('JTG-120')])).toContain('Enriching Energy');
  });

  it('takes Dudunsparce for a Dunsparce in play', () => {
    expect(found(mon('Alakazam', 1), [byId('JTG-120')])).toContain('Dudunsparce');
  });

  it('takes Telepathic Psychic Energy with no way to an Alakazam and fewer than 3 Abra', () => {
    const names = found(mon('Abra'), [byId('JTG-120')]);
    expect(names).toContain('Telepathic Psychic Energy');
    expect(names).not.toContain('Enriching Energy');
  });

  it('takes Enriching Energy once 3 Abra are out', () => {
    expect(found(mon('Abra'), [mon('Abra'), mon('Abra')])).toContain('Enriching Energy');
  });

  it('counts fewer Abra as enough when the deck has no more', () => {
    let state = game(mon('Abra'), [mon('Abra')], [named('Hilda')], 300);
    state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === DECK)!.cards.filter(
      (id) => CARD_DB[id].name !== 'Abra',
    );
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: named('Hilda') });
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.hand.map((id) => CARD_DB[id].name)).toContain('Enriching Energy');
  });

  it('still takes a setup Energy with an Alakazam on the way (Rare Candy in hand, 1 Abra)', () => {
    const take = (without: string[]) => {
      let state = game(
        mon('Abra'),
        [byId('JTG-120')],
        [named('Hilda'), CANDY, named('Alakazam')],
        300,
      );
      state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === DECK)!.cards.filter(
        (id) => !without.includes(CARD_DB[id].name),
      );
      state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: named('Hilda') });
      state = applyAction(state, chooseAction(state, 'bot'));
      return state.players.bot.hand.map((id) => CARD_DB[id].name);
    };
    expect(take([])).toContain('Telepathic Psychic Energy');
    const names = take(['Telepathic Psychic Energy']);
    expect(names).toContain('Enriching Energy');
    expect(names).not.toContain('Psychic Energy');
  });

  it('does not put Telepathic first once an Alakazam is on the way', () => {
    const rule = alakazam.priorities!.search!.find(
      (p) => p.card === 'Telepathic Psychic Energy',
    )!.when;
    const at = (hand: string[], bench: PokemonInPlay[] = [byId('JTG-120')]) =>
      holds(game(mon('Abra'), bench, hand, 300), 'bot', alakazam, rule);
    expect(at([])).toBe(true);
    expect(at([CANDY])).toBe(false); // Rare Candy in hand
    expect(at([], [mon('Kadabra')])).toBe(false); // a Kadabra to evolve
    expect(at([], [mon('Abra'), mon('Abra')])).toBe(false); // 3 Abra out
    // Rare Candy with only an Abra put down this turn: no way to an Alakazam yet.
    const fresh = game({ ...mon('Abra') }, [byId('JTG-120')], [CANDY], 300);
    fresh.players.bot.active!.turnPlayed = fresh.turnNumber;
    expect(holds(fresh, 'bot', alakazam, rule)).toBe(true);
  });
});

describe('Enriching Energy without a Dunsparce line (Alakazam Dudunsparce)', () => {
  const ENRICHING = named('Enriching Energy');
  const attached = (active: PokemonInPlay, bench: PokemonInPlay[], hand: string[]) => {
    const state = game(active, bench, hand, 300);
    for (let i = 0, now = state; i < 12 && now.turn === 'bot'; i += 1) {
      const action = chooseAction(now, 'bot');
      if (action.type === 'AttachEnergy') return action;
      if (action.type === 'Attack' || action.type === 'EndTurn') return null;
      now = applyAction(now, action);
    }
    return null;
  };

  it('goes on an Abra only as the last resort of a setup turn', () => {
    const action = attached(mon('Abra'), [mon('Abra')], [ENRICHING]);
    expect(action).toMatchObject({ cardId: ENRICHING });
  });

  it('waits for a Dunsparce in hand to be benched', () => {
    const action = attached(mon('Abra'), [mon('Abra')], [ENRICHING, DUNSPARCE]);
    expect(action).toMatchObject({ cardId: ENRICHING, target: 1 });
  });

  it('goes on Clefairy ex before the Abra line', () => {
    const action = attached(mon('Abra'), [mon('Abra'), mon("Lillie's Clefairy ex")], [ENRICHING]);
    expect(action).toMatchObject({ cardId: ENRICHING, target: 1 });
  });

  it('stays in hand when the Abra line can take a [P] instead', () => {
    const hand = [ENRICHING, PSYCHIC, named("Boss's Orders")];
    const action = attached(mon('Kadabra'), [mon('Abra')], hand);
    expect(action).toMatchObject({ cardId: PSYCHIC });
  });

  it('never goes on Alakazam', () => {
    const action = attached(mon('Alakazam'), [], [ENRICHING]);
    expect(action === null || action.target !== 'active').toBe(true);
  });
});

describe('a second Energy on the Abra line (Alakazam Dudunsparce)', () => {
  const ENRICHING = named('Enriching Energy');
  /** A big hand, everything in play charged, facing this deck. */
  const spare = (theirs: string) => {
    const hand = [PSYCHIC, ...Array(14).fill(named("Boss's Orders"))];
    const bench = [mon('Kadabra', 1), mon("Lillie's Clefairy ex", 2)];
    const state = game(mon('Alakazam', 1), bench, hand, 990);
    state.turnFlags.supporterPlayed = true;
    const deck = OPPONENT_DECKS.find((d) => d.name === theirs)!.cards;
    state.deckLists = { bot: state.deckLists?.bot ?? [], player: deck };
    return state;
  };

  it('is kept in hand against a deck that cannot discard Energy', () => {
    const state = spare('Mega Lucario');
    expect(energyRemovalLooms(state, 'bot')).toBe(false);
    expect(chooseAction(state, 'bot').type).toBe('Attack');
  });

  it('is a spare against Crushing Hammer (Dragapult)', () => {
    const state = spare('Dragapult');
    expect(energyRemovalLooms(state, 'bot')).toBe(true);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 'active' });
  });

  it('is not a Telepathic Psychic Energy while a Kadabra has none', () => {
    const hand = [named('Telepathic Psychic Energy')];
    const state = game(mon('Abra', 1), [mon('Kadabra')], hand, 300);
    state.players.bot.deck.push(named('Abra'), named('Abra'));
    expect(energyByRule(state, 'bot', alakazam)).toMatchObject({ target: 0 });
  });

  it('is not Enriching Energy for a Knock Out with a Dunsparce on the Bench', () => {
    // 6 cards, 160 HP needs 8: Enriching makes 9.
    const hand = [ENRICHING, ...Array(5).fill(named("Boss's Orders"))];
    const state = game(mon('Alakazam', 1), [mon('Kadabra', 1), mon('Dunsparce')], hand, 160);
    expect(lineMove(state, 'bot')).toMatchObject({ cardId: ENRICHING, target: 1 });
  });
});

describe('Night Stretcher (Alakazam Dudunsparce)', () => {
  const STRETCHER = named('Night Stretcher');
  /** What Night Stretcher takes back, by name (null when it isn't played). */
  const recovers = (
    active: PokemonInPlay,
    bench: PokemonInPlay[],
    discard: string[],
    hand: string[] = [],
  ) => {
    let state = game(active, bench, [STRETCHER, ...hand], 300);
    state.players.bot.discard = discard;
    const rule = alakazam.uses!.find((r) => r.card === 'Night Stretcher')!.when;
    if (!holds(state, 'bot', alakazam, rule)) return null;
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: STRETCHER });
    state = applyAction(state, chooseAction(state, 'bot'));
    const before = new Set(discard);
    return (
      state.players.bot.hand
        .map((id) => CARD_DB[id].name)
        .find((name) => [...before].some((id) => CARD_DB[id].name === name)) ?? null
    );
  };
  const pile = [DUNSPARCE, PSYCHIC, named('Abra'), KADABRA, ALAKAZAM];

  it('takes Psychic Energy for an Alakazam without its [P]', () => {
    expect(recovers(mon('Alakazam'), [], pile)).toBe('Psychic Energy');
  });

  it('takes Alakazam for a Kadabra in play', () => {
    expect(recovers(mon('Alakazam', 1), [mon('Kadabra')], pile)).toBe('Alakazam');
  });

  it('takes Kadabra for an Abra in play', () => {
    expect(recovers(mon('Alakazam', 1), [mon('Abra')], pile)).toBe('Kadabra');
  });

  it('is not played for anything else', () => {
    expect(recovers(mon('Alakazam', 1), [], [DUNSPARCE, named('Dudunsparce')])).toBe(null);
  });
});

describe('Wondrous Patch (Alakazam Dudunsparce)', () => {
  const PATCH = named('Wondrous Patch');
  const rule = alakazam.uses!.find((r) => r.card === 'Wondrous Patch')!.when;
  const clefairy = (energy = 0) =>
    makeMon(CARD_DB[named("Lillie's Clefairy ex")], { energyCards: Array(energy).fill(PSYCHIC) });
  /** The Benched Pokemon the Patch's Energy goes to, or null when it isn't played. */
  const patched = (bench: PokemonInPlay[]) => {
    let state = game(mon('Abra', 1), bench, [PATCH], 300);
    state.players.bot.discard = [PSYCHIC];
    if (!holds(state, 'bot', alakazam, rule)) return null;
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: PATCH });
    // (With one Energy in the discard pile, the engine takes it: only the Pokemon is chosen.)
    state = applyAction(state, chooseAction(state, 'bot'));
    const found = state.players.bot.bench.findIndex(
      (p, i) => p.energyCards.length > bench[i].energyCards.length,
    );
    return found >= 0 ? state.players.bot.bench[found].card.name : 'none';
  };

  it('goes on a Benched Alakazam without its [P] before Clefairy ex', () => {
    expect(patched([mon('Abra'), clefairy(), mon('Alakazam')])).toBe('Alakazam');
  });

  it('goes on Clefairy ex short of Energy', () => {
    expect(patched([mon('Abra'), clefairy(1), mon('Alakazam', 1)])).toBe("Lillie's Clefairy ex");
  });

  it('is not played for the rest of the Bench', () => {
    expect(patched([mon('Abra'), mon('Kadabra')])).toBe(null);
  });
});

describe("Abra's Teleporter as a pivot (Alakazam Dudunsparce)", () => {
  const used = (state: GameState) => {
    for (let i = 0, now = state; i < 15 && now.turn === 'bot'; i += 1) {
      const action =
        now.phase === 'promotion' ? choosePromotion(now, 'bot')! : chooseAction(now, 'bot');
      if (action.type === 'UseAbility' && action.target === 'active') return true;
      if (action.type === 'Attack' || action.type === 'EndTurn') return false;
      now = applyAction(now, action);
    }
    return false;
  };

  it('is not used when nothing needs to come up', () => {
    const state = game(byId('TWM-80', 1), [mon('Abra')], [], 300);
    state.turnFlags.energyAttached = true;
    expect(used(state)).toBe(false);
  });

  it('pivots into a ready Alakazam instead of a retreat, and it Knocks Out', () => {
    // The Abra has no Energy for its retreat.
    const state = game(
      byId('TWM-80'),
      [mon('Abra'), mon('Alakazam', 1)],
      Array(6).fill(PSYCHIC),
      120,
    );
    state.turnFlags.energyAttached = true;
    expect(used(state)).toBe(true);
    const after = playTurn(state);
    expect(after.players.bot.prizes.length).toBeLessThan(state.players.bot.prizes.length);
  });
});

describe('setting up all game (Alakazam Dudunsparce)', () => {
  it('benches Dunsparce with room to spare even when the board has no place left for it', () => {
    // The board's two Dudunsparce places are filled; a third Dunsparce still goes down.
    const dud = byId('TEF-129');
    let state = game(mon('Alakazam', 1), [dud, dud], [DUNSPARCE, ...Array(6).fill(PSYCHIC)], 30);
    state.turnFlags.energyAttached = true;
    state.players.bot.deck = []; // (No Run Away Draw to free a board place first.)
    let benched = false;
    for (let i = 0; i < 12 && state.turn === 'bot' && !benched; i += 1) {
      const action =
        state.phase === 'promotion' ? choosePromotion(state, 'bot')! : chooseAction(state, 'bot');
      benched = action.type === 'PlayBasicToBench' && action.cardId === DUNSPARCE;
      if (action.type === 'Attack' || action.type === 'EndTurn') break;
      state = applyAction(state, action);
    }
    expect(benched).toBe(true);
  });
});

describe("Lillie's Pearl on Genesect (Alakazam Dudunsparce)", () => {
  const PEARL = named("Lillie's Pearl");
  const FAN = named('Handheld Fan');
  const genesect = () => makeMon(CARD_DB[named('Genesect')]);
  const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
  /** The Tool attached to Genesect this turn, or null. */
  const onGenesect = (against: string, hand: string[], bench: PokemonInPlay[] = []) => {
    let state = game(mon('Alakazam', 1), [genesect(), ...bench], hand, 300);
    state.deckLists = { player: deckOf(against), bot: deckOf(DECK) };
    state.turnFlags.energyAttached = true;
    for (let i = 0; i < 12 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      if (action.type === 'AttachTool' && action.target === 0) return CARD_DB[action.cardId].name;
      if (action.type === 'Attack' || action.type === 'EndTurn') return null;
      state = applyAction(state, action);
    }
    return null;
  };

  it('goes on Genesect where Clefairy ex will not attack', () => {
    expect(onGenesect('Mega Excadrill', [PEARL])).toBe("Lillie's Pearl");
  });

  it('is kept for Clefairy ex against Mega Lucario and Dragapult', () => {
    expect(onGenesect('Mega Lucario', [PEARL])).toBe(null);
    expect(onGenesect('Dragapult', [PEARL])).toBe(null);
  });

  it('goes on Genesect there with a second Pearl, or one already on Clefairy ex', () => {
    expect(onGenesect('Mega Lucario', [PEARL, PEARL])).toBe("Lillie's Pearl");
    const clefairy = makeMon(CARD_DB[named("Lillie's Clefairy ex")], { tools: [PEARL] });
    expect(onGenesect('Mega Lucario', [PEARL], [clefairy])).toBe("Lillie's Pearl");
  });

  it('takes Handheld Fan before a Pearl', () => {
    expect(onGenesect('Mega Excadrill', [PEARL, FAN])).toBe('Handheld Fan');
  });
});

describe('Genesect and the ACE SPEC (Alakazam Dudunsparce)', () => {
  const GENESECT = named('Genesect');
  const ace = CARD_LIST.find((c) => c.tags?.includes('ACE SPEC') && c.supertype === 'Trainer')!.id;
  const benches = (discard: string[], hand = [named('Handheld Fan')]) => {
    // (A Benched Abra: a lone Active would bench any Basic.)
    let state = game(
      mon('Alakazam', 1),
      [mon('Abra')],
      [GENESECT, ...hand, ...Array(8).fill(PSYCHIC)],
      300,
    );
    state.players.player.discard = discard;
    state.turnFlags.energyAttached = true;
    for (let i = 0; i < 12 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      if (action.type === 'PlayBasicToBench' && action.cardId === GENESECT) return true;
      if (action.type === 'Attack' || action.type === 'EndTurn') return false;
      state = applyAction(state, action);
    }
    return false;
  };

  it('is benched while the opponent has not used their ACE SPEC', () => {
    expect(benches([])).toBe(true);
  });

  it('is held once their ACE SPEC is in the discard pile', () => {
    expect(benches([ace])).toBe(false);
  });

  it('is held without a Tool it can take', () => {
    expect(benches([], [])).toBe(false);
    // A lone Pearl against Mega Lucario is Clefairy ex's.
    const state = game(mon('Alakazam', 1), [], [named("Lillie's Pearl")], 300);
    state.deckLists = {
      player: OPPONENT_DECKS.find((d) => d.name === 'Mega Lucario')!.cards,
      bot: [],
    };
    const rule = alakazam.benchOnly!.find((r) => r.card === 'Genesect')!.when;
    expect(holds(state, 'bot', alakazam, rule)).toBe(false);
  });

  it('is benched with a Pearl it may take', () => {
    expect(benches([], [named("Lillie's Pearl")])).toBe(true);
  });

  it('counts an ACE SPEC attached in play as used', () => {
    const state = game(mon('Alakazam', 1), [], [], 300);
    state.players.player.active!.tools = [ace];
    expect(holds(state, 'bot', alakazam, { opponentAceSpecUsed: true })).toBe(true);
  });
});

describe('Dunsparce late in the game (Alakazam Dudunsparce)', () => {
  /** Whether Dunsparce may be benched late, with the opponent at this many Prizes. */
  const late = (theirPrizes: number, against?: string) => {
    const state = game(mon('Alakazam', 1), [mon('Abra')], [DUNSPARCE], 300);
    if (against) {
      const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
      state.deckLists = { player: deckOf(against), bot: deckOf(DECK) };
    }
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 2); // late: the bot is close too
    state.players.player.prizes = state.players.player.prizes.slice(0, theirPrizes);
    return mayBench(state, 'bot', alakazam, CARD_DB[DUNSPARCE]);
  };

  it('is benched while the opponent has more than 2 Prizes left', () => {
    expect(late(3)).toBe(true);
  });

  it('needs more than 3 against decks that hit the Bench (Dragapult)', () => {
    expect(late(3, 'Dragapult')).toBe(false);
    expect(late(4, 'Dragapult')).toBe(true);
    expect(late(3, 'Mega Lucario')).toBe(true);
  });

  it('is held with 2 or fewer', () => {
    expect(late(2)).toBe(false);
    expect(late(1)).toBe(false);
  });
});

describe('Kadabra stays back (Alakazam Dudunsparce)', () => {
  /** The bot's actions until it attacks or ends the turn. */
  const turn = (bench: PokemonInPlay[], theirHp: number) => {
    let state = game(mon('Kadabra', 1), bench, Array(8).fill(named("Boss's Orders")), theirHp);
    const seen: string[] = [];
    for (let i = 0; i < 12 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      seen.push(action.type);
      state = applyAction(state, action);
      if (action.type === 'Attack' || action.type === 'EndTurn') break;
    }
    return { seen, active: state.players.bot.active?.card.name };
  };

  it('uses Super Psy Bolt only for a Knock Out', () => {
    expect(turn([mon('Abra')], 300).seen).not.toContain('Attack');
    expect(turn([mon('Abra')], 30).seen).toContain('Attack');
  });

  it('retreats to a Dunsparce when it has no Knock Out', () => {
    const { seen, active } = turn([mon('Dunsparce')], 300);
    expect(seen).toContain('Retreat');
    expect(active).toBe('Dunsparce');
  });

  it('does not retreat onto a plain Abra', () => {
    expect(turn([mon('Abra')], 300).seen).not.toContain('Retreat');
  });
});

describe('Run Away Draw and the deck (Alakazam Dudunsparce)', () => {
  const rule = alakazam.uses!.find((u) => u.card === 'Dudunsparce')!.when;
  const at = (deck: number) => {
    const state = game(
      mon('Alakazam', 1),
      [mon('Dudunsparce')],
      Array(10).fill(named("Boss's Orders")),
      100, // (a hand of 10 covers this Knock Out: only the setup draw is asked)
    );
    state.players.bot.deck = state.players.bot.deck.slice(0, deck);
    return state;
  };

  it('draws to set up only with 20 cards or more in the deck', () => {
    expect(holds(at(30), 'bot', alakazam, { settingUp: true })).toBe(true);
    expect(holds(at(30), 'bot', alakazam, rule)).toBe(true);
    expect(holds(at(19), 'bot', alakazam, rule)).toBe(false);
  });
});

describe('Psychic Draw and the deck (Alakazam Dudunsparce)', () => {
  it('evolves without drawing from a deck under 10, unless for the Knock Out', () => {
    const drew = (deck: number) => {
      // (A hand of 10 covers the 100-HP Knock Out.)
      let state = game(
        mon('Abra'),
        [mon('Dunsparce')],
        [named('Kadabra'), ...Array(10).fill(named("Boss's Orders"))],
        100,
      );
      state.players.bot.active!.turnPlayed = 0;
      state.players.bot.deck = state.players.bot.deck.slice(0, deck);
      state = applyAction(state, {
        type: 'Evolve',
        player: 'bot',
        cardId: named('Kadabra'),
        target: 'active',
      });
      return chooseAction(state, 'bot');
    };
    expect(drew(20)).toMatchObject({ type: 'ResolveConfirm', yes: true });
    expect(drew(9)).toMatchObject({ type: 'ResolveConfirm', yes: false });
  });
});

describe("Lillie's Clefairy ex against Metal (Alakazam Dudunsparce)", () => {
  it('is not benched against a Metal deck, even with a Pearl in hand', () => {
    const benched = (metal: boolean) => {
      const state = game(
        mon('Alakazam', 1),
        [mon('Abra')],
        [named("Lillie's Clefairy ex"), named("Lillie's Pearl")],
        300,
      );
      if (metal) {
        const excadrill = CARD_LIST.find((c) => c.name === 'Mega Excadrill ex')!;
        state.players.player.bench = [makeMon(excadrill)];
      }
      return (
        mayBench(state, 'bot', alakazam, CARD_DB[named("Lillie's Clefairy ex")]) &&
        chooseAction(state, 'bot').type === 'PlayBasicToBench'
      );
    };
    expect(benched(false)).toBe(true);
    expect(benched(true)).toBe(false);
  });
});

describe("Dawn's Basic (Alakazam Dudunsparce)", () => {
  /** The Basic Dawn takes, with this board and whether a Pokemon was Knocked Out last turn. */
  const basic = (
    active: PokemonInPlay,
    bench: PokemonInPlay[],
    knockedOut: boolean,
    opponent?: string,
  ) => {
    let state = game(active, bench, [named('Dawn')], 300);
    if (opponent) {
      state.deckLists = {
        player: OPPONENT_DECKS.find((d) => d.name === opponent)!.cards,
        bot: OPPONENT_DECKS.find((d) => d.name === DECK)!.cards,
      };
    }
    state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === DECK)!.cards.slice();
    state.knockedOutTurn = {
      ...state.knockedOutTurn,
      bot: knockedOut ? state.turnNumber - 1 : null,
    };
    const before = new Set(state.players.bot.hand);
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: named('Dawn') });
    state = applyAction(state, chooseAction(state, 'bot'));
    return state.players.bot.hand
      .filter((id) => !before.has(id) && CARD_DB[id].subtypes?.includes('Basic'))
      .map((id) => CARD_DB[id].name);
  };

  it('takes the 2nd Abra before Fezandipiti ex', () => {
    expect(basic(mon('Dunsparce'), [mon('Abra')], true)).toEqual(['Abra']);
  });

  it('takes Fezandipiti ex over a 3rd Abra or 2nd Dunsparce when Flip the Script works', () => {
    expect(basic(mon('Dunsparce'), [mon('Abra'), mon('Kadabra')], true)).toEqual([
      'Fezandipiti ex',
    ]);
  });

  it('takes the 2nd Dunsparce first against Fighting (Aura Jab Knocks Fezandipiti ex Out)', () => {
    expect(basic(mon('Dunsparce'), [mon('Abra'), mon('Kadabra')], true, 'Mega Lucario')).toEqual([
      'Dunsparce',
    ]);
  });

  it('takes the 2nd Dunsparce over Fezandipiti ex when Flip the Script does not work', () => {
    expect(basic(mon('Dunsparce'), [mon('Abra'), mon('Kadabra')], false)).toEqual(['Dunsparce']);
  });
});

describe('the hand floor and the Energy still to attach (Alakazam Dudunsparce)', () => {
  it("holds one card more while Alakazam's Energy is still to come from the hand", () => {
    // 340 HP: 17 cards. With 18 in hand and the [P] still to attach, nothing else may be spent.
    const hand = [PSYCHIC, named('Nighttime Mine'), ...Array(16).fill(named("Boss's Orders"))];
    const bare = game(mon('Alakazam'), [], hand, 340);
    expect(maySpend(bare, 'bot', alakazam, named('Nighttime Mine'))).toBe(false);
    // Already powered: the 18th card is spare.
    const powered = game(mon('Alakazam', 1), [], hand, 340);
    expect(maySpend(powered, 'bot', alakazam, named('Nighttime Mine'))).toBe(true);
  });
});

describe('retreats', () => {
  it('pays a retreat with Basic Psychic Energy before Special Energy', () => {
    const fez = makeMon(CARD_DB[named('Fezandipiti ex')], {
      energyCards: [named('Enriching Energy'), PSYCHIC],
    });
    const state = game(fez, [mon('Dunsparce')], [], 990);
    const action = payRetreat(state, { type: 'Retreat', player: 'bot', benchIndex: 0 });
    expect(action).toMatchObject({ discardEnergy: [1] });
  });

  it('gets a 2-Prize Fezandipiti ex out of the Active Spot, attaching the Energy it needs first', () => {
    const fez = mon('Fezandipiti ex');
    const state = game(fez, [mon('Dunsparce')], [named('Enriching Energy')], 990);
    expect(shelter(state, 'bot', alakazam)).toMatchObject({
      type: 'AttachEnergy',
      target: 'active',
    });
    const paid = game(mon('Fezandipiti ex', 1), [mon('Dunsparce')], [], 990);
    expect(shelter(paid, 'bot', alakazam)).toMatchObject({ type: 'Retreat', benchIndex: 0 });
  });
});

describe('Run Away Draw from the Active Spot', () => {
  it("attaches the turn's Energy to an unpowered Benched Alakazam first", () => {
    const state = game(mon('Dudunsparce'), [mon('Kadabra'), mon('Alakazam')], [PSYCHIC], 340);
    expect(powerFirst(state, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 1 });
  });

  it('does nothing once the Alakazam has Energy or the Energy was attached', () => {
    expect(
      powerFirst(game(mon('Dudunsparce'), [mon('Alakazam', 1)], [PSYCHIC], 340), 'bot'),
    ).toBeNull();
    const attached = game(mon('Dudunsparce'), [mon('Alakazam')], [PSYCHIC], 340);
    attached.turnFlags.energyAttached = true;
    expect(powerFirst(attached, 'bot')).toBeNull();
  });
});

describe('Dudunsparce ex and Mist Energy (Alakazam Dudunsparce)', () => {
  it('evolves into Dudunsparce ex only against 3 or more Pokemon ex', () => {
    const evolves = (exes: number) => {
      const state = game(mon('Dunsparce'), [], [], 300);
      const theirs = () => makeMon(CARD_DB[named('Fezandipiti ex')]);
      state.players.player.bench = Array.from({ length: exes }, theirs);
      state.players.player.active = dummy(300);
      return mayEvolve(state, 'bot', alakazam, named('Dudunsparce ex'), 'active');
    };
    expect(evolves(2)).toBe(false);
    expect(evolves(3)).toBe(true);
  });

  it('puts Mist Energy on a Benched Pokemon Phantom Dive could Knock Out', () => {
    const state = game(mon('Alakazam', 1), [mon('Abra')], [named('Mist Energy')], 300);
    state.players.player.bench = [makeMon(CARD_DB[named('Dragapult ex')])];
    expect(mistGuard(state, 'bot', alakazam)).toMatchObject({ type: 'AttachEnergy', target: 0 });
  });

  it('puts Mist Energy on an Alakazam that has its [P] in the mirror, and only there', () => {
    const MIST = named('Mist Energy');
    const mirror = (active: PokemonInPlay, bench: PokemonInPlay[] = [], theirs = 'Alakazam') => {
      const state = game(active, bench, [MIST], 990);
      state.players.player.bench = [makeMon(CARD_DB[named(theirs)])];
      return state;
    };
    const onto = (target: 'active' | number) => ({ type: 'AttachEnergy', cardId: MIST, target });
    const charged = mirror(mon('Alakazam', 1));
    expect(mirrorMist(charged, 'bot', alakazam)).toMatchObject(onto('active'));
    expect(chooseAction(charged, 'bot')).toMatchObject(onto('active'));
    // On the Bench too, when nothing else needs the attachment
    const benched = mirror(mon('Dunsparce'), [mon('Alakazam', 1)]);
    expect(mirrorMist(benched, 'bot', alakazam, true)).toMatchObject(onto(0));
    // Not without its [P], not a second one, not against another deck
    expect(mirrorMist(mirror(mon('Alakazam')), 'bot', alakazam)).toBeNull();
    const misted = mirror(mon('Alakazam', 1));
    misted.players.bot.active!.energyCards.push(MIST);
    expect(mirrorMist(misted, 'bot', alakazam)).toBeNull();
    const other = mirror(mon('Alakazam', 1), [], 'Dragapult ex');
    expect(mirrorMist(other, 'bot', alakazam)).toBeNull();
    // Not when the hand would fall short of the Knock Out
    const tight = mirror(mon('Alakazam', 1));
    tight.players.bot.hand = [MIST, ...Array(4).fill(BALL)];
    tight.players.player.active = dummy(100);
    expect(mirrorMist(tight, 'bot', alakazam)).toBeNull();
  });
});

describe('who is promoted (Alakazam Dudunsparce)', () => {
  const CLEFAIRY = "Lillie's Clefairy ex";
  const theirMega = makeMon(CARD_LIST.find((c) => c.name === 'Mega Lucario ex')!);
  /** Who the bot promotes: on its own turn (after Run Away Draw), or after their Knock Out, before its turn. */
  const promoted = (own: boolean, bench: PokemonInPlay[], hand: string[], them = dummy(120)) => {
    let state = game(mon('Abra'), bench, hand, 120);
    state = withActive(state, 'player', them);
    state.players.bot.active = null;
    state = {
      ...state,
      phase: 'promotion',
      turn: own ? 'bot' : 'player',
      pendingPromotions: ['bot'],
      promotionResume: { kind: own ? 'continue' : 'nextTurn', player: own ? 'bot' : 'player' },
    };
    const action = choosePromotion(state, 'bot')!;
    return action.type === 'Promote' ? bench[action.benchIndex].card.name : null;
  };
  const fresh = (name: string, energy = 0) => ({ ...mon(name, energy), turnPlayed: 99 });
  const ready = [named('Rare Candy'), named('Alakazam'), PSYCHIC];

  it('on its own turn, whoever attacks as Alakazam this turn', () => {
    // (A Kadabra that evolved this turn can't evolve again.)
    expect(promoted(true, [fresh('Kadabra'), mon('Abra')], ready)).toBe('Abra');
    expect(promoted(true, [mon('Kadabra'), mon('Abra')], ready)).toBe('Kadabra');
    expect(promoted(true, [mon('Kadabra'), mon('Alakazam')], ready)).toBe('Alakazam');
  });

  it('a charged Clefairy ex in front of a big Pokemon Weak to it, unless an Alakazam is in hand', () => {
    const bench = [mon('Kadabra'), mon(CLEFAIRY, 1)];
    expect(promoted(false, bench, [], theirMega)).toBe(CLEFAIRY);
    expect(promoted(false, bench, [named('Alakazam')], theirMega)).toBe('Kadabra');
    expect(promoted(false, [mon('Kadabra'), mon(CLEFAIRY)], [], theirMega)).toBe('Kadabra');
  });

  it('between turns, an Alakazam that is charged or has its Energy in hand before a Kadabra', () => {
    expect(promoted(false, [mon('Kadabra'), mon('Alakazam', 1)], [])).toBe('Alakazam');
    expect(promoted(false, [mon('Kadabra'), mon('Alakazam')], [PSYCHIC])).toBe('Alakazam');
  });

  it('Dudunsparce to dig for an Alakazam, unless one is in hand', () => {
    const bench = [mon('Kadabra'), byId('TEF-129')];
    expect(promoted(false, bench, [])).toBe('Dudunsparce');
    expect(promoted(false, bench, [named('Alakazam')])).toBe('Kadabra');
  });
});

describe('an Active that Powerful Hand does nothing to (Alakazam Dudunsparce)', () => {
  const hand = () => [CANDY, ALAKAZAM, ...Array(6).fill(PSYCHIC)];
  const blocked = (state: GameState): GameState => {
    state.players.player.active!.energyCards = [named('Mist Energy')];
    return state;
  };

  it('has no Knock Out count, and the hand is short of one', () => {
    const open = game(mon('Alakazam', 1), [], hand(), 60);
    expect(handAttackBlocked(open, 'bot', alakazam)).toBe(false);
    const state = blocked(game(mon('Alakazam', 1), [], hand(), 60));
    expect(handAttackBlocked(state, 'bot', alakazam)).toBe(true);
    expect(knockOutCount(state, 'bot', alakazam)).toBe(null);
    expect(holds(state, 'bot', alakazam, { handShortOfKnockOut: true })).toBe(true);
  });

  it('is no reason for a Rare Candy, nor for the Active to step aside', () => {
    expect(mayCandy(blocked(game(mon('Abra', 1), [], hand(), 60)), 'bot', alakazam)).toBe(false);
    const bench = () => [mon('Alakazam', 1)];
    expect(stepAside(game(byId('TEF-129'), bench(), hand(), 60), 'bot', alakazam)).not.toBeNull();
    expect(stepAside(blocked(game(byId('TEF-129'), bench(), hand(), 60)), 'bot', alakazam)).toBeNull();
  });
});

describe('Rare Candy for a Knock Out (Alakazam Dudunsparce)', () => {
  const hand = (energy: string) => [CANDY, ALAKAZAM, KADABRA, ...Array(5).fill(energy)];

  it('keeps the Abra it goes on from evolving into Kadabra', () => {
    const state = game(mon('Abra', 1), [], hand(BALL), 140);
    expect(candyFirst(state, 'bot', alakazam, KADABRA, 'active')).toBe(true);
    expect(mayEvolve(state, 'bot', alakazam, KADABRA, 'active')).toBe(false);
    const far = game(mon('Abra', 1), [], hand(BALL), 340);
    expect(candyFirst(far, 'bot', alakazam, KADABRA, 'active')).toBe(false);
  });

  it('needs an Energy that pays for Powerful Hand, not just any', () => {
    expect(mayCandy(game(mon('Abra'), [], hand(PSYCHIC), 100), 'bot', alakazam)).toBe(true);
    expect(
      mayCandy(game(mon('Abra'), [], hand(named('Enriching Energy')), 100), 'bot', alakazam),
    ).toBe(false);
  });
});
