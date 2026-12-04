import QRCode from "qrcode";

/**
 * Crisp vector QR code (one path), rendered identically on server and client.
 * `currentColor` on the slip is `--r-print-ink` on `--r-paper-hi` (DESIGN §8.2).
 */
export function QR({ value, size = 72, className = "" }: { value: string; size?: number; className?: string }) {
  let d = "";
  let n = 21;
  try {
    const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
    n = qr.modules.size;
    const data = qr.modules.data;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (data[y * n + x]) d += `M${x} ${y}h1v1h-1z`;
      }
    }
  } catch {
    d = "";
  }
  return (
    <svg
      viewBox={`-1 -1 ${n + 2} ${n + 2}`}
      width={size}
      height={size}
      className={className}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code linking to this receipt"
    >
      <path d={d} fill="currentColor" />
    </svg>
  );
}
