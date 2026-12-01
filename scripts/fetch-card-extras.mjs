// Fetches the card fields Limitless doesn't provide (evolves-from, stage, suffix, all abilities,
// trainer type, ...) from TCGdex and caches them next to the Limitless data.
//
// Endpoints (no key needed):
//   GET https://api.tcgdex.net/v2/en/sets            -> all sets
//   GET https://api.tcgdex.net/v2/en/sets/{setId}    -> includes abbreviation.official (e.g. "MEG")
//   GET https://api.tcgdex.net/v2/en/cards/{setId}-{localId}
// Input:  data/cards.json (Limitless shape, from scripts/fetch-cards.mjs)
// Output: data/card-extras.json (cache, keyed "SET-number"), data/card-extras.failures.json
//         data/tcgdex-sets.json (cache: Limitless-style set code -> TCGdex set ids)
//
// Re-runnable: cards already in data/card-extras.json are skipped. Pass --refresh to refetch all.
// Run: node scripts/fetch-card-extras.mjs
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CARDS_PATH = path.join(ROOT, 'data/cards.json');
const EXTRAS_PATH = path.join(ROOT, 'data/card-extras.json');
const FAIL_PATH = path.join(ROOT, 'data/card-extras.failures.json');
const SETS_PATH = path.join(ROOT, 'data/tcgdex-sets.json');
const BASE = 'https://api.tcgdex.net/v2/en';
const CONCURRENCY = 4;
const DELAY_MS = 60;
const RETRIES = 3;
const UA = 'ptcg-ai-local-cache/0.1 (non-commercial research; respectful fetch)';

const refresh = process.argv.includes('--refresh');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Returns parsed JSON, or null on 404. Throws on other persistent failures. */
async function getJson(url) {
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trim()) return null; // TCGdex answers unknown ids with an empty body
      return JSON.parse(text);
    } catch (error) {
      if (attempt === RETRIES) throw error;
      await sleep(600 * (attempt + 1));
    }
  }
  throw new Error('retries exhausted');
}

async function pool(items, worker) {
  let cursor = 0;
  async function run() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index], index);
      await sleep(DELAY_MS);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, run));
}

/** Map Limitless set codes (MEG, SSP, ...) to TCGdex set ids via abbreviation.official. */
async function loadSetMap(neededCodes) {
  const map = await readJson(SETS_PATH, {});
  const missing = [...neededCodes].filter((code) => !map[code]);
  if (missing.length === 0) return map;

  console.log(`Resolving ${missing.length} set code(s) via TCGdex set list...`);
  const list = (await getJson(`${BASE}/sets`)) ?? [];
  const byAbbreviation = {};
  await pool(list, async (entry) => {
    const detail = await getJson(`${BASE}/sets/${encodeURIComponent(entry.id)}`);
    const code = detail?.abbreviation?.official;
    if (code) (byAbbreviation[code] ??= []).push(entry.id);
  });
  for (const code of missing) {
    if (byAbbreviation[code]) map[code] = byAbbreviation[code];
  }
  await writeFile(SETS_PATH, `${JSON.stringify(map, null, 2)}\n`, 'utf8');
  return map;
}

function trim(data) {
  return {
    tcgdexId: data.id,
    name: data.name,
    category: data.category ?? null,
    stage: data.stage ?? null,
    suffix: data.suffix ?? null,
    evolveFrom: data.evolveFrom ?? null,
    abilities: (data.abilities ?? []).map((ability) => ({
      type: ability.type ?? 'Ability',
      name: ability.name,
      effect: ability.effect ?? '',
    })),
    trainerType: data.trainerType ?? null,
    energyType: data.energyType ?? null,
    rarity: data.rarity ?? null,
    regulationMark: data.regulationMark ?? null,
  };
}

async function fetchExtras(card, setMap) {
  const setIds = setMap[card.set] ?? [];
  const numbers = [String(card.number).padStart(3, '0'), String(card.number)];
  for (const setId of setIds) {
    for (const number of new Set(numbers)) {
      const data = await getJson(`${BASE}/cards/${encodeURIComponent(`${setId}-${number}`)}`);
      if (data && data.name) return { ok: true, data };
    }
  }
  return {
    ok: false,
    reason: setIds.length ? 'card not found in TCGdex' : 'set code not resolved',
  };
}

