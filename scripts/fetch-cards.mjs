// Fetches card data from Limitless' JSON endpoint and stores it in SQLite.
// Endpoint: GET https://limitlesstcg.com/api/cards/{set}/{number}
// Input: docs/reference/tcgmasters-card-list.tsv
// Output: data/cards.db (SQLite), data/cards.json (array), data/cards.failures.json
//
// Run: node scripts/fetch-cards.mjs
import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const TSV_PATH = path.join(ROOT, 'docs/reference/tcgmasters-card-list.tsv');
const OUT_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(OUT_DIR, 'cards.db');
const JSON_PATH = path.join(OUT_DIR, 'cards.json');
const FAIL_PATH = path.join(OUT_DIR, 'cards.failures.json');
const BASE = 'https://limitlesstcg.com/api/cards';
const CONCURRENCY = 4;
const DELAY_MS = 90;
const RETRIES = 3;
const UA = 'ptcg-ai-local-cache/0.1 (non-commercial research; respectful fetch)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseTsv(text) {
  return text
    .split('\n')
    .slice(1)
    .map((line) => line.replace(/\r$/, ''))
    .filter(Boolean)
    .map((line) => {
      const [name, set, number] = line.split('\t');
      return name && set && number ? { name, set, number } : null;
    })
    .filter(Boolean);
}

function attacksOf(data) {
  const attacks = [];
  for (let i = 1; i <= 4; i += 1) {
    const name = data[`a${i}_name`];
    if (!name) continue;
    attacks.push({
      name,
      cost: data[`a${i}_cost`] ?? null,
      damage: data[`a${i}_dmg`] ?? null,
      effect: data[`a${i}_effect`] ?? null,
    });
  }
  return attacks;
}

function imageUrl(set, number) {
  const padded = String(number).padStart(3, '0');
  return `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/${set}/${set}_${padded}_R_EN.png`;
}

async function fetchCard(set, number) {
  const url = `${BASE}/${encodeURIComponent(set)}/${encodeURIComponent(number)}`;
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
      });
      if (res.status === 429 || res.status >= 500) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${res.status}` };
      if (!contentType.includes('json')) {
        return { ok: false, status: res.status, reason: `non-json (${contentType.split(';')[0]})` };
      }
      return { ok: true, data: await res.json() };
    } catch (error) {
      if (attempt === RETRIES) return { ok: false, status: 0, reason: String(error) };
      await sleep(600 * (attempt + 1));
    }
  }
  return { ok: false, status: 0, reason: 'retries exhausted' };
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const entries = parseTsv(await readFile(TSV_PATH, 'utf8'));
  console.log(`Loaded ${entries.length} card references from ${path.relative(ROOT, TSV_PATH)}`);

  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS cards (
      set_code TEXT NOT NULL,
      number TEXT NOT NULL,
      name TEXT,
      card_type TEXT,
      type TEXT,
      hp INTEGER,
      stage TEXT,
      regulation TEXT,
      rarity TEXT,
      weakness TEXT,
      resistance TEXT,
      retreat INTEGER,
      ability_name TEXT,
      ability_effect TEXT,
      trait_name TEXT,
      trait_effect TEXT,
      effect TEXT,
      attacks TEXT,
      image_url TEXT,
      language TEXT,
      region TEXT,
      source TEXT,
      raw TEXT,
      fetched_at TEXT,
      PRIMARY KEY (set_code, number)
    );
    CREATE INDEX IF NOT EXISTS idx_cards_name ON cards(name);
    CREATE INDEX IF NOT EXISTS idx_cards_card_type ON cards(card_type);
  `);
  const insert = db.prepare(`
    INSERT OR REPLACE INTO cards (
      set_code, number, name, card_type, type, hp, stage, regulation, rarity,
      weakness, resistance, retreat, ability_name, ability_effect, trait_name,
      trait_effect, effect, attacks, image_url, language, region, source, raw, fetched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const results = new Array(entries.length);
  let cursor = 0;
  let done = 0;

  async function worker() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= entries.length) return;
      const entry = entries[index];
      const outcome = await fetchCard(entry.set, entry.number);
      results[index] = { ...entry, ...outcome };
      done += 1;
      if (done % 50 === 0) console.log(`  ${done}/${entries.length} fetched`);
      await sleep(DELAY_MS);
    }
  }

  const started = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const successes = [];
  const failures = [];
  const fetchedAt = new Date().toISOString();

  for (const result of results) {
    if (!result || !result.ok) {
      failures.push({ set: result?.set, number: result?.number, name: result?.name, reason: result?.reason ?? 'unknown', status: result?.status ?? null });
      continue;
    }
    const data = result.data;
    const attacks = attacksOf(data);
    insert.run(
      data.set ?? result.set,
      data.number ?? result.number,
      data.name ?? result.name,
      data.card_type ?? null,
      data.type ?? null,
      typeof data.hp === 'number' ? data.hp : null,
      data.stage ?? null,
      data.regulation ?? null,
      data.rarity ?? null,
      data.weakness ?? null,
      data.resistance ?? null,
      typeof data.retreat === 'number' ? data.retreat : null,
      data.ability_name ?? null,
      data.ability_effect ?? null,
      data.trait_name ?? null,
      data.trait_effect ?? null,
      data.effect ?? null,
      JSON.stringify(attacks),
      imageUrl(data.set ?? result.set, data.number ?? result.number),
      data.language ?? null,
      data.region ?? null,
      'limitlesstcg.com/api/cards',
      JSON.stringify(data),
      fetchedAt,
    );
    successes.push({
      set: data.set ?? result.set,
      number: data.number ?? result.number,
      name: data.name ?? result.name,
      card_type: data.card_type ?? null,
      type: data.type ?? null,
      hp: data.hp ?? null,
      stage: data.stage ?? null,
      regulation: data.regulation ?? null,
      rarity: data.rarity ?? null,
      attacks,
      ability_name: data.ability_name ?? null,
      ability_effect: data.ability_effect ?? null,
      trait_name: data.trait_name ?? null,
      trait_effect: data.trait_effect ?? null,
      effect: data.effect ?? null,
      weakness: data.weakness ?? null,
      resistance: data.resistance ?? null,
      retreat: data.retreat ?? null,
      image_url: imageUrl(data.set ?? result.set, data.number ?? result.number),
    });
  }

  db.close();
  await writeFile(JSON_PATH, `${JSON.stringify(successes, null, 2)}\n`, 'utf8');
  await writeFile(FAIL_PATH, `${JSON.stringify(failures, null, 2)}\n`, 'utf8');

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Done in ${seconds}s`);
  console.log(`Stored ${successes.length}/${entries.length} cards in ${path.relative(ROOT, DB_PATH)}`);
  console.log(`Exported ${path.relative(ROOT, JSON_PATH)}`);
  if (failures.length > 0) {
    console.log(`Failures: ${failures.length} (see ${path.relative(ROOT, FAIL_PATH)})`);
    const byReason = new Map();
    for (const failure of failures) byReason.set(failure.reason, (byReason.get(failure.reason) ?? 0) + 1);
    for (const [reason, count] of byReason) console.log(`  ${count} x ${reason}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
