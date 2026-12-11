import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { addEffect } from './lasting';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  retreat: 0,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 50 }],
};
const toolCard = cardNamed('Air Balloon');
const stadiumCard = CARD_LIST.find((c) => c.subtypes?.includes('Stadium'))!;

const holder = (name: string, attackName: string): PokemonInPlay => {
  const card = cardNamed(name, attackName);
  return makeMon(card, {
    energyCards: energyFor(card.attacks!.find((a) => a.name === attackName)!.cost),
  });
};
function game(active: PokemonInPlay, defender: PokemonInPlay = makeMon(plain)): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', [makeMon(plain)]);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', [makeMon(plain), makeMon(plain)]);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState, name: string) =>
  act(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: state.players.player.active!.card.attacks!.findIndex((a) => a.name === name),
  });
const dealt = (pokemon: PokemonInPlay) => pokemon.damageCounters * 10;
const reduce30 = (state: GameState) =>
  addEffect(state, state.players.bot.active!, {
    kind: 'damageReduction',
    amount: 30,
    source: 'test',
    inTurns: 0,
  });

describe('damage that ignores Weakness, Resistance or effects', () => {
  it('ignores effects on the Defending Pokémon, and only those unless it says more', () =>
    eachRow(
      [
        // name, attack, damage with a -30 effect, weakness x2 (type of the attacker)
        ['Keldeo ex', 'Sonic Edge', 120, 240],
        ['Mega Starmie ex', 'Nebula Beam', 210, 210],
        ['Mega Garchomp Z ex', 'Sonic Edge', 240, 480],
      ],
      (name, attackName, expected, withWeakness) => {
        const attacker = holder(name, attackName);
        const defender = makeMon({ ...plain, weakness: attacker.card.type });
        const state = game(attacker, defender);
        reduce30(state);
        expect(dealt(attack(state, attackName).players.bot.active!)).toBe(withWeakness);
        const free = game(attacker, makeMon(plain));
        reduce30(free);
        expect(dealt(attack(free, attackName).players.bot.active!)).toBe(expected);
      },
    ));

  it('Rock Tumble ignores Resistance only', () => {
    const attacker = holder('Excadrill ex', 'Rock Tumble');
    const resists = makeMon({ ...plain, resistance: attacker.card.type });
    expect(dealt(attack(game(attacker, resists), 'Rock Tumble').players.bot.active!)).toBe(200);
  });
});

describe('Stadiums and Tools', () => {
  it('discards the Stadium in play, with or without one', () => {
    const state = game(holder('Landorus', 'Gaia Crush'));
    state.stadium = stadiumCard.id;
    state.stadiumOwner = 'bot';
    const done = attack(state, 'Gaia Crush');
    expect(done.stadium).toBeNull();
    expect(done.players.bot.discard).toContain(stadiumCard.id);
    expect(dealt(done.players.bot.active!)).toBe(110);
    expect(attack(game(holder('Landorus', 'Gaia Crush')), 'Gaia Crush').stadium).toBeNull();
  });

  it('Scrape Off discards the Defending Pokémon’s Tools before damage', () => {
    const defender = makeMon(plain, { tools: [toolCard.id, toolCard.id] });
    const done = attack(game(holder('Raticate', 'Scrape Off'), defender), 'Scrape Off');
    expect(done.players.bot.active!.tools).toEqual([]);
    expect(done.players.bot.discard.filter((id) => id === toolCard.id)).toHaveLength(2);
  });

  it('Cleaning Up discards up to 2 Tools from any of their Pokémon; the bot takes them all', () => {
    const state = game(holder('Minccino', 'Cleaning Up'));
    state.players.bot.active!.tools = [toolCard.id];
    state.players.bot.bench[0].tools = [toolCard.id];
    state.players.bot.bench[1].tools = [toolCard.id];
    const asked = attack(state, 'Cleaning Up');
    expect(asked.pendingChoice).toMatchObject({ min: 0, max: 2 });
    expect(asked.pendingChoice!.options).toHaveLength(3);
    const none = act(asked, { type: 'ResolveChoice', player: 'player', picks: [] });
    expect(none.players.bot.discard).not.toContain(toolCard.id);
    const answer = chooseAction(asked, 'player');
    expect(answer).toMatchObject({ type: 'ResolveChoice' });
    const done = applyAction(asked, answer);
    const left = [done.players.bot.active!, ...done.players.bot.bench].flatMap((p) => p.tools);
    expect(left).toHaveLength(1);
    expect(done.turn).toBe('bot');
  });
});

describe('Aroma Shot, Twin Shotels', () => {
  it('Aroma Shot cures the attacker, after damage', () => {
    const attacker = holder('Arboliva ex', 'Aroma Shot');
    attacker.status = ['Burned', 'Poisoned'];
    const done = attack(game(attacker), 'Aroma Shot');
    expect(dealt(done.players.bot.active!)).toBe(160);
    expect(done.players.player.active!.status).toEqual([]);
  });

  it('Twin Shotels does 50 to 2 Pokémon, ignoring Weakness and effects', () => {
    const attacker = holder('Iron Crown ex', 'Twin Shotels');
    const state = game(attacker, makeMon({ ...plain, weakness: attacker.card.type }));
    reduce30(state);
    const asked = attack(state, 'Twin Shotels');
    expect(asked.pendingChoice).toMatchObject({ min: 2, max: 2 });
    const done = act(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] });
    const hit = [done.players.bot.active!, ...done.players.bot.bench].map(dealt);
    expect(hit.sort()).toEqual([0, 50, 50]);
    expect(done.turn).toBe('bot');
    const bot = applyAction(asked, chooseAction(asked, 'player'));
    expect(
      [bot.players.bot.active!, ...bot.players.bot.bench].filter((p) => dealt(p) === 50),
    ).toHaveLength(2);
  });
});

describe('copying the Defending Pokémon’s attack', () => {
  const copier = (name: string, attackName: string, defender: PokemonInPlay) =>
    attack(game(holder(name, attackName), defender), attackName);
  const choose = (state: GameState) =>
    act(state, { type: 'ResolveChoice', player: 'player', picks: [0] });

  it('asks which of their attacks, and the bot answers legally', () => {
    const defender = makeMon(cardNamed('Keldeo ex', 'Sonic Edge'));
    for (const [name, attackName] of [
      ['Clefable', 'Metronome'],
      ['Zoroark', 'Foul Play'],
    ]) {
      const asked = copier(name, attackName, defender);
      expect(asked.pendingChoice!.options).toHaveLength(2);
      const done = applyAction(asked, chooseAction(asked, 'player'));
      expect(done.pendingChoice).toBeFalsy();
      expect(done.turn).toBe('bot');
      expect(dealt(done.players.bot.active!)).toBeGreaterThan(0);
    }
    expect(choose(copier('Clefable', 'Metronome', defender)).turn).toBe('bot');
  });

  it('Gemstone Mimicry works only against a Tera Pokémon', () => {
    const tera = makeMon(cardNamed('Ceruledge ex', 'Abyssal Flames'));
    expect(tera.card.tags).toContain('Tera');
    const asked = copier("Team Rocket's Mimikyu", 'Gemstone Mimicry', tera);
    expect(asked.pendingChoice).toBeTruthy();
    const none = copier("Team Rocket's Mimikyu", 'Gemstone Mimicry', makeMon(plain));
    expect(none.pendingChoice).toBeFalsy();
    expect(none.turn).toBe('bot');
  });
});
