import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { CARD_DB, CARD_LIST } from '../../cards/data';
import { computeAttackDamage } from '../damage';
import { retreatBlock } from '../lasting';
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
  weakness: undefined,
  resistance: undefined,
};
const special = CARD_LIST.find(
  (c) => c.supertype === 'Energy' && !c.subtypes?.includes('Basic'),
)!.id;
const special2 = CARD_LIST.filter(
  (c) => c.supertype === 'Energy' && !c.subtypes?.includes('Basic'),
)[1].id;
const tool = CARD_LIST.find((c) => c.supertype === 'Trainer' && c.subtypes?.includes('Tool'))!.id;
const fire = basicEnergyOf('Fire')!.id;

function setup(name: string, hand: string[] = []) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', makeMon(base));
  state = withBench(state, 'player', [makeMon(base)]);
  state = withActive(state, 'bot', makeMon(base));
  state = withBench(state, 'bot', [makeMon(base), makeMon(base)]);
  state.players.player.hand = [id, ...hand];
  return { state, id };
}
const play = (state: GameState, id: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId: id });
const choose = (state: GameState, picks: number[], player: PlayerId = 'player') =>
  applyAction(state, { type: 'ResolveChoice', player, picks });
const why = (state: GameState, id: string) => trainerUnavailableReason(state, 'player', id);

describe('discarding Tools and Energy', () => {
  it('the data has Special Energy and Tool cards to test with', () => {
    expect(CARD_DB[special].supertype).toBe('Energy');
    expect(CARD_DB[tool].supertype).toBe('Trainer');
  });

  it('Enhanced Hammer discards a chosen Special Energy of the opponent', () => {
    const { state, id } = setup('Enhanced Hammer');
    state.players.bot.active!.energyCards = [fire, special];
    state.players.bot.bench[1].energyCards = [special2];
    const asked = play(state, id);
    expect(asked.pendingChoice?.options).toHaveLength(2);
    const done = choose(asked, [1]);
    expect(done.players.bot.bench[1].energyCards).toEqual([]);
    expect(done.players.bot.discard).toEqual([special2]);
    expect(why(setup('Enhanced Hammer').state, id)).toMatch(/no Special Energy/);
  });

  it('Megaton Blower strips every Tool and Special Energy and the Stadium', () => {
    const { state, id } = setup('Megaton Blower');
    state.players.bot.active!.energyCards = [fire, special];
    state.players.bot.active!.tools = [tool];
    state.players.bot.bench[0].energyCards = [special2, special2];
    state.players.player.active!.energyCards = [special];
    state.stadium = cardNamed('Battle Cage').id;
    state.stadiumOwner = 'bot';
    const done = play(state, id);
    expect(done.players.bot.active!.energyCards).toEqual([fire]);
    expect(done.players.bot.active!.tools).toEqual([]);
    expect(done.players.bot.bench[0].energyCards).toEqual([]);
    expect(done.players.player.active!.energyCards).toEqual([special]);
    expect(done.stadium).toBeNull();
    expect(done.players.bot.discard).toHaveLength(5);
  });

  it('Megaton Blower needs something to discard', () => {
    const { state, id } = setup('Megaton Blower');
    expect(why(state, id)).toMatch(/no Tools/);
    state.stadium = cardNamed('Battle Cage').id;
    state.stadiumOwner = 'player';
    expect(why(state, id)).toBeNull();
  });

  it('Tool Scrapper discards up to 2 Tools from either side, each to its owner', () => {
    const { state, id } = setup('Tool Scrapper');
    state.players.bot.active!.tools = [tool];
    state.players.player.bench[0].tools = [tool];
    state.players.bot.bench[0].tools = [tool];
    const asked = play(state, id);
    expect(asked.pendingChoice?.options).toHaveLength(3);
    expect(asked.pendingChoice?.max).toBe(2);
    const done = choose(asked, [0, 2]);
    const left = [
      ...done.players.bot.bench.flatMap((p) => p.tools),
      ...(done.players.bot.active?.tools ?? []),
      ...done.players.player.bench.flatMap((p) => p.tools),
    ];
    expect(left).toHaveLength(1);
    expect(
      done.players.bot.discard.length + done.players.player.discard.length,
    ).toBeGreaterThanOrEqual(2);
    expect(why(setup('Tool Scrapper').state, id)).toMatch(/no Pokémon Tools/);
  });

  it('Ruffian discards a Tool and a Special Energy from one Pokémon (asking when several Energy)', () => {
    const { state, id } = setup('Ruffian');
    state.players.bot.active!.tools = [tool];
    state.players.bot.active!.energyCards = [special, special2, fire];
    state.players.bot.bench[0].energyCards = [special];
    const asked = choose(play(state, id), [0]);
    expect(asked.players.bot.active!.tools).toEqual([]);
    expect(asked.pendingChoice?.options).toHaveLength(2);
    const done = choose(asked, [1]);
    expect(done.players.bot.active!.energyCards).toEqual([special, fire]);
    expect(done.players.bot.bench[0].energyCards).toEqual([special]);
  });

  it('Ruffian with only a Special Energy discards it without asking', () => {
    const { state, id } = setup('Ruffian');
    state.players.bot.bench[1].energyCards = [special, fire];
    const done = play(state, id);
    expect(done.pendingChoice).toBeFalsy();
    expect(done.players.bot.bench[1].energyCards).toEqual([fire]);
    expect(why(setup('Ruffian').state, id)).toMatch(/Tool or Special Energy/);
  });

  it('Rust Syndicate Grunt needs a Knock Out last turn, then discards an Energy', () => {
    const { state, id } = setup('Rust Syndicate Grunt');
    state.players.bot.active!.energyCards = [fire];
    expect(why(state, id)).toMatch(/Knocked Out/);
    state.knockedOutTurn.player = state.turnNumber - 1;
    expect(why(state, id)).toBeNull();
    const done = play(state, id);
    expect(done.players.bot.active!.energyCards).toEqual([]);
    state.players.bot.active!.energyCards = [];
    expect(why(state, id)).toMatch(/no Energy/);
  });
});

