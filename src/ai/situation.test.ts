import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyAction } from '../engine/actions';
import { deckSearch, estimateAttackDamage } from '../engine/effects';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { ASC_DECKS, OPPONENT_DECKS } from '../opponents';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { chooseAction, chooseSearchAction } from './bot';
import { mayBench } from './needs';
import { knocksOut, usableAttacks } from './situation';
import { DECK_STRATEGIES } from './strategy/decks';
import { GENERAL_STRATEGY } from './strategy/general';
import { eachRow } from '../eachRow';

const written = DECK_STRATEGIES.slice();
const lucario = {
  deck: 'Mega Lucario',
  board: [{ card: 'Mega Lucario ex' }, { card: 'Hariyama' }],
  attackers: { main: ['Mega Lucario ex'], secondary: ['Hariyama'] },
};
beforeAll(() => {
  DECK_STRATEGIES.splice(0, DECK_STRATEGIES.length, lucario);
});
afterAll(() => {
  DECK_STRATEGIES.splice(0, DECK_STRATEGIES.length, ...written);
});

const id = (name: string) => cardNamed(name).id;
const fighting = basicEnergyOf('Fighting')!.id;
const mon = (name: string, energy = 0) =>
  makeMon(cardNamed(name), { energyCards: Array(energy).fill(fighting) });
/** A Pokemon with these Prizes and HP and no Weakness, to aim at. */
const dummy = (hp: number, prizeValue: number): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    prizeValue,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
  } as CardDef);

interface Setup {
  hand?: string[];
  active?: PokemonInPlay;
  bench?: PokemonInPlay[];
  theirActive?: PokemonInPlay;
  theirBench?: PokemonInPlay[];
  /** The bot's Prize cards left. */
  prizes?: number;
  plan?: boolean;
}

/** The bot's turn 3 or later. */
function game({
  hand = [],
  active = mon('Mega Lucario ex', 2),
  bench = [mon('Hariyama', 3)],
  theirActive = dummy(990, 1),
  theirBench = [dummy(990, 1)],
  prizes = 6,
  plan = true,
}: Setup = {}): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = plan ? { bot: 'Mega Lucario' } : {};
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(id));
  state = withActive(state, 'player', theirActive);
  state = withBench(state, 'player', theirBench);
  state.players.bot.prizes = state.players.bot.prizes.slice(0, prizes);
  state.turnFlags.energyAttached = true;
  return state;
}
const searching = (state: GameState, names: string[]) => {
  state.players.bot.deck = names.map(id);
  state.pendingSearch = deckSearch('bot', 'Last-Ditch Catch', {
    filter: { supertype: 'Trainer', subtype: 'Supporter' },
    max: 1,
    destination: 'hand',
  });
  const action = chooseSearchAction(state, 'bot');
  return action?.type === 'ResolveSearch' ? names[action.picks[0]] : null;
};

describe('gusting for the game', () => {
  const winning = (plan: boolean) =>
    game({ hand: ["Boss's Orders"], theirBench: [dummy(990, 1), dummy(60, 2)], prizes: 2, plan });

  it('plays Boss, drags up the 2-Prizer and wins, with or without a plan', () =>
    eachRow([true, false], (plan) => {
      let state = winning(plan);
      const boss = chooseAction(state, 'bot');
      expect(boss).toMatchObject({ type: 'UseTrainer', cardId: id("Boss's Orders") });
      state = applyAction(state, boss);
      const pick = chooseAction(state, 'bot');
      expect(pick).toMatchObject({ type: 'ResolveChoice', picks: [1] });
      state = applyAction(state, pick);
      state = applyAction(state, chooseAction(state, 'bot'));
      expect(state.winner).toBe('bot');
    }));

  it("keeps Boss when there's nothing to gain", () => {
    const state = game({ hand: ["Boss's Orders"], prizes: 2 });
    expect(chooseAction(state, 'bot').type).toBe('Attack');
  });
});

