/**
 * The order the hand's stacks (one per different card) are shown in. A stack keeps its place while any copy of it is
 * left; new cards go to the end. (Going by the first copy in the hand would move a stack when that copy is played, to
 * wherever the next copy happens to be.)
 */
export function handOrder(previous: string[], hand: string[]): string[] {
  const held = new Set(hand);
  const kept = previous.filter((cardId) => held.has(cardId));
  return [...new Set([...kept, ...hand])];
}
