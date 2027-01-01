// Which cards have no engine code yet. A card is "missing" when its Trainer / Energy name, or its Ability /
// attack name (with rules text), appears in no engine or bot source file (tests excluded). It is a name scan, not
// a proof the effect is right: it finds cards nobody has written code for.
//
//   node scripts/missing-effects.mjs           print the counts per group
//   node scripts/missing-effects.mjs --write   drop built cards from scripts/missing-effects.allow.json and
//                                              regenerate docs/missing-effects-checklist.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ALLOW_FILE = path.join(root, 'scripts/missing-effects.allow.json');
const CHECKLIST = path.join(root, 'docs/missing-effects-checklist.md');

function sourceText() {
  let text = '';
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (file.endsWith('.ts') && !file.endsWith('.test.ts'))
        text += fs.readFileSync(file, 'utf8');
    }
  };
  walk(path.join(root, 'src/engine'));
  walk(path.join(root, 'src/ai'));
  return text;
}

const T = (o) => o.text;
const attack = (o, re) => o.kind === 'Attack' && re.test(T(o));
const ability = (o, re) => o.kind === 'Ability' && re.test(T(o));
const trainer = (o, sub) => o.kind === 'Trainer' && o.sub.includes(sub);
// Ordered: the first matching group wins. Keywords in the rules text, so a card can land in a neighbouring group.
const GROUPS = [
  ['TR Stadium', (o) => trainer(o, 'Stadium')],
  ['TR Tool', (o) => trainer(o, 'Tool')],
  [
    'TR Supporter: search / recover',
    (o) => trainer(o, 'Supporter') && /search your deck|discard pile|Look at the top/i.test(T(o)),
  ],
  [
    'TR Supporter: draw / hand / disruption',
    (o) => trainer(o, 'Supporter') && /draw|hand|reveal/i.test(T(o)),
  ],
  ['TR Supporter: other', (o) => trainer(o, 'Supporter')],
  [
    'TR Item: search / recover',
    (o) => o.kind === 'Trainer' && /search your deck|discard pile|Look at the top/i.test(T(o)),
  ],
  ['TR Item: other', (o) => o.kind === 'Trainer'],
  ['EN Special Energy', (o) => o.kind === 'Energy'],
  [
    'AB Prevention / immunity',
    (o) =>
      ability(
        o,
        /prevent|can't be (Asleep|Confused|Paralyzed|Burned|Poisoned|affected)|isn't affected|takes? \d+ less damage/i,
      ),
  ],
  [
    'AB Passive modifiers (HP, retreat, cost, weakness, attack locks)',
    (o) =>
      ability(
        o,
        /Retreat Cost|\+\d+ HP|can't (attack|use|play|retreat)|ignore all|Weakness|costs?.*(less|more)|can use any attack/i,
      ),
  ],
  ['AB Energy acceleration', (o) => ability(o, /attach/i)],
  [
    'AB Search / draw / look at deck',
    (o) => ability(o, /search your deck|draw|look at the top|discard pile/i),
  ],
  [
    'AB Damage counters / heal / switch (activated)',
    (o) => ability(o, /damage counter|heal|switch|damage to/i),
  ],
  [
    'AB Triggers (on play, on evolve, would be Knocked Out)',
    (o) =>
      ability(
        o,
        /more damage|Knocked Out|when you play|when you evolve|if this Pok.mon is (damaged|Knocked)/i,
      ),
  ],
  ['AB Other', (o) => o.kind === 'Ability'],
  [
    'AT Chosen-target / Bench / counters damage',
    (o) =>
      attack(o, /Benched Pok|damage counter|1 of your opponent's Pok|each of your opponent's/i),
  ],
  [
    'AT Opponent hand / deck disruption',
    (o) =>
      attack(
        o,
        /opponent's (hand|deck)|their (hand|deck)|top (card|\d+ cards) of (your )?(opponent's )?deck/i,
      ),
  ],
  [
    'AT Search / draw / look at deck / hand',
    (o) => attack(o, /search your deck|draw|look at the top|your hand/i),
  ],
  ['AT Discard pile recovery', (o) => attack(o, /discard pile/i)],
  ['AT Energy: attach / accelerate', (o) => attack(o, /attach/i)],
  [
    'AT Energy: discard / move / return',
    (o) => attack(o, /Energy/i) && /discard|move|shuffle|put .*(hand|deck)/i.test(T(o)),
  ],
  ['AT Special Conditions', (o) => attack(o, /Asleep|Confused|Paralyzed|Burned|Poisoned/i)],
  ['AT Lasting effects (next turn)', (o) => attack(o, /next turn|during your opponent's|until/i)],
  ['AT Coin flips', (o) => attack(o, /flip/i)],
  [
    'AT Damage scaling / conditional bonus',
    (o) => attack(o, /for each|more damage|less damage|does \d+ (more|less)|\+\d+|times|if /i),
  ],
  [
    'AT Self-damage / heal / switch / Knock Out',
    (o) => attack(o, /heal|switch|Knocked Out|this Pok.mon.*(damage|hand|deck)|itself/i),
  ],
  ['AT Other', (o) => o.kind === 'Attack'],
];

/** Every effect with no code: { kind, card, id, key, text, group }, one per card name and Ability / attack. */
export function scanMissing() {
  const cards = ['cards.json', 'journey-cards.json', 'asc-cards.json'].flatMap((file) =>
    JSON.parse(fs.readFileSync(path.join(root, 'src/cards', file), 'utf8')),
  );
  const src = sourceText();
  // A name is "used" when it appears as a string, or (one-word names, which Prettier leaves unquoted) as a key.
  const has = (name) =>
    [`'${name}'`, `"${name}"`, `\`${name}\``, `'${name.replace(/'/g, "\\'")}'`].some((form) =>
      src.includes(form),
    ) ||
    (/^\w+$/.test(name) && new RegExp(`^\\s*${name}:`, 'm').test(src));
  const seen = new Set();
  const found = [];
  for (const card of cards) {
    const add = (kind, key, text) => {
      const id = `${kind}|${key}`;
      if (seen.has(id)) return;
      seen.add(id);
      const entry = {
        kind,
        card: card.name,
        id: card.id,
        key,
        text: text ?? '',
        sub: (card.subtypes ?? []).join('/'),
      };
      entry.group = GROUPS.find(([, test]) => test(entry))[0];
      found.push(entry);
    };
    if (card.supertype === 'Energy') {
      if ((card.subtypes ?? []).includes('Special') && !has(card.name))
        add('Energy', card.name, card.text);
    } else if (card.supertype === 'Trainer') {
      if (!has(card.name)) add('Trainer', card.name, card.text);
    } else {
      for (const a of card.attacks ?? [])
        if (a.text && !has(a.name) && !has(`${card.name}|${a.name}`))
          add('Attack', `${card.name}|${a.name}`, a.text);
      for (const a of card.abilities ?? [])
        if (!has(a.name) && !has(`${card.name}|${a.name}`))
          add('Ability', `${card.name}|${a.name}`, a.effect ?? a.text);
    }
  }
  return found;
}

export const allowlist = () => JSON.parse(fs.readFileSync(ALLOW_FILE, 'utf8'));
export const entryId = (o) => `${o.kind}|${o.key}`;

function checklist(missing) {
  const groups = {};
  for (const o of missing) (groups[o.group] ??= []).push(o);
  let md = `# Card effects still to build\n\nGenerated by \`node scripts/missing-effects.mjs --write\`; ${missing.length} effects left. A card is listed when its Trainer / Energy name, or its Ability / attack name (with rules text), appears in no engine or bot source file. Groups come from keywords in the rules text, so a card can sit in a neighbouring group. Built cards drop off when the script is rerun.\n\n`;
  for (const group of Object.keys(groups).sort()) {
    md += `## ${group} (${groups[group].length})\n\n`;
    for (const o of groups[group].sort((a, b) => a.key.localeCompare(b.key))) {
      const text = o.text.replace(/\n+/g, ' ').slice(0, 220);
      md += `- **${o.key}** (${o.id}): ${text}\n`;
    }
    md += '\n';
  }
  return md;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const missing = scanMissing();
  const counts = {};
  for (const o of missing) counts[o.group] = (counts[o.group] ?? 0) + 1;
  for (const [group, n] of Object.entries(counts).sort()) console.log(String(n).padStart(4), group);
  console.log(String(missing.length).padStart(4), 'missing in total');
  if (process.argv.includes('--write')) {
    const ids = missing.map(entryId).sort();
    const known = fs.existsSync(ALLOW_FILE) ? new Set(allowlist()) : null;
    // The allowlist only shrinks: a card new to the pool must get code, not a place on the list.
    const next = known ? ids.filter((id) => known.has(id)) : ids;
    fs.writeFileSync(ALLOW_FILE, JSON.stringify(next, null, 1) + '\n');
    fs.writeFileSync(CHECKLIST, checklist(missing));
    console.log(
      `wrote ${path.relative(root, ALLOW_FILE)} (${next.length}) and docs/missing-effects-checklist.md`,
    );
  }
}
