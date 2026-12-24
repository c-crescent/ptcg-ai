// ============================================================================================================
//  AUTO-TUNE
//  Tries experiment switches (see src/ai/exp.ts) against the normal bot and tells you which ones help.
//
//  How to run it in the background:
//      nohup node scripts/auto-tune.mjs > .tune/auto.log 2>&1 &
//      tail -f .tune/auto.log          (watch progress; Ctrl+C stops watching, not the tuning)
//
//  The result is written to .tune/auto-report-<date>.md
//  Don't edit files in src/ while it runs: the games are built from your working tree.
// ============================================================================================================

// ------------------------------------------------------------------------------------------------------------
//  SETTINGS: change these at will
// ------------------------------------------------------------------------------------------------------------

const SETTINGS = {
  // The deck whose bot you are tuning.
  deck: 'Alakazam Dudunsparce',

  // The decks it plays against. Only decks with their own bot plan: the run refuses any other.
  opponents: ['Mega Excadrill', 'Mega Lucario', 'Dragapult', 'N Zoroark'],

  // The switches to try. Each entry is one variant; put several switches in one entry to try them together,
  // e.g. 'bossA,holdKadabra'.
  variants: ['bossA', 'bossB', 'bossC'],

  // Switches that are already on in the baseline (empty: the bot as it is committed).
  alwaysOn: [],

  // Games per run. 300 spots a clear change; use 1000 to confirm a small one.
  games: 300,

  // true:  after each round keep the best variant (if clearly better) and try the others on top of it again.
  // false: one round, just rank the variants.
  keepBestAndRetry: true,

  // How sure a variant must be to count as better: 2 means about 95% sure (the difference is 2 standard errors).
  confidence: 2,

  // CPU threads to play on (at most 10).
  threads: 10,
};

// The GUI (scripts/tune-gui.mjs) passes its own settings this way; they replace the ones above.
if (process.env.AUTO_TUNE_SETTINGS)
  Object.assign(SETTINGS, JSON.parse(process.env.AUTO_TUNE_SETTINGS));

// ------------------------------------------------------------------------------------------------------------
//  Below this line is the machinery; you shouldn't need to change it.
// ------------------------------------------------------------------------------------------------------------

import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { commonSeeds, loadRun, paired } from './paired.mjs';
import { requirePlans } from './planned-decks.mjs';

await requirePlans(SETTINGS.deck, ...SETTINGS.opponents);

// Emergency brake: started by the GUI, stop when the GUI server is gone (even if it was killed with no chance to
// clean up). Kills this run's whole process group: this script, tune-par and its game workers.
const WATCH_PID = Number(process.env.AUTO_TUNE_WATCH_PID);
if (WATCH_PID) {
  setInterval(() => {
    try {
      process.kill(WATCH_PID, 0);
    } catch {
      console.log(`[${new Date().toLocaleTimeString()}] The GUI server is gone: stopping.`);
      try {
        process.kill(-process.pid, 'SIGKILL');
      } catch {
        process.exit(1);
      }
    }
  }, 2000).unref();
}

const FIRST_SEED = 1000; // every run plays the same shuffled games, so the comparison is game for game

/** Turns a list of switches into one sorted, de-duplicated EXP value: ['b', 'a,b'] -> 'a,b'. */
function switchesOf(...lists) {
  const all = lists.flat().flatMap((entry) => entry.split(','));
  return [...new Set(all.map((s) => s.trim()).filter(Boolean))].sort().join(',');
}

/** A name that is safe in a file name. */
const safe = (text) => text.replace(/[^A-Za-z0-9]+/g, '_') || 'none';

/** Prints a line with the time in front. */
const say = (line) => console.log(`[${new Date().toLocaleTimeString()}] ${line}`);

/** Identifies the code being tested: the commit plus a fingerprint of uncommitted changes in src/. */
function codeVersion() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const commit = git('rev-parse', '--short', 'HEAD').trim();
  const changes = createHash('sha1')
    .update(git('diff', 'HEAD', '--', 'src'))
    .update(git('ls-files', '--others', '--exclude-standard', 'src'))
    .digest('hex')
    .slice(0, 8);
  return `${commit}-${changes}`;
}

const VERSION = codeVersion();

