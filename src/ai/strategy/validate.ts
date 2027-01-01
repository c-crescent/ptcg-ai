import { BOT_CARDS } from '../../cards/data';
import { SUPPORTED } from '../conditions';
import type {
  AttachRule,
  CardSelector,
  Condition,
  DeckStrategy,
  GeneralStrategy,
  Preference,
  Priorities,
  Step,
  UseRule,
} from './types';

/**
 * Finds the mistakes types can't: a misspelled or absent card, an undefined role, an attack its Pokemon
 * doesn't have. Cards the bot plays with must be in its own deck; cards it looks for on the opponent's side
 * only need to exist.
 */

/** A card of the deck, or an Ability of one. */
const knownTry = (name: string, mine: Set<string>): boolean =>
  mine.has(name) ||
  BOT_CARDS.some((one) => mine.has(one.name) && one.abilities?.some((ability) => ability.name === name));

const ALL_NAMES = new Set(BOT_CARDS.map((card) => card.name));

interface Scope {
  /** The bot's own cards: its deck, or every card for the general strategy. */
  mine: Set<string>;
  roles: Set<string>;
  problems: string[];
}

function card(scope: Scope, selector: CardSelector | undefined, at: string, anyCard = false): void {
  if (selector === undefined) return;
  if (typeof selector === 'string' || Array.isArray(selector)) {
    for (const name of typeof selector === 'string' ? [selector] : selector) {
      if (!ALL_NAMES.has(name)) scope.problems.push(`${at}: no card is called "${name}"`);
      else if (!anyCard && !scope.mine.has(name)) {
        scope.problems.push(`${at}: "${name}" is not in the deck`);
      }
    }
  } else if ('role' in selector && !scope.roles.has(selector.role)) {
    scope.problems.push(`${at}: no role is called "${selector.role}"`);
  }
}

function condition(scope: Scope, when: Condition | undefined, at: string): void {
  if (!when) return;
  const kind = Object.keys(when).find((key) => SUPPORTED.includes(key));
  if (!kind) scope.problems.push(`${at}: the bot can't work out ${JSON.stringify(when)} yet`);
  if ('all' in when) when.all.forEach((part) => condition(scope, part, at));
  else if ('any' in when) when.any.forEach((part) => condition(scope, part, at));
  else if ('not' in when) condition(scope, when.not, at);
  else if ('opponentKnocksOut' in when) card(scope, when.opponentKnocksOut, at);
  else if ('threatened' in when) card(scope, when.threatened, at);
  else if ('count' in when) card(scope, when.count, at, when.of === 'opponent');
  else if ('energyOn' in when) card(scope, when.energyOn, at, when.of === 'opponent');
  else if ('damageOn' in when) card(scope, when.damageOn, at, when.of === 'opponent');
  else if ('stadium' in when && when.stadium !== null) card(scope, when.stadium, at, true);
}

const preferences = (scope: Scope, list: Preference[] = [], at: string, anyCard = false) =>
  list.forEach((entry, i) => {
    card(scope, entry.card, `${at}[${i}]`, anyCard);
    condition(scope, entry.when, `${at}[${i}]`);
  });

const steps = (scope: Scope, list: Step[] = [], at: string) =>
  list.forEach((step, i) => {
    card(scope, step.cards, `${at}[${i}]`);
    condition(scope, step.when, `${at}[${i}]`);
  });

function priorities(scope: Scope, all: Priorities = {}): void {
  for (const [name, list] of Object.entries(all)) {
    // Targets are the opponent's Pokemon.
    preferences(scope, list, `priorities.${name}`, name === 'target');
  }
}

const attach = (scope: Scope, list: AttachRule[] = []) =>
  list.forEach((rule, i) => {
    card(scope, rule.card, `attach[${i}]`);
    card(scope, rule.to, `attach[${i}]`);
    condition(scope, rule.when, `attach[${i}]`);
  });

