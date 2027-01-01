// ============================================================================================================
//  TUNE GUI
//  A small page for scripts/auto-tune.mjs: pick the deck, opponents and switches, start a run, watch it.
//
//      node scripts/tune-gui.mjs          then open http://localhost:5179
//
//  The options are read from the code each time the page loads:
//    - decks from src/opponents/decks/*.txt and decks/asc/*.txt (decks without their own bot plan can't be picked)
//    - switches from every exp('name') in src/ (see src/ai/exp.ts), with the file and line they are in
//  A run logs to .tune/auto.log. Closing the page does not stop it (open the page again to see how it is going),
//  but stopping this server does:
//    - Ctrl+C, a closed terminal, a kill or a crash of the server stops the run and all its game workers;
//    - if the server dies without a chance to clean up (kill -9), the run notices within 2 seconds and stops itself.
// ============================================================================================================

import { execFileSync, spawn } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  openSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { join, relative } from 'node:path';
import { deckPlans } from './planned-decks.mjs';

const PORT = Number(process.env.PORT ?? 5179);
const LOG = '.tune/auto.log';
const PID = '.tune/auto.pid';

// ------------------------------------------------------------------------------------------------------------
//  Reading the options from the code
// ------------------------------------------------------------------------------------------------------------

/** All non-test .ts files under a folder. */
function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : [];
  });
}

/** The decks, and whether each has its own bot plan. */
async function readDecks() {
  const { hasCustomPlan } = await deckPlans();
  return ['src/opponents/decks', 'src/opponents/decks/asc']
    .flatMap((dir) => readdirSync(dir))
    .filter((name) => name.endsWith('.txt'))
    .map((name) => name.slice(0, -4))
    .sort()
    .map((name) => ({ name, custom: hasCustomPlan(name) }));
}

/** Every experiment switch: its name, where it is, the line around it, and the deck of the file it is in. */
function readSwitches() {
  const found = new Map();
  for (const file of sourceFiles('src')) {
    const text = readFileSync(file, 'utf8');
    // exp.ts defines the switches, and its comments mention exp('name') as an example.
    if (!text.includes('exp(') || file.endsWith(join('ai', 'exp.ts'))) continue;
    // (Up to the matching quote: "Rocket's Honchkrow" holds an apostrophe.)
    const deck = text.match(/deck:\s*(['"])(.+?)\1/)?.[2] ?? '';
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // a mention in a comment is not a switch
      for (const match of line.matchAll(/\bexp\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)/g)) {
        const name = match[1];
        if (found.has(name)) continue;
        // The `//` comment on the line just above explains the switch: a comment line of its own, or one that ends
        // the line above (as in a ternary chain: `: // what the next switch does`). Only that one line, so a longer
        // comment above it (the rule's own history) isn't mixed in.
        const above = i > 0 ? (lines[i - 1].match(/\/\/\s*(.+)$/)?.[1] ?? '') : '';
        const notes = above ? [above.trim()] : [];
        found.set(name, {
          name,
          deck,
          file: relative('.', file),
          line: i + 1,
          code: [line, lines[i + 1] ?? '']
            .map((l) => l.trim())
            .join(' ')
            .slice(0, 160),
          note: notes.join(' '),
        });
      }
    });
  }
  return [...found.values()].sort(
    (a, b) => a.deck.localeCompare(b.deck) || a.name.localeCompare(b.name),
  );
}

/** The defaults: the SETTINGS block of auto-tune.mjs, read as text so the two never disagree. */
function readDefaults() {
  const text = readFileSync('scripts/auto-tune.mjs', 'utf8');
  const value = (key) => text.match(new RegExp(`\\n\\s*${key}:\\s*([^\\n]+?),\\s*(//.*)?\\n`))?.[1];
  const list = (key) => [...(value(key) ?? '').matchAll(/'([^']*)'/g)].map((m) => m[1]);
  return {
    deck: (value('deck') ?? "''").replace(/^'|'$/g, ''),
    opponents: list('opponents'),
    variants: list('variants'),
    alwaysOn: list('alwaysOn'),
    games: Number(value('games') ?? 300),
    keepBestAndRetry: value('keepBestAndRetry') !== 'false',
    confidence: Number(value('confidence') ?? 2),
    threads: Number(value('threads') ?? 10),
  };
}

