// og/ReceiptCard.tsx — the 1200 × 630 share cards (DESIGN §8.3). Owner `og2`
// (built by `app2`).
//
// Satori-safe JSX: flexbox and inline styles only, and every div with more than
// one child sets `display: flex`. The three cards are the paper system printed
// flat: `--r-paper-hi` stock with the 16 px dot grid and a serrated top edge,
// one print ink, green and red only for direction and outcome, DEMO / SPECIMEN
// in the app's 80 % DEMO violet (r18 A18-03, after ERRATA 03:54's 30 %). EVERY numeral goes
// through `splitDotoNum` (§7.13): Doto runs for the digits, the decimal point
// as one Doto dot whose bottom edge sits on the digits' bottom dot row
// (ERRATA 2026-12-04 14:55, amending 2026-12-03 18:57), units in Martian.

import type { ReactNode } from "react";
import { DOTO_MIN_PX, groupSeparator, groupsFrom1000, joinDotoRuns, splitDotoNum, type DotoRun } from "@/design/dotoSplit";
import { GLYPH_CAPS, GLYPH_JOINS, GLYPH_PATHS, GLYPH_STROKE, GLYPH_VIEWBOX } from "@/design/glyphs/paths";
import { priceDecimals } from "@/lib/client/format";
import { closedFlat, FLAT_WORD } from "@/lib/flat";
import type { CallStatus, CallView, CallerStats, Dir } from "@/lib/types";
import { OG_FACE, type OgWeight } from "./fonts";

/** `design/tokens.css` as literals — Satori cannot read custom properties. */
const T = {
  paper: "#ECEAE4",
  paperHi: "#FAF9F4",
  paperLo: "#E1DEE3",
  dot: "#BDB6CB",
  rule: "#CFC9D8",
  ink: "#221D2B",
  ink2: "#4A4453",
  ink3: "#655E70",
  ink4: "#A49FAD",
  print: "#201C2C",
  violet: "#443493",
  violetDeep: "#302171",
  violetNight: "#171038",
  long: "#0E6B45",
  short: "#B5301C",
  void: "#2B2633",
  hi: "#F0F24A",
  shadow: "rgba(34,29,43,0.10)",
  hair: "rgba(34,29,43,0.14)",
  // --r-violet at 80 %: the app's one DEMO ink (r18 A18-03, `--rc-over` / `.lb-demo` / the intro's
  // `.r-ply-demo`). At 30 % (ERRATA 03:54) the shared card's DEMO and SPECIMEN read 1.7:1 on the
  // paper, so a link unfurled the page's mark visibly fainter than the page it opens (r18 appF).
  overprint: "rgba(68,52,147,0.80)",
};

/** The fields the paper needs. Both CallView and the UI's ReceiptData fit it. */
export interface PaperData {
  id: string | null;
  caller: string | null;
  market: string;
  dir: Dir;
  slot: number | null;
  status: CallStatus | "draft";
  entry: number | null;
  tp: number | null;
  sl: number | null;
  exitPrice: number | null;
  markPrice: number | null;
  returnPct: number | null;
  /** A seeded demo row: the card makes no chain claim and no "live" claim for it (app10). */
  demo?: boolean;
}

/**
 * The card's words, for a stamped row and for a seeded demo row (app10, HON-02 / ART-01). A
 * seeded row was never on Solana and nothing about it is live, so its card says what the page
 * says (ERRATA 2026-12-05 15:40 "Seeded slips and Phoenix"): no "STAMPED ON SOLANA", no slot,
 * no "ON RECORD", no "@ MARK", no "LIVE", and the band names it a seeded demo.
 */
export function cardWords(d: { demo?: boolean; status: PaperData["status"] }) {
  const demo = d.demo === true;
  const settled = isSettled(d.status);
  return {
    band: demo ? "RECEIPTS · SEEDED DEMO · NOT ON CHAIN" : "RECEIPTS · STAMPED ON SOLANA · PRICED BY PHOENIX",
    slipHead: demo ? "TRADE CALL · SEEDED DEMO" : "TRADE CALL · STAMPED ON SOLANA",
    slipEntry: demo ? "ENTRY · SEEDED" : "ENTRY @ MARK",
    levelEntry: demo ? "ENTRY · SEEDED" : "ENTRY · MARK",
    state: settled ? "FINAL" : d.status === "pending" ? "PRICING" : demo ? "OPEN" : "LIVE",
    showSlot: !demo,
  };
}

/* ── formatting ─────────────────────────────────────────────────────────── */
const short = (a: string, n = 4) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);
const horizon = (s: number) => (s % 86400 === 0 && s >= 2 * 86400 ? `${s / 86400}D` : `${Math.round(s / 3600)}H`);
const isSettled = (s: PaperData["status"]) => s === "target" || s === "stopped" || s === "closed";
const outcome = (x: number | null) => (x == null || x === 0 ? T.ink : x > 0 ? T.long : T.short);

/*
 * The numerals' runs, from `design/dotoSplit` — the one split (§7.13), in its
 * server-safe module (ERRATA 2026-12-04 05:32; `DotoNum.tsx` is a client module
 * and its exports cannot be called from this route). Each helper passes exactly
 * what `receipt/nums.tsx` passes `DotoNum` on the web, so a card prints the same
 * digits as the page it unfurls: `priceDecimals` and grouping from 1,000 for a
 * price (decided on the rounded value, `groupsFrom1000`: 999.995 prints
 * `1,000.00`), two decimals and an explicit sign for a return, a thin-space group
 * separator below 32 px and a comma from 32 px (`groupSeparator(size)`), and one
 * dash cell — never `0` — for a value that is absent. Exported for
 * `numerals.test.ts`, which holds them to `nums.tsx` and to `fmtPrice`.
 */
const present = (n: number | null | undefined): n is number => n != null && Number.isFinite(n);
export const priceRuns = (p: number | null | undefined, size: number): DotoRun[] =>
  present(p)
    ? splitDotoNum(p, { frac: priceDecimals(p), group: groupsFrom1000(p, priceDecimals(p)), sep: groupSeparator(size) })
    : splitDotoNum(null, { absentWhole: 1 });
