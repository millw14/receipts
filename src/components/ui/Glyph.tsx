/**
 * ui/Glyph.tsx — the WALLET IDENTICON (DESIGN §7 preamble, §8.2, §8.5).
 * Owner `app1`.
 *
 * A deterministic 5 × 5 mirrored identicon. It is NOT an icon set — that is
 * `src/design/glyphs/Glyph.tsx` (owner `dsys`) — and it keeps its identicon:
 * the same seed draws the same seal it always has, now in `--r-violet` dots on
 * a `--r-paper-lo` square with the accent dot in `--r-hi`. The frame is `.seal`
 * (globals.css), the one place this component is styled. `CallerScreen`'s
 * 7 × 7 seal is this component at 64 px, not a new hash.
 *
 * API unchanged: `Glyph({ seed, size })`.
 */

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
    <span
      className={`seal ${className}`}
      style={{ width: size, height: size }}
      data-glyph-seed={seed}
      aria-hidden="true"
    >
      <svg viewBox="0 0 7 7" width={size} height={size}>
        {on.map(([x, y], i) =>
          accent && i === 0 ? (
            // The accent dot: highlighter, held by a hairline of ink so it reads
            // as a marked dot rather than a missing one on the paper-lo square.
            <circle
              key={i}
              cx={x + 1.5}
              cy={y + 1.5}
              r={0.44}
              fill="var(--r-hi)"
              stroke="var(--r-ink)"
              strokeWidth={0.09}
            />
          ) : (
            <circle key={i} cx={x + 1.5} cy={y + 1.5} r={0.42} fill="var(--r-violet)" />
          ),
        )}
      </svg>
    </span>
  );
}
