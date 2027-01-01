// Downloads the cards only Journey Mode has (regulation mark G) from TCGdex into data/journey-cards.json, in the
// same shape as data/cards.json (the Limitless one), so `npm run build-cards` can build both.
//
// A card the main game already has (by set and number) is left out. Cards marked H or later don't belong here: they
// join the main game through data/cards.json.
//
// Re-runnable: cards already in the file are skipped. Pass --refresh to fetch them again.
// It also downloads the cards only the main game's ASC format has (the cards of its ten decks that neither list above
// holds) into data/asc-cards.json.
//
// Run: node scripts/fetch-journey-cards.mjs
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const BASE = 'https://api.tcgdex.net/v2/en/cards';
const IMAGES = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci';
const UA = 'ptcg-ai-local-cache/0.1 (non-commercial research; respectful fetch)';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** What to fetch for Journey Mode: the set code we use, the TCGdex set id, and the card numbers. */
const JOURNEY = [
  // Scarlet & Violet, without the secret rares (reprints with other art).
  { set: 'SVI', tcgdex: 'sv01', numbers: range(1, 198) },
  // The cards made for the ex Battle Decks: Flaaffy, Ampharos ex, Lucario ex.
  { set: 'SVP', tcgdex: 'svp', numbers: [15, 16, 17] },
];

/** The cards of the ASC format's decks (src/opponents/decks/asc/) that the main game and Journey Mode don't have. */
const ASC = [
  { set: 'PAL', tcgdex: 'sv02', numbers: [171, 173, 185, 188, 189, 190, 191] },
  { set: 'OBF', tcgdex: 'sv03', numbers: [125, 162, 163, 164, 196] },
  { set: 'MEW', tcgdex: 'sv03.5', numbers: [16, 17, 132, 151] },
  { set: 'PAR', tcgdex: 'sv04', numbers: [29, 56, 70, 86, 139, 160, 163, 170, 171, 177, 178, 179] },
  { set: 'PAF', tcgdex: 'sv04.5', numbers: [7] },
];

/** Each file, with the cards it gets. */
const FILES = [
  { out: path.join(ROOT, 'data/journey-cards.json'), wanted: JOURNEY },
  { out: path.join(ROOT, 'data/asc-cards.json'), wanted: ASC },
];

const COST = {
  Colorless: 'c',
  Darkness: 'd',
  Fighting: 'f',
  Grass: 'g',
  Lightning: 'l',
  Metal: 'm',
  Psychic: 'p',
  Fire: 'r',
  Water: 'w',
};
const RARITY = { Common: 'c', Uncommon: 'u', Rare: 'r', 'Double rare': 'rr', Promo: null };
const STAGE = { Basic: 'basic', Stage1: 'stage1', Stage2: 'stage2' };

/** Tera Pokémon ex, by set and number: TCGdex leaves the Tera rule out. */
const TERA = new Set(['SVI-32', 'SVI-45', 'OBF-125']);
const TERA_RULE =
  'As long as this Pokémon is on your Bench, prevent all damage done to this Pokémon by attacks (both yours and your opponent’s).';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const symbols = (text) =>
  text ? text.replace(/\{([A-Z])\}/g, '[$1]').replace(/[‘’]/g, "'") : (text ?? null);

async function getCard(id) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const response = await fetch(`${BASE}/${id}`, { headers: { 'User-Agent': UA } });
    const text = await response.text();
    if (response.ok && text.trim()) return JSON.parse(text);
    await sleep(600 * attempt);
  }
  throw new Error(`no answer for ${id}`);
}

function toLimitless(set, number, card) {
  const pokemon = card.category === 'Pokemon';
  const rarity = RARITY[card.rarity];
  if (rarity === undefined) throw new Error(`${card.id}: unknown rarity ${card.rarity}`);
  if (card.regulationMark !== 'G') throw new Error(`${card.id}: mark ${card.regulationMark}`);
  const [ability] = card.abilities ?? [];
  if ((card.abilities ?? []).length > 1) throw new Error(`${card.id}: two Abilities`);
  return {
    set,
    number: String(number),
    name: symbols(card.name),
    card_type: card.category.toLowerCase(),
    type: pokemon
      ? card.types[0].toLowerCase()
      : (card.trainerType ?? card.energyType).toLowerCase(),
    hp: card.hp ?? null,
    stage: pokemon ? STAGE[card.stage] : null,
    evolveFrom: symbols(card.evolveFrom ?? null),
    regulation: card.regulationMark.toLowerCase(),
    rarity,
    attacks: (card.attacks ?? []).map((attack) => ({
      name: symbols(attack.name),
      cost: (attack.cost ?? []).map((type) => COST[type]).join('') || '0',
      damage: attack.damage === undefined ? null : String(attack.damage).replace('x', '×'),
      effect: symbols(attack.effect),
    })),
    ability_name: symbols(ability?.name),
    ability_effect: symbols(ability?.effect),
    trait_name: TERA.has(`${set}-${number}`) ? 'Tera' : null,
    trait_effect: TERA.has(`${set}-${number}`) ? TERA_RULE : null,
    effect: symbols(card.effect),
    weakness: pokemon ? (card.weaknesses?.[0]?.type.toLowerCase() ?? 'none') : null,
    resistance: pokemon ? (card.resistances?.[0]?.type.toLowerCase() ?? 'none') : null,
    retreat: pokemon ? (card.retreat ?? 0) : null,
    image_url: `${IMAGES}/${set}/${set}_${String(number).padStart(3, '0')}_R_EN.png`,
  };
}

const main = JSON.parse(await readFile(path.join(ROOT, 'data/cards.json'), 'utf8'));
const inMain = new Set(main.map((card) => `${card.set}-${card.number}`));

for (const { out, wanted } of FILES) {
  const known = new Map();
  if (!process.argv.includes('--refresh')) {
    try {
      for (const card of JSON.parse(await readFile(out, 'utf8')))
        known.set(`${card.set}-${card.number}`, card);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  const cards = [];
  for (const { set, tcgdex, numbers } of wanted) {
    for (const number of numbers) {
      const key = `${set}-${number}`;
      if (inMain.has(key)) continue;
      if (!known.has(key)) {
        const id = `${tcgdex}-${String(number).padStart(3, '0')}`;
        known.set(key, toLimitless(set, number, await getCard(id)));
        await sleep(60);
      }
      cards.push(known.get(key));
    }
  }
  await writeFile(out, `[\n${cards.map((card) => JSON.stringify(card)).join(',\n')}\n]\n`);
  console.log(`Wrote ${cards.length} cards to ${path.relative(ROOT, out)}`);
}
