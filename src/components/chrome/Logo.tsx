import { Glyph } from "@/design/glyphs/Glyph";
import "./chrome.css";

/**
 * `LogoMark` is the house receipt glyph of DESIGN §6 — a receipt with a 5-tooth
 * tear, two lines and one dot — drawn by the icon set (`design/glyphs`, owner
 * `dsys`), not redrawn here, so the nav, the favicon source and the intro's
 * skeleton header carry one mark. It takes `currentColor`.
 */
export function LogoMark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <Glyph name="logo" size={size} />
    </span>
  );
}

/** The wordmark: Doto `wght 850`, rounded at 40 (§8.2), at the NAV brand size. */
export function Wordmark({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[9px] ${className}`}>
      <LogoMark size={Math.round(size * 1.1)} />
      <span className="r-wordmark" style={{ fontSize: size }}>
        Receipts
      </span>
    </span>
  );
}
