import { burstLevel, BURSTS, SHOCK_GAP_MS } from './burstLevel';

/** A star's outline in a 100 x 100 box, its points alternating between two radii. */
const star = (spikes: number, outer: number, inner: number) =>
  Array.from({ length: spikes * 2 }, (_, i) => {
    const angle = (Math.PI * i) / spikes;
    // (Every other long spike is a little shorter, so it looks like a burst rather than a badge.)
    const radius = i % 2 === 1 ? inner : i % 4 === 0 ? outer : outer * 0.78;
    return `${50 + radius * Math.sin(angle)},${50 - radius * Math.cos(angle)}`;
  }).join(' ');

/** The flash where an attack lands, centred on the Pokemon's card (its positioned parent). */
export function ImpactBurst({ damage, delay }: { damage: number; delay: number }) {
  const level = burstLevel(damage);
  const { size, spikes, outer, inner, rings, ms } = BURSTS[level];
  const timing = { animationDelay: `${delay}ms`, animationDuration: `${ms}ms` };
  return (
    <span
      aria-hidden
      data-burst={level}
      className="pointer-events-none absolute left-1/2 top-[40%] z-40 block aspect-square -translate-x-1/2 -translate-y-1/2"
      style={{ width: `${size}%` }}
    >
      <svg
        viewBox="0 0 100 100"
        className="anim-burst absolute inset-0 h-full w-full overflow-visible"
        style={{ ...timing, filter: `drop-shadow(0 0 ${4 + level * 5}px ${outer})` }}
      >
        <polygon points={star(spikes, 50, 22)} fill={outer} />
        <polygon points={star(spikes, 30, 14)} fill={inner} />
      </svg>
      {Array.from({ length: rings }, (_, ring) => (
        <span
          key={ring}
          className="anim-shock absolute inset-0 rounded-full border-solid"
          style={{
            ...timing,
            animationDelay: `${delay + ring * SHOCK_GAP_MS}ms`,
            borderWidth: 2 + level,
            borderColor: outer,
          }}
        />
      ))}
    </span>
  );
}
