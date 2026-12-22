// One worker thread of scripts/audit.mjs: prices the changed plays of the games the main thread hands it with a build
// of src/ai/tune/audit.ts. A job is { index, moves }.
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const { bundle, head, playouts } = workerData;
const { auditGame } = await import(pathToFileURL(bundle).href);
parentPort.on('message', (job) => {
  if (job === null) process.exit(0);
  try {
    parentPort.postMessage({
      index: job.index,
      changes: auditGame(head, job.index, job.moves, playouts),
    });
  } catch (error) {
    parentPort.postMessage({ index: job.index, error: String(error?.stack ?? error) });
  }
});
parentPort.postMessage({ ready: true });
