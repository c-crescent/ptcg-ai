// Transforms data/cards.json (Limitless shape) into src/cards/cards.json (CardDef shape).
// Optionally merges data/card-extras.json (TCGdex: evolves-from, abilities; see
// scripts/fetch-card-extras.mjs) when present.
// data/journey-cards.json (the cards only Journey Mode has, see scripts/fetch-journey-cards.mjs) goes into
// src/cards/journey-cards.json the same way, with every card marked `journeyOnly`.
// data/asc-cards.json (the cards only the ASC format has, same script) goes into src/cards/asc-cards.json, with every card
// marked `ascOnly`.
// Run: node scripts/build-card-data.mjs
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'data/cards.json');
const UNRELEASED = path.join(ROOT, 'data/unreleased-jp.json');
const EXTRAS = path.join(ROOT, 'data/card-extras.json');
const JOURNEY = path.join(ROOT, 'data/journey-cards.json');
const ASC = path.join(ROOT, 'data/asc-cards.json');
const OUT = path.join(ROOT, 'src/cards/cards.json');
const JOURNEY_OUT = path.join(ROOT, 'src/cards/journey-cards.json');
const ASC_OUT = path.join(ROOT, 'src/cards/asc-cards.json');

const TYPE_MAP = {
  colorless: 'Colorless',
  darkness: 'Darkness',
  dragon: 'Dragon',
  fighting: 'Fighting',
  fire: 'Fire',
  grass: 'Grass',
  lightning: 'Lightning',
  metal: 'Metal',
  psychic: 'Psychic',
  water: 'Water',
};

// Compact cost letters used by the Limitless API.
const COST_CODE = {
  c: 'Colorless',
  d: 'Darkness',
  f: 'Fighting',
  g: 'Grass',
  l: 'Lightning',
  m: 'Metal',
  p: 'Psychic',
  r: 'Fire',
  w: 'Water',
};

// Bracket letters in card text, e.g. "[W]".
const BRACKET = {
  C: 'Colorless',
  D: 'Darkness',
  F: 'Fighting',
  G: 'Grass',
  L: 'Lightning',
  M: 'Metal',
  N: 'Dragon',
  P: 'Psychic',
  R: 'Fire',
  W: 'Water',
};

const capitalize = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value);

function mapType(value) {
  return value ? TYPE_MAP[value] : undefined;
}

function parseCost(code) {
  if (!code) return [];
  const cost = [];
  for (const ch of code) {
    if (ch === '0') continue;
    const mapped = COST_CODE[ch];
    if (mapped) cost.push(mapped);
  }
  return cost;
}

function parseDamage(value) {
  if (!value) return 0;
  const match = String(value).match(/\d+/);
  return match ? Number.parseInt(match[0], 10) : 0;
}

/** The mark printed after the number when the damage isn't fixed: "200+", "50×", "290-". */
const damageSuffix = (value) => String(value ?? '').match(/\d([+×-])$/)?.[1];

function inferProvides(card) {
  const name = card.name ?? '';
  const prefix = name.replace(/ Energy$/, '').toLowerCase();
  if (TYPE_MAP[prefix]) return TYPE_MAP[prefix];
  const text = `${card.effect ?? ''} ${card.trait_effect ?? ''}`;
  const match = text.match(/\[([A-Z])\]/);
  if (match && BRACKET[match[1]]) return BRACKET[match[1]];
  return 'Colorless';
}

function subtypesFor(card) {
  if (card.card_type === 'pokemon') {
    if (card.stage === 'basic') return ['Basic'];
    if (card.stage === 'stage1') return ['Stage 1'];
    if (card.stage === 'stage2') return ['Stage 2'];
    return [];
  }
  if (card.card_type === 'energy') {
    return [card.type === 'basic' ? 'Basic' : 'Special'];
  }
  if (card.card_type === 'trainer') {
    return card.type ? [capitalize(card.type)] : [];
  }
  return [];
}