export const pctRuns = (x: number | null | undefined, size: number): DotoRun[] =>
  present(x)
    ? splitDotoNum(x, { frac: 2, unit: "%", sign: x === 0 ? "auto" : "always", sep: groupSeparator(size) })
    : splitDotoNum(null, { absentWhole: 1, frac: 2, unit: "%" });
export const intRuns = (n: number | null | undefined, size = 15): DotoRun[] =>
  present(n)
    ? splitDotoNum(Math.round(n), { frac: 0, group: groupsFrom1000(n, 0), sep: groupSeparator(size) })
    : splitDotoNum(null, { absentWhole: 1 });

/*
 * One Doto dot (ERRATA 2026-12-03 18:57): the point is a square the size of a
 * rendered Doto dot at this size, not the 0.16 em pitch-derived blot. paper.css
 * measures the dot as 0.080 + (wght − 760) / 15000 em, which is 0.076 em at the
 * cards' static Doto 700 — 7.3 px at 96 px, 2.3 px at 30. Margins are §7.13's
 * `0 .10em`, as on the web `.r-dp`.
 */
const DOT_EM = 0.08 + (700 - 760) / 15000;
/*
 * WHERE SATORI PUTS THE BASELINE, measured rather than guessed (og2, 12-04).
 *
 * Satori gives a text node no baseline of its own, so the row aligns box
 * BOTTOMS (`flex-end`) and each substituted run is placed from the bottom of a
 * `lineHeight: 1` box. Inside that box Satori centres the face's content area
 * (ascender + descender) and ROUNDS the baseline to a whole pixel:
 *
 *   baseline below the box top = round(asc + (1 − (asc − desc)) / 2) em × size
 *
 * Doto-700.ttf: hhea 950 / −250 on 1000 upm  → 0.85 em; Martian Mono 500:
 * 1000 / −200 → 0.90 em. The rounding is visible in the rendered digits: their
 * bottom dot row ends 15.2 px above the box bottom at 96 px (0.158 em) but
 * 4.4 px above it at 30 px (0.147 em) — exactly `size − round(0.85 size)` plus
 * Doto's 0.012 em (the bottom row's ink starts 0.05 em − dot / 2 above the
 * baseline, paper.css `.r-dp`).
 *
 * ERRATA 2026-12-04 14:55 puts the point's bottom edge ON that row, which no
 * whole-pixel box can do at every size: the layout snaps a div to the pixel
 * grid while the glyph paths land on fractional rows. So the point is drawn as
 * an SVG rect inside a box exactly as tall as the digits' own box — the same
 * bottom edge, the same fractional row, antialiased the same way as the dots
 * beside it, and exactly one Doto dot square (0.076 em, not a rounded 2 or 7).
 */
const DOTO_BASELINE_EM = 0.85;
const MONO_BASELINE_EM = 0.9;
const DOTO_ROW_EM = 0.05 - DOT_EM / 2;
const UNIT_EM = 0.62;
/** Martian Mono's advance: 0.7 em for every glyph (MartianMono-500.ttf hmtx, 700 / 1000). */
const MONO_ADV_EM = 0.7;
/** px from a `lineHeight: 1` box's bottom up to its (rounded) baseline. */
const baselineUp = (size: number, em: number) => size - Math.round(em * size);
/**
 * The largest Martian size, ≤ `max` and in half pixels, at which a one-line run
 * of `chars` glyphs tracked `trackEm` fits `width`. The fine print on the slips
 * (a link, a host) is set with it, so a long deploy host shrinks the line
 * instead of wrapping it under the band or into its neighbour.
 */
export function monoFit(chars: number, width: number, max: number, trackEm: number): number {
  return Math.min(max, Math.floor((2 * width) / (Math.max(chars, 1) * (MONO_ADV_EM + trackEm))) / 2);
}

/** The substituted point: one Doto dot whose bottom edge is the digits' bottom dot row. */
function DecimalPoint({ size, color }: { size: number; color: string }) {
  const d = DOT_EM * size;
  // The advance is §7.13's `0 .10em` on either side, rounded to a whole box;
  // the dot is centred in it, so neither margin moves by more than half a pixel.
  const w = Math.round(d + 0.2 * size);
  const bottom = size - baselineUp(size, DOTO_BASELINE_EM) - DOTO_ROW_EM * size;
  return (
    <svg width={w} height={size} viewBox={`0 0 ${w} ${size}`} style={{ flexShrink: 0 }}>
      <rect x={(w - d) / 2} y={bottom - d} width={d} height={d} fill={color} />
    </svg>
  );
}

/**
 * A numeral, printed from its runs. At 18 px and up the digits are Doto and the
 * point is the substituted dot; below 18 px the whole string is Martian
 * (§7.13's glyph policy), exactly as `DotoNum` renders it on the web.
 */
function Num({ runs, size, color, weight = 700 }: { runs: DotoRun[]; size: number; color: string; weight?: OgWeight }) {
  if (size < DOTO_MIN_PX) {
    return (
      <span style={{ fontFamily: OG_FACE.mono, fontSize: size, color, fontWeight: 500 }}>{joinDotoRuns(runs)}</span>
    );
  }
  const digitsUp = baselineUp(size, DOTO_BASELINE_EM);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", color, lineHeight: 1 }}>
      {runs.map((r, i) => {
        if (r.t === "dp") return <DecimalPoint key={i} size={size} color={color} />;
        if (r.t === "dash") {
          // §7.13's absent digit: a 0.08 em rule in the middle dot row, .31 em up.
          return (
            <div
              key={i}
              style={{ display: "flex", width: 0.6 * size, height: 0.08 * size, marginBottom: digitsUp + 0.31 * size, background: color }}
            />
          );
        }
        if (r.t === "mono") {
          // The unit stands on the digits' baseline: lift its box by the gap
          // between the two rounded baselines.
          const unit = UNIT_EM * size;
          return (
            <span
              key={i}
              style={{
                fontFamily: OG_FACE.mono,
                fontWeight: 500,
                fontSize: unit,
                lineHeight: 1,
                marginLeft: 0.08 * size,
                marginBottom: digitsUp - baselineUp(unit, MONO_BASELINE_EM),
              }}
            >
              {r.s}
            </span>
          );
        }
        return (
          <span key={i} style={{ fontFamily: OG_FACE.doto, fontWeight: weight, fontSize: size, letterSpacing: 0 }}>
            {r.s}
          </span>
        );
      })}
    </div>
  );
}

