import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from '../engine/actions';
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
import { attackerEnergy } from './plan';
import { threatTo } from './threat';
import { strategyFor } from './strategy/decks';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string) => makeMon(CARD_DB[named(name)], { turnPlayed: 0 });
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** The bot's 3rd turn, Garchomp against Mega Lucario, with this board and hand (the rest in the deck). */
function game(active: string, bench: string[], hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: "Cynthia's Garchomp", player: 'Mega Lucario' };
  state = withActive(state, 'bot', mon(active));
  state = withBench(state, 'bot', bench.map(mon));
  state = withHand(state, 'bot', hand.map(named));
  const rest = deckOf("Cynthia's Garchomp").slice();
  for (const name of [active, ...bench, ...hand]) rest.splice(rest.indexOf(named(name)), 1);
  state.players.bot.deck = rest;
  return withActive(state, 'player', mon('Riolu'));
}

describe("Cynthia's Garchomp: Champion's Call", () => {
  it('takes a Gible for the Gabite stuck in hand before a Roserade (game 8, turn 5)', () => {
    const state = game(
      "Cynthia's Gabite",
      ["Cynthia's Roselia"],
      ["Cynthia's Gabite", "Cynthia's Gabite", "Cynthia's Garchomp ex"],
    );
    const searching = applyAction(state, {
      type: 'UseAbility',
      player: 'bot',
      target: 'active',
      abilityIndex: 0,
    });
    const action = chooseAction(searching, 'bot');
    const picks = action.type === 'ResolveSearch' ? action.picks : [];
    expect(picks.map((i) => CARD_DB[searching.players.bot.deck[i]].name)).toEqual([
      "Cynthia's Gible",
    ]);
  });
});

describe("Cynthia's Garchomp: Rare Candy", () => {
  it('is played onto a Gible with Garchomp ex in hand (it was held as a search that finds nothing)', () => {
    const state = game(
      "Cynthia's Gible",
      ["Cynthia's Gible"],
      ['Rare Candy', "Cynthia's Garchomp ex"],
    );
    const action = chooseAction(state, 'bot');
    expect(action.type === 'UseTrainer' && CARD_DB[action.cardId].name).toBe('Rare Candy');
  });
});

describe("Cynthia's Garchomp: Team Rocket's Petrel", () => {
  /** What Petrel takes, played from the hand, with this Energy on the Active Garchomp ex and damage on their Mega. */
  const petrelTakes = (
    energy: number,
    damage: number,
    mega = 'Mega Lucario',
    // (A full Bench, Roselia to add no damage.)
    bench = [
      "Cynthia's Garchomp ex",
      "Cynthia's Gabite",
      "Cynthia's Gible",
      "Cynthia's Roselia",
      "Cynthia's Roselia",
    ],
  ) => {
    let state = game("Cynthia's Garchomp ex", bench, ["Team Rocket's Petrel"]);
    const fighting = state.players.bot.deck.filter((id) => CARD_DB[id].name === 'Fighting Energy');
    state.players.bot.active!.energyCards = fighting.slice(0, energy);
    state.players.bot.deck = state.players.bot.deck.filter(
      (id) => !fighting.slice(0, energy).includes(id),
    );
    state.turnFlags.energyAttached = energy > 0;
    state.deckNames = { ...state.deckNames, player: mega };
    state = withActive(
      state,
      'player',
      makeMon(CARD_DB[named(`${mega} ex`)], {
        damageCounters: damage,
        energyCards: Array(5).fill(named('Metal Energy')),
      }),
    );
    const petrel = state.players.bot.hand[0];
    const searching = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: petrel });
    const action = chooseAction(searching, 'bot');
    return action.type === 'ResolveSearch'
      ? CARD_DB[searching.players.bot.deck[action.picks[0]]].name
      : action.type;
  };
  it('takes Premium Power Pro for a Knock Out, else Fighting Gong for the Energy', () => {
    // (Corkscrew Dive's 100 + 30 Knocks Out a Mega Lucario ex with 120 HP left.)
    expect(petrelTakes(1, 22)).toBe('Premium Power Pro');
    expect(petrelTakes(0, 0)).toBe('Fighting Gong');
    // Also with room on the Bench while setting up: the Garchomp ex attacks before Poffin (gc-luc-0 game 9, turn 8).
    expect(petrelTakes(0, 0, 'Mega Lucario', ["Cynthia's Roselia"])).toBe('Fighting Gong');
  });
  it('passes over an Item with nothing to find, and a Poffin with no one to bench (Mega Rayquaza games 20 and 25)', () => {
    const without = (names: string[], extra: string[]) => {
      const state = game("Cynthia's Garchomp ex", extra, ["Team Rocket's Petrel"]);
      state.players.bot.deck = state.players.bot.deck.filter(
        (id) => !names.includes(CARD_DB[id].name),
      );
      const searching = applyAction(state, {
        type: 'UseTrainer',
        player: 'bot',
        cardId: state.players.bot.hand[0],
      });
      const action = chooseAction(searching, 'bot');
      return action.type === 'ResolveSearch'
        ? CARD_DB[searching.players.bot.deck[action.picks[0]]].name
        : action.type;
    };
    // (No Basic Fighting Energy or Fighting Basic left for Fighting Gong.)
    expect(without(['Fighting Energy', "Cynthia's Gible"], [])).not.toBe('Fighting Gong');
    // (Poffin finds only Budew: the board has no place for it.)
    expect(
      without(
        ["Cynthia's Gible", "Cynthia's Roselia", "Cynthia's Spiritomb"],
        ["Cynthia's Gabite"],
      ),
    ).not.toBe('Buddy-Buddy Poffin');
  });
  it("takes Power Weight against Mega Excadrill's one-hit Knock Out of Garchomp ex", () => {
    expect(petrelTakes(1, 0, 'Mega Excadrill')).toBe("Cynthia's Power Weight");
  });
});

