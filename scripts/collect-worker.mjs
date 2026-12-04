// One worker thread of scripts/train-eval.mjs: plays the games it is handed (by index) and sends back their samples.
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const { collectGame } = await import(pathToFileURL(workerData.bundle).href);
parentPort.on('message', (index) => {
  if (index === null) process.exit(0);
  try {
    parentPort.postMessage({ samples: collectGame(index, workerData.seed) });
  } catch (error) {
    parentPort.postMessage({ error: String(error?.stack ?? error) });
  }
});
parentPort.postMessage({ ready: true });
