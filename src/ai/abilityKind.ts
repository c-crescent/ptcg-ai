export type AbilityKind = 'search' | 'draw' | null;

/** What an Ability does for the deck: it searches it, or it draws from it (a search that also draws is a search). */
export function abilityKind(ability: { effect: string }): AbilityKind {
  if (/Search your deck/i.test(ability.effect)) return 'search';
  return /\bdraws?\b/i.test(ability.effect) ? 'draw' : null;
}