// ------------------------------------------------------------------------------------------------------------
//  Running auto-tune
// ------------------------------------------------------------------------------------------------------------

/** The run this server started, while it goes: the only one that is stopped when the server stops. */
let ownRun = null;

/** Whether this process is an auto-tune run. (After a crash or a restart the number may be another program's.) */
function isAutoTune(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    return execFileSync('ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).includes(
      'scripts/auto-tune.mjs',
    );
  } catch {
    return false; // no such process
  }
}

/** The process id of the run in progress, if one is. */
function runningPid() {
  if (!existsSync(PID)) return null;
  const pid = Number(readFileSync(PID, 'utf8'));
  if (isAutoTune(pid)) return pid;
  unlinkSync(PID);
  return null;
}

/** Checks what the page sent and turns it into auto-tune settings, or throws with the reason. */
async function validate(body) {
  // (Only decks with their own bot plan: auto-tune refuses the others.)
  const decks = (await readDecks()).filter((d) => d.custom).map((d) => d.name);
  const switchList = /^[A-Za-z0-9_]+(,[A-Za-z0-9_]+)*$/;
  const number = (value, min, max, what) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max)
      throw new Error(`${what} must be between ${min} and ${max}`);
    return n;
  };
  if (!decks.includes(body.deck)) throw new Error('Pick a deck that has its own bot plan');
  const opponents = (body.opponents ?? []).filter((o) => decks.includes(o));
  if (opponents.length === 0) throw new Error('Pick at least one opponent');
  const variants = [
    ...new Set((body.variants ?? []).map((v) => String(v).replace(/\s+/g, '')).filter(Boolean)),
  ];
  const bad = [...variants, ...(body.alwaysOn ?? [])].find((v) => !switchList.test(v));
  if (bad) throw new Error(`"${bad}" is not a switch name (letters, digits, _; commas to combine)`);
  return {
    deck: body.deck,
    opponents,
    variants,
    alwaysOn: body.alwaysOn ?? [],
    games: Math.round(number(body.games, 10, 5000, 'Games')),
    keepBestAndRetry: !!body.keepBestAndRetry,
    confidence: number(body.confidence, 0.5, 5, 'Confidence'),
    threads: Math.round(number(body.threads, 1, 10, 'Threads')),
  };
}

function start(settings) {
  if (runningPid()) throw new Error('A run is already going');
  const out = openSync(LOG, 'w');
  const child = spawn('node', ['scripts/auto-tune.mjs'], {
    detached: true,
    stdio: ['ignore', out, out],
    // AUTO_TUNE_WATCH_PID: auto-tune checks this process is alive and stops itself when it is not.
    env: {
      ...process.env,
      AUTO_TUNE_SETTINGS: JSON.stringify(settings),
      AUTO_TUNE_WATCH_PID: String(process.pid),
    },
  });
  writeFileSync(PID, String(child.pid));
  ownRun = child.pid;
  child.on('exit', () => (ownRun = null));
  child.unref();
}

/** Sends a signal to the run's whole process group (auto-tune, tune-par and its workers); false if it is gone. */
function signalRun(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    try {
      process.kill(pid, signal);
      return true;
    } catch {
      return false;
    }
  }
}

/** Stops the run: asks politely, and kills it outright if it is still there 3 seconds later. */
function stop(why = 'Stopped from the GUI.') {
  const pid = runningPid();
  if (!pid) return;
  signalRun(pid, 'SIGTERM');
  setTimeout(() => signalRun(pid, 'SIGKILL'), 3000).unref();
  unlinkSync(PID);
  appendFileSync(LOG, `\n[${new Date().toLocaleTimeString()}] ${why}\n`);
}

// ------------------------------------------------------------------------------------------------------------
//  Emergency brakes: when this server stops, for any reason it can catch, the run stops with it.
// ------------------------------------------------------------------------------------------------------------

let shuttingDown = false;
function shutDown(why, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  const pid = ownRun;
  if (pid) {
    console.log(`\n${why}: stopping the tuning run.`);
    stop(`${why}: the GUI server stopped, so the run was stopped.`);
    // Give the run a moment to end on SIGTERM, then make sure.
    setTimeout(() => {
      signalRun(pid, 'SIGKILL');
      process.exit(code);
    }, 1500);
  } else process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => shutDown(signal));