/* ── the paper ───────────────────────────────────────────────────────────── */

/** The slip's outline: cutter teeth along the top (and the bottom, unless torn). */
function slipPath(w: number, h: number, tooth = 10, depth = 5, torn = false) {
  const n = Math.max(1, Math.round(w / tooth));
  const step = w / n;
  let d = `M0 ${depth}`;
  for (let i = 0; i < n; i++) d += ` L${(i + 0.5) * step} 0 L${(i + 1) * step} ${depth}`;
  d += ` L${w} ${h - depth}`;
  if (torn) {
    // a hand tear: uneven bites, deterministic so a card never changes on re-render
    const bites = [9, 4, 12, 6, 10, 3, 8, 13, 5, 9, 7, 11, 4, 10, 6, 12];
    const m = 26;
    for (let i = m; i > 0; i--) d += ` L${((i - 0.5) * w) / m} ${h - bites[i % bites.length]} L${((i - 1) * w) / m} ${h - depth - (bites[(i * 7) % bites.length] % 5)}`;
  } else {
    for (let i = n; i > 0; i--) d += ` L${(i - 0.5) * step} ${h} L${(i - 1) * step} ${h - depth}`;
  }
  return d + " Z";
}

function Slip({ w, h, torn = false, children }: { w: number; h: number; torn?: boolean; children: ReactNode }) {
  return (
    <div style={{ position: "relative", width: w, height: h, display: "flex" }}>
      <svg width={w + 6} height={h + 6} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={slipPath(w, h, 10, 5, torn)} fill={T.shadow} transform="translate(5 5)" />
        <path d={slipPath(w, h, 10, 5, torn)} fill={T.paperHi} stroke={T.hair} strokeWidth={1} />
      </svg>
      {children}
    </div>
  );
}

/** The 16 px dot grid and the serrated top edge (8 px period, 4 px depth). */
function Stock() {
  let teeth = "M0 4";
  for (let x = 0; x < 1200; x += 8) teeth += ` L${x + 4} 0 L${x + 8} 4`;
  teeth += " L1200 6 L0 6 Z";
  return (
    <svg width={1200} height={630} style={{ position: "absolute", left: 0, top: 0 }}>
      <defs>
        <pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="8" cy="8" r="0.9" fill={T.dot} />
        </pattern>
      </defs>
      <rect width="1200" height="630" fill={T.paperHi} />
      <rect width="1200" height="630" fill="url(#dots)" />
      <rect width="1200" height="5" fill={T.paperLo} />
      <path d={teeth} fill={T.paperHi} />
    </svg>
  );
}

/** The 72 px `--r-violet` band (§8.3). */
function Band({ text = "RECEIPTS · STAMPED ON SOLANA · PRICED BY PHOENIX" }: { text?: string }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 558,
        width: 1200,
        height: 72,
        display: "flex",
        alignItems: "center",
        padding: "0 56px",
        background: T.violet,
        color: T.paper,
        fontFamily: OG_FACE.mono,
        fontWeight: 500,
        fontSize: 22,
        letterSpacing: 2.6,
      }}
    >
      {text}
    </div>
  );
}

function Frame({ children, band = true, bandText }: { children: ReactNode; band?: boolean; bandText?: string }) {
  return (
    <div style={{ width: 1200, height: 630, display: "flex", position: "relative", color: T.ink, fontFamily: OG_FACE.mono }}>
      <Stock />
      {children}
      {band ? <Band text={bandText} /> : null}
    </div>
  );
}

/**
 * The house receipt glyph (§6), drawn from the one source every surface uses
 * (`GLYPH_PATHS.logo`: the slip, its 5-tooth tear, two lines, the dot and the
 * §6.1 signature notch), with the UI group's butt caps and mitred joins, as
 * `glyphs/Glyph.tsx`, `icon.svg`, the favicon and the nav draw it.
 */
