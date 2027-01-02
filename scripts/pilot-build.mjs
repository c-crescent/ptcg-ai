// Trains and tests a self-taught pilot for one deck: the steps of docs/ai/pilot-new-deck.md in order, stopping where a step
// says not to go on. Run again after a stop or a lost session: batches and nets that are there are kept.
//   node scripts/pilot-build.mjs "<Deck>" <prefix> [to=final]      (to: games, nets, graded, net, quick, checks, final)
// Everything goes to .tune/pilot/<prefix>_*; the report to .tune/pilot/<prefix>.log too. The final test needs the deck on trial:
// an ASC deck gets its trial file here, another deck stops before it (step 7 of the docs is by hand).
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deckPlans, requirePlans } from './planned-decks.mjs';

const STEPS = ['games', 'nets', 'graded', 'net', 'quick', 'checks', 'final'];
const [deck, prefix, ...rest] = process.argv.slice(2);
const to = rest.find((r) => r.startsWith('to='))?.slice(3) ?? 'final';
if (!deck || !/^\w+$/.test(prefix ?? '') || !STEPS.includes(to))
  throw new Error('usage: node scripts/pilot-build.mjs "<Deck>" <prefix> [to=games|nets|graded|net|quick|checks|final]');
await requirePlans(deck);
const asc = (await deckPlans()).isAscDeck(deck);
/** Every opponent equally often, from both seats, going first and second: 13 rounds of 9 opponents, or nearly 7 of 18. */
const GAMES = asc ? 468 : 486;
const dir = '.tune/pilot';
mkdirSync(dir, { recursive: true });
const say = (text) => {
  process.stdout.write(text);
  appendFileSync(`${dir}/${prefix}.log`, text);
};
const run = (command, args) =>
  new Promise((done, fail) => {
    say(`\n$ ${[command, ...args].map((a) => (/[ ()]/.test(a) ? `"${a}"` : a)).join(' ')}\n`);
    let out = '';
    const child = spawn(command, args);
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        out += chunk;
        say(String(chunk));
      });
    child.on('error', fail);
    child.on('close', (code) => (code ? fail(new Error(`${command} ${args[0]} ended with ${code}`)) : done(out)));
  });
const file = (name) => `${dir}/${prefix}_${name}.json`;
const games = async (name, count, seed, ...options) => {
  if (existsSync(`${dir}/${prefix}_${name}.jsonl`)) return;
  await run('node', ['scripts/pilot-train.mjs', `${prefix}_${name}`, String(count), String(seed), `deck=${deck}`, ...options]);
};
const fit = async (name, labels, ...options) =>
  existsSync(file(name)) ? '' : run('python3', ['scripts/pilot-fit.py', file(name), ...labels.map((l) => `${prefix}_${l}`), ...options]);
const stop = (why) => {
  say(`\nSTOPPED: ${why}\n`);
  process.exit(2);
};
const before = (step) => {
  if (STEPS.indexOf(step) > STEPS.indexOf(to)) process.exit(0);
  say(`\n== ${step} (${new Date().toISOString().slice(11, 16)} UTC)\n`);
};

before('games');
const plain = [1, 2, 3, 4, 5, 6].map((i) => `c${i}`);
for (const [i, name] of plain.entries()) await games(name, GAMES, 611000 + i * 1000, 'quick=1', 'random=0.015');
await games('b1', GAMES, 601000, 'quick=1', 'lessons=12', 'random=0.01');

before('nets');
await fit('w1', [...plain, 'b1'], '--rank', '0', '--h1', '32', '--l2', '0.3', '--epochs', '6');
await fit('m1', ['b1']);

/** Each graded batch uses the net before it to find the ends to grade. One is enough for some decks; after three, more didn't help. */
const MOST_GRADED = 3;
const grade = (i, net) =>
  games(`d${i}`, GAMES, 620000 + i * 1000, `net=${file(net)}`, `worth=${file('w1')}`, 'watch=1', 'lessons=6', 'grade=2', 'worlds=1', 'nodes=250', 'width=5', 'quick=1', 'random=0.02', 'by=0');
before('graded');
await grade(1, 'm1');

before('net');
let net = '';
for (let i = 1; ; i += 1) {
  net = `n${i}`;
  const graded = Array.from({ length: i }, (_, k) => `d${k + 1}`);
  const report = `${dir}/${prefix}_${net}.txt`;
  const fitted = await fit(net, [...plain, 'b1', ...graded], '--result', '0.3', '--grade', '1', '--h1', '64', '--l2', '0.3');
  if (fitted) writeFileSync(report, fitted);
  const lost = readFileSync(report, 'utf8').match(/held out.*worth lost ([\d.]+) points a turn \(the player ([\d.]+)/);
  if (Number(lost[1]) < 0.9 * Number(lost[2])) break;
  const why = `the net's choice of turn end is not clearly better than the old bot's (${lost[1]} against ${lost[2]} points lost a turn)`;
  if (i === MOST_GRADED) stop(`${why} after ${i} graded batches: step 4 of the docs`);
  say(`\n${why}: another graded batch\n`);
  await grade(i + 1, net);
}

/** The pilot as it plays once shipped, for batches played before it is. (Not `quick`: lines have to beat the plan as it really plays.) */
const asShipped = () => [`net=${file(net)}`, `worth=${file(net)}`, 'ahead=0', 'worlds=1', 'nodes=300', 'width=6', 'margin=0.01', 'sure=1.5'];
before('quick');
await games('q0', 144, 660000);
await games('q1', 144, 660000, ...asShipped());
const quick = await run('python3', ['scripts/pilot-compare.py', `${prefix}_q0`, `${prefix}_q1`]);
const gain = Number(quick.match(/^all .*%\s+([+-][\d.]+) ±/m)[1]);
if (gain < 3) stop(`only ${gain} points in the quick test: step 5 of the docs`);

before('checks');
await games('a1', 72, 661000, ...asShipped(), 'audit=4');
await run('python3', ['scripts/pilot-checks.py', `${prefix}_a1`]).catch(() =>
  stop('a kind of move clearly loses: leave it out of the lines (step 6 of the docs), then delete the q1 and a1 files and go on'),
);

before('final');
if (!asc) stop('put the deck on trial by hand (step 7), then play the final test (step 8)');
const packed = `src/ai/pilot/asc/${deck} (New).json`;
if (existsSync(`src/ai/pilot/asc/${deck}.json`)) stop(`${deck} has a pilot already`);
if (!existsSync(packed)) await run('python3', ['scripts/pilot-pack.py', file(net), packed]);
await games('v0', GAMES, 670000);
await games('v1', GAMES, 670000, `deck=${deck} (New)`, 'pilot=1');
await run('python3', ['scripts/pilot-compare.py', `${prefix}_v0`, `${prefix}_v1`]);
