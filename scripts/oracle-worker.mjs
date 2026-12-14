// One worker thread of scripts/oracle.mjs: judges the decisions of the games the main thread hands it with a build of
// src/ai/tune/oracle.ts, and sends each game's doubts back. A job is { index, moves }.
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const { bundle, head, settings } = workerData;
const oracle = await import(pathToFileURL(bundle).href);
oracle.setSwitches((head.exp ?? '').split(',').filter(Boolean));
const { gameDecks, optionsFor, seating } = oracle;
parentPort.on('message', (job) => {
  if (job === null) process.exit(0);
  const { index, moves } = job;
  try {
    const t0 = Date.now();
    const { doubts, decisions } = oracle.scanGameOracle(
      index,
      head.seed + index,
      optionsFor(gameDecks(head.deck, head.opp, index)),
      moves,
      seating(index).seat,
      settings,
    );
    parentPort.postMessage({ index, doubts, decisions, ms: Date.now() - t0 });
  } catch (error) {
    parentPort.postMessage({ index, error: String(error?.stack ?? error) });
  }
});
parentPort.postMessage({ ready: true });
