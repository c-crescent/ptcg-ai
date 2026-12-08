import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { AT_LOAD, forgetLoadReads, setSwitches } from '../exp';
import { divergesAt, playTraced } from './record';

/** A game played with a switch on, with the switches restored after (they are module state shared by test files). */
function playWith(switches: string[], index: number, replay?: Parameters<typeof playTraced>[4]) {
  const before = setSwitches(switches);
  try {
    return playTraced('N Zoroark', 'Mega Lucario', index, 1000, replay);
  } finally {
    setSwitches(before);
  }
}

describe('self-play skips and replays what a switch cannot change', () => {
  it('replays a baseline game up to the first read of the added switch, and gets the whole game', () => {
    forgetLoadReads();
    const base = playWith([], 0);
    const at = divergesAt(base.trace, ['zoroZekromWaits']);
    // (Read when it decides, not when the strategy loads.)
    expect(at).toBeGreaterThanOrEqual(base.trace.setup[1]);
    expect(at).not.toBe(AT_LOAD);
    expect(at).toBeLessThan(Infinity);
    const whole = playWith(['zoroZekromWaits'], 0);
    const replayed = playWith(['zoroZekromWaits'], 0, { trace: base.trace, liveFrom: at });
    expect(replayed.rec).toEqual(whole.rec);
    expect(replayed.trace).toEqual(whole.trace);
  });

  it('plays a game in which an added switch is never read exactly as the baseline did', () => {
    const base = playWith([], 1);
    expect(divergesAt(base.trace, ['noSuchSwitch'])).toBe(Infinity);
    expect(playWith(['noSuchSwitch'], 1).rec).toEqual(base.rec);
  });
});