/** PAR_SIDE=subject: the switches are on for the deck only, not for its opponents (see tune-par.mjs). */
const ONE_SIDED = process.env.PAR_SIDE === 'subject';

/** The name of a run's files in .tune/. */
const labelOf = (switches, opponent) =>
  `auto-${VERSION}-${safe(SETTINGS.deck)}-${safe(opponent)}-${safe(switches)}-${SETTINGS.games}` +
  (ONE_SIDED && switches ? '-subject' : '');

/** What tune-par said of a run (games skipped as unchanged, among others), or null for an older run. */
function summaryOf(switches, opponent) {
  try {
    return JSON.parse(readFileSync(`.tune/${labelOf(switches, opponent)}.summary.json`, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Plays one run (the deck with these switches against one opponent) and returns the file with its games.
 * A run that was already played with the same code is reused, so a restart continues where it stopped.
 * `base`: the switches of a run it adds to (played first). Games in which the bots never read an added switch are
 * the same games, so they are copied from it, and the others replayed from it up to that read (see tune-par.mjs).
 */
function playRun(switches, opponent, base = null) {
  const label = labelOf(switches, opponent);
  const file = `.tune/${label}.jsonl`;
  if (existsSync(file)) return Promise.resolve(file);

  say(`   playing ${switches || 'baseline'} vs ${opponent} (${SETTINGS.games} games)`);
  const args = ['scripts/tune-par.mjs', SETTINGS.games, FIRST_SEED, SETTINGS.threads, label].map(
    String,
  );
  const env = { ...process.env, EXP: switches, PAR_DECK: SETTINGS.deck, PAR_OPP: opponent };
  if (base !== null) env.PAR_BASE = labelOf(base, opponent);
  else delete env.PAR_BASE;
  return new Promise((finished, failed) => {
    const child = spawn('node', args, { env, stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('close', (code) =>
      code === 0 ? finished(file) : failed(new Error(`${label} stopped with code ${code}`)),
    );
  });
}

/** Compares a variant with the baseline on every opponent. */
async function compare(baseline, variant) {
  const perOpponent = [];
  for (const opponent of SETTINGS.opponents) {
    const before = loadRun(await playRun(baseline, opponent));
    const after = loadRun(await playRun(variant, opponent, baseline));
    const skipped = summaryOf(variant, opponent)?.skipped;
    perOpponent.push({ opponent, skipped, ...paired(before, after, commonSeeds(before, after)) });
  }
  // Overall: the average change across opponents, and how uncertain that average is.
  const count = perOpponent.length;
  const change = perOpponent.reduce((sum, r) => sum + r.diff, 0) / count;
  const error = Math.sqrt(perOpponent.reduce((sum, r) => sum + r.se ** 2, 0)) / count;
  const sureness = error > 0 ? change / error : 0;
  const hurtsAMatchup = perOpponent.some((r) => r.z <= -SETTINGS.confidence);
  return { perOpponent, change, error, sureness, hurtsAMatchup };
}

/** A verdict in words. */
function verdict(result) {
  if (result.hurtsAMatchup) return 'worse in a matchup';
  if (result.sureness >= SETTINGS.confidence) return 'BETTER';
  if (result.sureness <= -SETTINGS.confidence) return 'worse';
  return 'no clear change';
}

const signed = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;

/** Plays the baseline on every opponent and writes its table: win rate overall and by turn order. */
async function baselineTable(switches) {
  write();
  write(`## Baseline: ${switches || 'the committed bot'}`);
  write();
  write('| Opponent | Win % | Going first | Going second | Turns | Prizes taken | Prizes given |');
  write('|---|---|---|---|---|---|---|');
  const rate = (games) => (100 * games.filter((g) => g.won).length) / Math.max(1, games.length);
  const mean = (games, key) =>
    games.reduce((sum, g) => sum + g[key], 0) / Math.max(1, games.length);
  let total = 0;
  for (const opponent of SETTINGS.opponents) {
    const games = [...loadRun(await playRun(switches, opponent)).values()];
    const win = rate(games);
    const error = 100 * Math.sqrt(((win / 100) * (1 - win / 100)) / games.length);
    total += win;
    write(
      `| ${opponent} | ${win.toFixed(1)}% ± ${error.toFixed(1)} | ${rate(games.filter((g) => g.first)).toFixed(1)}% | ` +
        `${rate(games.filter((g) => !g.first)).toFixed(1)}% | ${mean(games, 'turns').toFixed(1)} | ` +
        `${mean(games, 'pf').toFixed(2)} | ${mean(games, 'pa').toFixed(2)} |`,
    );
    saveReport();
  }
  write(`| **Average** | **${(total / SETTINGS.opponents.length).toFixed(1)}%** | | | | | |`);
  saveReport();
}

// ------------------------------------------------------------------------------------------------------------
//  The tuning loop
// ------------------------------------------------------------------------------------------------------------

mkdirSync('.tune', { recursive: true });
const started = Date.now();
const reportFile = `.tune/auto-report-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.md`;
const report = [];
const write = (line = '') => {
  console.log(line);
  report.push(line);
};
const saveReport = () => writeFileSync(reportFile, report.join('\n') + '\n');
say(`Report will be saved to ${reportFile}`);

write(`# Auto-tune: ${SETTINGS.deck}`);
write();
write(`- Code: ${VERSION}`);
if (ONE_SIDED) write('- Switches on for the deck only, not for its opponents (PAR_SIDE=subject)');
write(`- Opponents: ${SETTINGS.opponents.join(', ')}`);
write(`- Games per run: ${SETTINGS.games}`);
if (SETTINGS.variants.length > 0)
  write(
    `- Each variant cell: win % before → after (change ± error). Unchanged: games in which the bots never read ` +
      `the variant's switches, by opponent (not played again: the same games as the baseline's)`,
  );

let baseline = switchesOf(SETTINGS.alwaysOn);
let remaining = SETTINGS.variants.map((v) => switchesOf(v)).filter(Boolean);

// The baseline comes first in every report; with no variants, it is the whole run.
say('Baseline');
await baselineTable(baseline);

for (let round = 1; remaining.length > 0; round++) {
  write();
  write(`## Round ${round}: compared with ${baseline || 'the committed bot'}`);
  say(`Round ${round}`);

  const results = [];
  for (const variant of remaining) {
    const switches = switchesOf(baseline, variant);
    if (switches === baseline) continue; // already in the baseline
    say(` variant ${variant}`);
    results.push({ variant, ...(await compare(baseline, switches)) });
  }
  results.sort((a, b) => b.sureness - a.sureness);

  write();
  write(`| Variant | ${SETTINGS.opponents.join(' | ')} | Overall | Verdict | Unchanged |`);
  write(`|---|${SETTINGS.opponents.map(() => '---').join('|')}|---|---|---|`);
  for (const r of results) {
    const cells = r.perOpponent.map(
      (o) => `${o.a.toFixed(0)}% → ${o.b.toFixed(0)}% (${signed(o.diff)} ± ${o.se.toFixed(1)})`,
    );
    const unchanged = r.perOpponent.map((o) => o.skipped ?? '–').join(' / ');
    const never = r.perOpponent.every((o) => o.skipped === SETTINGS.games);
    write(
      `| ${r.variant} | ${cells.join(' | ')} | ${signed(r.change)} ± ${r.error.toFixed(1)} | ${verdict(r)} | ` +
        `${unchanged}${never ? ' (never read: changes nothing)' : ''} |`,
    );
  }
  saveReport();

  // The surest BETTER one (a surer one can be worse in a matchup).
  const best = results.find((r) => verdict(r) === 'BETTER');
  if (!best) break;
  // Kept for the Result even with keep-and-retry off; only the further rounds need it on.
  baseline = switchesOf(baseline, best.variant);
  if (!SETTINGS.keepBestAndRetry) break;
  write();
  write(
    `Keeping **${best.variant}** (${signed(best.change)} points overall) and trying the rest on top of it.`,
  );
  remaining = remaining.filter((v) => v !== best.variant);
}

write();
write(`## Result`);
write();
if (SETTINGS.variants.length === 0) write(`Baseline only: no switches tried.`);
else write(`Best switches: **${baseline || 'none (keep the committed bot)'}**`);
write(`Took ${Math.round((Date.now() - started) / 60000)} minutes.`);
saveReport();
say(`Report saved to ${reportFile}`);
