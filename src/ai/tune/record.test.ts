import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { AT_LOAD, exp, forgetLoadReads, setSwitches } from '../exp';
import { DECK_STRATEGIES, hasCustomPlan, strategyFor } from '../strategy/decks';
import { divergesAt, playTraced } from './record';

/** A switch of the test's own: on, the Lopunny deck's rule for Run Away Draw is off. (Not a literal, so the GUI skips it.) */
const SWITCH = 'recordTestNoDraw';

/** A game played with a switch on, with the switches restored after (they are module state shared by test files). */
function playWith(switches: string[], index: number, replay?: Parameters<typeof playTraced>[4]) {
  const before = setSwitches(switches);
  try {
    return playTraced('Mega Lopunny', 'Mega Lucario', index, 1000, replay);
  } finally {
    setSwitches(before);
  }
}

describe('self-play skips and replays what a switch cannot change', () => {
  it('replays a baseline game up to the first read of the added switch, and gets the whole game', () => {
    forgetLoadReads();
    // Changed in place: the bot caches copies of its plans, which share the rule objects.
    const rule = strategyFor('Mega Lopunny')!.uses!.find((r) => r.card === 'Dudunsparce')!;
    const when = rule.when!;
    rule.when = { all: [when, { not: { exp: () => exp(SWITCH) } }] };
    // The first game that reads the switch (any switch read at decision time does)
    const index =
      [...Array(10).keys()].find((i) => divergesAt(playWith([], i).trace, [SWITCH]) < Infinity) ??
      0;
    const base = playWith([], index);
    const at = divergesAt(base.trace, [SWITCH]);
    // (Read when it decides, not when the strategy loads.)
    expect(at).toBeGreaterThanOrEqual(base.trace.setup[1]);
    expect(at).not.toBe(AT_LOAD);
    expect(at).toBeLessThan(Infinity);
    const whole = playWith([SWITCH], index);
    const replayed = playWith([SWITCH], index, { trace: base.trace, liveFrom: at });
    expect(replayed.rec).toEqual(whole.rec);
    expect(replayed.trace).toEqual(whole.trace);
    rule.when = when;
  });

  it('plays a game in which an added switch is never read exactly as the baseline did', () => {
    const base = playWith([], 1);
    expect(divergesAt(base.trace, ['noSuchSwitch'])).toBe(Infinity);
    expect(playWith(['noSuchSwitch'], 1).rec).toEqual(base.rec);
  });
});

describe('self-play refuses a deck without custom AI (owner rule)', () => {
  it('on either side, and names the deck', () => {
    const plan = { deck: 'No Plan', board: [], attackers: { main: [], secondary: [] } };
    DECK_STRATEGIES.push(plan); // an empty placeholder, as in decks.ts
    try {
      expect(hasCustomPlan('No Plan')).toBe(false);
      expect(() => playTraced('No Plan', 'Mega Lucario', 0, 1000)).toThrow(/no custom AI.*No Plan/);
      expect(() => playTraced('Mega Lucario', 'No Plan', 0, 1000)).toThrow(/no custom AI.*No Plan/);
    } finally {
      DECK_STRATEGIES.pop();
    }
    expect(() => playTraced('Mega Lucario', 'Not A Deck', 0, 1000)).toThrow(/no custom AI.*Not A Deck/);
  });
});
