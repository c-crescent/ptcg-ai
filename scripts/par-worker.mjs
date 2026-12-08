// One worker thread of scripts/tune-par.mjs: plays the games the main thread hands it with a build of
// src/ai/tune/record.ts, and sends each record and trace back. A job is { index, replay?, expect? }: `replay`
// replays a baseline game's moves up to `liveFrom` (see playTraced); with `verify` the game is also played whole,
// and it must come out the same as the replay, or as `expect` (a baseline game it was to be skipped for).
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const { bundle, subject, opponent, seed, verify } = workerData;
const { playTraced } = await import(pathToFileURL(bundle).href);
parentPort.on('message', (job) => {
  if (job === null) process.exit(0);
  const { index, replay, expect } = job;
  try {
    const played = playTraced(subject, opponent, index, seed, replay);
    if (verify && (replay || expect)) {
      const whole = replay ? playTraced(subject, opponent, index, seed) : played;
      const want = JSON.stringify(replay ? whole.rec : expect);
      if (JSON.stringify(played.rec) !== want)
        throw new Error(
          replay
            ? `replayed from move ${replay.liveFrom}, the game differs from playing it whole`
            : 'skipped as unchanged, but it plays differently',
        );
    }
    parentPort.postMessage({ index, game: played.rec, trace: played.trace });
  } catch (error) {
    parentPort.postMessage({ index, error: String(error?.stack ?? error) });
  }
});
parentPort.postMessage({ ready: true });
