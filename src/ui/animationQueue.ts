import { useSyncExternalStore } from 'react';

/**
 * The animation queue: board animations play one after another instead of all at once, so each is easy to
 * follow, and prompts (deck searches, choices, yes / no questions) wait for the queue to finish before they appear.
 *
 * The game state still changes at once; only the visuals are scheduled. A component that wants to animate calls
 * `playAnimation` from a layout effect with:
 *  - `order`: where it goes in the sequence of one batch (everything started in the same commit is sorted by it,
 *    so an attack reads lunge -> hit -> Knock Out -> prize cards no matter which component noticed first),
 *  - `group`: items of the same order and group play together (all cards of a draw, every Pokemon that arrives),
 *  - `duration`: how long this step holds up the next one,
 *  - `start(delayMs)`: called once its turn is known, with how long from now it starts. The component keeps the
 *    element in its "before" look (a CSS animation's backwards fill) until then.
 * Nothing is scheduled while animations are switched off.
 */

export const ORDER = {
  intro: 0,
  introMulligan: 0.5,
  handOut: 1,
  play: 2,
  ability: 5,
  flip: 8,
  lunge: 10,
  hit: 20,
  status: 25,
  knockOut: 30,
  leave: 32,
  prize: 35,
  move: 40,
  evolve: 45,
  deal: 47,
  reveal: 48,
  arrive: 50,
  attach: 52,
  draw: 60,
  shuffle: 62, // after the searched card has moved: take the card, then shuffle the deck
  turn: 70,
  end: 80,
} as const;

interface Item {
  order: number;
  group: string;
  duration: number;
  start: (delayMs: number) => void;
}

let batch: Item[] = [];
let cursor = 0; // the time (performance.now) at which the queue is free again
let busy = false;
let enabled = true;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const drained: (() => void)[] = [];

function setBusy(next: boolean) {
  if (busy === next) return;
  busy = next;
  listeners.forEach((listener) => listener());
  if (!next) drained.splice(0).forEach((resolve) => resolve());
}

function flush() {
  const items = batch.sort((a, b) => a.order - b.order);
  batch = [];
  if (items.length === 0) return;
  const now = performance.now();
  let t = Math.max(cursor, now);
  let index = 0;
  while (index < items.length) {
    // Everything with the same order and group starts together and holds the queue for the longest of them.
    const first = items[index];
    let longest = 0;
    while (
      index < items.length &&
      items[index].order === first.order &&
      items[index].group === first.group
    ) {
      try {
        items[index].start(t - now);
      } catch (error) {
        // One broken animation must not leave the queue busy for good: prompts would never appear.
        console.error(error);
      }
      longest = Math.max(longest, items[index].duration);
      index += 1;
    }
    t += longest;
  }
  cursor = t;
  setBusy(true);
  arm();
}

/** Free the queue once its last step is over; a timer that fires early (or while a batch waits) tries again. */
function arm() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(
    () => {
      timer = null;
      if (batch.length > 0) return; // its flush arms the timer again
      if (performance.now() >= cursor - 2) setBusy(false);
      else arm();
    },
    Math.max(0, cursor - performance.now()) + 20,
  );
}

/** Queue an animation (see the file comment). Does nothing while animations are off. */
export function playAnimation(item: {
  order: number;
  group?: string;
  duration: number;
  start: (delayMs: number) => void;
}): void {
  if (!enabled) return;
  batch.push({ group: '', ...item });
  if (batch.length === 1) {
    // Wait for the rest of this commit's effects, then lay the whole batch out (still before the browser paints).
    queueMicrotask(flush);
    // Until then prompts must already count as waiting.
    setBusy(true);
  }
}

/** Switch the queue on or off; turning it off drops anything waiting. */
export function setAnimationsEnabled(on: boolean): void {
  enabled = on;
  if (!on) {
    batch = [];
    cursor = 0;
    if (timer) clearTimeout(timer);
    timer = null;
    setBusy(false);
  }
}

/** Forget everything queued or playing (a new game starts): prompts and the bot stop waiting for it. */
export function resetAnimationQueue(): void {
  batch = [];
  cursor = 0;
  if (timer) clearTimeout(timer);
  timer = null;
  setBusy(false);
}

/** Whether animations are playing or waiting right now (for code that is not a component). */
export function isAnimationBusy(): boolean {
  return busy;
}

/** A promise that resolves once nothing is playing or waiting (at once when it is already idle). */
export function waitForAnimations(): Promise<void> {
  if (!busy) return Promise.resolve();
  return new Promise((resolve) => drained.push(resolve));
}

/** Whether animations are playing or waiting to: prompts keep out of the way until it is false. */
export function useAnimationsBusy(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => busy,
    () => false,
  );
}
