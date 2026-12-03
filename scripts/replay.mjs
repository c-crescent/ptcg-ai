// Plays back a game exported from the board ("Export log": the file ends with a `Replay:` line) up to a turn, and
// shows what the current bot does from there.
//   node scripts/replay.mjs <exported-log.txt> [turn] [--no-play]
// The turn is the log's turn number; left out, the whole game is replayed.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--'));
const turn = args.filter((arg) => !arg.startsWith('--'))[1];
if (!file) {
  console.error('usage: node scripts/replay.mjs <exported-log.txt> [turn] [--no-play]');
  process.exit(1);
}
const line = readFileSync(file, 'utf8')
  .split('\n')
  .find((l) => l.startsWith('Replay: '));
if (!line) {
  console.error(`${file} has no Replay: line (exported before replays were recorded?)`);
  process.exit(1);
}
const result = spawnSync('npx', ['vitest', 'run', 'src/ai/tune/replay.test.ts'], {
  env: {
    ...process.env,
    REPLAY_JSON: line.slice('Replay: '.length),
    ...(turn ? { REPLAY_TURN: turn } : {}),
    REPLAY_PLAY: args.includes('--no-play') ? '0' : '1',
  },
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const out = (result.stdout ?? '')
  .split('\n')
  .filter((l) => l.startsWith('REPLAY '))
  .map((l) => l.slice('REPLAY '.length));
if (out.length === 0) {
  console.error(result.stdout, result.stderr);
  process.exit(1);
}
console.log(out.join('\n'));
