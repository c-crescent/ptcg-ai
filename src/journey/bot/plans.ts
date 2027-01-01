import { CARD_DB } from '../../cards/data';
import type { CardDef } from '../../engine/types';

/**
 * A deck's game plan for the Journey bot: short on purpose. The bot works out its turns by itself (think.ts); the plan
 * only says what the deck is trying to set up and who attacks, which is hard to see from the cards alone.
 */
export interface JourneyPlan {
  /** The deck's id (rivals.ts, battleDecks.ts). */
  deck: string;
  /** The plan in a sentence or two, for readers. */
  plan: string;
  /** How much each attacker is worth setting up, 1 being normal. A Pokemon that isn't named counts `others`. */
  attackers: Record<string, number>;
  others?: number;
  /** What having this Pokemon in play is worth beyond its attacks, and for how many copies (1 when left out). */
  pieces?: Record<string, { worth: number; upTo?: number }>;
  /** Who starts in the Active Spot, best first. */
  start: string[];
  goFirst?: boolean;
  /** What a card is worth in hand, where the usual worth is wrong for this deck. */
  hand?: Record<string, number>;
}

/** What kind of deck it is: what the attackers named first, second, third (and after) are worth, and everybody else. */
export const ARCHETYPES = {
  /** Attacks from the first turns on, with one attacker after another. */
  fast: { attackers: [1.2, 1.15, 1], others: 0.7 },
  /** Holds on with small attackers until the big Evolution is there. */
  evolution: { attackers: [1.3, 1.1, 1], others: 0.75 },
} as const;

/** A plan that leaves the numbers to the deck's archetype. */
export interface ShortPlan extends Omit<JourneyPlan, 'attackers' | 'others'> {
  archetype: keyof typeof ARCHETYPES;
  /** The 3 or 4 Pokemon that attack, the best first. */
  attackers: readonly string[];
}

/**
 * The short way to write a new deck's plan, which plays as well as a full one: 49.1% ± 1.4 against the plans below
 * (docs/ai/journey-bot.md). `pieces`, `goFirst` and `hand` can still be given where the deck needs them.
 */
export function planFrom({ archetype, attackers, ...rest }: ShortPlan): JourneyPlan {
  const { attackers: worth, others } = ARCHETYPES[archetype];
  return {
    ...rest,
    attackers: Object.fromEntries(
      attackers.map((name, i) => [name, worth[Math.min(i, worth.length - 1)]]),
    ),
    others,
  };
}

/** Every deck's plan. A new deck's can be a `planFrom({ ... })`. */
export const JOURNEY_PLANS: readonly JourneyPlan[] = [
  {
    deck: 'battle-lucario',
    plan: 'Trade cheap Fighting attackers early while a Riolu on the Bench becomes Lucario ex, then finish with Aura Sphere.',
    attackers: { 'Lucario ex': 1.25, Annihilape: 1.15, Koraidon: 1, Primeape: 1, Medicham: 0.9 },
    others: 0.8,
    start: ['Cyclizar', 'Squawkabilly', 'Mankey', 'Koraidon', 'Meditite', 'Lechonk', 'Riolu'],
  },
  {
    deck: 'battle-ampharos',
    plan: 'Hold the front with Kilowattrel and Miraidon while a Mareep on the Bench becomes Ampharos ex.',
    attackers: { 'Ampharos ex': 1.3, Kilowattrel: 1.1, Miraidon: 1, Staraptor: 1, Flaaffy: 0.9 },
    others: 0.8,
    start: ['Flamigo', 'Miraidon', 'Wattrel', 'Rotom', 'Starly', 'Mareep'],
  },
  {
    deck: 'rival-youngster',
    plan: 'Fill the Bench with Call for Family, evolve, and attack every turn with Oinkologne, Staraptor or Cyclizar.',
    attackers: { Oinkologne: 1.1, Staraptor: 1.2, Cyclizar: 1, Staravia: 0.9 },
    others: 0.7,
    start: ['Squawkabilly', 'Cyclizar', 'Lechonk', 'Starly'],
  },
  {
    deck: 'rival-katy',
    plan: 'Keep Spidops ex in play so that the opponent pays more to retreat, and attack with Vivillon and Spidops ex.',
    attackers: { 'Spidops ex': 1.2, Vivillon: 1.15, Heracross: 1 },
    others: 0.7,
    pieces: { 'Spidops ex': { worth: 0.25 } },
    start: ['Heracross', 'Scatterbug', 'Tarountula', 'Tropius'],
  },
  {
    deck: 'rival-miriam',
    plan: 'Outlast the opponent: Blissey and Florges attack in turn, Florges on the Bench takes the Weakness away.',
    attackers: { Blissey: 1.1, Florges: 1.15, Dachsbun: 1 },
    others: 0.7,
    pieces: { Florges: { worth: 0.2 }, Blissey: { worth: 0.1 } },
    start: ['Chansey', 'Dedenne', 'Fidough', 'Flabébé'],
  },
  {
    deck: 'rival-arven',
    plan: 'Search with Nasty Plot, then poison with Toxic Ripper and force switches with Intimidating Howl so it has to be paid for.',
    attackers: { Mabosstiff: 1.15, 'Toxicroak ex': 1.2, Seviper: 1, Bombirdier: 0.9 },
    others: 0.7,
    start: ['Bombirdier', 'Seviper', 'Maschiff', 'Croagunk', 'Spiritomb'],
  },
  {
    deck: 'rival-nemona',
    plan: 'Fill the Bench with Tandem Unit, charge it with Electric Generator, and take turns with two Miraidon ex and Pawmot.',
    attackers: { 'Miraidon ex': 1.25, Pawmot: 1.2, Miraidon: 1 },
    others: 0.6,
    pieces: { 'Miraidon ex': { worth: 0.15, upTo: 2 } },
    start: ['Miraidon ex', 'Miraidon', 'Rotom', 'Pachirisu', 'Pawmi'],
  },
];

