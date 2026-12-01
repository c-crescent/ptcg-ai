// Scans src/opponents/decks/*.txt and ensures ai-profiles.json has a matching
// `deckName` entry for every deck. Existing entries are preserved; only missing
// ones are added (with placeholder defaults).
//
// Run: npm run sync-opponents
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const DECKS_DIR = path.join(ROOT, 'src/opponents/decks');
const PROFILES_PATH = path.join(ROOT, 'src/opponents/ai-profiles.json');

const files = await readdir(DECKS_DIR);
const deckNames = files
  .filter((file) => file.toLowerCase().endsWith('.txt'))
  .map((file) => file.replace(/\.txt$/i, ''))
  .sort((a, b) => a.localeCompare(b));

let profiles = { version: 1, decks: [] };
try {
  profiles = JSON.parse(await readFile(PROFILES_PATH, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!Array.isArray(profiles.decks)) profiles.decks = [];

const existing = new Map();
for (const entry of profiles.decks) {
  if (entry && typeof entry.deckName === 'string') existing.set(entry.deckName, entry);
}

let added = 0;
for (const name of deckNames) {
  if (existing.has(name)) continue;
  profiles.decks.push({
    deckName: name,
    tagline: '',
    profile: 'standard',
    instructions: [],
    params: {},
  });
  existing.set(name, profiles.decks[profiles.decks.length - 1]);
  added += 1;
}

const deckSet = new Set(deckNames);
const stale = profiles.decks
  .map((entry) => entry?.deckName)
  .filter((name) => typeof name === 'string' && !deckSet.has(name));

profiles.version = 1;
await writeFile(PROFILES_PATH, `${JSON.stringify(profiles, null, 2)}\n`, 'utf8');

console.log(`Scanned ${deckNames.length} deck file(s): ${deckNames.join(', ') || '(none)'}`);
console.log(`Added ${added} new profile entr${added === 1 ? 'y' : 'ies'}. Total: ${profiles.decks.length}.`);
if (stale.length > 0) {
  console.log(`Kept profiles with no matching deck file: ${stale.join(', ')}`);
}
