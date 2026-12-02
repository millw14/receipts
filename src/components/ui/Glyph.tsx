// Deterministic 5×5 mirrored identicon for a wallet — printed-dot style.

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function Glyph({ seed, size = 28, className = "" }: { seed: string; size?: number; className?: string }) {
  let h = hash(seed || "?");
  const cells: boolean[] = [];
  for (let i = 0; i < 15; i++) {
    cells.push((h & 1) === 1);
    h = h >>> 1 || hash(seed + i);
  }
  const on: [number, number][] = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if (cells[y * 3 + x]) {
        on.push([x, y]);
        if (x < 2) on.push([4 - x, y]);
      }
    }
  }
  const accent = hash(seed + "a") % 4 === 0;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      className={`shrink-0 bg-ink-3 ${className}`}
      aria-hidden="true"
    >
      {on.map(([x, y], i) => (
        <circle
          key={i}
          cx={x + 1.5}
          cy={y + 1.5}
          r={0.42}
          fill={accent && i === 0 ? "var(--color-hi)" : "var(--color-bone-2)"}
        />
      ))}
    </svg>
  );
}
