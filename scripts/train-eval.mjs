// Fits the position score of src/ai/evalModel.ts: plays greedy self-play games between the decks that have a bot plan,
// then logistic regression (features at each turn start -> did that player win). Rewrites src/ai/evalWeights.json.
//   node scripts/train-eval.mjs [games=300] [seed=5000] [jobs=8]
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { build } from 'vite';

const [n = 300, seed = 5000, jobs = 8] = process.argv.slice(2).map(Number);
const out = resolve('.tune/build-collect');
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: { ssr: 'src/ai/tune/collect.ts', outDir: out, emptyOutDir: true, minify: false },
});
const samples = [];
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(jobs, n) }, () =>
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
rmSync(out, { recursive: true, force: true });

// Games 0,5,10,... are held out to report accuracy on positions the fit never saw.
const train = samples.filter((s) => s.game % 5 !== 0);
const test = samples.filter((s) => s.game % 5 === 0);
const d = samples[0].x.length;
const w = new Array(d).fill(0);
const prob = (x) => 1 / (1 + Math.exp(-x.reduce((z, v, i) => z + v * w[i], 0)));
for (let it = 0; it < 3000; it += 1) {
  const g = new Array(d).fill(0);
  for (const s of train) {
    const e = prob(s.x) - s.y;
    for (let i = 0; i < d; i += 1) g[i] += e * s.x[i];
  }
  for (let i = 0; i < d; i += 1) w[i] -= 0.5 * (g[i] / train.length + 0.001 * w[i]);
}
const acc = (set, f) => set.filter((s) => (f(s) > 0.5) === (s.y === 1)).length / set.length;
const loss = (set) => -set.reduce((t, s) => t + Math.log(s.y ? prob(s.x) : 1 - prob(s.x)), 0) / set.length;
console.log(`${samples.length} positions from ${n} games; held-out accuracy ${(100 * acc(test, (s) => prob(s.x))).toFixed(1)}%`
  + ` (prize difference alone: ${(100 * acc(test, (s) => (s.x[0] > 0 ? 1 : s.x[0] < 0 ? 0 : 0.5))).toFixed(1)}%), log-loss ${loss(test).toFixed(3)}`);
const file = 'src/ai/evalWeights.json';
const names = JSON.parse(readFileSync(file, 'utf8')).names;
writeFileSync(file, JSON.stringify({ names, w: w.map((v) => +v.toFixed(3)) }) + '\n');
console.log('weights', Object.fromEntries(names.map((k, i) => [k, +w[i].toFixed(3)])));