/** "Mega Lucario ex" and "Lucario ex" evolve from whatever plain "Lucario" evolves from. */
function baseName(name) {
  return name.replace(/^Mega /, '').replace(/ ex$/i, '');
}

/**
 * TCGdex lacks evolveFrom on some very new sets. Look at other printings with the same name (or the
 * base name for ex / Mega ex cards) and accept a value only when every printing agrees.
 */
async function evolveFromByName(card) {
  const names = [...new Set([card.name, baseName(card.name)])];
  for (const name of names) {
    const list = (await getJson(`${BASE}/cards?name=${encodeURIComponent(name)}`)) ?? [];
    const exact = list.filter((entry) => entry.name === name).slice(0, 8);
    const found = new Map();
    for (const entry of exact) {
      const data = await getJson(`${BASE}/cards/${encodeURIComponent(entry.id)}`);
      if (data?.evolveFrom) found.set(data.evolveFrom, entry.id);
    }
    if (found.size === 1) {
      const [[evolveFrom, sourceId]] = [...found];
      return { evolveFrom, source: `name:${name}@${sourceId}` };
    }
    if (found.size > 1) return { conflict: [...found.keys()] };
  }
  return null;
}

async function main() {
  const cards = await readJson(CARDS_PATH, []);
  if (cards.length === 0)
    throw new Error('data/cards.json is empty; run scripts/fetch-cards.mjs first');
  const extras = refresh ? {} : await readJson(EXTRAS_PATH, {});
  const setMap = await loadSetMap(new Set(cards.map((card) => card.set)));

  const todo = cards.filter((card) => !extras[`${card.set}-${card.number}`]);
  console.log(
    `${cards.length} cards, ${cards.length - todo.length} cached, ${todo.length} to fetch`,
  );

  const failures = [];
  let done = 0;
  await pool(todo, async (card) => {
    const key = `${card.set}-${card.number}`;
    try {
      const result = await fetchExtras(card, setMap);
      if (result.ok) extras[key] = trim(result.data);
      else
        failures.push({
          set: card.set,
          number: card.number,
          name: card.name,
          reason: result.reason,
        });
    } catch (error) {
      failures.push({ set: card.set, number: card.number, name: card.name, reason: String(error) });
    }
    done += 1;
    if (done % 100 === 0) console.log(`  ${done}/${todo.length}`);
  });

  // Second pass: evolution cards (per Limitless stage) that still have no evolveFrom.
  const needsEvolve = cards.filter((card) => {
    const extra = extras[`${card.set}-${card.number}`];
    return (
      extra &&
      !extra.evolveFrom &&
      card.card_type === 'pokemon' &&
      ['stage1', 'stage2'].includes(card.stage)
    );
  });
  if (needsEvolve.length > 0) {
    console.log(`Resolving evolveFrom by name for ${needsEvolve.length} card(s)...`);
    const unresolved = [];
    await pool(needsEvolve, async (card) => {
      const extra = extras[`${card.set}-${card.number}`];
      try {
        const result = await evolveFromByName(card);
        if (result?.evolveFrom) {
          extra.evolveFrom = result.evolveFrom;
          extra.evolveFromSource = result.source;
        } else {
          unresolved.push(
            `${card.set}-${card.number} ${card.name}${result?.conflict ? ` (conflict: ${result.conflict.join(' / ')})` : ''}`,
          );
        }
      } catch (error) {
        unresolved.push(`${card.set}-${card.number} ${card.name} (${error})`);
      }
    });
    if (unresolved.length > 0) {
      console.log(`Still no evolveFrom for ${unresolved.length} card(s):`);
      for (const line of unresolved) console.log(`  ${line}`);
    }
  }

  await writeFile(EXTRAS_PATH, `${JSON.stringify(extras)}\n`, 'utf8');
  await writeFile(FAIL_PATH, `${JSON.stringify(failures, null, 2)}\n`, 'utf8');
  console.log(
    `Stored ${Object.keys(extras).length}/${cards.length} cards in ${path.relative(ROOT, EXTRAS_PATH)}`,
  );
  if (failures.length > 0) {
    console.log(`Failures: ${failures.length} (see ${path.relative(ROOT, FAIL_PATH)})`);
    const bySet = new Map();
    for (const failure of failures) {
      const k = `${failure.set}: ${failure.reason}`;
      bySet.set(k, (bySet.get(k) ?? 0) + 1);
    }
    for (const [k, count] of bySet) console.log(`  ${count} x ${k}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
