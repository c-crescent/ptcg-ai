import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { CARD_LIST } from '../../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from '../testUtils';
import type { CardDef, GameState, PlayerId } from '../types';
import { eachRow } from '../../eachRow';

const base: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  type: 'Colorless',
};
const named = (name: string, extra: Partial<CardDef> = {}): CardDef => ({
  ...base,
  name,
  ...extra,
});
const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;

/** The player's turn with `name` in hand; Pokémon are told apart by their names. */
function setup(
  name: string,
  own: CardDef[] = [named('A'), named('B'), named('C')],
  theirs: CardDef[] = [named('X'), named('Y'), named('Z')],
) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', makeMon(own[0]));
  state = withBench(
    state,
    'player',
    own.slice(1).map((card) => makeMon(card)),
  );
  state = withActive(state, 'bot', makeMon(theirs[0]));
  state = withBench(
    state,
    'bot',
    theirs.slice(1).map((card) => makeMon(card)),
  );
  state.players.player.hand = [id];
  return { state, id };
}
const play = (state: GameState, id: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId: id });
const choose = (state: GameState, picks: number[], player: PlayerId = 'player') =>
  applyAction(state, { type: 'ResolveChoice', player, picks });
const why = (state: GameState, id: string) => trainerUnavailableReason(state, 'player', id);
const active = (state: GameState, player: PlayerId = 'player') =>
  state.players[player].active?.card.name;

/** A state in which the coin comes up `result` (tries seeds until it does). */
function withCoin(state: GameState, id: string, result: 'heads' | 'tails'): GameState {
  for (let seed = 1; seed < 200; seed++) {
    const tried = structuredClone(state);
    tried.rngState = seed;
    const done = play(tried, id);
    if (done.log.some((line) => line === `Coin flip: ${result}.`)) {
      const again = structuredClone(state);
      again.rngState = seed;
      return again;
    }
  }
  throw new Error('no seed');
}

describe('Catchers and Repel', () => {
  it('Pokémon Catcher gusts on heads only', () => {
    const { state, id } = setup('Pokémon Catcher');
    const heads = play(withCoin(state, id, 'heads'), id);
    expect(heads.pendingChoice?.options).toHaveLength(2);
    expect(active(choose(heads, [1]), 'bot')).toBe('Z');
    const tails = play(withCoin(state, id, 'tails'), id);
    expect(tails.pendingChoice).toBeFalsy();
    expect(active(tails, 'bot')).toBe('X');
    expect(why(setup('Pokémon Catcher', undefined, [named('X')]).state, id)).toMatch(/Benched/);
  });

  it('Prime Catcher gusts, then switches your own Active Pokémon', () => {
    const { state, id } = setup('Prime Catcher');
    const gusted = choose(play(state, id), [0]);
    expect(active(gusted, 'bot')).toBe('Y');
    expect(gusted.pendingChoice?.player).toBe('player');
    const done = choose(gusted, [1]);
    expect(active(done)).toBe('C');
    expect(done.pendingChoice).toBeFalsy();
  });

  it('Prime Catcher with an empty own Bench only gusts', () => {
    const { state, id } = setup('Prime Catcher', [named('A')]);
    const done = choose(play(state, id), [0]);
    expect(active(done, 'bot')).toBe('Y');
    expect(done.pendingChoice).toBeFalsy();
  });

  it('Repel: the opponent switches their own Active Pokémon', () => {
    const { state, id } = setup('Repel');
    const asked = play(state, id);
    expect(asked.pendingChoice?.player).toBe('bot');
    expect(active(choose(asked, [1], 'bot'), 'bot')).toBe('Z');
    expect(why(setup('Repel', undefined, [named('X')]).state, id)).toMatch(/Benched/);
  });
});

