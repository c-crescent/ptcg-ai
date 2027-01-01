// The misplay checks (src/ai/tune/misplays.ts) on every deck with a bot plan of its own, split by deck over cloud
// threads (the misplay-review skill, "Checking every deck"): 20 games a deck against Mega Lucario, won or lost, only
// that deck's flags. The games are cheap; the split is for reading the flags.
//   node scripts/deck-checks.mjs run <share>/<shares> <folder> --kinds <kind>,<kind>   (1/1: every deck)
//   node scripts/deck-checks.mjs merge <folder> [--kinds <kind>,<kind>]
//   node scripts/deck-checks.mjs compare <share> <folder before> <folder after>
// CHECK_OPP="N Zoroark" CHECK_GAMES=8 (on every call of a comparison): another opponent, for a change that only shows there.
// run: plays this share's decks and writes <folder>/checks-<share>.json, and <folder>/flags-<share>.md: every flagged
//      turn of these kinds, with the board, the moves and the bot's reasons.
// merge: the shares put together: flags per 100 games by deck, for these kinds (all of them when left out).
// compare: the same share on two commits. Writes <folder after>/changes-<share>.md: the first turn each changed game was
//      played differently, by either side.
// CHECK_OPP="Starmie Froslass" before run, merge or compare: another opponent (its own folder). For a rule about one attack.
//      A fix can cause a misplay no check knows, and it shows here.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { bundleEntry } from './bundle.mjs';
import { deckPlans, requirePlans } from './planned-decks.mjs';

const GAMES = Number(process.env.CHECK_GAMES ?? 20); // a deck (a multiple of 4 keeps seats and first turns balanced)
const SEED = 1000;
const THREADS = 4;
const OPPONENT = process.env.CHECK_OPP ?? 'Mega Lucario';

const usage = () => {
  console.error('usage: deck-checks.mjs run <share>/<shares> <folder> --kinds <kind>,<kind>');
  console.error('       deck-checks.mjs merge <folder> [--kinds <kind>,<kind>]');
  console.error('       deck-checks.mjs compare <share> <folder before> <folder after>');
  process.exit(1);
};

if (!isMainThread) {
  const { checkGame } = await import(pathToFileURL(workerData.bundle).href);
  parentPort.on('message', (job) => {
    if (!job) process.exit(0);
    try {
      parentPort.postMessage({ job, ...checkGame(job.deck, OPPONENT, job.game, SEED) });
    } catch (error) {
      parentPort.postMessage({ job, error: String(error?.stack ?? error) });
    }
  });
  parentPort.postMessage({});
} else {
  const args = process.argv.slice(2);
  const at = args.indexOf('--kinds');
  const kinds =
    at < 0
      ? []
      : (args.splice(at, 2)[1] ?? '')
          .split(',')
          .map((kind) => kind.trim())
          .filter(Boolean);
  if (at >= 0 && !kinds.length) usage();
  const [mode, ...rest] = args;
  if (mode === 'run') await run(rest, kinds);
  else if (mode === 'merge') merge(rest, kinds);
  else if (mode === 'compare') await compare(rest);
  else usage();
}

async function run([which, folder], kinds) {
  const [share, shares] = (which ?? '').split('/').map(Number);
  if (!folder || !kinds.length || !(share >= 1 && share <= shares)) usage();
  const { DECK_STRATEGIES, hasCustomPlan, isAscDeck, isTrial } = await deckPlans();
  // (The decks of the opponent's format: CHECK_OPP="Raging Bolt Ogerpon" checks the ASC decks.)
  const all = [...new Set(DECK_STRATEGIES.map((s) => s.deck))]
    .filter((d) => hasCustomPlan(d) && !isTrial(d) && isAscDeck(d) === isAscDeck(OPPONENT))
    .sort();
  const decks = all.filter((_, k) => k % shares === share - 1);
  await requirePlans(OPPONENT, ...decks);
  const bundle = await bundleEntry('src/ai/tune/deckCheck.ts', 'build-checks');
  const { KINDS } = await import(pathToFileURL(bundle).href);
  const unknown = kinds.filter((kind) => !(kind in KINDS));
  if (unknown.length) {
    console.error(
      `no such check: ${unknown.join(', ')}. There are: ${Object.keys(KINDS).join(', ')}`,
    );
    process.exit(1);
  }
  const git = (...params) => execFileSync('git', params, { encoding: 'utf8' }).trim();
  const commit =
    git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', 'src') ? '+changes' : '');
  const started = Date.now();
  const jobs = decks.flatMap((deck) =>
    Array.from({ length: GAMES }, (_, game) => ({ deck, game })),
  );
  const games = [];
  await Promise.all(
    Array.from(
      { length: THREADS },
      () =>
        new Promise((done, fail) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { bundle } });
          worker.on('message', ({ job, flags, moves, error }) => {
            if (job) games.push({ ...job, flags, moves, error });
            worker.postMessage(jobs.shift() ?? null);
          });
          worker.on('error', fail);
          worker.on('exit', () => done());
        }),
    ),
  );
  const seconds = Math.round((Date.now() - started) / 1000);
  mkdirSync(folder, { recursive: true });
  const opponent = OPPONENT;
  const counted = games.map(({ flags, ...game }) => ({
    ...game,
    flags: flags?.map(({ kind, move, turn, detail }) => ({ kind, move, turn, detail })),
  }));
  writeFileSync(
    `${folder}/checks-${share}.json`,
    JSON.stringify({ share, shares, opponent, commit, seconds, decks, all, games: counted }) + '\n',
  );
  const flags = games
    .flatMap((game) => game.flags ?? [])
    .filter((f) => kinds.includes(f.kind))
    .sort(
      (a, b) =>
        a.kind.localeCompare(b.kind) ||
        a.deck.localeCompare(b.deck) ||
        a.game - b.game ||
        a.move - b.move,
    );
  const text = flags.map(
    (f) =>
      `## ${f.kind}: ${f.deck}, game ${f.game}, turn ${f.turn}, move ${f.move}: ${f.detail}\n\n\`\`\`\n${f.text}\n\`\`\`\n`,
  );
  writeFileSync(
    `${folder}/flags-${share}.md`,
    `# ${flags.length} flags, commit ${commit}\n\n${text.join('\n')}`,
  );
  const failed = games.filter((game) => game.error);
  for (const game of failed)
    console.log(`FAILED ${game.deck} game ${game.game}: ${game.error.split('\n')[0]}`);
  console.log(
    `share ${share} of ${shares}, commit ${commit}: ${games.length} games (${failed.length} failed), ${seconds} s. ` +
      `${flags.length} flags to read in ${folder}/flags-${share}.md`,
  );
}

