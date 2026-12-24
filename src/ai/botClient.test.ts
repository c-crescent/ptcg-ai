import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseAction } from './bot';
import { BOT_TIMEOUT_MS, requestBotAction } from './botClient';
import { mainState } from '../engine/testUtils';

/** Stands in for the real worker: each test decides how it answers. */
const fake = vi.hoisted(() => {
  // Test files share modules (isolate: false): one that ran before may have loaded botClient with the real worker.
  vi.resetModules();
  class FakeWorker {
    static made: FakeWorker[] = [];
    static failToStart = false;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    postMessage = vi.fn();
    terminate = vi.fn();
    constructor() {
      if (FakeWorker.failToStart) throw new Error('no workers here');
      FakeWorker.made.push(this);
    }
  }
  return { FakeWorker };
});

vi.mock('./bot.worker?worker', () => ({ default: fake.FakeWorker }));
vi.mock('./bot', async (original) => {
  const real = await original<typeof import('./bot')>();
  return { ...real, chooseAction: vi.fn(real.chooseAction) };
});

const state = mainState('bot');
const endTurn = { type: 'EndTurn', player: 'bot' } as const;
const latest = () => fake.FakeWorker.made[fake.FakeWorker.made.length - 1];

describe('requestBotAction', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    // A failure throws the worker away, so each test starts with a new one.
    const last = requestBotAction(state, 'bot');
    latest()?.onerror?.({ message: 'reset' });
    await last;
    fake.FakeWorker.made = [];
    fake.FakeWorker.failToStart = false;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("resolves with the worker's answer and keeps the worker", async () => {
    const first = requestBotAction(state, 'bot');
    latest().onmessage!({ data: endTurn });
    await expect(first).resolves.toEqual(endTurn);
    const second = requestBotAction(state, 'bot');
    latest().onmessage!({ data: endTurn });
    await second;
    expect(fake.FakeWorker.made).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(BOT_TIMEOUT_MS * 2); // answered requests leave no timer behind
    expect(latest().terminate).not.toHaveBeenCalled();
  });

  it('a worker error: the action is chosen here and the next request gets a new worker', async () => {
    const expected = chooseAction(state, 'bot');
    const failed = requestBotAction(state, 'bot');
    const broken = latest();
    broken.onerror!({ message: 'boom' });
    await expect(failed).resolves.toEqual(expected);
    expect(broken.terminate).toHaveBeenCalled();
    const next = requestBotAction(state, 'bot');
    expect(latest()).not.toBe(broken);
    latest().onmessage!({ data: endTurn });
    await expect(next).resolves.toEqual(endTurn);
  });

  it('a worker error without a message still logs a reason', async () => {
    const failed = requestBotAction(state, 'bot');
    latest().onerror!({ message: '' });
    await failed;
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      'the worker script did not load',
    );
  });

  it('no answer in time: the worker is dropped and the action is chosen here', async () => {
    const expected = chooseAction(state, 'bot');
    const silent = requestBotAction(state, 'bot');
    await vi.advanceTimersByTimeAsync(BOT_TIMEOUT_MS);
    await expect(silent).resolves.toEqual(expected);
    expect(latest().terminate).toHaveBeenCalled();
  });

  it('a worker that cannot start: the action is chosen here', async () => {
    fake.FakeWorker.failToStart = true;
    const expected = chooseAction(state, 'bot');
    await expect(requestBotAction(state, 'bot')).resolves.toEqual(expected);
  });

  it('ends the turn when the bot also fails on the main thread', async () => {
    vi.mocked(chooseAction).mockImplementationOnce(() => {
      throw new Error('bot bug');
    });
    const failed = requestBotAction(state, 'bot');
    latest().onerror!({ message: 'bot bug' });
    await expect(failed).resolves.toEqual(endTurn);
  });

  it('a new request drops the one before, whose timer no longer fires', async () => {
    void requestBotAction(state, 'bot');
    await vi.advanceTimersByTimeAsync(BOT_TIMEOUT_MS - 1);
    const second = requestBotAction(state, 'bot');
    await vi.advanceTimersByTimeAsync(1); // when the first would have timed out
    expect(latest().terminate).not.toHaveBeenCalled();
    latest().onmessage!({ data: endTurn });
    await expect(second).resolves.toEqual(endTurn);
  });
});