const uses = (scope: Scope, list: UseRule[] = []) =>
  list.forEach((rule, i) => {
    card(scope, rule.card, `uses[${i}]`);
    condition(scope, rule.when, `uses[${i}]`);
    // What a card aims at can be on either side.
    preferences(scope, rule.targets, `uses[${i}].targets`, true);
  });

export function generalProblems(general: GeneralStrategy): string[] {
  const scope: Scope = { mine: ALL_NAMES, roles: new Set(), problems: [] };
  steps(scope, general.sequence, 'sequence');
  priorities(scope, general.priorities);
  attach(scope, general.attach);
  general.lines.forEach((line) => {
    condition(scope, line.when, `line "${line.name}"`);
    steps(scope, line.steps, `line "${line.name}"`);
  });
  uses(scope, general.uses);
  for (const name of Object.keys(general.purposes)) card(scope, name, 'purposes', true);
  return scope.problems;
}

/** `deckCards` are the names of the cards in the deck the strategy is for. */
export function deckProblems(strategy: DeckStrategy, deckCards: Iterable<string>): string[] {
  const scope: Scope = {
    mine: new Set(deckCards),
    roles: new Set(Object.keys(strategy.roles ?? {})),
    problems: [],
  };
  for (const [role, names] of Object.entries(strategy.roles ?? {})) {
    card(scope, names, `roles.${role}`);
  }
  strategy.board?.forEach((piece, i) => {
    card(scope, piece.card, `board[${i}]`);
    condition(scope, piece.when, `board[${i}]`);
  });
  card(scope, strategy.attackers?.main, 'attackers.main');
  card(scope, strategy.attackers?.secondary, 'attackers.secondary');
  card(scope, strategy.liabilities, 'liabilities');
  card(scope, strategy.neverHeldBack, 'neverHeldBack');
  card(scope, strategy.swapWhenDamaged, 'swapWhenDamaged');
  card(scope, strategy.opening, 'opening');
  card(scope, strategy.searcher && [strategy.searcher.card, strategy.searcher.until], 'searcher');
  condition(scope, strategy.openingWhen, 'openingWhen');
  strategy.energyBenchmarks?.forEach((entry, i) => {
    card(scope, entry.pokemon, `energyBenchmarks[${i}]`);
    condition(scope, entry.when, `energyBenchmarks[${i}]`);
    condition(scope, entry.extraWhen, `energyBenchmarks[${i}]`);
  });
  strategy.benchOnly?.forEach((entry, i) => {
    card(scope, entry.card, `benchOnly[${i}]`);
    condition(scope, entry.when, `benchOnly[${i}]`);
  });
  card(scope, Object.keys(strategy.setUpAtMost ?? {}), 'setUpAtMost');
  strategy.recover?.forEach((entry, i) => {
    card(scope, entry.card, `recover[${i}]`);
    condition(scope, entry.when, `recover[${i}]`);
  });
  strategy.lines?.forEach((line) => {
    condition(scope, line.when, `line "${line.name}"`);
    steps(scope, line.steps, `line "${line.name}"`);
  });
  steps(scope, strategy.sequence, 'sequence');
  card(scope, strategy.evolutionSearch, 'evolutionSearch');
  strategy.tries?.forEach((name) => {
    if (!knownTry(name, scope.mine)) scope.problems.push(`tries: the deck has no card or Ability "${name}"`);
  });
  priorities(scope, strategy.priorities);
  attach(scope, strategy.attach);
  uses(scope, strategy.uses);
  strategy.attacks?.forEach((rule, i) => {
    const at = `attacks[${i}]`;
    card(scope, rule.pokemon, at);
    // (Any printing of that name: a deck may use one, and a copied attack comes from elsewhere.)
    const known = BOT_CARDS.some(
      (c) => c.name === rule.pokemon && c.attacks?.some((a) => a.name === rule.attack),
    );
    if (!known) scope.problems.push(`${at}: ${rule.pokemon} has no attack "${rule.attack}"`);
    condition(scope, rule.when, at);
    preferences(scope, rule.targets, `${at}.targets`, true);
  });
  return scope.problems;
}
