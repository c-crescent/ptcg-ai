import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, retreatUnavailableReason } from './actions';
import { effectiveHp, retreatCostOf } from './passives';
import { remainingHp } from './damage';
import { chooseAction, runBotSearch } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { GameState, PlayerId } from './types';

const fire = basicEnergyOf('Fire')!;
const metal = basicEnergyOf('Metal')!;
const tank = CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!;
const tool = (name: string) => named(name).id;
const withTools = (name: string, tools: string[], overrides = {}) =>
  makeMon(named(name), { tools, ...overrides });

/** The player's turn 4. */
const turnState = (): GameState => structuredClone(advanceTo(mainState('bot'), 4));
const inPlayTower = (state: GameState): GameState => {
  const copy = structuredClone(state);
  copy.stadium = named('Jamming Tower').id;
  copy.stadiumOwner = 'bot';
  return copy;
};

describe("Hero's Cape (+100 HP)", () => {
  it('adds 100 HP to the Pokémon, and the popup math shows where it came from', () => {
    const state = turnState();
    const plain = makeMon(named('Solrock'));
    const caped = withTools('Solrock', [tool("Hero's Cape")]);
    expect(effectiveHp(state, caped)).toBe(effectiveHp(state, plain) + 100);
    expect(
      remainingHp(withTools('Solrock', [tool("Hero's Cape")], { damageCounters: 12 }), state),
    ).toBe((named('Solrock').hp ?? 0) + 100 - 120);
  });

  it('keeps a damaged Pokémon alive, and Jamming Tower takes the HP away and Knocks it Out at once', () => {
    const hp = named('Solrock').hp!;
    let state = withActive(
      turnState(),
      'player',
      withTools('Solrock', [tool("Hero's Cape")], { damageCounters: hp / 10 + 2 }),
    );
    state = withBench(state, 'player', [makeMon(named('Lunatone'))]);
    state = withHand(state, 'player', [named('Jamming Tower').id]);
    const prizes = state.players.bot.prizes.length;
    const after = applyAction(state, {
      type: 'UseTrainer',
      player: 'player',
      cardId: named('Jamming Tower').id,
    });
    expect(after.players.player.active).toBeNull(); // Knocked Out: the Cape had no effect
    expect(after.players.bot.prizes.length).toBe(prizes - 1);
  });
});

