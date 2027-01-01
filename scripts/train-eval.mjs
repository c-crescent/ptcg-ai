// Fits the position score of src/ai/evalModel.ts: plays greedy self-play games between the decks that have a bot plan,
// then logistic regression (features at each turn start -> did that player win). Rewrites src/ai/evalWeights.json.
//   node scripts/train-eval.mjs [games=300] [seed=5000] [jobs=8]
import { rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build } from 'vite';

const [n = 300, seed = 5000, jobs = 8] = process.argv.slice(2).map(Number);
const out = resolve('.tune/build-collect');
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: { ssr: 'src/ai/tune/collect.ts', target: 'node20', outDir: out, emptyOutDir: true, minify: false },
});
const samples = [];
let next = 0;
await Promise.all(
  Array.from(
    { length: Math.min(jobs, n) },
    () =>
      new Promise((done, fail) => {
        const worker = new Worker(new URL('./collect-worker.mjs', import.meta.url), {
          workerData: { bundle: `${out}/collect.js`, seed },
        });
        const give = () => worker.postMessage(next < n ? next++ : null);
        worker.on('message', (m) => {
          if (m.error) return fail(new Error(m.error));
          if (m.samples) samples.push(...m.samples);
          give();
        });
        worker.on('error', fail);
        worker.on('exit', () => done());
      }),
  ),
);

// Every fifth round of the matchups is held out to report accuracy on positions the fit never saw. (Whole
// rounds: game % 5 would hold out the same opposing deck every time.)
const { FEATURE_NAMES: names, MATCHUPS } = await import(pathToFileURL(`${out}/collect.js`).href);
const heldOut = (game) => Math.floor(game / MATCHUPS.length) % 5 === 4;
const train = samples.filter((s) => !heldOut(s.game));
const test = samples.filter((s) => heldOut(s.game));

/** Logistic regression on the first `d` features. */
function fit(d) {
  const w = new Array(d).fill(0);
  const prob = (x) => 1 / (1 + Math.exp(-x.slice(0, d).reduce((z, v, i) => z + v * w[i], 0)));
  for (let it = 0; it < 3000; it += 1) {
    const g = new Array(d).fill(0);
    for (const s of train) {
      const e = prob(s.x) - s.y;
      for (let i = 0; i < d; i += 1) g[i] += e * s.x[i];
    }
    for (let i = 0; i < d; i += 1) w[i] -= 0.5 * (g[i] / train.length + 0.001 * w[i]);
  }
  const acc = test.filter((s) => prob(s.x) > 0.5 === (s.y === 1)).length / test.length;
  const logLoss = (set) =>
    -set.reduce((t, s) => t + Math.log(s.y ? prob(s.x) : 1 - prob(s.x)), 0) / set.length;
  return { w, acc, loss: logLoss(test), trainLoss: logLoss(train) };
}
const all = fit(names.length);
// (The first 7 are the raw counts the model started with: the gain from the rest.)
const raw = fit(Math.min(7, names.length));
const prizesOnly =
  test.filter((s) => (s.x[0] > 0 ? 1 : s.x[0] < 0 ? 0 : 0.5) === s.y).length / test.length;
console.log(
  `${samples.length} positions from ${n} games; held-out accuracy ${(100 * all.acc).toFixed(1)}%, log-loss ${all.loss.toFixed(3)} (training ${all.trainLoss.toFixed(3)})` +
    ` (the 7 raw counts: ${(100 * raw.acc).toFixed(1)}%, ${raw.loss.toFixed(3)}, training ${raw.trainLoss.toFixed(3)}; prize difference alone: ${(100 * prizesOnly).toFixed(1)}%)`,
);
const file = 'src/ai/evalWeights.json';
writeFileSync(file, JSON.stringify({ names, w: all.w.map((v) => +v.toFixed(3)) }) + '\n');
console.log('weights', Object.fromEntries(names.map((k, i) => [k, +all.w[i].toFixed(3)])));
rmSync(out, { recursive: true, force: true });
