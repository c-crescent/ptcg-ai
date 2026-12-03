// One worker thread of scripts/tune-par.mjs: plays the games the main thread hands it (by index) with a build of
// src/ai/tune/record.ts, and sends each record back.
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const { bundle, subject, opponent, seed } = workerData;
const { playRecorded } = await import(pathToFileURL(bundle).href);
parentPort.on('message', (index) => {
  if (index === null) process.exit(0);
  try {
    parentPort.postMessage({ index, game: playRecorded(subject, opponent, index, seed) });
  } catch (error) {
    parentPort.postMessage({ index, error: String(error?.stack ?? error) });
  }
});
parentPort.postMessage({ ready: true });