describe("Cynthia's Garchomp: Energy", () => {
  it('goes to a bare Gabite before a second one on the Active Gabite (gc-luc-0 game 5, turn 4)', () => {
    const state = game(
      "Cynthia's Gabite",
      ["Cynthia's Gabite", "Cynthia's Gabite"],
      ['Fighting Energy'],
    );
    const rocky = state.players.bot.deck.find(
      (id) => CARD_DB[id].name === 'Rocky Fighting Energy',
    )!;
    state.players.bot.deck.splice(state.players.bot.deck.indexOf(rocky), 1);
    state.players.bot.active!.energyCards = [rocky];
    // (Evolved this turn, as in the game: none of them can become Garchomp ex yet.)
    for (const p of [state.players.bot.active!, ...state.players.bot.bench])
      p.turnPlayed = state.turnNumber;
    // (Champion's Call goes first: the turn is played until the attachment.)
    let at = state;
    let action = chooseAction(at, 'bot');
    for (
      let step = 0;
      step < 20 && action.type !== 'AttachEnergy' && action.type !== 'EndTurn';
      step += 1
    ) {
      at = applyAction(at, action);
      action = chooseAction(at, 'bot');
    }
    expect(action.type === 'AttachEnergy' && action.target).toBe(0);
  });
});

describe("Cynthia's Garchomp: Power Weight", () => {
  it('goes on a Benched Gabite, not the Active one (gc-luc-0 game 5, turn 4)', () => {
    const state = game("Cynthia's Gabite", ["Cynthia's Gabite"], ["Cynthia's Power Weight"]);
    for (const p of [state.players.bot.active!, ...state.players.bot.bench])
      p.turnPlayed = state.turnNumber;
    let at = state;
    let action = chooseAction(at, 'bot');
    for (
      let step = 0;
      step < 20 && action.type !== 'AttachTool' && action.type !== 'EndTurn';
      step += 1
    ) {
      at = applyAction(at, action);
      action = chooseAction(at, 'bot');
    }
    expect(action.type === 'AttachTool' && action.target).toBe(0);
  });
  it('goes on a lone Active Gible with an empty Bench (gc-luc-3 game 82, turn 1)', () => {
    const state = game("Cynthia's Gible", [], ["Cynthia's Power Weight", "Cynthia's Gabite"]);
    // (Played this turn, as on turn 1: the Gabite can't go on it.)
    state.players.bot.active!.turnPlayed = state.turnNumber;
    const action = chooseAction(state, 'bot');
    expect(action.type === 'AttachTool' && action.target).toBe('active');
  });
});