function LogoGlyph({ size = 24, color = T.print }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${GLYPH_VIEWBOX} ${GLYPH_VIEWBOX}`}>
      <path
        d={GLYPH_PATHS.logo}
        fill="none"
        stroke={color}
        strokeWidth={GLYPH_STROKE}
        strokeLinecap={GLYPH_CAPS.ui}
        strokeLinejoin={GLYPH_JOINS.ui}
        strokeMiterlimit={4}
      />
    </svg>
  );
}

/* ── stamps ──────────────────────────────────────────────────────────────── */

/**
 * The open stamp of a seeded demo row: `receipt/Stamp.tsx`'s SEEDED_STAMP text, in the card's caps.
 * Written out, not imported: Stamp.tsx is a client module, and an OG route would import a client
 * reference instead of the string (a test pins the two together).
 */
export const SEEDED_STAMP_TEXT = "SEEDED DEMO";

/**
 * `receipt/Stamp.tsx`'s map, in ink: target → long, stopped → short, closed → void, open → violet.
 * `flat`: closed flat the moment its entry locked (lib/flat.ts), so FLAT, never EXPIRED, in the
 * same void ink (ERRATA 2026-12-07 16:31).
 */
export function stampOf(s: PaperData["status"], demo = false, flat = false): { text: string; ink: string } | null {
  if (s === "target") return { text: "TARGET HIT", ink: T.long };
  if (s === "stopped") return { text: "STOPPED OUT", ink: T.short };
  if (s === "closed") return { text: flat ? FLAT_WORD.toUpperCase() : "EXPIRED", ink: T.void };
  // a seeded open row was never put on record: the page's own open stamp (receipt/Stamp SEEDED_STAMP)
  if (s === "open") return demo ? { text: SEEDED_STAMP_TEXT, ink: T.violet } : { text: "ON RECORD", ink: T.violet };
  return null;
}

/** §7.12's angle: -8° to +4° from the id's FNV-1a hash, as `design/StampMark` computes it. */
function angleOf(seed: string | null) {
  if (!seed) return -8;
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return Math.round((-8 + (h % 1201) / 100) * 100) / 100;
}

/*
 * How wide a StampBox prints, so the call card can keep its return clear of
 * the stamp. Big Shoulders Stencil 800's advances (BigShouldersStencil-800.ttf
 * hmtx, rounded up): the space .218, I .241, L .398, F .421, T .421, Z .415,
 * E .428, N .597, M .809, W .838 em, and every other cap ≤ .51 em.
 */
const STENCIL_EM: Record<string, number> = { " ": 0.22, I: 0.25, L: 0.4, F: 0.43, T: 0.43, Z: 0.42, E: 0.43, N: 0.6, M: 0.81, W: 0.84 };
/** The StampBox's footprint across the row: its box (rules, padding, tracked caps) turned by `rotate`. */
export function stampSpan(text: string, size: number, rotate: number): number {
  const frame = 2 * (Math.max(3, size / 12) + 3 + 1.5);
  const caps = [...text].reduce((em, c) => em + (STENCIL_EM[c] ?? 0.51) + 0.04, 0);
  const w = (caps + 0.6) * size + frame;
  const h = 1.24 * size + frame;
  const a = (Math.abs(rotate) * Math.PI) / 180;
  return w * Math.cos(a) + h * Math.sin(a);
}

/** Stencil caps in a double rule (an outer 4 px and an inner 1.5 px line, 3 px apart). */
function StampBox({ text, ink, size, rotate, sub }: { text: string; ink: string; size: number; rotate: number; sub?: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", transform: `rotate(${rotate}deg)` }}>
      <div style={{ display: "flex", border: `${Math.max(3, size / 12)}px solid ${ink}`, borderRadius: 3, padding: 3 }}>
        <div
          style={{
            display: "flex",
            border: `1.5px solid ${ink}`,
            borderRadius: 2,
            padding: `${size * 0.16}px ${size * 0.3}px ${size * 0.08}px`,
            color: ink,
            fontFamily: OG_FACE.stencil,
            fontWeight: 800,
            fontSize: size,
            lineHeight: 1,
            letterSpacing: size * 0.04,
          }}
        >
          {text}
        </div>
      </div>
      {sub ? <div style={{ display: "flex", marginTop: 6 }}>{sub}</div> : null}
    </div>
  );
}

/**
 * DEMO / SPECIMEN, struck like the app's `.rc-over-mark` (receipt.css): Stencil
 * in a double rule, in the 80 % DEMO violet. `rotate` is the app's: −24°
 * on a full receipt, −18° on a compact one.
 */
function Overprint({
  text,
  size,
  top,
  left,
  width,
  rotate = -22,
}: {
  text: string;
  size: number;
  top: number;
  left: number;
  width: number;
  rotate?: number;
}) {
  return (
    <div
      style={{
        position: "absolute",
        top,
        left,
        width,
        display: "flex",
        justifyContent: "center",
        transform: `rotate(${rotate}deg)`,
      }}
    >
      <div style={{ display: "flex", border: `${Math.max(3, size / 10)}px solid ${T.overprint}`, borderRadius: 3, padding: 2 }}>
        <div
          style={{
            display: "flex",
            border: `1.5px solid ${T.overprint}`,
            borderRadius: 2,
            padding: `${size * 0.12}px ${size * 0.22}px ${size * 0.04}px ${size * 0.28}px`,
            color: T.overprint,
            fontFamily: OG_FACE.stencil,
            fontWeight: 800,
            fontSize: size,
            lineHeight: 1,
            letterSpacing: size * 0.06,
          }}
        >
          {text}
        </div>
      </div>
    </div>
  );
}

/* ── the printed receipt ─────────────────────────────────────────────────── */

function Lead() {
  return (
    <div
      style={{
        display: "flex",
        flexGrow: 1,
        height: 2,
        margin: "0 10px 5px",
        backgroundImage: `linear-gradient(90deg, ${T.ink4} 40%, transparent 40%)`,
        backgroundSize: "5px 2px",
      }}
    />
  );
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", fontSize: 15, lineHeight: 1.75 }}>
      <span style={{ color: T.ink3, letterSpacing: 1.6 }}>{k}</span>
      <Lead />
      <div style={{ display: "flex", color: T.print }}>{children}</div>
    </div>
  );
}

function Rule({ double = false }: { double?: boolean }) {
  const line = {
    display: "flex",
    height: 1.5,
    backgroundImage: `linear-gradient(90deg, ${T.ink3} 50%, transparent 50%)`,
    backgroundSize: "4px 1.5px",
  } as const;
  return double ? (
    <div style={{ display: "flex", flexDirection: "column", gap: 3, margin: "12px 0" }}>
      <div style={line} />
      <div style={line} />
    </div>
  ) : (
    <div style={{ ...line, margin: "11px 0" }} />
  );
}

function SideTag({ dir, size = 14 }: { dir: Dir; size?: number }) {
  const long = dir === "long";
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: size * 0.45,
        padding: `${size * 0.32}px ${size * 0.6}px ${size * 0.26}px`,
        background: long ? T.long : T.short,
        color: T.paperHi,
        fontFamily: OG_FACE.mono,
        fontWeight: 500,
        fontSize: size,
        lineHeight: 1,
        letterSpacing: size * 0.16,
      }}
    >
      <span>{long ? "LONG" : "SHORT"}</span>
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 8 8">
        <path d={long ? "M4 0.6 7.6 7.2H0.4Z" : "M4 7.4 0.4 0.8h7.2Z"} fill={T.paperHi} />
      </svg>
    </div>
  );
}

/** The thermal slip, as `receipt/Receipt.tsx` prints it, at OG scale. */
function Paper({ d, host, overprint, w = 372, h = 600 }: { d: PaperData; host: string; overprint?: string; w?: number; h?: number }) {
  const settled = isSettled(d.status);
  const words = cardWords(d);
  const at = settled ? d.exitPrice : d.markPrice;
  const retRuns = pctRuns(d.returnPct, RETURN_PX);
  const room = w - 56 - runsWidth(retRuns, RETURN_PX);
  const beside = room >= DEMO_BESIDE_MIN;
  const link = slipLink(host, d.id, w - 56);
  return (
    <Slip w={w} h={h}>
      {overprint && !beside ? <HeadOverprint text={overprint} slipW={w} /> : null}
      <div
        style={{
          position: "absolute",
          left: 28,
          top: 28,
          width: w - 56,
          display: "flex",
          flexDirection: "column",
          color: T.print,
          fontFamily: OG_FACE.mono,
          fontWeight: 500,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <LogoGlyph size={24} />
          <span style={{ marginTop: 6, fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: 28, letterSpacing: 4.5 }}>
            RECEIPTS
          </span>
          <span style={{ marginTop: 4, fontSize: 11.5, letterSpacing: 2, color: T.ink2 }}>
            {words.slipHead}
          </span>
        </div>
        <Rule double />
        <Row k="CALL NO.">
          <span>{d.id ?? "DRAFT"}</span>
        </Row>
        <Row k="CALLER">
          <span>{d.caller ? short(d.caller, 5) : "—"}</span>
        </Row>
        <Row k="SLOT">
          {words.showSlot ? <Num runs={intRuns(d.slot)} size={15} color={T.print} /> : <span>—</span>}
        </Row>
        <Rule />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: d.market.length > 5 ? 26 : 32 }}>
            {`${d.market}-PERP`}
          </span>
          <SideTag dir={d.dir} size={13} />
        </div>
        <Rule />
        <Row k={words.slipEntry}>
          <Num runs={priceRuns(d.entry, 15)} size={15} color={T.print} />
        </Row>
        <Row k="TARGET">
          <Num runs={priceRuns(d.tp, 15)} size={15} color={T.print} />
        </Row>
        <Row k="STOP">
          <Num runs={priceRuns(d.sl, 15)} size={15} color={T.print} />
        </Row>
        <Row k={settled ? "EXIT" : "MARK NOW"}>
          <Num runs={priceRuns(at, 15)} size={15} color={T.print} />
        </Row>
        <Rule />
        <span style={{ fontSize: 12, letterSpacing: 2, color: T.ink3 }}>
          {`RETURN · UNLEVERED · ${words.state}`}
        </span>
        <div style={{ position: "relative", display: "flex", marginTop: 8 }}>
          <Num runs={retRuns} size={RETURN_PX} color={outcome(d.returnPct)} />
          {overprint && beside ? <ReturnOverprint text={overprint} room={room} /> : null}
        </div>
        <span style={{ marginTop: 14, fontSize: link.size, letterSpacing: 0.1 * link.size, color: T.ink2, whiteSpace: "nowrap" }}>
          {link.text}
        </span>
      </div>
    </Slip>
  );
}

/*
 * The slip's last line, `host/c/<id>`, on ONE line: the slip's foot runs under
 * the band, so a wrapped second line would print beneath it. Martian 12 tracked
 * 0.1 em fits a 17-character host with a 12-character id; a longer deploy host
 * steps the line down to fit, to 8 px, and past that the line prints the path
 * alone.
 */
const LINK_PX = 12;
const LINK_MIN_PX = 8;
export function slipLink(host: string, id: string | null, width: number): { text: string; size: number } {
  const full = id ? `${host}/c/${id}` : host;
  const size = monoFit(full.length, width, LINK_PX, 0.1);
  if (size >= LINK_MIN_PX || !id) return { text: full, size: Math.max(size, LINK_MIN_PX) };
  const path = `/c/${id}`;
  return { text: path, size: monoFit(path.length, width, LINK_PX, 0.1) };
}

/*
 * DEMO on the call card's receipt. The web strikes it across the whole slip;
 * at share-card scale that put it through SOL-PERP, the side tag and every
 * level label, so the card strikes it where the receipt prints nothing: the
 * blank paper right of the return, between the RETURN line and the link — the
 * place a clerk stamps a slip, beside its total. It holds ≥ 6 px clear of every
 * glyph (og2 measures the two renders, demo and not, at 1200 × 630), steps down
 * in size when a wide return leaves it less room, and moves to the head's
 * corner when even its smallest size would not clear the `%`.
 */
const RETURN_PX = 40;
const DEMO_PX = 26;
const DEMO_MIN_PX = 18;
/** Width of a numeral's runs in px (Doto 0.6 em a cell; Martian's unit at 0.62 em, 0.7 em a cell, plus its 0.08 em gap). */
function runsWidth(runs: DotoRun[], size: number): number {
  return runs.reduce(
    (w, r) =>
      w +
      (r.t === "dp"
        ? Math.round((DOT_EM + 0.2) * size)
        : r.t === "mono"
          ? (0.08 + UNIT_EM * MONO_ADV_EM * r.s.length) * size
          : r.t === "dash"
            ? 0.6 * size
            : 0.6 * r.s.length * size),
    0,
  );
}
/*
 * Beside the return the struck box is 3.6 em wide at −8°, with 18 px of paper
 * kept between it and the numeral. A return of five integer digits or more
 * (±10,000 %, a hundredfold unlevered move) leaves less room than the smallest
 * legible DEMO needs, and clamping it in would strike the `%`; that slip takes
 * the strike in the head's top-right corner instead (`HeadOverprint`).
 */
const DEMO_BESIDE_MIN = 18 + 3.6 * DEMO_MIN_PX;
function ReturnOverprint({ text, room }: { text: string; room: number }) {
  const size = Math.max(DEMO_MIN_PX, Math.min(DEMO_PX, Math.floor((room - 18) / 3.6)));
  const width = Math.round(size * 3.6);
  return (
    <div style={{ position: "absolute", right: 4, top: 1, width, height: RETURN_PX, display: "flex" }}>
      <Overprint text={text} size={size} top={0} left={0} width={width} rotate={-8} />
    </div>
  );
}
/*
 * The head's corner: right of the logo and the RECEIPTS wordmark, above the
 * TRADE CALL line, where the slip prints nothing — the corner a clerk stamps
 * when the total leaves no room. Placed in slip coordinates and measured on
 * the render (demo against no demo): 16 px clear of the wordmark's S, about
 * 10 px under the cutter teeth and 14 px in from the slip's right edge.
 */
const HEAD_DEMO_PX = 22;
function HeadOverprint({ text, slipW }: { text: string; slipW: number }) {
  const width = Math.round(HEAD_DEMO_PX * 3.6);
  return <Overprint text={text} size={HEAD_DEMO_PX} top={21} left={slipW - width - 16} width={width} rotate={-8} />;
}

/* ── the cards ───────────────────────────────────────────────────────────── */

function Label({ children }: { children: string }) {
  return (
    <div style={{ display: "flex", fontFamily: OG_FACE.mono, fontWeight: 500, fontSize: 15, letterSpacing: 2, color: T.ink3 }}>
      {children}
    </div>
  );
}

/*
 * ENTRY · TARGET · STOP under the return, the three numbers a reader checks the
 * call against. A feed shows the card at about 500 px wide (0.42×), so they are
 * set for THAT size: Doto in full `--r-ink`, as large as the 648 px column
 * allows up to 44 px, and never under 28 px (DESIGN §7.13's Doto floor for a
 * headline figure). At 30 px a dot was 2.3 px — under one pixel at feed size,
 * so the prices went grey; at 44 px it is 3.3 px, 1.4 px in the feed, and the
 * digits stay solid. Widths in em: 0.6 a glyph (Doto's advance, the group
 * separator counted as one), and DOT_EM + 0.2 for the substituted point.
 */
export const LEVEL_MAX_PX = 44;
export const LEVEL_MIN_PX = 28;
const LEVEL_GAP = 36;
const LEVEL_COL = 648;
export function levelSize(values: readonly (number | null | undefined)[]): number {
  // The separator changes with the size (a thin space below 32 px, a comma from
  // 32), but both take one glyph cell, so the width in em does not depend on it.
  const em = values.reduce<number>((sum, v) => {
    const runs = priceRuns(v, LEVEL_MAX_PX);
    return sum + runs.reduce((w, r) => w + (r.t === "dp" ? DOT_EM + 0.2 : 0.6 * r.s.length), 0);
  }, 0);
  const fit = Math.floor((LEVEL_COL - LEVEL_GAP * (values.length - 1)) / Math.max(em, 1));
  return Math.max(LEVEL_MIN_PX, Math.min(LEVEL_MAX_PX, fit));
}

/*
 * The return prints at Doto 96 (§8.3) and shares its row with the status
 * stamp. A return of three integer digits or more crowds the stamp against the
 * card's right edge (at +1,526.02 % it was cut at x 1200), so the figure steps
 * down until it clears the turned stamp by 18 px; the stamp keeps its 40 px.
 * Every one- and two-digit return beside TARGET HIT, ON RECORD or EXPIRED
 * stays at 96 (`layout.test.ts`).
 */
export const RET_MAX_PX = 96;
const RET_MIN_PX = 48;
const STAMP_PX = 40;
const STAMP_GAP = 18;
const STAMP_MARGIN = 6;
export function returnSize(ret: number | null, stamp: { text: string; rotate: number } | null): number {
  const room = LEVEL_COL - (stamp ? STAMP_MARGIN + STAMP_GAP + stampSpan(stamp.text, STAMP_PX, stamp.rotate) : 0);
  const em = runsWidth(pctRuns(ret, RET_MAX_PX), RET_MAX_PX) / RET_MAX_PX;
  let size = Math.max(RET_MIN_PX, Math.min(RET_MAX_PX, Math.floor(room / em)));
  // the point's box rounds to whole pixels at each size: settle the last pixel
  while (size > RET_MIN_PX && runsWidth(pctRuns(ret, size), size) > room) size--;
  return size;
}

/** Call card: the receipt at −2° on the left; market, side, PnL and stamp on the right; the violet band. */
export function ReceiptCard({ call, caller, host }: { call: CallView; caller: CallerStats | null; host: string }) {
  const ret = call.returnPct;
  const stamp = stampOf(call.status, call.demo === true, closedFlat(call));
  const words = cardWords(call);
  const mkt = `${call.market}-PERP`;
  // Doto's advance is 0.6 em: keep the market inside the 620 px column.
  const mktSize = Math.min(92, Math.floor(620 / (mkt.length * 0.6)));
  const levels = [
    [words.levelEntry, call.entry],
    ["TARGET", call.tp],
    ["STOP", call.sl],
  ] as const;
  const lvlSize = levelSize(levels.map(([, v]) => v));
  const stampTurn = angleOf(call.id);
  const retSize = returnSize(ret, stamp ? { text: stamp.text, rotate: stampTurn } : null);

  return (
    <Frame bandText={words.band}>
      <div style={{ position: "absolute", left: 52, top: 30, display: "flex", transform: "rotate(-2deg)" }}>
        <Paper d={call} host={host} overprint={call.demo ? "DEMO" : undefined} />
      </div>
      <div style={{ position: "absolute", left: 500, top: 56, width: 648, display: "flex", flexDirection: "column" }}>
        <Label>{`RECEIPT ${call.id} · ${horizon(call.horizonSecs)} CALL${call.demo ? " · DEMO DATA" : ""}`}</Label>
        <div style={{ display: "flex", alignItems: "center", gap: 22, marginTop: 20 }}>
          <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: mktSize, lineHeight: 1, color: T.ink }}>{mkt}</span>
        </div>
        <div style={{ display: "flex", marginTop: 16 }}>
          <SideTag dir={call.dir} size={22} />
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 34 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 14, letterSpacing: 2, color: T.ink3 }}>
              {`${words.state} · UNLEVERED`}
            </span>
            <div style={{ display: "flex", marginTop: 10 }}>
              <Num runs={pctRuns(ret, retSize)} size={retSize} color={outcome(ret)} />
            </div>
          </div>
          {stamp ? (
            <div style={{ display: "flex", marginBottom: 14, marginRight: STAMP_MARGIN }}>
              <StampBox text={stamp.text} ink={stamp.ink} size={STAMP_PX} rotate={stampTurn} />
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", gap: LEVEL_GAP, marginTop: 28, fontFamily: OG_FACE.mono }}>
          {levels.map(([k, v]) => (
            <div key={k} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 14, color: T.ink2, letterSpacing: 1.8 }}>{k}</span>
              <div style={{ display: "flex", marginTop: 8 }}>
                <Num runs={priceRuns(v, lvlSize)} size={lvlSize} color={T.ink} />
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 26, fontSize: 15, letterSpacing: 1.2, color: T.ink2 }}>
          <span>{`BY ${short(call.caller, 5)}`}</span>
          {caller && caller.winRate != null ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span>·</span>
              <Num runs={splitDotoNum(Math.round(caller.winRate * 100), { frac: 0, unit: "%" })} size={15} color={T.ink2} />
              <span>WIN RATE ·</span>
              <Num runs={intRuns(caller.settled)} size={15} color={T.ink2} />
              <span>SETTLED</span>
            </div>
          ) : null}
        </div>
      </div>
    </Frame>
  );
}

/* ── the `/` card ────────────────────────────────────────────────────────── */

/*
 * RCPT-1, the intro's printer (DESIGN §1.3), in the front elevation the hero
 * frames it in at K0 (`/?shot=1`, V 0): a violet body whose crown rolls over
 * at the top-left into the paper-roll bulge, a seam across the face, two hinge
 * barrels on the crown, the tape hanging out of the slot and down the face to
 * the ground, the FEED button and LED in `--r-hi` right of the tape, four feet.
 * Proportions are read off that frame (the body 448 × 380 there, so the units
 * below are its pixels): the tape is 8.0 m of the 14.5 m face, 0.53 of the
 * width, and leaves the slot 0.23 of the way down. Inks are the world's
 * printer shades (§1.8: lit `#43368D`, back-face `#342A71`) and its line ink.
 */
const PR_W = 448;
const PR_FACE_W = 436;
const PR_FEET = 389;
const PR_TAPE = { x: 95, w: 239, top: 88 };
const PR_SHADE = "#342A71";
const PR_LIT = "#43368D";

/** Where the printer stands on the home card, and the tape it prints. */
const HOME = (() => {
  const w = 394;
  const s = w / PR_W;
  const ground = 551;
  const x = 744;
  const y = ground - PR_FEET * s;
  return {
    s,
    x,
    y,
    ground,
    tape: { x: Math.round(x + PR_TAPE.x * s), w: Math.round(PR_TAPE.w * s), top: Math.round(y + PR_TAPE.top * s) },
  };
})();

function PrinterBody({ s }: { s: number }) {
  return (
    <svg width={PR_W * s} height={398 * s} viewBox="0 -6 448 398">
      {/* the lit right panel, seen edge-on */}
      <path d="M436 20 L446 30 L448 40 V372 L436 380 Z" fill={PR_LIT} stroke={T.violetNight} strokeWidth={2} strokeLinejoin="round" />
      {/* the face: the crown rolls over at the top-left into the roll bulge */}
      <path
        d={`M0 380 V140 A104 138 0 0 1 104 2 H418 A18 18 0 0 1 ${PR_FACE_W} 20 V380 Z`}
        fill={PR_SHADE}
        stroke={T.violetNight}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      {/* the crown's lit shoulder, a band of the lit shade under the curve */}
      <path d="M10 136 A94 126 0 0 1 104 12 H410" fill="none" stroke={PR_LIT} strokeWidth={6} strokeLinecap="round" opacity={0.7} />
      {/* panel seam (§1.3 cue 7), carried round the corner onto the side */}
      <path d="M0 158 H436 L448 164" fill="none" stroke={T.violetNight} strokeWidth={2.2} />
      {/* hinge barrels on the crown */}
      <rect x={72} y={-5} width={30} height={8} rx={2} fill={T.violetNight} />
      <rect x={346} y={-5} width={30} height={8} rx={2} fill={T.violetNight} />
      {/* feet */}
      <rect x={18} y={380} width={37} height={9} fill={T.violetNight} />
      <rect x={381} y={380} width={37} height={9} fill={T.violetNight} />
      {/* LED and FEED (§1.3 cue 5) */}
      <circle cx={369} cy={266} r={5} fill={T.hi} />
      <circle cx={369} cy={306} r={15} fill={T.hi} stroke={T.violetNight} strokeWidth={2} />
    </svg>
  );
}

/** The slot's lip and its tear bar, drawn over the tape where it leaves the printer. */
function PrinterMouth({ s }: { s: number }) {
  const teeth = 36;
  const pitch = PR_TAPE.w / teeth;
  let d = `M${PR_TAPE.x} ${PR_TAPE.top}`;
  for (let i = 0; i < teeth; i++) d += ` L${PR_TAPE.x + (i + 0.5) * pitch} ${PR_TAPE.top + 5} L${PR_TAPE.x + (i + 1) * pitch} ${PR_TAPE.top}`;
  return (
    <svg width={PR_W * s} height={398 * s} viewBox="0 -6 448 398">
      <rect x={PR_TAPE.x - 9} y={PR_TAPE.top - 9} width={PR_TAPE.w + 18} height={10} rx={3} fill={T.violetNight} />
      <path d={`${d} Z`} fill={T.violetNight} />
    </svg>
  );
}

/**
 * `/` card: "Receipts," / "or it didn't happen." above the slot line, and the
 * intro's printer standing on it with a specimen receipt hanging out of its slot
 * and down past the line — the hero's tape, printed flat.
 */
export function HomeCard({ sample, host }: { sample: PaperData; host: string }) {
  const { s, x, y, ground, tape } = HOME;
  return (
    <Frame band={false}>
      <div style={{ position: "absolute", left: 58, top: 50, display: "flex", flexDirection: "column" }}>
        <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: 150, lineHeight: 1, color: T.ink, letterSpacing: -2 }}>
          Receipts,
        </span>
        <span
          style={{
            marginTop: 8,
            marginLeft: 10,
            fontFamily: OG_FACE.news,
            fontStyle: "italic",
            fontWeight: 400,
            fontSize: 64,
            lineHeight: 1.1,
            color: T.violet,
          }}
        >
          or it didn’t happen.
        </span>
      </div>

      <div
        style={{
          position: "absolute",
          left: 64,
          top: 448,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          fontSize: 15,
          letterSpacing: 1.6,
          color: T.ink2,
          fontWeight: 500,
        }}
      >
        <span>TRADE CALLS · STAMPED ON SOLANA · PRICED BY PHOENIX</span>
        <span style={{ color: T.ink3, letterSpacing: 1.6 }}>{host}</span>
      </div>

      {/* the slot line: the app's 10 px slot with its torn lip, the ground the printer stands on */}
      <div style={{ position: "absolute", left: 60, top: ground, width: 1080, height: 10, display: "flex", background: T.violetDeep }} />
      <svg width={1080} height={5} style={{ position: "absolute", left: 60, top: ground + 10 }}>
        <path
          d={(() => {
            let p = "M0 0";
            for (let i = 0; i < 1080; i += 10) p += ` L${i + 5} 5 L${i + 10} 0`;
            return p + " Z";
          })()}
          fill={T.violetNight}
        />
      </svg>

      <div style={{ position: "absolute", left: x, top: y - 6 * s, display: "flex" }}>
        <PrinterBody s={s} />
      </div>
      {/* the specimen, hanging out of the slot, over the slot line and off the card */}
      <div style={{ position: "absolute", left: tape.x, top: tape.top, display: "flex" }}>
        <Tongue d={sample} w={tape.w} h={630 - tape.top} />
      </div>
      <div style={{ position: "absolute", left: x, top: y - 6 * s, display: "flex" }}>
        <PrinterMouth s={s} />
      </div>
    </Frame>
  );
}