function merge([folder], wanted) {
  if (!folder || !existsSync(folder)) usage();
  const shares = readdirSync(folder)
    .filter((file) => /^checks-\d+\.json$/.test(file))
    .map((file) => JSON.parse(readFileSync(`${folder}/${file}`, 'utf8')))
    .sort((a, b) => a.share - b.share);
  if (!shares.length) usage();
  for (const s of shares)
    console.log(
      `share ${s.share} of ${s.shares}: commit ${s.commit}, ${s.seconds} s, ${s.decks.join(', ')}`,
    );
  for (const key of ['commit', 'shares'])
    if (new Set(shares.map((s) => s[key])).size > 1)
      console.log(`WARNING: the files differ in ${key}`);
  const games = shares.flatMap((s) => s.games);
  for (const game of games.filter((g) => g.error))
    console.log(`FAILED ${game.deck} game ${game.game}: ${game.error.split('\n')[0]}`);
  const played = games.filter((game) => !game.error);
  const kinds = wanted.length
    ? wanted
    : [...new Set(played.flatMap((g) => g.flags.map((f) => f.kind)))].sort();
  console.log(
    `\nFlags per 100 games against ${OPPONENT}\n\n| Deck | Games | ${kinds.join(' | ')} |`,
  );
  console.log(`|---|---|${kinds.map(() => '---|').join('')}`);
  for (const deck of shares[0].all) {
    const mine = played.filter((game) => game.deck === deck);
    const cells = kinds.map((kind) => {
      const found = mine.flatMap((game) => game.flags).filter((f) => f.kind === kind).length;
      return mine.length ? Math.round((100 * found) / mine.length) : '-';
    });
    const count =
      mine.length === GAMES ? GAMES : mine.length ? `${mine.length} of ${GAMES}` : 'MISSING';
    console.log(`| ${deck} | ${count} | ${cells.join(' | ')} |`);
  }
}

async function compare([share, was, now]) {
  if (!now) usage();
  const load = (folder) => {
    const file = `${folder}/checks-${share}.json`;
    if (!existsSync(file)) {
      console.error(`no ${file}`);
      process.exit(1);
    }
    return JSON.parse(readFileSync(file, 'utf8'));
  };
  const [before, after] = [load(was), load(now)];
  if ([before, after].some((s) => (s.opponent ?? 'Mega Lucario') !== OPPONENT)) {
    console.error(`these games were not all against ${OPPONENT}`);
    process.exit(1);
  }
  if (before.decks.join() !== after.decks.join()) {
    console.error('these shares have different decks');
    process.exit(1);
  }
  const bundle = await bundleEntry('src/ai/tune/deckCheck.ts', 'build-checks');
  const { firstDifference } = await import(pathToFileURL(bundle).href);
  const old = new Map(before.games.map((game) => [`${game.deck}/${game.game}`, game]));
  const changes = [];
  const unread = [];
  let compared = 0;
  for (const game of after.games.sort((a, b) => a.deck.localeCompare(b.deck) || a.game - b.game)) {
    const earlier = old.get(`${game.deck}/${game.game}`);
    if (!earlier?.moves || !game.moves) {
      unread.push(`${game.deck} ${game.game}`);
      continue;
    }
    compared += 1;
    const args = [game.deck, OPPONENT, game.game, SEED, earlier.moves, game.moves];
    const found = firstDifference(...args);
    if (found) changes.push({ ...game, ...found });
  }
  const text = changes.map(
    (c) =>
      `## ${c.deck}, game ${c.game}, turn ${c.turn}, move ${c.move}: ${c.player} plays differently\n\n\`\`\`\n${c.text}\n\`\`\`\n`,
  );
  const file = `${now}/changes-${share}.md`;
  const title = `# ${changes.length} of ${compared} games changed, ${before.commit} to ${after.commit}`;
  writeFileSync(file, `${title}\n\n${text.join('\n')}`);
  if (unread.length)
    console.log(`NOT COMPARED (failed, or a file without moves): ${unread.join(', ')}`);
  console.log(`${title.slice(2)}: ${file}`);
}
