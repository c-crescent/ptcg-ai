// Test games of the Journey bot (src/journey/bot/), on all cores. Only decks with a Journey game plan can play.
//   node scripts/journey-games.mjs <label> [games=20] [seed=1000] [jobs=4] [a=<deck>,<deck>] [b=<deck>,<deck>]
//     [try=<number>:<value>,...] [side=a]
// `try` compares other numbers (weights.json, MEASURE in value.ts) with the ones in use: each game is played twice, with one
// deck and then the other using them, and the share won with them is printed (50% = no better).
// With `side=a` only the deck of `a` does, for a number of its plan (attackers.Pawmot:1), and the gain is printed.
// Every deck of `a` plays `games` games against every deck of `b` (default: each rival against both Battle Decks).
// Writes .tune/journey/<label>.json and every game as text in .tune/journey/<label>/, and prints the win rates.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

if (!isMainThread) {
  const { playGame } = await import(pathToFileURL(workerData.bundle).href);
  parentPort.on('message', ({ a, b, seed, trial }) =>
    parentPort.postMessage(playGame(a, b, seed, {}, trial)),
  );
} else {
  const [label = 'run', ...rest] = process.argv.slice(2);
  const options = Object.fromEntries(rest.map((text) => text.split('=')));
  const games = Number(options.games ?? 20);
  const seed = Number(options.seed ?? 1000);
  const jobs = Number(options.jobs ?? 4);
  const bundles = resolve(`.tune/journey/build-${process.pid}`);
  const { build } = await import('vite');
  await build({
    configFile: false,
    logLevel: 'error',
    publicDir: false,
    build: {
      ssr: 'src/journey/bot/selfPlay.ts',
      target: 'node20',
      outDir: bundles,
      emptyOutDir: true,
      minify: false,
    },
    ssr: { noExternal: true },
  });
  const bundle = resolve(bundles, 'selfPlay.js');
  const { PLANNED, plannedDeck } = await import(pathToFileURL(bundle).href);
  const list = (text, starts) =>
    text === 'all'
      ? PLANNED.map((d) => d.id)
      : text
        ? text.split(',')
        : PLANNED.filter((d) => d.id.startsWith(starts)).map((d) => d.id);
  const as = list(options.a, 'rival-');
  const bs = list(options.b, 'battle-');
  [...as, ...bs].forEach(plannedDeck);
  const numbers =
    options.try &&
    Object.fromEntries(
      options.try.split(',').map((text) => [text.split(':')[0], Number(text.split(':')[1])]),
    );
  const queue = [];
  for (let i = 0; i < games; i += 1)
    for (const a of as)
      for (const b of bs)
        if (a !== b && (options.a !== 'all' || a < b)) {
          if (!numbers) queue.push({ a, b, seed: seed + i });
          else
            for (const side of options.side ? ['a', null] : ['a', 'b'])
              queue.push({ a, b, seed: seed + i, trial: side && { side, numbers } });
        }
  const total = queue.length;
  const played = [];
  const began = Date.now();
  await Promise.all(
    Array.from(
      { length: Math.min(jobs, total) },
      () =>
        new Promise((done, fail) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { bundle } });
          const next = () => {
            const job = queue.shift();
            if (job) worker.postMessage(job);
            else void worker.terminate().then(done);
          };
          worker.on('message', (game) => {
            played.push(game);
            next();
          });
          worker.on('error', fail);
          next();
        }),
    ),
  );
  const dir = resolve('.tune/journey', label);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const game of played)
    writeFileSync(
      resolve(dir, `${game.a}_${game.b}_${game.seed}${game.tried ? `_${game.tried}` : ''}.txt`),
      [
        `${game.a} v ${game.b}, seed ${game.seed}: ${game.won ?? 'tie'} won in ${game.turns} turns (${game.how}); first: ${game.first}`,
        ...game.text,
      ].join('\n'),
    );
  writeFileSync(
    resolve('.tune/journey', `${label}.json`),
    JSON.stringify(played.map(({ text: _, lessons: __, ...game }) => game)),
  );
  writeFileSync(
    resolve('.tune/journey', `${label}.lessons.json`),
    JSON.stringify(played.map(({ won, seed, lessons }) => ({ won, seed, lessons }))),
  );
  rmSync(bundles, { recursive: true, force: true });
  const rate = (list, id) => list.filter((game) => game.won === id).length / list.length;
  const percent = (x) => `${(100 * x).toFixed(0)}%`.padStart(5);
  if (numbers) {
    // (Both decks of a pair play the seed with the new numbers in turn: the decks' own strength cancels out.)
    const pairs = new Map();
    for (const game of played) {
      const key = `${game.a}${game.b}${game.seed}`;
      const points = options.side
        ? (game.won === game.a ? 1 : 0) * (game.tried ? 1 : -1)
        : game.won === game.tried
          ? 0.5
          : game.won
            ? 0
            : 0.25;
      pairs.set(key, (pairs.get(key) ?? 0) + points);
    }
    const all = [...pairs.values()];
    const mean = all.reduce((x, y) => x + y, 0) / all.length;
    const error = Math.sqrt(all.reduce((x, y) => x + (y - mean) ** 2, 0) / all.length ** 2);
    console.log(
      `${label}: the new numbers won ${(100 * mean).toFixed(1)}% ${options.side ? 'more ' : ''}± ${(100 * error).toFixed(1)}`,
    );
  } else
    for (const a of as) {
      const mine = played.filter((game) => game.a === a);
      if (mine.length === 0) continue;
      console.log(
        a.padEnd(18),
        ...bs
          .filter((b) => mine.some((game) => game.b === b))
          .map(
            (b) =>
              `${b} ${percent(
                rate(
                  mine.filter((game) => game.b === b),
                  a,
                ),
              )} `,
          ),
        `all ${percent(rate(mine, a))}`,
        ` turns ${(mine.reduce((sum, game) => sum + game.turns, 0) / mine.length).toFixed(1)}`,
      );
    }
  // Turns that look silly at a glance, for each 100 games: see them in the games' text.
  const silly = { 'search for nothing': 0, 'free attack not made': 0, 'Energy kept in hand': 0 };
  for (const game of played) for (const name of game.silly) silly[name] += 1;
  console.log(
    Object.entries(silly)
      .map(([name, n]) => `${name}: ${((100 * n) / total).toFixed(0)}`)
      .join(', '),
    'per 100 games',
  );
  const count = (test) => played.filter(test).length;
  console.log(
    `${total} games in ${((Date.now() - began) / 1000).toFixed(0)} s;`,
    `first player won ${percent(count((g) => g.won === g.first) / total)};`,
    `by prizes ${count((g) => g.how === 'prizes')}, no Pokemon left ${count((g) => g.how === 'no Pokemon left')},`,
    `deck out ${count((g) => g.how === 'deck out')}, other ${count((g) => ['tie', 'unfinished'].includes(g.how))};`,
    `rejected moves ${played.reduce((sum, g) => sum + g.rejected, 0)};`,
    `slowest decision ${Math.max(...played.map((g) => g.slowest)).toFixed(0)} ms,`,
    `${(played.reduce((sum, g) => sum + g.ms, 0) / total / 1000).toFixed(1)} s a game`,
  );
}
