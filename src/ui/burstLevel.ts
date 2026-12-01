/** How strong the impact burst of an attack hit is: one step per 100 damage, from 0 (under 100) to 3 (300 or more). */
export const burstLevel = (damage: number): 0 | 1 | 2 | 3 =>
  Math.min(3, Math.max(0, Math.floor(damage / 100))) as 0 | 1 | 2 | 3;

/** Size is relative to the card's width. Stronger hits are bigger, redder, spikier, longer and add shock rings. */
export const BURSTS = [
  { size: 100, spikes: 8, outer: '#fde68a', inner: '#fffbeb', rings: 0, ms: 450 },
  { size: 145, spikes: 11, outer: '#fbbf24', inner: '#fef3c7', rings: 1, ms: 550 },
  { size: 190, spikes: 14, outer: '#f97316', inner: '#fde047', rings: 2, ms: 700 },
  { size: 250, spikes: 18, outer: '#ef4444', inner: '#ffffff', rings: 3, ms: 900 },
];

/** Each shock ring starts this long after the one before. */
export const SHOCK_GAP_MS = 110;

/** How long the burst of this hit takes, until its last ring has gone. */
export const burstMs = (damage: number): number => {
  const { ms, rings } = BURSTS[burstLevel(damage)];
  return ms + Math.max(0, rings - 1) * SHOCK_GAP_MS;
};