describe("estimating a Knock Out with the attack's own bonus", () => {
  const metal = basicEnergyOf('Metal')!.id;
  const drill = (energy: number, hp: number) => {
    const excadrill = makeMon(cardNamed('Mega Excadrill ex', 'Maximum Drilling'), {
      energyCards: Array(energy).fill(metal),
    });
    const state = game({ active: excadrill, theirActive: dummy(hp, 1), plan: false });
    const entry = usableAttacks(state, 'bot').find((e) => e.attack.name === 'Maximum Drilling')!;
    return knocksOut(state, 'bot', entry, 'active');
  };

  it("counts Maximum Drilling's extra 130 only with 2 extra Energy", () => {
    expect([drill(3, 200), drill(3, 330), drill(5, 330), drill(5, 340)]).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });

  it('gusts for a Prize only the bonus reaches', () => {
    const excadrill = makeMon(cardNamed('Mega Excadrill ex', 'Maximum Drilling'), {
      energyCards: Array(5).fill(metal),
    });
    const state = game({
      active: excadrill,
      hand: ["Boss's Orders"],
      theirBench: [dummy(300, 2)],
      prizes: 2,
      plan: false,
    });
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: id("Boss's Orders") });
  });

  it('does not read a coin flip ahead, nor disturb the game', () => {
    // Tumbling Attack: 10, and 20 more on heads. Only the 10 is sure.
    const applin = cardNamed('Applin', 'Tumbling Attack');
    const attack = applin.attacks!.find((a) => a.name === 'Tumbling Attack')!;
    const state = game({ active: makeMon(applin), theirActive: dummy(990, 1), plan: false });
    const before = JSON.stringify(state);
    for (let seed = 1; seed < 6; seed += 1) {
      const rolled = { ...state, rngState: seed };
      const source = rolled.players.bot.active!;
      expect(estimateAttackDamage(rolled, 'bot', { attack, source }, 'active')).toBe(10);
    }
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('choosing an attack when nothing is Knocked Out', () => {
  it('goes by what each would really do, not the printed number', () => {
    // Do the Wave prints 20× (20 for each Benched Pokémon); the other attack prints more than one 20.
    const wave = CARD_LIST.find((c) => c.attacks?.some((a) => a.name === 'Do the Wave'))!;
    const fixed = { name: 'Plain Hit', cost: [], damage: 50 };
    const card = { ...wave, attacks: [fixed, ...wave.attacks!] };
    const choose = (benched: number) => {
      const grass = basicEnergyOf('Grass')!.id; // Do the Wave costs one
      const active = makeMon(card, { energyCards: [grass] });
      const state = game({
        active,
        bench: Array.from({ length: benched }, () => mon('Hariyama')),
        plan: false,
      });
      state.players.bot.hand = [];
      const action = chooseAction(state, 'bot');
      return action.type === 'Attack' ? card.attacks[action.attackIndex].name : action.type;
    };
    expect(choose(1)).toBe('Plain Hit');
    expect(choose(4)).toBe('Do the Wave');
  });
});

describe('which Supporter to fetch', () => {
  const choices = ["Boss's Orders", "Black Belt's Training", "Lillie's Determination"];

  it('fetches a draw Supporter while setting up (with a plan or without)', () => {
    for (const plan of [true, false]) {
      const state = game({ active: mon('Riolu'), bench: [], plan });
      expect(searching(state, choices)).toBe("Lillie's Determination");
    }
  });

  it("fetches Boss's Orders when it wins", () => {
    const state = game({ theirBench: [dummy(60, 2)], prizes: 2 });
    expect(searching(state, ["Lillie's Determination", "Boss's Orders"])).toBe("Boss's Orders");
  });

  it('benches Meowth ex late for that Boss, even with another Supporter in hand', () => {
    const state = game({ hand: ['Meowth ex', 'Judge'], theirBench: [dummy(60, 2)], prizes: 2 });
    state.players.bot.deck.unshift(id("Boss's Orders"));
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: id('Meowth ex') });
  });
});

describe('playing Trainers', () => {
  it('uses Items before the Supporter, which would shuffle them away', () => {
    const state = game({ hand: ["Lillie's Determination", 'Poké Pad'], active: mon('Riolu') });
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: id('Poké Pad') });
  });

  it('keeps a good hand rather than shuffle it away once set up', () => {
    const filler = Array(6).fill('Meowth ex');
    const state = game({ hand: ["Lillie's Determination", ...filler], prizes: 3 });
    expect(chooseAction(state, 'bot').type).toBe('Attack');
  });
});

describe('other liabilities whose Ability is needed late', () => {
  const allowed = (state: GameState, card: CardDef) => mayBench(state, 'bot', lucario, card);
  const shaymin = CARD_LIST.find((c) => c.name === 'Shaymin' && c.abilities?.length)!;

  it('Fezandipiti ex: after a Knock Out, with a small hand', () => {
    const state = game({ hand: ['Fezandipiti ex'], prizes: 3 });
    expect(allowed(state, cardNamed('Fezandipiti ex'))).toBe(false);
    state.knockedOutTurn.bot = state.turnNumber - 1;
    expect(allowed(state, cardNamed('Fezandipiti ex'))).toBe(true);
    state.players.bot.hand.push(...Array(4).fill(fighting));
    expect(allowed(state, cardNamed('Fezandipiti ex'))).toBe(false);
  });

  it('Shaymin: when the Bench can be damaged and holds something to protect', () => {
    const sniper = () => makeMon(cardNamed('Cacturne', 'Linear Attack'));
    const check = (bench: PokemonInPlay[], theirActive?: PokemonInPlay) => {
      const state = game({ bench, theirActive, prizes: 3 });
      state.players.bot.hand = [shaymin.id];
      return allowed(state, shaymin);
    };
    expect(check([mon('Hariyama')])).toBe(false); // nothing threatens the Bench
    expect(check([mon('Hariyama')], sniper())).toBe(true);
    expect(check([mon('Meowth ex')], sniper())).toBe(false); // nothing it would protect
  });
});

describe('card purposes', () => {
  it('are given for every Item and Supporter in the opponent decks', () => {
    const missing = [...OPPONENT_DECKS, ...ASC_DECKS].flatMap((deck) => deck.cards.map((card) => CARD_DB[card]))
      .filter((card) => card.subtypes?.some((s) => s === 'Item' || s === 'Supporter'))
      .filter((card) => !GENERAL_STRATEGY.purposes[card.name])
      .map((card) => card.name);
    expect([...new Set(missing)]).toEqual([]);
  });
});