/** TCGdex writes energy symbols as {W}; the app (and Limitless) use [W]. */
const bracketSymbols = (text) => (text ?? '').replace(/\{([A-Z])\}/g, '[$1]');

/** Some newer TCGdex entries wrap text in HTML (<p>, <br>); the UI wants plain text. */
const plainText = (text) =>
  (text ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .trim();

/**
 * Abilities. Limitless' single ability_name/ability_effect is kept as is (it is what the UI already
 * shows); TCGdex adds any further Abilities, and covers cards Limitless has no ability for. A TCGdex "Ability"
 * with the name of one of the card's attacks is a data error (Azurill DLR-80, Bouncy-Bounce Charge is only an
 * attack, owner decision 2026-12-04) and is dropped.
 */
function abilitiesFor(card, extra) {
  const abilities = [];
  if (card.ability_name) {
    abilities.push({ name: card.ability_name, effect: card.ability_effect ?? '' });
  }
  for (const ability of extra?.abilities ?? []) {
    if (!ability.name || abilities.some((known) => known.name === ability.name)) continue;
    if ((card.attacks ?? []).some((attack) => attack.name === ability.name)) continue;
    abilities.push({ name: ability.name, effect: bracketSymbols(plainText(ability.effect)) });
  }
  return abilities;
}

/** Card text shown in the UI: abilities, then the Tera-style trait, then the card effect. */
function textFor(card, abilities) {
  const parts = abilities.map((ability) => `${ability.name}: ${ability.effect}`.trim());
  if (card.trait_name || card.trait_effect) {
    parts.push(`${card.trait_name ? `${card.trait_name}: ` : ''}${card.trait_effect ?? ''}`.trim());
  }
  if (card.effect) parts.push(card.effect);
  return parts.join('\n\n') || undefined;
}

/**
 * Prize cards the opponent takes when this Pokemon is Knocked Out (rulebook p.23, p.26-39):
 * Mega Evolution Pokemon ex 3, Pokemon ex 2 (including Tera), everything else 1.
 */
function prizeValueFor(name) {
  if (/^Mega .+ ex$/.test(name)) return 3;
  if (/ (ex|EX)$/.test(name)) return 2;
  return 1;
}

/** Rule-box and deck-building markers the engine and card effects refer to. */
function tagsFor(card, extra) {
  const tags = [];
  if (card.card_type === 'pokemon') {
    if (/^Mega .+ ex$/.test(card.name)) tags.push('Mega', 'ex');
    else if (/ ex$/.test(card.name)) tags.push('ex');
    else if (/ EX$/.test(card.name)) tags.push('EX');
    if (card.trait_name === 'Tera') tags.push('Tera');
  }
  if (extra?.rarity === 'ACE SPEC Rare') tags.push('ACE SPEC');
  return tags;
}

const raw = JSON.parse(await readFile(SRC, 'utf8'));
let extras = {};
try {
  extras = JSON.parse(await readFile(EXTRAS, 'utf8'));
} catch {
  console.warn('No data/card-extras.json: evolvesFrom and TCGdex abilities will be missing.');
}
// Hand-written cards not released outside Japan yet (see the comment in the file). Their
// `evolveFrom` stands in for the TCGdex extra, and a card already in cards.json wins.
try {
  const { cards: unreleased } = JSON.parse(await readFile(UNRELEASED, 'utf8'));
  for (const { evolveFrom, ...card } of unreleased) {
    const key = `${card.set}-${card.number}`;
    if (raw.some((known) => `${known.set}-${known.number}` === key)) continue;
    raw.push(card);
    if (evolveFrom) extras[key] = { ...extras[key], evolveFrom };
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

/** Rarity as Journey Mode's packs use it. Promos, and cards with a secret rarity only, have none. */
const RARITY = { c: 'Common', u: 'Uncommon', r: 'Rare', rr: 'Double Rare' };

function buildCard(card) {
  const supertype =
    card.card_type === 'pokemon' ? 'Pokemon' : card.card_type === 'trainer' ? 'Trainer' : 'Energy';

  const extra = extras[`${card.set}-${card.number}`];
  const abilities = abilitiesFor(card, extra);
  const out = {
    id: `${card.set}-${card.number}`,
    name: card.name,
    supertype,
    subtypes: subtypesFor(card),
    imageUrl: card.image_url ?? undefined,
  };

  if (supertype === 'Pokemon') {
    if (typeof card.hp === 'number') out.hp = card.hp;
    const type = mapType(card.type);
    if (type) out.type = type;
    const weakness = card.weakness && card.weakness !== 'none' ? mapType(card.weakness) : undefined;
    if (weakness) out.weakness = weakness;
    const resistance =
      card.resistance && card.resistance !== 'none' ? mapType(card.resistance) : undefined;
    if (resistance) out.resistance = resistance;
    if (typeof card.retreat === 'number') out.retreat = card.retreat;
    if (extra?.evolveFrom) out.evolvesFrom = extra.evolveFrom;
    out.prizeValue = prizeValueFor(card.name);
    if (abilities.length > 0) {
      out.abilities = abilities;
    }
    out.attacks = (card.attacks ?? []).map((attack) => ({
      name: attack.name,
      cost: parseCost(attack.cost),
      damage: parseDamage(attack.damage),
      damageSuffix: damageSuffix(attack.damage),
      text: attack.effect ?? undefined,
    }));
  }

  // A Pokémon Tool that gives its holder an attack (Core Memory, Mega Rayquaza Cap).
  if (supertype === 'Trainer' && card.attacks?.length) {
    const [attack] = card.attacks;
    out.grantedAttack = {
      name: attack.name,
      cost: parseCost(attack.cost),
      damage: parseDamage(attack.damage),
      damageSuffix: damageSuffix(attack.damage),
      text: attack.effect ?? undefined,
    };
  }

  if (supertype === 'Energy') {
    out.provides = inferProvides(card);
  }

  const tags = tagsFor(card, extra);
  if (tags.length > 0) out.tags = tags;
  if (RARITY[card.rarity]) out.rarity = RARITY[card.rarity];

  const text = textFor(card, abilities);
  if (text) out.text = text;

  return out;
}

const cards = raw.map(buildCard);

/** The cards of a file fetch-journey-cards.mjs writes, each marked as belonging to one part of the game only. */
async function buildSeparate(file, mark) {
  const own = JSON.parse(await readFile(file, 'utf8'));
  for (const { set, number, evolveFrom } of own) {
    const key = `${set}-${number}`;
    if (cards.some((card) => card.id === key)) throw new Error(`${key} is already in cards.json`);
    if (evolveFrom) extras[key] = { evolveFrom };
  }
  return own.map((card) => ({ ...buildCard(card), [mark]: true }));
}
const journeyCards = await buildSeparate(JOURNEY, 'journeyOnly');
const ascCards = await buildSeparate(ASC, 'ascOnly');

const missingEvolvesFrom = [...cards, ...journeyCards, ...ascCards].filter(
  (card) =>
    card.supertype === 'Pokemon' &&
    (card.subtypes?.includes('Stage 1') || card.subtypes?.includes('Stage 2')) &&
    !card.evolvesFrom,
);
if (missingEvolvesFrom.length > 0) {
  console.warn(
    `Warning: ${missingEvolvesFrom.length} evolution card(s) without evolvesFrom: ` +
      missingEvolvesFrom.map((card) => card.id).join(', '),
  );
}

await writeFile(OUT, JSON.stringify(cards));
await writeFile(JOURNEY_OUT, JSON.stringify(journeyCards));
await writeFile(ASC_OUT, JSON.stringify(ascCards));
console.log(`Wrote ${cards.length} cards to ${path.relative(ROOT, OUT)}`);
console.log(`Wrote ${journeyCards.length} cards to ${path.relative(ROOT, JOURNEY_OUT)}`);
console.log(`Wrote ${ascCards.length} cards to ${path.relative(ROOT, ASC_OUT)}`);