describe("Cynthia's Garchomp: a lone Basic", () => {
  it('plays Petrel (for Poffin) before Hilda, which finds no Basic (gc-luc-3 game 271, turn 2)', () => {
    const state = game(
      "Cynthia's Gible",
      [],
      ['Hilda', "Team Rocket's Petrel", "Cynthia's Gabite"],
    );
    state.players.bot.active!.turnPlayed = state.turnNumber;
    const action = chooseAction(state, 'bot');
    expect(action.type === 'UseTrainer' && CARD_DB[action.cardId].name).toBe(
      "Team Rocket's Petrel",
    );
  });
  it('plays Poké Pad for a Gible, not a Gabite (gc-luc-3 game 78, turn 1)', () => {
    const state = game("Cynthia's Gible", [], ['Poké Pad', "Cynthia's Gabite"]);
    // (Played this turn, as on turn 1: the Gabite can't go on it.)
    state.players.bot.active!.turnPlayed = state.turnNumber;
    const action = chooseAction(state, 'bot');
    expect(action.type === 'UseTrainer' && CARD_DB[action.cardId].name).toBe('Poké Pad');
    const searching = applyAction(state, action);
    const pick = chooseAction(searching, 'bot');
    const picks = pick.type === 'ResolveSearch' ? pick.picks : [];
    expect(picks.map((i) => CARD_DB[searching.players.bot.deck[i]].name)).toEqual([
      "Cynthia's Gible",
    ]);
  });
});

describe("Cynthia's Garchomp: Poké Pad", () => {
  it('takes a second Gible, not a second Gabite for the one Gible (Mega Rayquaza game 1, turn 2)', () => {
    const state = game("Cynthia's Gible", ["Cynthia's Roselia"], ['Poké Pad', "Cynthia's Gabite"]);
    state.players.bot.active!.turnPlayed = state.turnNumber;
    const pad = state.players.bot.hand[0];
    const searching = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: pad });
    const pick = chooseAction(searching, 'bot');
    const picks = pick.type === 'ResolveSearch' ? pick.picks : [];
    expect(picks.map((i) => CARD_DB[searching.players.bot.deck[i]].name)).toEqual([
      "Cynthia's Gible",
    ]);
  });
});

/** The bot's actions this turn, played until it attacks or ends the turn. */
function playTurn(state: GameState): { actions: Action[]; state: GameState } {
  const actions: Action[] = [];
  let at = state;
  for (let step = 0; step < 30 && at.turn === 'bot' && at.phase === 'main'; step += 1) {
    const action = chooseAction(at, 'bot');
    actions.push(action);
    if (action.type === 'Attack' || action.type === 'EndTurn') break;
    at = applyAction(at, action);
  }
  return { actions, state: at };
}

/** Basic Fighting Energy from the deck onto this Pokemon. */
function fight(state: GameState, pokemon: PokemonInPlay, side: 'bot' | 'player' = 'bot') {
  const deck = state.players[side].deck;
  const at = deck.findIndex((id) => CARD_DB[id].name === 'Fighting Energy');
  pokemon.energyCards.push(at >= 0 ? deck.splice(at, 1)[0] : named('Fighting Energy'));
}

describe("Cynthia's Garchomp: Knock Outs", () => {
  it('gusts a Riolu it Knocks Out though a damaged Solrock is easier (gc-luc-7 game 183, turn 6)', () => {
    let state = game("Cynthia's Garchomp ex", [], ["Boss's Orders"]);
    fight(state, state.players.bot.active!);
    state = withActive(state, 'player', mon('Mega Lucario ex'));
    const solrock = mon('Solrock');
    solrock.damageCounters = 4;
    state = withBench(state, 'player', [mon('Lunatone'), mon('Riolu'), solrock]);
    const action = chooseAction(state, 'bot');
    expect(action.type === 'UseTrainer' && CARD_DB[action.cardId].name).toBe("Boss's Orders");
    const choosing = applyAction(state, action);
    const pick = chooseAction(choosing, 'bot');
    expect(pick.type === 'ResolveChoice' && pick.picks).toEqual([1]);
  });
  it('plays Switch instead of paying the retreat into a Garchomp ex with no Energy (gc-luc-7-fresh2 game 221, turn 10)', () => {
    let state = game(
      "Cynthia's Roselia",
      ["Cynthia's Garchomp ex", "Cynthia's Roselia"],
      ['Rocky Fighting Energy', 'Switch', "Boss's Orders"],
    );
    const lucario = mon('Mega Lucario ex');
    lucario.damageCounters = 16;
    state = withActive(state, 'player', lucario);
    fight(state, lucario, 'player');
    const riolu = mon('Riolu');
    state = withBench(state, 'player', [mon('Lunatone'), riolu]);
    // (Late in the game, with Boss's Orders on their open list: the Roselia's Knock Out puts the Benched Garchomp ex
    // in their reach, so the bot wants the Roselia out of the way.)
    state.players.bot.prizes = state.players.bot.prizes.slice(1);
    state.players.player.prizes = state.players.player.prizes.slice(3);
    state.deckLists = { bot: deckOf("Cynthia's Garchomp"), player: deckOf('Mega Lucario') };
    const { actions } = playTurn(state);
    expect(actions.some((a) => a.type === 'Retreat')).toBe(false);
    expect(actions.at(-1)?.type).toBe('Attack');
  });
});

