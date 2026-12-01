import type { Attack, GameState, PokemonInPlay } from './types';

export interface QueryContext {
  state: GameState;
  attacker?: PokemonInPlay;
  defender?: PokemonInPlay;
  attack?: Attack;
}

export type QueryHandler<T> = (value: T, ctx: QueryContext) => T;

const registry = new Map<string, QueryHandler<unknown>[]>();

/**
 * Register a handler for a named query. Every effect registered for a query gets a
 * chance to transform the value as it flows through, in registration order. Handlers
 * self-gate on the context (e.g. only act when a specific card is the defender), which
 * is what lets per-card abilities compose without hardcoding rules into the engine.
 */
export function registerQueryHandler<T>(name: string, handler: QueryHandler<T>): void {
  const list = registry.get(name) ?? [];
  list.push(handler as unknown as QueryHandler<unknown>);
  registry.set(name, list);
}

export function query<T>(name: string, value: T, ctx: QueryContext): T {
  const handlers = registry.get(name);
  if (!handlers) return value;
  let current = value;
  for (const handler of handlers) {
    current = (handler as unknown as QueryHandler<T>)(current, ctx);
  }
  return current;
}

/** Test helper: drop all registered handlers. */
export function clearQueryHandlers(): void {
  registry.clear();
}
