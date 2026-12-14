// Puzzles (src/ai/puzzles/): positions where the bot misplayed, kept as exact regression tests.
//
//   node scripts/puzzle.mjs save --digest <label> --lead <n> --id <id> [--note "..."]
//       The digest's lead n (see scripts/tune-digest.mjs) with its suggested answer.
//   node scripts/puzzle.mjs save --label <label> --game <i> --move <m> --id <id> --note "..." (--expect|--avoid) '<json>' [--scope move|turn]
//       Move m of game i of a self-play run (.tune/<label>.trace.jsonl). The move numbers are the digest's.
//   node scripts/puzzle.mjs save --log <exported-log.txt> --move <m> --deck <deck> --id <id> --note "..." (--expect|--avoid) '<json>'
//       An exported game (its `Replay:` line). --deck names the file it goes in (the side to move).
//   node scripts/puzzle.mjs run [--id <id>]
//       Every puzzle, open ones too: solved or not, and what the bot plays and why.
//
// A pattern names the move in card names: {"type":"Attack","attack":"Phantom Dive"}, {"type":"UseTrainer","card":"Boss's Orders"},
// {"type":"AttachEnergy","card":"Fire Energy","to":"Dreepy"}, {"type":"ResolveSearch","took":["Drakloak"]}. --expect and
// --avoid replace the digest's suggestion; --scope turn judges every move the bot makes until its turn ends.
// A saved puzzle is open (the bot still gets it wrong). Once a fix solves it, delete its "open" line: npm test then keeps it solved.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [command, ...args] = process.argv.slice(2);
const opt = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const json = (text, what) => {
  try {
    return JSON.parse(text);
  } catch {
    fail(`--${what} is not JSON: ${text}`);
  }
};
const lines = (path) =>
  readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
const slug = (deck) =>
  deck
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The decks by seat of self-play game i, as src/ai/tune/gameReplay.ts `gameDecks` deals them. */
const seats = (deck, opp, i) =>
  (i >> 1) % 2 === 0 ? { player: deck, bot: opp } : { player: opp, bot: deck };

function fromTrace(label, game, move) {
  const file = `.tune/${label}.trace.jsonl`;
  if (!existsSync(file)) fail(`no ${file}`);
  const [head, ...traces] = lines(file);
  const trace = traces.find((t) => t.i === game);
  if (!trace) fail(`no game ${game} in ${file}`);
  if (move > trace.moves.length) fail(`game ${game} has ${trace.moves.length} moves`);
  const decks = seats(head.deck, head.opp, game);
  const mover = trace.moves[move]?.player;
  return {
    seed: head.seed + game,
    decks,
    moves: trace.moves.slice(0, move),
    deck: mover ? decks[mover] : head.deck,
    source: `${label} game ${game} move ${move}`,
  };
}

function save() {
  const id = opt('id');
  if (!id) fail('--id <name> is required (unique, e.g. dragapult-boss-no-attack)');
  let base;
  let suggestion = {};
  if (opt('digest')) {
    const file = `.tune/${opt('digest')}.leads.json`;
    if (!existsSync(file)) fail(`no ${file}: run scripts/tune-digest.mjs ${opt('digest')} first`);
    const digest = JSON.parse(readFileSync(file, 'utf8'));
    const lead = digest.leads[Number(opt('lead')) - 1];
    if (!lead) fail(`the digest lists ${digest.leads.length} leads`);
    if (!lead.puzzle && !opt('move'))
      fail('this lead has no suggested puzzle: give --move and --expect or --avoid');
    suggestion = lead.puzzle ?? {};
    const move = Number(opt('move') ?? suggestion.move);
    base = fromTrace(digest.label, lead.game, move);
  } else if (opt('label')) {
    base = fromTrace(opt('label'), Number(opt('game')), Number(opt('move')));
  } else if (opt('log')) {
    const line = readFileSync(opt('log'), 'utf8')
      .split('\n')
      .find((l) => l.startsWith('Replay: '));
    if (!line) fail(`${opt('log')} has no Replay: line`);
    const replay = JSON.parse(line.slice('Replay: '.length));
    const move = Number(opt('move'));
    if (!opt('deck')) fail('--deck <deck of the side to move> is required with --log');
    base = {
      seed: replay.seed,
      options: replay.options,
      moves: replay.actions.slice(0, move),
      deck: opt('deck'),
      source: `${opt('log')} move ${move}`,
    };
  } else fail('save needs --digest, --label or --log');

  const expect = opt('expect')
    ? json(opt('expect'), 'expect')
    : opt('avoid')
      ? undefined
      : suggestion.expect;
  const avoid = opt('avoid')
    ? json(opt('avoid'), 'avoid')
    : opt('expect')
      ? undefined
      : suggestion.avoid;
  if (!expect && !avoid) fail('give --expect or --avoid: what the bot should or should not play');
  const puzzle = {
    id,
    note: opt('note') ?? suggestion.note ?? '',
    deck: base.deck,
    seed: base.seed,
    ...(base.decks ? { decks: base.decks } : { options: base.options }),
    scope: opt('scope') ?? suggestion.scope ?? 'move',
    ...(expect ? { expect } : {}),
    ...(avoid ? { avoid } : {}),
    open: true,
    added: new Date().toISOString().slice(0, 10),
    source: base.source,
    moves: base.moves,
  };
  const file = `src/ai/puzzles/${slug(base.deck)}.json`;
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  if (all.some((p) => p.id === id)) fail(`${file} already has a puzzle ${id}`);
  all.push(puzzle);
  // One line per move keeps the diffs of a puzzle file readable.
  const text = `[\n${all
    .map((p) => {
      const { moves, ...rest } = p;
      const head = JSON.stringify(rest, null, 2).slice(0, -2);
      return `${head},\n  "moves": [\n${moves.map((m) => `    ${JSON.stringify(m)}`).join(',\n')}\n  ]\n}`;
    })
    .join(',\n')}\n]\n`;
  writeFileSync(file, text);
  console.log(`saved ${id} in ${file} (open). Check it: node scripts/puzzle.mjs run --id ${id}`);
}

function run() {
  const result = spawnSync(
    'npx',
    ['vitest', 'run', 'src/ai/puzzles/puzzles.test.ts', '-t', 'puzzles report'],
    {
      env: { ...process.env, PUZZLES_REPORT: '1', ...(opt('id') ? { PUZZLE_ID: opt('id') } : {}) },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const out = (result.stdout ?? '')
    .split('\n')
    .filter((l) => l.startsWith('PUZZLE '))
    .map((l) => l.slice('PUZZLE '.length));
  if (out.length === 0) fail(`${result.stdout}\n${result.stderr}`);
  console.log(out.join('\n'));
}

if (command === 'save') save();
else if (command === 'run') run();
else fail('usage: node scripts/puzzle.mjs save ... | run [--id <id>] (see the top of this file)');