describe("Cynthia's Garchomp: who takes the Knock Out", () => {
  it('sends up a Garchomp ex with its Energy in hand, not a Roserade (Hydrapple Meganium game 0, turn 10)', () => {
    const promoting = (hand: string[]) => {
      const state = game("Cynthia's Gible", ["Cynthia's Roserade", "Cynthia's Garchomp ex"], hand);
      state.players.bot.active = null;
      state.phase = 'promotion';
      state.turn = 'player';
      state.pendingPromotions = ['bot'];
      const action = choosePromotion(state, 'bot');
      return action?.type === 'Promote' ? action.benchIndex : null;
    };
    expect(promoting(['Fighting Energy'])).toBe(1);
    expect(promoting([])).toBe(0);
  });

  it('puts the Energy on the Bench when the Active Garchomp ex attacks already and falls next turn', () => {
    const target = (damage: number) => {
      const state = game("Cynthia's Garchomp ex", ["Cynthia's Garchomp ex"], ['Fighting Energy']);
      const { active } = state.players.bot;
      active!.energyCards = [named('Fighting Energy')];
      active!.damageCounters = damage;
      const lucario = mon('Mega Lucario ex');
      lucario.energyCards = [named('Fighting Energy'), named('Fighting Energy')];
      state.players.player.active = lucario;
      const plan = strategyFor("Cynthia's Garchomp")!;
      return attackerEnergy(state, 'bot', plan)?.target;
    };
    expect(target(30)).toBe(0);
    expect(target(0)).toBe('active');
  });
});

describe("Cynthia's Garchomp: Neo Upper Energy", () => {
  it('goes to the Benched Garchomp ex with none, not onto the Active that has both its Energy', () => {
    const state = game(
      "Cynthia's Garchomp ex",
      ["Cynthia's Garchomp ex", "Cynthia's Roserade"],
      ['Neo Upper Energy', 'Judge'],
    );
    state.players.bot.active!.energyCards = [named('Fighting Energy'), named('Fighting Energy')];
    let at = state;
    const onto: unknown[] = [];
    for (let i = 0; i < 6 && at.turn === 'bot' && at.phase === 'main'; i += 1) {
      const action = chooseAction(at, 'bot');
      if (action.type === 'AttachEnergy') onto.push(action.target);
      if (action.type === 'Attack' || action.type === 'EndTurn') break;
      at = applyAction(at, action);
    }
    expect(onto).not.toContain('active');
    expect(onto[0]).toBe(0);
  });
});

describe('The threat to an Active that would lose its Energy with it', () => {
  it("leaves out an attack its last use rules out next turn (Mega Brave), on the bot's own turn", () => {
    const state = game("Cynthia's Garchomp ex", [], []);
    const lucario = mon('Mega Lucario ex');
    lucario.energyCards = [named('Fighting Energy'), named('Fighting Energy')];
    state.players.player.active = lucario;
    const active = state.players.bot.active!;
    const free = threatTo(state, 'bot', active, { locks: true });
    expect(free).toBe(threatTo(state, 'bot', active));
    const turn = state.turnNumber + 1;
    lucario.effects = [
      {
        kind: 'cantUseAttack',
        attack: 'Mega Brave',
        source: 'Mega Brave',
        from: turn,
        until: turn,
      },
    ];
    expect(threatTo(state, 'bot', active, { locks: true })).toBeLessThan(free);
  });
});