process.on('uncaughtException', (error) => {
  console.error(error);
  shutDown('Server error', 1);
});
// Last resort, on any other exit: no time to wait, kill at once.
process.on('exit', () => {
  if (ownRun) signalRun(ownRun, 'SIGKILL');
});

function status() {
  const log = existsSync(LOG) ? readFileSync(LOG, 'utf8') : '';
  const report = log.match(/Report will be saved to (\S+)/)?.[1];
  return {
    running: runningPid() !== null,
    log: log.split('\n').slice(-300).join('\n'),
    report:
      report && existsSync(report) ? { name: report, text: readFileSync(report, 'utf8') } : null,
  };
}

function reports() {
  return readdirSync('.tune')
    .filter((name) => /^auto-report-.*\.md$/.test(name))
    .sort()
    .reverse();
}

/** The reports with what the list shows: the deck, the opponents, the games, the best switches. */
function reportList() {
  return reports().map((name) => {
    const text = readFileSync(join('.tune', name), 'utf8');
    return {
      name,
      deck: text.match(/^# Auto-tune: (.+)$/m)?.[1] ?? '',
      opponents: text.match(/^- Opponents: (.+)$/m)?.[1] ?? '',
      games: text.match(/^- Games per run: (\d+)/m)?.[1] ?? '',
      best: /^Baseline only/m.test(text)
        ? 'baseline only'
        : (text.match(/^Best switches: \*\*(.+)\*\*/m)?.[1] ?? null),
    };
  });
}

/** Deletes one report, or all of them; never the one a run in progress is writing. */
function clearReports(name) {
  const writing = runningPid() ? status().report?.name.replace('.tune/', '') : null;
  const doomed = name ? [name].filter((n) => reports().includes(n)) : reports();
  let deleted = 0;
  for (const n of doomed) {
    if (n === writing) continue;
    unlinkSync(join('.tune', n));
    deleted++;
  }
  return { deleted, kept: writing && doomed.includes(writing) ? writing : null };
}

// ------------------------------------------------------------------------------------------------------------
//  The server
// ------------------------------------------------------------------------------------------------------------

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

const readBody = (req) =>
  new Promise((done, fail) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('error', fail);
    req.on('end', () => {
      try {
        done(data ? JSON.parse(data) : {});
      } catch (error) {
        fail(error);
      }
    });
  });

/** A browser names the page a POST comes from: only this one may start or stop runs and delete reports. */
const OWN_ORIGINS = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    const { origin } = req.headers;
    if (req.method === 'POST' && origin !== undefined && !OWN_ORIGINS.includes(origin))
      return send(res, 403, { error: 'Not allowed from another page' });
    if (url.pathname === '/') return send(res, 200, PAGE, 'text/html; charset=utf-8');
    if (url.pathname === '/api/options')
      return send(res, 200, {
        decks: await readDecks(),
        switches: readSwitches(),
        defaults: readDefaults(),
      });
    if (url.pathname === '/api/status') return send(res, 200, status());
    if (url.pathname === '/api/reports') return send(res, 200, reportList());
    if (url.pathname === '/api/reports/clear' && req.method === 'POST')
      return send(res, 200, clearReports((await readBody(req)).name));
    if (url.pathname === '/api/report') {
      const name = url.searchParams.get('name') ?? '';
      if (!reports().includes(name)) return send(res, 404, { error: 'No such report' });
      return send(res, 200, { name, text: readFileSync(join('.tune', name), 'utf8') });
    }
    if (url.pathname === '/api/start' && req.method === 'POST') {
      start(await validate(await readBody(req)));
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/stop' && req.method === 'POST') {
      stop();
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
  } catch (error) {
    send(res, 400, { error: error.message });
  }
});
server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${PORT} is in use: the tune GUI is probably open already, at http://localhost:${PORT}`);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () =>
  console.log(`Tune GUI: http://localhost:${PORT}  (Ctrl+C closes it and stops any run)`),
);

// ------------------------------------------------------------------------------------------------------------
//  The page
// ------------------------------------------------------------------------------------------------------------

