// Plays the pilot's games in worker threads (at most 500 a call), and writes its positions for scripts/pilot-fit.py.
//   node scripts/pilot-train.mjs <label> [games=486] [seed=600000] [key=value ...]
// net=<file> plays with that net (without it the committed bot plays, for the first net to learn from);
// (without opps=: all the others of the deck's format, so an ASC deck meets the other nine)
// pilot=1 plays the deck as live games do, with its shipped net; deck="Dragapult" opps="A,B" random=0.02 loose=0.01 worlds=2 width=8 nodes=300 single=1 jobs=4
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { bundleEntry } from './bundle.mjs';

if (!isMainThread) {
  const { playPilot } = await import(pathToFileURL(workerData.file).href);
  const options = { ...workerData.options };
  for (const key of ['net', 'worth']) if (options[key]) options[key] = JSON.parse(readFileSync(options[key], 'utf8'));
  parentPort.on('message', (job) => {
    if (!job) process.exit(0);
    try {
      parentPort.postMessage(playPilot(workerData.deck, job.opp, job.index, workerData.seed, options));
    } catch (error) {
      parentPort.postMessage({ error: String(error?.stack ?? error) });
    }
  });
  parentPort.postMessage(null);
} else {
  const [label, games = 486, seed = 600000, ...rest] = process.argv.slice(2);
  if (Number(games) > 500) throw new Error('at most 500 games a batch');
  const set = Object.fromEntries(rest.map((r) => r.split(/=(.*)/s).slice(0, 2)));
  const { deck = 'Dragapult', opps, jobs = 4, net, worth, ...numbers } = set;
  const options = { ...Object.fromEntries(Object.entries(numbers).map(([k, v]) => [k, Number(v)])), net, worth };
  const file = await bundleEntry('src/ai/tune/pilotGames.ts', 'build-pilot');
  const { opponentsOf, vocabularyFor } = await import(pathToFileURL(file).href);
  const list = opps ? opps.split(',') : opponentsOf(deck);
  const t0 = Date.now();
  const played = [];
  const rate = (gs) => ((100 * gs.filter((g) => g.won).length) / Math.max(1, gs.length)).toFixed(1);
  let at = 0;
  // (Each opponent gets four games in a row: both seats, going first and second.)
  const next = () => {
    if (at >= Number(games)) return null;
    const index = at++;
    return { index, opp: list[(index >> 2) % list.length] };
  };
  await Promise.all(
    Array.from(
      { length: Number(jobs) },
      () =>
        new Promise((done, fail) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: { file, deck, seed: Number(seed), options },
          });
          worker.on('message', (m) => {
            if (m?.error) {
              console.error(m.error);
            } else if (m && played.push(m) % 48 === 0) console.log(`  … ${played.length} games, ${rate(played)} %, ${Math.round((Date.now() - t0) / 1000)} s`);
            worker.postMessage(next());
          });
          worker.on('error', fail);
          worker.on('exit', done);
        }),
    ),
  );
  played.sort((a, b) => a.index - b.index);
  mkdirSync('.tune/pilot', { recursive: true });
  writeFileSync(
    `.tune/pilot/${label}.jsonl`,
    [{ size: played[0].size, vocabulary: vocabularyFor(deck) }, ...played].map((g) => JSON.stringify(g)).join('\n') + '\n',
  );
  const by = list.map((o) => `${o} ${rate(played.filter((g) => g.opp === o))}`).join(', ');
  console.log(
    `${label}: ${played.length} games, win ${rate(played)} ± ${(50 / Math.sqrt(played.length)).toFixed(1)}, turns ${(played.reduce((a, g) => a + g.turns, 0) / played.length).toFixed(1)}, ${(played.reduce((a, g) => a + g.ms, 0) / played.length).toFixed(0)} ms/game of the subject's thinking, ${Math.round((Date.now() - t0) / 1000)} s`,
  );
  if (played[0].verdicts) {
    const sum = (k) => played.reduce((a, g) => a + g.verdicts[k], 0) / played.length;
    console.log(`  per game: ${sum('asked').toFixed(1)} decisions, ${sum('judged').toFixed(1)} judged, ${sum('changed').toFixed(2)} changed for ${(100 * sum('gain')).toFixed(1)} points in all, ${sum('played').toFixed(0)} lines played on`);
  }
  if (set.by !== '0') console.log('  ' + by);
}