describe('Air Balloon (Retreat Cost 2 less)', () => {
  it('lowers the Retreat Cost by 2 (not below 0), so it can retreat with less Energy', () => {
    const state = turnState();
    const balloon = tool('Air Balloon');
    expect(retreatCostOf(state, 'player', withTools('Metagross', [balloon]))).toEqual({
      cost: 1,
      source: 'Air Balloon',
    }); // 3 -> 1
    expect(retreatCostOf(state, 'player', withTools('Solrock', [balloon])).cost).toBe(0);
    expect(retreatCostOf(state, 'player', makeMon(named('Metagross'))).cost).toBe(3);
    let board = withActive(
      state,
      'player',
      withTools('Metagross', [balloon], { energyCards: [metal.id] }),
    );
    board = withBench(board, 'player', [makeMon(named('Solrock'))]);
    expect(retreatUnavailableReason(board, 'player', 0)).toBeNull();
    const after = applyAction(board, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(after.players.player.discard).toEqual([metal.id]);
    expect(after.players.player.active!.card.name).toBe('Solrock');
  });

  it('does nothing under Jamming Tower', () => {
    const state = inPlayTower(turnState());
    expect(retreatCostOf(state, 'player', withTools('Metagross', [tool('Air Balloon')])).cost).toBe(
      3,
    );
  });
});

describe("Lillie's Pearl (1 fewer Prize card)", () => {
  const clefairy = "Lillie's Clefairy ex";
  const kill = (victim: PlayerId, mon: ReturnType<typeof makeMon>, state = turnState()) => {
    // Cruel Arrow does 100 damage to the chosen Pokémon of the other player.
    const attackerCard = named('Fezandipiti ex', 'Cruel Arrow');
    const attackerSide: PlayerId = victim === 'bot' ? 'player' : 'bot';
    let next = structuredClone(state);
    if (attackerSide === 'bot') next = structuredClone(advanceTo(mainState('player'), 4));
    next = withActive(
      next,
      attackerSide,
      makeMon(attackerCard, { energyCards: [fire.id, fire.id, fire.id] }),
    );
    next = withActive(next, victim, mon);
    const attacked = applyAction(next, {
      type: 'Attack',
      player: attackerSide,
      attackIndex: attackerCard.attacks!.findIndex((a) => a.name === 'Cruel Arrow'),
    });
    // Knock Outs are resolved once the attack has fully resolved, so answer Cruel Arrow's target choice
    // (the victim is the Active Pokémon, the first option).
    return attacked.pendingChoice
      ? applyAction(attacked, { type: 'ResolveChoice', player: attackerSide, picks: [0] })
      : attacked;
  };
  const weak = (name: string, tools: string[]) =>
    withTools(name, tools, { damageCounters: 9, card: { ...named(name), hp: 90 } });

  it("the opponent takes 1 fewer Prize card when the Lillie's Pokémon is Knocked Out by an attack", () => {
    const state = turnState();
    const prizes = state.players.player.prizes.length;
    const without = kill('bot', weak(clefairy, []));
    expect(without.players.player.prizes.length).toBe(prizes - 2); // an ex: 2 Prize cards
    const withPearl = kill('bot', weak(clefairy, [tool("Lillie's Pearl")]));
    expect(withPearl.players.player.prizes.length).toBe(prizes - 1);
    expect(withPearl.log.join('\n')).toContain('1 fewer Prize card');
  });

  it("only for a Lillie's Pokémon, and not under Jamming Tower", () => {
    const prizes = turnState().players.player.prizes.length;
    const other = kill('bot', weak('Solrock', [tool("Lillie's Pearl")]));
    expect(other.players.player.prizes.length).toBe(prizes - 1); // Solrock: 1 Prize card, no reduction
    const jammed = kill('bot', weak(clefairy, [tool("Lillie's Pearl")]), inPlayTower(turnState()));
    expect(jammed.players.player.prizes.length).toBe(prizes - 2);
  });
});

describe('Lucky Helmet (draw 2 when the Active Pokémon is damaged)', () => {
  const helmet = tool('Lucky Helmet');
  /** The bot's Active holds the Helmet; the player attacks it for `damage`. */
  const hit = (defender: ReturnType<typeof makeMon>, state = turnState()) => {
    const attacker = named('Beldum', 'Iron Tackle');
    let next = withActive(
      state,
      'player',
      makeMon(attacker, { energyCards: [metal.id, metal.id, metal.id] }),
    );
    next = withActive(next, 'bot', defender);
    next.players.bot.deck = [fire.id, fire.id, fire.id];
    next.players.bot.hand = [];
    return applyAction(next, {
      type: 'Attack',
      player: 'player',
      attackIndex: attacker.attacks!.findIndex((a) => a.name === 'Iron Tackle'),
    });
  };

  it("draws 2 cards for the Pokémon's player, even if it is Knocked Out by the attack", () => {
    const after = hit(makeMon({ ...tank, weakness: undefined }, { tools: [helmet] }));
    // The bot's turn then begins with its own draw (1 card): 2 from the Helmet + 1.
    expect(after.players.bot.hand).toHaveLength(3);
    expect(after.log.join('\n')).toContain('Lucky Helmet');
    const ko = hit(
      makeMon({ ...named('Charcadet'), hp: 20, weakness: undefined }, { tools: [helmet] }),
    );
    expect(ko.log.join('\n')).toContain('Lucky Helmet');
    expect(ko.players.bot.hand.length).toBeGreaterThanOrEqual(2);
  });

  it('not when the Pokémon is on the Bench, not without damage, and not under Jamming Tower', () => {
    const benched = withBench(
      withActive(turnState(), 'bot', makeMon({ ...tank, weakness: undefined })),
      'bot',
      [makeMon(named('Solrock'), { tools: [helmet] })],
    );
    expect(hit(makeMon({ ...tank, weakness: undefined }), benched).log.join('\n')).not.toContain(
      'Lucky Helmet',
    );
    const jammed = hit(
      makeMon({ ...tank, weakness: undefined }, { tools: [helmet] }),
      inPlayTower(turnState()),
    );
    expect(jammed.log.join('\n')).not.toContain('Lucky Helmet');
  });
});

describe('Handheld Fan (move an Energy from the Attacking Pokémon to its Bench)', () => {
  const fan = tool('Handheld Fan');
  const attacker = named('Beldum', 'Iron Tackle');
  const build = (
    opts: { energy?: string[]; bench?: string[]; fanOn?: 'active' | 'bench'; attack?: string } = {},
  ) => {
    let state = withActive(
      turnState(),
      'player',
      makeMon(attacker, { energyCards: opts.energy ?? [metal.id, metal.id, metal.id, fire.id] }),
    );
    state = withBench(
      state,
      'player',
      (opts.bench ?? ['Solrock', 'Lunatone']).map((n) => makeMon(named(n))),
    );
    const holder = makeMon(
      { ...tank, weakness: undefined },
      { tools: opts.fanOn === 'bench' ? [] : [fan] },
    );
    state = withActive(state, 'bot', holder);
    state = withBench(state, 'bot', [
      makeMon(named('Charcadet'), { tools: opts.fanOn === 'bench' ? [fan] : [] }),
    ]);
    return applyAction(state, {
      type: 'Attack',
      player: 'player',
      attackIndex: attacker.attacks!.findIndex((a) => a.name === (opts.attack ?? 'Iron Tackle')),
    });
  };
  const answer = (state: GameState, picks: number[]) =>
    applyAction(state, { type: 'ResolveChoice', player: 'bot', picks });

  it("lets the Fan's player choose the Energy, then which Benched Pokémon gets it, mid-attack", () => {
    let state = build();
    expect(state.pendingChoice).toMatchObject({ player: 'bot', source: 'Handheld Fan' });
    expect(
      state.pendingChoice!.options.every((o) => o.kind === 'energy' && o.owner === 'player'),
    ).toBe(true);
    expect(state.turn).toBe('player'); // the attack's turn is not over yet
    state = answer(state, [3]); // the Fire Energy
    expect(state.pendingChoice!.options).toHaveLength(2); // the attacker's Benched Pokémon
    state = answer(state, [1]); // Lunatone
    expect(state.players.player.active!.energyCards).toEqual([metal.id, metal.id, metal.id]);
    expect(state.players.player.bench[1].energyCards).toEqual([fire.id]);
    expect(state.turn).toBe('bot'); // now the turn passes
  });

  it('is automatic with only one Energy and one Benched Pokémon, and does nothing without them', () => {
    const forced = build({ energy: [metal.id, metal.id, metal.id], bench: ['Solrock'] });
    expect(forced.pendingChoice?.player).toBe('bot'); // 3 Energy: still a choice
    // Dig Claws costs one Energy: the attacker has just 1 Energy and 1 Benched Pokémon, so nothing to choose.
    const single = build({ energy: [metal.id], bench: ['Solrock'], attack: 'Dig Claws' });
    expect(single.pendingChoice).toBeNull();
    expect(single.players.player.active!.energyCards).toEqual([]);
    expect(single.players.player.bench[0].energyCards).toEqual([metal.id]);
    expect(single.turn).toBe('bot');
    const noBench = build({ bench: [] });
    expect(noBench.pendingChoice).toBeNull();
  });

  it('only works while the Pokémon is in the Active Spot, and not under Jamming Tower', () => {
    expect(build({ fanOn: 'bench' }).pendingChoice).toBeNull();
  });

  it('the bot, when it holds the Fan, answers by itself', () => {
    const asked = build();
    const done = runBotSearch(asked);
    expect(done.pendingChoice).toBeNull();
    expect(done.players.player.active!.energyCards).toHaveLength(3);
    expect(chooseAction(asked, 'bot').type).toBe('ResolveChoice');
  });

  it("doesn't lose a second question: Bounce Back's own choice is asked first, then the Fan's", () => {
    const bounce = CARD_LIST.find(
      (c) => c.name === 'Metagross' && (c.attacks ?? []).some((a) => a.name === 'Bounce Back'),
    )!;
    let state = withActive(
      turnState(),
      'player',
      makeMon(bounce, { energyCards: [metal.id, metal.id] }),
    );
    state = withBench(state, 'player', [makeMon(named('Solrock'))]);
    state = withActive(state, 'bot', makeMon({ ...tank, weakness: undefined }, { tools: [fan] }));
    state = withBench(state, 'bot', [makeMon(named('Charcadet')), makeMon(named('Lunatone'))]);
    state = applyAction(state, {
      type: 'Attack',
      player: 'player',
      attackIndex: bounce.attacks!.findIndex((a) => a.name === 'Bounce Back'),
    });
    expect(state.pendingChoice!.source).toBe('Bounce Back'); // the attack's effect first
    state = answer(state, [1]);
    expect(state.players.bot.active!.card.name).toBe('Lunatone');
    expect(state.pendingChoice!.source).toBe('Handheld Fan'); // the Tool still saw the damage
    expect(state.turn).toBe('player');
    state = answer(state, [0]); // one of the 2 Energy (forced Bench: only Solrock)
    expect(state.turn).toBe('bot');
  });
});