const PAGE = /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Auto-tune</title>
<style>
  :root { --bg:#f3f4f7; --card:#fff; --ink:#1d2330; --muted:#6b7280; --line:#e3e6eb; --soft:#f6f7f9; --accent:#2f6fde; --accent-soft:#e8effc; --good:#1a8a4a; --bad:#c23b3b; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111418; --card:#1b1f26; --ink:#e6e8eb; --muted:#9aa3ae; --line:#2c323b; --soft:#161a20; --accent:#6c9cff; --accent-soft:#22304a; --good:#4cc47e; --bad:#ef6b6b; } }
  * { box-sizing: border-box; }
  html, body { height:100%; }
  body { margin:0; font:14px/1.45 system-ui, sans-serif; background:var(--bg); color:var(--ink); display:flex; flex-direction:column; }

  /* Top bar: always visible, holds the run controls. */
  header { display:flex; align-items:center; gap:16px; padding:10px 20px; background:var(--card); border-bottom:1px solid var(--line); position:sticky; top:0; z-index:2; }
  header h1 { margin:0; font-size:17px; }
  .pill { padding:2px 10px; border-radius:999px; font-size:12px; font-weight:600; background:var(--soft); color:var(--muted); border:1px solid var(--line); }
  .pill.running { background:var(--accent-soft); color:var(--accent); border-color:transparent; }
  .pill.running::before { content:''; display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--accent); margin-right:6px; vertical-align:1px; animation:pulse 1.2s infinite; }
  @keyframes pulse { 50% { opacity:.3; } }
  #summary { color:var(--muted); font-size:13px; flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #error { color:var(--bad); font-weight:600; }

  /* Main grid: settings | switches | log on top, reports across the bottom. The top row is as tall as the settings;
     the switch list and the log scroll inside it (contain:size keeps them from stretching the row). */
  main { flex:1; display:grid; gap:14px; padding:14px 20px 20px;
         grid-template-columns: minmax(300px, 360px) minmax(520px, 1.6fr) minmax(360px, 1fr); align-content:start; }
  section { background:var(--card); border:1px solid var(--line); border-radius:10px; display:flex; flex-direction:column; min-height:0; min-width:0; }
  section > h2 { margin:0; padding:11px 14px; font-size:14px; border-bottom:1px solid var(--line); display:flex; align-items:center; gap:10px; }
  section > h2 .grow { flex:1; }
  .body { padding:12px 14px; overflow:auto; flex:1; min-height:0; }
  #swBody, #log { contain:size; min-height:320px; }
  #reportsPanel { grid-column:1 / -1; }
  /* Laptop widths: the log goes under settings and switches, as a short strip. */
  @media (max-width: 1600px) {
    main { grid-template-columns: minmax(300px, 340px) 1fr; }
    #logPanel { grid-column:1 / -1; }
    #log { min-height:180px; }
  }
  @media (max-width: 900px) {
    main { grid-template-columns: 1fr; }
    #swBody { min-height:420px; }
  }

  .field { margin-bottom:14px; }
  .label { display:block; font-weight:600; margin-bottom:4px; }
  small, .hint { color:var(--muted); font-size:12px; }
  select, input[type=number], textarea { width:100%; padding:6px 8px; border:1px solid var(--line); border-radius:6px; background:var(--soft); color:var(--ink); font:inherit; }
  textarea { font-family:ui-monospace, monospace; font-size:13px; resize:vertical; }
  .nums { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; }
  .checks { display:grid; grid-template-columns:1fr 1fr; gap:0 10px; margin-top:4px; }
  .checks label, .check { display:flex; gap:6px; align-items:center; padding:2px 0; cursor:pointer; }
  .muted { color:var(--muted); }
  .linkish { background:none; border:none; color:var(--accent); padding:0; font-size:12px; font-weight:500; cursor:pointer; }

  button { padding:6px 14px; border-radius:6px; border:1px solid var(--accent); background:var(--accent); color:#fff; font:inherit; font-weight:600; cursor:pointer; white-space:nowrap; }
  button.secondary { background:transparent; color:var(--accent); }
  button.danger { background:transparent; color:var(--bad); border-color:var(--bad); }
  button.small { padding:2px 9px; font-size:12px; }
  button:disabled { opacity:.45; cursor:default; }

  /* Switch table: one wide row per switch. */
  table { border-collapse:collapse; width:100%; }
  .sw th { position:sticky; top:-12px; background:var(--card); font-size:12px; color:var(--muted); font-weight:600; text-align:left; padding:6px 8px; border-bottom:1px solid var(--line); }
  .sw td { padding:8px; border-bottom:1px solid var(--line); vertical-align:top; }
  .sw .name { font-family:ui-monospace, monospace; font-weight:700; white-space:nowrap; }
  .sw .where, .sw code { font-family:ui-monospace, monospace; font-size:12px; color:var(--muted); }
  .sw code { display:block; margin-top:3px; white-space:pre-wrap; word-break:break-word; }
  .sw tr.try { background:var(--accent-soft); }
  .seg { display:inline-flex; border:1px solid var(--line); border-radius:6px; overflow:hidden; }
  .seg button { border:none; border-radius:0; background:transparent; color:var(--ink); font-weight:500; padding:3px 10px; font-size:12px; }
  .seg button + button { border-left:1px solid var(--line); }
  .seg button.on { background:var(--accent); color:#fff; }
  .seg button.on.always { background:var(--good); }

  pre#log { margin:0; padding:12px 14px; font-size:12px; line-height:1.5; white-space:pre-wrap; overflow:auto; flex:1; background:var(--soft); border-radius:0 0 10px 10px; }

  /* Reports: list on the left, the open report on the right. */
  .reports { display:grid; grid-template-columns: minmax(280px, 360px) 1fr; flex:1; min-height:0; }
  #reportList { border-right:1px solid var(--line); overflow:auto; max-height:60vh; }
  .ritem { padding:9px 14px; border-bottom:1px solid var(--line); cursor:pointer; display:grid; grid-template-columns:1fr auto; gap:2px 8px; }
  .ritem:hover { background:var(--soft); }
  .ritem.sel { background:var(--accent-soft); }
  .ritem .deck { font-weight:600; }
  .ritem .meta { grid-column:1; font-size:12px; color:var(--muted); }
  .ritem .del { grid-row:1 / span 3; grid-column:2; align-self:center; visibility:hidden; }
  .ritem:hover .del { visibility:visible; }
  .best { font-size:12px; }
  #report { padding:12px 18px; overflow:auto; max-height:60vh; }
  #report h1 { font-size:16px; margin:0 0 6px; } #report h2 { font-size:14px; margin:16px 0 6px; } #report p { margin:6px 0; }
  #report .facts { display:flex; flex-wrap:wrap; gap:4px 18px; color:var(--muted); font-size:13px; }
  #report table th, #report table td { text-align:left; padding:6px 10px; border-bottom:1px solid var(--line); font-variant-numeric:tabular-nums; white-space:nowrap; }
  #report table th { font-size:12px; color:var(--muted); }
  .BETTER { color:var(--good); font-weight:700; }
  .worse { color:var(--bad); font-weight:600; }
  .empty { color:var(--muted); padding:16px; }
</style>
</head>
<body>
<header>
  <h1>Auto-tune</h1>
  <span id="state" class="pill">…</span>
  <span id="summary"></span>
  <span id="error"></span>
  <button id="start">▶ Start</button>
  <button id="stop" class="danger">■ Stop</button>
</header>

<main>
  <section>
    <h2>Settings</h2>
    <div class="body">
      <div class="field"><span class="label">Deck to tune</span><select id="deck"></select></div>

      <div class="field"><span class="label">Opponents
        <button class="linkish" id="oppPlan">plans only</button> · <button class="linkish" id="oppNone">none</button></span>
        <div class="checks" id="opponents"></div>
        <small>Greyed: no bot plan of its own, results mean little.</small>
      </div>

      <div class="field nums">
        <label><span class="label">Games</span><input type="number" id="games" min="10" max="5000" step="50"></label>
        <label><span class="label">Confidence</span><input type="number" id="confidence" min="0.5" max="5" step="0.5"></label>
        <label><span class="label">Threads</span><input type="number" id="threads" min="1" max="10"></label>
      </div>
      <small style="display:block;margin:-8px 0 12px">300 games spots a clear change, 1000 confirms a small one. Confidence 2 ≈ 95% sure.</small>

      <label class="check field"><input type="checkbox" id="keep"> Keep the best variant and try the rest on top of it</label>

      <div class="field"><span class="label">Combined variants</span>
        <textarea id="combos" rows="3" placeholder="bossA,holdKadabra"></textarea>
        <small>One per line; commas try switches together.</small>
      </div>
    </div>
  </section>

  <section>
    <h2>Switches <span class="hint" id="swCount"></span><span class="grow"></span>
      <label class="check hint"><input type="checkbox" id="allDecks"> other decks' too</label>
      <button class="small secondary" id="allTry">all Try</button>
      <button class="small secondary" id="allOff">all Off</button></h2>
    <div class="body" id="swBody">
      <table class="sw">
        <thead><tr><th>Switch</th><th>Mode</th><th>What it does</th><th>Where</th></tr></thead>
        <tbody id="switches"></tbody>
      </table>
      <small style="display:block;margin-top:8px"><b>Try</b>: tested as its own variant. <b>Always on</b>: on in the baseline and every variant. Found from <code>exp('…')</code> in src/; add one to a strategy file and reload.</small>
    </div>
  </section>

  <section id="logPanel">
    <h2>Log<span class="grow"></span><span class="hint">.tune/auto.log</span></h2>
    <pre id="log"></pre>
  </section>

  <section id="reportsPanel">
    <h2>Reports <span class="hint" id="rCount"></span><span class="grow"></span>
      <button class="small danger" id="clearAll">Clear all reports</button></h2>
    <div class="reports">
      <div id="reportList"></div>
      <div id="report"><div class="empty">No report yet.</div></div>
    </div>
  </section>
</main>

<script>
const $ = (id) => document.getElementById(id);
const api = async (path, body) => {
  const res = await fetch(path, body ? { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) } : {});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

let options, mode = {};   // mode[switch] = 'off' | 'try' | 'on'
const SAVED = 'autoTuneSettings';
const MODES = { off:'Off', try:'Try', on:'Always on' };

// ---------- Settings ----------

function renderOpponents(selected) {
  const deck = $('deck').value;
  $('opponents').innerHTML = options.decks.filter((d) => d.name !== deck).map((d) =>
    '<label class="' + (d.custom ? '' : 'muted') + '" title="' + (d.custom ? '' : 'No bot plan of its own, so it is never tested') + '"><input type="checkbox" value="' + esc(d.name) + '"' +
    (!d.custom ? ' disabled' : selected.includes(d.name) ? ' checked' : '') + '> ' + esc(d.name) + '</label>').join('');
}
const planOpponents = () => options.decks.filter((x) => x.custom && x.name !== $('deck').value).map((x) => x.name);

function shownSwitches() {
  const deck = $('deck').value;
  return options.switches.filter((s) => $('allDecks').checked || !s.deck || s.deck === deck);
}

function renderSwitches() {
  const deck = $('deck').value;
  const shown = shownSwitches();
  const trying = shown.filter((s) => mode[s.name] === 'try').length;
  $('swCount').textContent = shown.length ? shown.length + ' found, ' + trying + ' to try' : '';
  $('switches').innerHTML = shown.length ? shown.map((s) => {
    const m = mode[s.name] ?? 'off';
    return '<tr class="' + m + '"><td class="name">' + esc(s.name) + '</td>' +
      '<td><div class="seg">' + Object.keys(MODES).map((k) =>
        '<button data-sw="' + esc(s.name) + '" data-mode="' + k + '" class="' + (k === m ? 'on' : '') + (k === 'on' ? ' always' : '') + '">' + MODES[k] + '</button>').join('') + '</div></td>' +
      '<td>' + (s.note ? esc(s.note) : '<span class="muted">No comment above it</span>') + '<code>' + esc(s.code) + '</code></td>' +
      '<td class="where">' + esc(s.file.replace('src/ai/strategy/', '')) + ':' + s.line + (s.deck && s.deck !== deck ? '<br>' + esc(s.deck) : '') + '</td></tr>';
  }).join('')
    : '<tr><td colspan="4" class="empty">No switches for this deck yet. Add <code style="display:inline">exp(\\'name\\')</code> in its strategy file and reload.</td></tr>';
  document.querySelectorAll('[data-sw]').forEach((el) => el.onclick = () => { mode[el.dataset.sw] = el.dataset.mode; renderSwitches(); save(); });
}

function current() {
  const tried = Object.keys(mode).filter((k) => mode[k] === 'try');
  const combos = $('combos').value.split('\\n').map((s) => s.trim()).filter(Boolean);
  return {
    deck: $('deck').value,
    opponents: [...document.querySelectorAll('#opponents input:checked')].map((el) => el.value),
    variants: [...tried, ...combos],
    alwaysOn: Object.keys(mode).filter((k) => mode[k] === 'on'),
    games: $('games').value, confidence: $('confidence').value, threads: $('threads').value,
    keepBestAndRetry: $('keep').checked,
    combos: $('combos').value, mode, allDecks: $('allDecks').checked,
  };
}
function save() {
  localStorage.setItem(SAVED, JSON.stringify(current()));
  const c = current();
  $('summary').textContent = c.deck + ' vs ' + (c.opponents.length || 'no') + ' opponent' + (c.opponents.length === 1 ? '' : 's') + ' · ' +
    (c.variants.length ? c.variants.length + ' variant' + (c.variants.length === 1 ? '' : 's') : 'baseline only') +
    ' · ' + c.games + ' games' + (c.alwaysOn.length ? ' · always on: ' + c.alwaysOn.join(', ') : '');
  // No switch to try: the run plays the baseline alone.
  $('start').textContent = c.variants.length ? '▶ Start' : '▶ Run baseline';
}

async function init() {
  options = await api('/api/options');
  const d = options.defaults;
  const s = JSON.parse(localStorage.getItem(SAVED) || 'null');
  const known = new Set(options.switches.map((x) => x.name));
  if (s) mode = Object.fromEntries(Object.entries(s.mode || {}).filter(([k]) => known.has(k)));
  else { d.variants.forEach((v) => known.has(v) && (mode[v] = 'try')); d.alwaysOn.forEach((v) => (mode[v] = 'on')); }

  $('deck').innerHTML = options.decks.map((x) => '<option' + (x.custom ? '' : ' class="muted" disabled') + '>' + esc(x.name) + '</option>').join('');
  $('deck').value = options.decks.some((x) => x.custom && x.name === s?.deck) ? s.deck : d.deck;
  $('games').value = s?.games ?? d.games;
  $('confidence').value = s?.confidence ?? d.confidence;
  $('threads').value = s?.threads ?? d.threads;
  $('keep').checked = s?.keepBestAndRetry ?? d.keepBestAndRetry;
  $('combos').value = s?.combos ?? d.variants.filter((v) => v.includes(',')).join('\\n');
  $('allDecks').checked = s?.allDecks ?? false;
  renderOpponents(s?.opponents ?? (d.opponents.length ? d.opponents : planOpponents()));
  renderSwitches();
  save();

  $('deck').onchange = () => { renderOpponents(planOpponents()); renderSwitches(); save(); };
  $('allDecks').onchange = () => { renderSwitches(); save(); };
  $('oppPlan').onclick = () => { renderOpponents(planOpponents()); save(); };
  $('oppNone').onclick = () => { renderOpponents([]); save(); };
  $('allTry').onclick = () => { shownSwitches().forEach((s) => (mode[s.name] = 'try')); renderSwitches(); save(); };
  $('allOff').onclick = () => { shownSwitches().forEach((s) => (mode[s.name] = 'off')); renderSwitches(); save(); };
  ['games','confidence','threads','keep','combos'].forEach((id) => { $(id).onchange = save; $(id).oninput = save; });
  $('opponents').onchange = save;

  $('start').onclick = async () => {
    $('error').textContent = '';
    try { await api('/api/start', current()); following = true; refresh(); } catch (e) { $('error').textContent = e.message; }
  };
  $('stop').onclick = async () => { if (confirm('Stop the run? Finished runs stay cached.')) { await api('/api/stop', {}); refresh(); } };
  $('clearAll').onclick = async () => {
    if (!confirm('Delete all ' + reportCount + ' reports? The cached games stay, so a rerun is quick.')) return;
    const r = await api('/api/reports/clear', {});
    selected = null; $('report').innerHTML = '<div class="empty">No report yet.</div>';
    if (r.kept) $('error').textContent = 'Kept the report the current run is writing.';
    refresh();
  };
  await refresh();
  setInterval(refresh, 2000);
}

// ---------- Reports ----------

/** A small Markdown renderer for the report: headings, tables, bold, list items. */
function markdown(text) {
  const inline = (s) => esc(s).replace(/\\*\\*(.+?)\\*\\*/g, '<b>$1</b>')
    .replace(/\\b(BETTER)\\b/g, '<span class="BETTER">$1</span>').replace(/\\b(worse( in a matchup)?)\\b/g, '<span class="worse">$1</span>');
  const out = []; let table = null, facts = null;
  for (const line of text.split('\\n')) {
    if (line.startsWith('|')) {
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^-+$/.test(c))) continue;
      if (!table) { table = []; out.push(table); table.head = cells; } else table.push(cells);
      continue;
    }
    table = null;
    if (line.startsWith('- ')) { if (!facts) { facts = []; out.push(facts); facts.facts = true; } facts.push(line.slice(2)); continue; }
    facts = null;
    if (line.startsWith('## ')) out.push('<h2>' + inline(line.slice(3)) + '</h2>');
    else if (line.startsWith('# ')) out.push('<h1>' + inline(line.slice(2)) + '</h1>');
    else if (line.trim()) out.push('<p>' + inline(line) + '</p>');
  }
  return out.map((x) => !Array.isArray(x) ? x
    : x.facts ? '<div class="facts">' + x.map((f) => '<span>' + inline(f) + '</span>').join('') + '</div>'
    : '<table><tr>' + x.head.map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr>' +
      x.map((r) => '<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</table>').join('');
}

/** 'auto-report-2026-12-03T12-50-07.md' -> the local date and time it was started. */
function when(name) {
  const m = name.match(/(\\d{4})-(\\d\\d)-(\\d\\d)T(\\d\\d)-(\\d\\d)-(\\d\\d)/);
  if (!m) return name;
  const t = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  return t.toLocaleDateString(undefined, { month:'short', day:'numeric' }) + ' ' + t.toLocaleTimeString(undefined, { hour:'2-digit', minute:'2-digit' });
}

let selected = null, following = false, reportCount = 0, lastList = '', writing = null;

function renderList(list) {
  reportCount = list.length;
  $('rCount').textContent = list.length ? list.length + ' saved in .tune/' : '';
  $('clearAll').disabled = list.length === 0;
  $('reportList').innerHTML = list.length ? list.map((r) =>
    '<div class="ritem' + (r.name === selected ? ' sel' : '') + '" data-name="' + esc(r.name) + '">' +
      '<span class="deck">' + esc(r.deck || '?') + '</span>' +
      (r.name === writing ? '' : '<button class="small danger del" data-del="' + esc(r.name) + '" title="Delete this report">Delete</button>') +
      '<span class="meta">' + when(r.name) + ' · ' + esc(r.games) + ' games · vs ' + esc(r.opponents) + '</span>' +
      '<span class="meta best">' + (r.name === writing ? '<b>running…</b>' : r.best == null ? 'stopped before the end'
        : 'Best: <b>' + esc(r.best) + '</b>') + '</span></div>').join('')
    : '<div class="empty">No reports.</div>';
  document.querySelectorAll('.ritem').forEach((el) => el.onclick = () => { selected = el.dataset.name; following = false; showSelected(); renderList(list); });
  document.querySelectorAll('[data-del]').forEach((el) => el.onclick = async (e) => {
    e.stopPropagation();
    await api('/api/reports/clear', { name: el.dataset.del });
    if (selected === el.dataset.del) { selected = null; $('report').innerHTML = '<div class="empty">Report deleted.</div>'; }
    refresh();
  });
}

async function showSelected() {
  if (!selected) return;
  try { $('report').innerHTML = markdown((await api('/api/report?name=' + encodeURIComponent(selected))).text); }
  catch { $('report').innerHTML = '<div class="empty">Report not found.</div>'; }
}

// ---------- Status ----------

async function refresh() {
  const st = await api('/api/status');
  $('state').textContent = st.running ? 'running' : 'idle';
  $('state').className = 'pill' + (st.running ? ' running' : '');
  $('start').disabled = st.running; $('stop').disabled = !st.running;
  const log = $('log');
  const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 5;
  log.textContent = st.log || 'Nothing run yet.';
  if (atBottom) log.scrollTop = log.scrollHeight;

  writing = st.running && st.report ? st.report.name.replace('.tune/', '') : null;
  const list = await api('/api/reports');
  if (!selected && list.length) selected = list[0].name;
  if (writing && following) selected = writing;
  const key = JSON.stringify(list) + writing + selected;
  if (key !== lastList) { lastList = key; renderList(list); showSelected(); }
  else if (writing && selected === writing) $('report').innerHTML = markdown(st.report.text);
}

init().catch((e) => { $('error').textContent = e.message; });
</script>
</body>
</html>`;