describe("Scramble Switch / Zinnia's Trust / N's Plan", () => {
  it('Scramble Switch moves as many Energy as you like from the old Active Pokémon', () => {
    const { state, id } = setup('Scramble Switch');
    state.players.player.active!.energyCards = [fire, water, fire];
    const switched = choose(play(state, id), [0]);
    expect(active(switched)).toBe('B');
    expect(switched.pendingChoice?.options).toHaveLength(3);
    const done = choose(switched, [0, 2]);
    expect(done.players.player.active!.energyCards).toEqual([fire, fire]);
    expect(done.players.player.bench[0].energyCards).toEqual([water]);
  });

  it('Scramble Switch may move none', () => {
    const { state, id } = setup('Scramble Switch');
    state.players.player.active!.energyCards = [fire];
    const done = choose(choose(play(state, id), [0]), []);
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(done.players.player.bench[0].energyCards).toEqual([fire]);
  });

  it("Zinnia's Trust switches, then moves 1 Energy from the old Active Pokémon", () => {
    const { state, id } = setup("Zinnia's Trust");
    state.players.player.active!.energyCards = [fire, water];
    const switched = choose(play(state, id), [1]);
    expect(active(switched)).toBe('C');
    const done = choose(switched, [1]);
    expect(done.players.player.active!.energyCards).toEqual([water]);
    expect(done.players.player.bench[1].energyCards).toEqual([fire]);
  });

  it("Zinnia's Trust with no Energy just switches", () => {
    const { state, id } = setup("Zinnia's Trust");
    const done = choose(play(state, id), [0]);
    expect(active(done)).toBe('B');
    expect(done.pendingChoice).toBeFalsy();
  });

  it("N's Plan moves up to 2 Energy from the Bench, from any Pokémon", () => {
    const { state, id } = setup("N's Plan");
    state.players.player.bench[0].energyCards = [fire, fire];
    state.players.player.bench[1].energyCards = [water];
    const asked = play(state, id);
    expect(asked.pendingChoice?.options).toHaveLength(3);
    const done = choose(asked, [1, 2]);
    expect(done.players.player.active!.energyCards).toEqual([fire, water]);
    expect(done.players.player.bench[0].energyCards).toEqual([fire]);
    expect(why(setup("N's Plan").state, id)).toMatch(/no Energy/);
  });
});

describe('Scoop Up Cyclone', () => {
  it('puts a Benched Pokémon and all its cards into the hand', () => {
    const { state, id } = setup('Scoop Up Cyclone');
    state.players.player.bench[0].energyCards = [fire];
    const done = choose(play(state, id), [1]);
    expect(done.players.player.bench.map((p) => p.card.name)).toEqual(['C']);
    expect(done.players.player.hand).toContain(fire);
    expect(done.players.player.hand).toContain(state.players.player.bench[0].card.id);
  });

  it('scooping the Active Pokémon asks for a new one', () => {
    const { state, id } = setup('Scoop Up Cyclone');
    const done = choose(play(state, id), [0]);
    expect(done.players.player.active).toBeNull();
    expect(done.phase).toBe('promotion');
    expect(done.pendingPromotions).toContain('player');
  });

  it('is playable with the Active Pokémon alone, and then the player loses', () => {
    const { state, id } = setup('Scoop Up Cyclone', [named('A')]);
    expect(why(state, id)).toBeNull();
    const done = play(state, id);
    expect(done.winner).toBe('bot');
  });
});

describe('Special Conditions', () => {
  it("Dangerous Laser Burns and Confuses the opponent's Active Pokémon", () => {
    const { state, id } = setup('Dangerous Laser');
    const done = play(state, id);
    expect(done.players.bot.active!.status.sort()).toEqual(['Burned', 'Confused']);
    done.players.player.hand = [id];
    expect(why(done, id)).toMatch(/already/);
  });

  it('Dark Bell Confuses both Active Pokémon that are not [D]', () => {
    const own = [named('A', { type: 'Darkness' }), named('B')];
    const { state, id } = setup('Dark Bell', own);
    const done = play(state, id);
    expect(done.players.player.active!.status).toEqual([]);
    expect(done.players.bot.active!.status).toEqual(['Confused']);
    done.players.player.hand = [id];
    expect(why(done, id)).toMatch(/No Active/);
  });
});

