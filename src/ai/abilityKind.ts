export type AbilityKind = 'search' | 'draw' | null;

/**
 * What an Ability does for the deck: it searches it, or it draws from it (a search that also draws is a search).
 * Looking at the top cards of the deck (Metal Maker, Recon Directive) is a draw: it takes what chance deals, so
 * it waits until the searches have thinned the deck.
 */
export function abilityKind(ability: { effect: string }): AbilityKind {
  if (/Search your deck/i.test(ability.effect)) return 'search';
  return /\bdraws?\b|\blook at the top \d+ cards? of your deck/i.test(ability.effect)
    ? 'draw'
    : null;
}

/** An Ability that draws and does nothing else: it uses no card of the hand, looks at nothing and moves no Pokemon. */
export const drawsOnly = (ability: { effect: string }): boolean =>
  abilityKind(ability) === 'draw' && !/discard|attach|look at|shuffle|switch/i.test(ability.effect);