/*
 * The specimen as it leaves the printer: the compact receipt's head (§8.2
 * `receipt/Receipt.tsx`: PnL at 30, stamp at 17), stacked for the tape's 210 px.
 * Its lower half is blank paper still feeding — and that blank band is where
 * the SPECIMEN overprint is struck (ERRATA 2026-12-04 10:40 (3)), clear of the
 * market and of every numeral by at least 6 px, measured.
 */
const TONGUE_PAD = 20;
const SPECIMEN_TOP = 262;
function Tongue({ d, w, h }: { d: PaperData; w: number; h: number }) {
  const stamp = stampOf(d.status);
  return (
    <div style={{ position: "relative", width: w, height: h, display: "flex" }}>
      <svg width={w + 6} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
        <rect x={5} y={0} width={w} height={h} fill={T.shadow} />
        <rect x={0.5} y={-1} width={w - 1} height={h + 2} fill={T.paperHi} stroke={T.hair} strokeWidth={1} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: TONGUE_PAD,
          top: 20,
          width: w - 2 * TONGUE_PAD,
          display: "flex",
          flexDirection: "column",
          color: T.print,
          fontFamily: OG_FACE.mono,
          fontWeight: 500,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}>
          <LogoGlyph size={17} />
          <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: 19, letterSpacing: 2.6 }}>RECEIPTS</span>
        </div>
        <Rule double />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: 21 }}>{`${d.market}-PERP`}</span>
          <SideTag dir={d.dir} size={10} />
        </div>
        <Rule />
        <span style={{ fontSize: 10.5, letterSpacing: 1.7, color: T.ink3 }}>RETURN · FINAL</span>
        <div style={{ display: "flex", marginTop: 9 }}>
          <Num runs={pctRuns(d.returnPct, 30)} size={30} color={outcome(d.returnPct)} />
        </div>
        {stamp ? (
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6, marginRight: 2 }}>
            <StampBox text={stamp.text} ink={stamp.ink} size={16} rotate={angleOf(d.id)} />
          </div>
        ) : null}
      </div>
      <Overprint text="SPECIMEN" size={26} top={SPECIMEN_TOP} left={0} width={w} rotate={-18} />
    </div>
  );
}