describe("Team Rocket's Venture Bomb", () => {
  it('heads: 2 counters on a chosen opposing Pokémon; tails: on your Active Pokémon', () => {
    const { state, id } = setup("Team Rocket's Venture Bomb");
    const heads = play(withCoin(state, id, 'heads'), id);
    const done = choose(heads, [2], 'player');
    expect(done.players.bot.bench[1].damageCounters).toBe(2);
    const tails = play(withCoin(state, id, 'tails'), id);
    expect(tails.players.player.active!.damageCounters).toBe(2);
  });

  it('can Knock Out its target', () => {
    const { state, id } = setup("Team Rocket's Venture Bomb", undefined, [
      named('X'),
      named('Y', { hp: 20 }),
    ]);
    const heads = withCoin(state, id, 'heads');
    // One opposing Pokémon is hit by choice; the Active has 990 HP, so pick the Bench (index 1).
    const done = choose(play(heads, id), [1]);
    expect(done.players.bot.bench).toHaveLength(0);
    expect(done.players.player.prizes.length).toBe(state.players.player.prizes.length - 1);
  });
});

describe("Team Rocket's Giovanni / Lisia's Appeal", () => {
  const rocket = (name: string) => named(`Team Rocket's ${name}`);

  it("Giovanni switches Team Rocket's Pokémon, then gusts", () => {
    const own = [rocket('Mewtwo'), named('Other'), rocket('Zubat')];
    const { state, id } = setup("Team Rocket's Giovanni", own);
    // The only Team Rocket's Pokémon on the Bench is chosen without asking, then the gust is asked.
    const gusted = play(state, id);
    expect(active(gusted)).toBe("Team Rocket's Zubat");
    expect(gusted.pendingChoice?.player).toBe('player');
    expect(active(choose(gusted, [0]), 'bot')).toBe('Y');
  });

  it("Giovanni needs a Team Rocket's Active Pokémon and a Benched one", () => {
    const { state, id } = setup("Team Rocket's Giovanni");
    expect(why(state, id)).toMatch(/not a Team Rocket/);
    const own = [rocket('Mewtwo'), named('Other')];
    expect(why(setup("Team Rocket's Giovanni", own).state, id)).toMatch(/Benched Team Rocket/);
  });

  it("Lisia's Appeal gusts a Benched Basic Pokémon and Confuses it", () => {
    const stage = named('Y', { subtypes: ['Stage 1'] });
    const { state, id } = setup("Lisia's Appeal", undefined, [named('X'), stage, named('Z')]);
    const asked = play(state, id);
    expect(asked.pendingChoice).toBeFalsy();
    expect(active(asked, 'bot')).toBe('Z');
    expect(asked.players.bot.active!.status).toEqual(['Confused']);
    expect(why(setup("Lisia's Appeal", undefined, [named('X'), stage]).state, id)).toMatch(/Basic/);
  });
});

describe('the bot with these cards', () => {
  it('every choice has a legal bot answer', () =>
    eachRow(
      [
        'Repel',
        'Prime Catcher',
        'Scramble Switch',
        "Zinnia's Trust",
        "N's Plan",
        'Scoop Up Cyclone',
      ],
      (name) => {
        const { state, id } = setup(name);
        state.players.player.bench[0].energyCards = [fire];
        state.players.player.active!.energyCards = [water];
        let current = play(state, id);
        for (let guard = 0; current.pendingChoice && guard < 5; guard++) {
          const who = current.pendingChoice.player;
          const next = applyAction(current, chooseAction(current, who));
          expect(next).not.toBe(current);
          current = next;
        }
        expect(current.pendingChoice).toBeFalsy();
      },
    ));
});