/** A plan ready for use: what the deck's list adds to it. */
export interface Outlook {
  plan: JourneyPlan;
  /** The Pokemon of the deck that evolve from a name, one printing of each. */
  evolutions: ReadonlyMap<string, readonly CardDef[]>;
}

/** The player's own decks have no plan: every attacker is worth the same. */
const PLAIN: JourneyPlan = { deck: '', plan: '', attackers: {}, others: 1, start: [] };

let OUTLOOKS = new WeakMap<readonly string[], Outlook>();

/** Test games only: other numbers in the plans, such as `attackers.Pawmot` or `hand.Switch` (tryNumbers in value.ts). */
let changes: Partial<Record<string, number>> | undefined;
const KEPT = new Map<typeof changes, typeof OUTLOOKS>();
export function tryPlan(numbers?: typeof changes): void {
  KEPT.set(changes, OUTLOOKS);
  changes = numbers;
  OUTLOOKS = KEPT.get(numbers) ?? new WeakMap();
  if (KEPT.size > 3) KEPT.clear();
}

function changed(plan: JourneyPlan): JourneyPlan {
  const next: JourneyPlan = {
    ...plan,
    attackers: { ...plan.attackers },
    pieces: { ...plan.pieces },
    hand: { ...plan.hand },
  };
  for (const [key, value] of Object.entries(changes ?? {})) {
    const [part, name] = key.split('.');
    if (value === undefined || !name) continue;
    if (part === 'attackers' && name in next.attackers) next.attackers[name] = value;
    if (part === 'pieces') next.pieces![name] = { ...next.pieces![name], worth: value };
    if (part === 'hand') next.hand![name] = value;
  }
  return next;
}

/** What is known of a player's deck: its plan when it has one, and its list (open in the Journey). */
export function outlookOf(name: string | undefined, list: readonly string[]): Outlook {
  const known = OUTLOOKS.get(list);
  if (known) return known;
  const evolutions = new Map<string, CardDef[]>();
  for (const id of new Set(list)) {
    const card = CARD_DB[id];
    if (!card?.evolvesFrom) continue;
    const from = evolutions.get(card.evolvesFrom) ?? [];
    evolutions.set(card.evolvesFrom, [...from, card]);
  }
  const plan = JOURNEY_PLANS.find((one) => one.deck === name) ?? PLAIN;
  const outlook = { plan: changes ? changed(plan) : plan, evolutions };
  OUTLOOKS.set(list, outlook);
  return outlook;
}