/* ── not found ───────────────────────────────────────────────────────────── */

/**
 * A missing call's card: a torn blank receipt with NO SUCH RECEIPT stencilled
 * across it — the web's `ErrorVoid` not-found, printed. The slip carries the
 * wordmark, blank print lines down its whole length and a ruled footer that
 * says where to go instead, so the share preview of a dead link still reads as
 * this product and still points somewhere.
 */
export function NotFoundCard({ host }: { host: string }) {
  const W = 540;
  const H = 476;
  const blank = (w: string) => <div style={{ display: "flex", height: 10, width: w, background: T.paperLo }} />;
  // The footer's two halves share one line with ≥ 24 px between them: Martian
  // 14 tracked 1.6 px, stepped down (tracking with it) for a long deploy host.
  const back = "BACK TO THE TAPE";
  const where = `${host}/app`;
  const track = 1.6 / 14;
  const foot = monoFit(back.length + where.length, W - 80 - 24, 14, track);
  return (
    <Frame>
      <div style={{ position: "absolute", left: 330, top: 40, display: "flex", transform: "rotate(-2deg)" }}>
        <Slip w={W} h={H} torn>
          <div
            style={{
              position: "absolute",
              left: 40,
              top: 34,
              width: W - 80,
              height: H - 34 - 58,
              display: "flex",
              flexDirection: "column",
              fontFamily: OG_FACE.mono,
              fontWeight: 500,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: T.ink3 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: T.print }}>
                <LogoGlyph size={20} />
                <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: 22, letterSpacing: 3 }}>RECEIPTS</span>
              </div>
              <span style={{ fontSize: 13, letterSpacing: 2 }}>NO. ———</span>
            </div>
            <Rule double />
            <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 8 }}>
              {blank("62%")}
              {blank("38%")}
              {blank("84%")}
              {blank("54%")}
            </div>
            <Rule />
            <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 6 }}>
              {blank("46%")}
              {blank("70%")}
              {blank("30%")}
            </div>
            <div style={{ display: "flex", flexGrow: 1 }} />
            <Rule double />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: foot,
                letterSpacing: track * foot,
                color: T.ink2,
                whiteSpace: "nowrap",
              }}
            >
              <span>{back}</span>
              <span>{where}</span>
            </div>
          </div>
          <div style={{ position: "absolute", left: 0, top: 172, width: W, display: "flex", justifyContent: "center" }}>
            <StampBox text="NO SUCH RECEIPT" ink={T.void} size={64} rotate={-6} />
          </div>
        </Slip>
      </div>
    </Frame>
  );
}
