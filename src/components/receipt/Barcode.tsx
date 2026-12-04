// Decorative barcode derived from the transaction signature: every receipt's
// bars are unique to its signature, so two receipts never look alike.
// Printed in the receipt's one ink (`currentColor`, `--r-print-ink` on the slip)
// on `--r-paper-hi`, with crisp edges like a thermal head's (DESIGN §8.2).

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function Barcode({ value, height = 34, className = "" }: { value: string; height?: number; className?: string }) {
  const chars = (value || "receipts").slice(0, 44);
  const rects: { x: number; w: number }[] = [];
  let x = 0;
  // quiet zone + start guard
  x += 4;
  rects.push({ x, w: 1 }, { x: x + 2, w: 1 });
  x += 4;
  for (const ch of chars) {
    const v = Math.max(0, B58.indexOf(ch));
    const widths = [1 + (v & 1) + ((v >> 4) & 1), 1 + ((v >> 1) & 1), 1 + ((v >> 2) & 3) % 3];
    const gaps = [1 + ((v >> 3) & 1), 1 + ((v >> 5) & 1), 1];
    for (let i = 0; i < 3; i++) {
      rects.push({ x, w: widths[i] });
      x += widths[i] + gaps[i];
    }
  }
  rects.push({ x, w: 1 }, { x: x + 2, w: 1 });
  x += 7;
  return (
    <svg
      viewBox={`0 0 ${x} 10`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={0} width={r.w} height={10} fill="currentColor" />
      ))}
    </svg>
  );
}