describe('lasting Trainer effects', () => {
  it("Iron Defender: 30 less damage to [M] Pokémon, new ones included, during the opponent's next turn only", () => {
    const { state, id } = setup('Iron Defender');
    const metal = { ...base, type: 'Metal' as const };
    state.players.player.active = makeMon(metal);
    const done = play(state, id);
    const turn = done.turnNumber;
    const hit = (s: GameState, defender = s.players.player.active!) =>
      computeAttackDamage(
        { name: 'Hit', cost: [], damage: 100 },
        s.players.bot.active!,
        defender,
        s,
      );
    expect(hit(done)).toBe(100);
    const theirs = { ...done, turnNumber: turn + 1, turn: 'bot' as const };
    expect(hit(theirs)).toBe(70);
    // A [M] Pokémon that arrives later is covered, a Pokémon of another type is not.
    const arrived = makeMon(metal);
    theirs.players.player.bench.push(arrived);
    expect(hit(theirs, arrived)).toBe(70);
    const other = makeMon(base);
    theirs.players.player.bench.push(other);
    expect(hit(theirs, other)).toBe(100);
    expect(hit({ ...done, turnNumber: turn + 2, turn: 'player' })).toBe(100);
  });

  it("Roxie's Performance: the opponent's Poisoned Pokémon can't retreat during their next turn", () => {
    const { state, id } = setup("Roxie's Performance");
    const done = play(state, id);
    const theirs = { ...done, turnNumber: done.turnNumber + 1, turn: 'bot' as const };
    const poisoned = theirs.players.bot.active!;
    expect(retreatBlock(theirs, poisoned)).toBeNull();
    poisoned.status = ['Poisoned'];
    expect(retreatBlock(theirs, poisoned)).toMatch(/Roxie/);
    expect(retreatBlock(theirs, theirs.players.player.active!)).toBeNull();
    expect(retreatBlock({ ...theirs, turnNumber: theirs.turnNumber + 2 }, poisoned)).toBeNull();
  });

  it("Gladion's Final Battle: only as the last card, +80 for Pokémon without a Rule Box this turn", () => {
    const { state, id } = setup("Gladion's Final Battle", [cardNamed('Judge').id]);
    expect(why(state, id)).toMatch(/last card/);
    state.players.player.hand = [id];
    expect(why(state, id)).toBeNull();
    const done = play(state, id);
    const strike = (attacker: CardDef) => {
      const field = structuredClone(done);
      field.players.player.active = makeMon(attacker);
      return computeAttackDamage(
        { name: 'Hit', cost: [], damage: 50 },
        field.players.player.active,
        field.players.bot.active!,
        field,
      );
    };
    expect(strike(base)).toBe(130);
    expect(strike({ ...base, name: 'Mon ex', tags: ['ex'] })).toBe(50);
  });
});

describe('the bot with these cards', () => {
  it('every choice has a legal bot answer', () =>
    eachRow(['Enhanced Hammer', 'Tool Scrapper', 'Ruffian', 'Rust Syndicate Grunt'], (name) => {
      const { state, id } = setup(name);
      state.players.bot.active!.energyCards = [special, special2, fire];
      state.players.bot.active!.tools = [tool];
      state.players.player.bench[0].tools = [tool];
      state.knockedOutTurn.player = state.turnNumber - 1;
      let current = play(state, id);
      for (let guard = 0; current.pendingChoice && guard < 5; guard++) {
        const next = applyAction(current, chooseAction(current, current.pendingChoice.player));
        expect(next).not.toBe(current);
        current = next;
      }
      expect(current.pendingChoice).toBeFalsy();
    }));
});
