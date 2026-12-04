// og/ReceiptCard.tsx — the 1200 × 630 share cards (DESIGN §8.3). Owner `app2`.
//
// Satori-safe JSX: flexbox and inline styles only, and every div with more than
// one child sets `display: flex`. The three cards are the paper system printed
// flat: `--r-paper-hi` stock with the 16 px dot grid and a serrated top edge,
// one print ink, green and red only for direction and outcome, DEMO / SPECIMEN
// in violet at overprint strength (ERRATA 2026-12-04 03:54). EVERY numeral goes
// through `splitDotoNum` (§7.13): Doto runs for the digits, the decimal point
// as one Doto dot whose bottom sits on the baseline (ERRATA 2026-12-03 18:57),
// units in Martian.

import type { ReactNode } from "react";
import { DOTO_MIN_PX, groupSeparator, groupsFrom1000, joinDotoRuns, splitDotoNum, type DotoRun } from "@/design/dotoSplit";
import { priceDecimals } from "@/lib/client/format";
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
  overprint: "rgba(68,52,147,0.30)", // --r-violet at ~30 % (ERRATA 03:54)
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
 * dash cell — never `0` — for a value that is absent.
 */
const present = (n: number | null | undefined): n is number => n != null && Number.isFinite(n);
const priceRuns = (p: number | null | undefined, size: number): DotoRun[] =>
  present(p)
    ? splitDotoNum(p, { frac: priceDecimals(p), group: groupsFrom1000(p, priceDecimals(p)), sep: groupSeparator(size) })
    : splitDotoNum(null, { absentWhole: 1 });
const pctRuns = (x: number | null | undefined, size: number): DotoRun[] =>
  present(x)
    ? splitDotoNum(x, { frac: 2, unit: "%", sign: x === 0 ? "auto" : "always", sep: groupSeparator(size) })
    : splitDotoNum(null, { absentWhole: 1, frac: 2, unit: "%" });
const intRuns = (n: number | null | undefined, size = 15): DotoRun[] =>
  present(n)
    ? splitDotoNum(Math.round(n), { frac: 0, group: groupsFrom1000(n, 0), sep: groupSeparator(size) })
    : splitDotoNum(null, { absentWhole: 1 });

/*
 * One Doto dot (ERRATA 2026-12-03 18:57): the point is a square the size of a
 * rendered Doto dot at this size, not the 0.16 em pitch-derived blot. paper.css
 * measures the dot as 0.080 + (wght − 760) / 15000 em, which is 0.076 em at the
 * cards' static Doto 700 — 7.3 px at 96 px, where the card's own digits measure
 * 7 × 7 px dots. Margins are §7.13's `0 .10em`, as on the web `.r-dp`.
 */
const DOT_EM = 0.08 + (700 - 760) / 15000;
/*
 * Where the baseline sits. Satori gives a text node no baseline of its own, so
 * `alignItems: "baseline"` silently aligned box BOTTOMS: the old point hung its
 * whole height below the digits and "+1.00%" read "+1,00%". The row now aligns
 * bottoms on purpose (`flex-end`) and lifts each substituted run by measured
 * distances, read off the rendered 96 px card (app23 polish):
 *   - Doto's bottom dot row sits 0.150 em above its `lineHeight: 1` box bottom
 *     (a 0.150 em lift put a 7 px square flush with the digits' bottom dots);
 *   - the baseline sits just under that row: Doto's bottom row stands
 *     0.05 em − dot / 2 = 0.012 em above the baseline (paper.css `.r-dp`);
 *   - the point shares the digits' bottom dot ROW. Set exactly on the baseline
 *     it rasterised 2 px under that row on the 96 px card (rows 373–380 against
 *     the digits' 371–378): never below the baseline, as ERRATA 05:32 asks, but
 *     visibly a step down beside a square-dotted numeral. `DP_LIFT`, one
 *     fiftieth of the size, brings it up onto the row; that is 0.008 em above
 *     the true baseline, 0.8 px at 96 px and less at every smaller size, inside
 *     §7.13's 1 px;
 *   - Martian's baseline sits 0.10 em above its own box bottom (paper.css
 *     `--r-bl-mono: .8em`), so a 0.62 em unit lifts 0.150 − 0.062 = 0.088 em to
 *     stand on the digits' line instead of 0.09 em below it.
 */
const DOTO_ROW = 0.15;
const DOTO_BASE = DOTO_ROW - (0.05 - DOT_EM / 2);
const DP_LIFT = 1 / 50;
const UNIT_LIFT = DOTO_ROW - 0.1 * 0.62;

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
  // Whole pixels for the point and its lift: left fractional, the layout snapped a
  // 7.3 px box to 8 px rows that straddled the digits' dot row (372–379 against
  // 371.6–378.8 at 96 px); a 7 px square 15 px up lands inside it.
  const dp = Math.max(2, Math.round(DOT_EM * size));
  const dpUp = Math.round((DOTO_BASE + DP_LIFT) * size);
  const base = DOTO_BASE * size;
  return (
    <div style={{ display: "flex", alignItems: "flex-end", color, lineHeight: 1 }}>
      {runs.map((r, i) => {
        if (r.t === "dp") {
          return (
            <div
              key={i}
              style={{
                display: "flex",
                width: dp,
                height: dp,
                margin: `0 ${0.1 * size}px ${dpUp}px`,
                background: color,
              }}
            />
          );
        }
        if (r.t === "dash") {
          // §7.13's absent digit: a 0.08 em rule in the middle dot row, .31 em up.
          return (
            <div
              key={i}
              style={{ display: "flex", width: 0.6 * size, height: 0.08 * size, marginBottom: base + 0.31 * size, background: color }}
            />
          );
        }
        if (r.t === "mono") {
          return (
            <span
              key={i}
              style={{
                fontFamily: OG_FACE.mono,
                fontWeight: 500,
                fontSize: 0.62 * size,
                lineHeight: 1,
                marginLeft: 0.08 * size,
                marginBottom: UNIT_LIFT * size,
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
function Band() {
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
      RECEIPTS · STAMPED ON SOLANA · PRICED BY PHOENIX
    </div>
  );
}

function Frame({ children, band = true }: { children: ReactNode; band?: boolean }) {
  return (
    <div style={{ width: 1200, height: 630, display: "flex", position: "relative", color: T.ink, fontFamily: OG_FACE.mono }}>
      <Stock />
      {children}
      {band ? <Band /> : null}
    </div>
  );
}

/** The receipt glyph (§6): a slip with a 5-tooth tear, two lines and a dot. */
function LogoGlyph({ size = 24, color = T.print }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path
        d="M5 3H19V18L17.6 20.4L16.2 18L14.8 20.4L13.4 18L12 20.4L10.6 18L9.2 20.4L7.8 18L6.4 20.4L5 18Z"
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="miter"
      />
      <path d="M8 7.8H16M8 11.2H13" stroke={color} strokeWidth={1.75} strokeLinecap="square" />
      <path d="M16.4 14.4H17" stroke={color} strokeWidth={1.75} strokeLinecap="square" />
    </svg>
  );
}

/* ── stamps ──────────────────────────────────────────────────────────────── */

/** `receipt/Stamp.tsx`'s map, in ink: target → long, stopped → short, closed → void, open → violet. */
function stampOf(s: PaperData["status"]): { text: string; ink: string } | null {
  if (s === "target") return { text: "TARGET HIT", ink: T.long };
  if (s === "stopped") return { text: "STOPPED OUT", ink: T.short };
  if (s === "closed") return { text: "EXPIRED", ink: T.void };
  if (s === "open") return { text: "ON RECORD", ink: T.violet };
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

function Overprint({ text, size, top, left, width }: { text: string; size: number; top: number; left: number; width: number }) {
  return (
    <div
      style={{
        position: "absolute",
        top,
        left,
        width,
        display: "flex",
        justifyContent: "center",
        transform: "rotate(-22deg)",
      }}
    >
      <div
        style={{
          display: "flex",
          border: `5px solid ${T.overprint}`,
          borderRadius: 4,
          padding: `${size * 0.1}px ${size * 0.22}px ${size * 0.02}px`,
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
  const at = settled ? d.exitPrice : d.markPrice;
  return (
    <Slip w={w} h={h}>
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
            TRADE CALL · STAMPED ON SOLANA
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
          <Num runs={intRuns(d.slot)} size={15} color={T.print} />
        </Row>
        <Rule />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: d.market.length > 5 ? 26 : 32 }}>
            {`${d.market}-PERP`}
          </span>
          <SideTag dir={d.dir} size={13} />
        </div>
        <Rule />
        <Row k="ENTRY @ MARK">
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
          {`RETURN · UNLEVERED · ${settled ? "FINAL" : "LIVE"}`}
        </span>
        <div style={{ display: "flex", marginTop: 8 }}>
          <Num runs={pctRuns(d.returnPct, 40)} size={40} color={outcome(d.returnPct)} />
        </div>
        <span style={{ marginTop: 14, fontSize: 12, letterSpacing: 1.2, color: T.ink2 }}>
          {d.id ? `${host}/c/${d.id}` : host}
        </span>
      </div>
      {overprint ? <Overprint text={overprint} size={78} top={250} left={0} width={w} /> : null}
    </Slip>
  );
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
 * ENTRY · TARGET · STOP under the return. They were Doto at 22 px: at the static
 * 700 cut a dot is 1.7 px there, so the three prices read as a faint grey at
 * full size and not at all once a feed scales the card to 500 px wide. 30 px in
 * full ink puts a dot at 2.3 px (1 px at feed size) and keeps §7.13's glyph
 * policy, Doto from 18 px. The three sit in the 648 px column with 36 px
 * between them; a row of long prices steps down, never below Doto's 18 px.
 * Widths in em: 0.6 a glyph (Doto's advance, the group separator counted as
 * one), and DOT_EM + 0.2 for the substituted point and its margins.
 */
const LEVEL_PX = 30;
const LEVEL_GAP = 36;
const LEVEL_COL = 648;
function levelSize(values: readonly (number | null | undefined)[]): number {
  const em = values.reduce<number>((sum, v) => {
    const runs = priceRuns(v, LEVEL_PX);
    return sum + runs.reduce((w, r) => w + (r.t === "dp" ? DOT_EM + 0.2 : 0.6 * r.s.length), 0);
  }, 0);
  const fit = Math.floor((LEVEL_COL - LEVEL_GAP * (values.length - 1)) / Math.max(em, 1));
  return Math.max(DOTO_MIN_PX, Math.min(LEVEL_PX, fit));
}

/** Call card: the receipt at −2° on the left; market, side, PnL and stamp on the right; the violet band. */
export function ReceiptCard({ call, caller, host }: { call: CallView; caller: CallerStats | null; host: string }) {
  const settled = isSettled(call.status);
  const ret = call.returnPct;
  const stamp = stampOf(call.status);
  const mkt = `${call.market}-PERP`;
  // Doto's advance is 0.6 em: keep the market inside the 620 px column.
  const mktSize = Math.min(92, Math.floor(620 / (mkt.length * 0.6)));
  const levels = [
    ["ENTRY · MARK", call.entry],
    ["TARGET", call.tp],
    ["STOP", call.sl],
  ] as const;
  const lvlSize = levelSize(levels.map(([, v]) => v));

  return (
    <Frame>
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
              {`${settled ? "FINAL" : call.status === "pending" ? "PRICING" : "LIVE"} · UNLEVERED`}
            </span>
            <div style={{ display: "flex", marginTop: 10 }}>
              <Num runs={pctRuns(ret, 96)} size={96} color={outcome(ret)} />
            </div>
          </div>
          {stamp ? (
            <div style={{ display: "flex", marginBottom: 14, marginRight: 6 }}>
              <StampBox text={stamp.text} ink={stamp.ink} size={40} rotate={angleOf(call.id)} />
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", gap: LEVEL_GAP, marginTop: 30, fontFamily: OG_FACE.mono }}>
          {levels.map(([k, v]) => (
            <div key={k} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 12.5, color: T.ink3, letterSpacing: 1.6 }}>{k}</span>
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

/** A thermal printer in profile: the roll housing behind, the body, the mouth. */
function PrinterSilhouette() {
  return (
    <svg width={330} height={118} viewBox="0 0 330 118">
      <path d="M36 30C36 13 50 4 70 4H170C190 4 202 13 202 30V40H36Z" fill={T.violetNight} />
      <path d="M8 44C8 38 13 34 19 34H311C317 34 322 38 322 44V108H8Z" fill={T.violetDeep} />
      <rect x="236" y="50" width="62" height="8" rx="1" fill={T.violetNight} />
      <circle cx="252" cy="80" r="5" fill={T.hi} />
      <rect x="268" y="77" width="30" height="6" rx="1" fill={T.violetNight} />
    </svg>
  );
}

/** `/` card: "Receipts," / "or it didn't happen." above the slot line and the printer. */
export function HomeCard({ sample, host }: { sample: PaperData; host: string }) {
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

      {/* the receipt feeding out of the mouth, cut by the card's bottom edge */}
      <div style={{ position: "absolute", left: 838, top: 406, display: "flex" }}>
        <Tongue d={sample} />
      </div>
      {/* the slot line: the app's 10 px slot with its torn lip, running into the printer */}
      <div style={{ position: "absolute", left: 60, top: 396, width: 1080, height: 10, display: "flex", background: T.violetDeep }} />
      <svg width={1080} height={5} style={{ position: "absolute", left: 60, top: 406 }}>
        <path
          d={(() => {
            let p = "M0 0";
            for (let x = 0; x < 1080; x += 10) p += ` L${x + 5} 5 L${x + 10} 0`;
            return p + " Z";
          })()}
          fill={T.violetNight}
        />
      </svg>
      <div style={{ position: "absolute", left: 810, top: 288, display: "flex" }}>
        <PrinterSilhouette />
      </div>

      <div
        style={{
          position: "absolute",
          left: 64,
          top: 452,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          fontSize: 16,
          letterSpacing: 2.2,
          color: T.ink2,
          fontWeight: 500,
        }}
      >
        <span>TRADE CALLS · STAMPED ON SOLANA · PRICED BY PHOENIX</span>
        <span style={{ color: T.ink3 }}>{host.toUpperCase()}</span>
      </div>
    </Frame>
  );
}

/** The head of a specimen slip as it leaves the printer: market, side, the final return and its stamp. */
function Tongue({ d }: { d: PaperData }) {
  const W = 276;
  const stamp = stampOf(d.status);
  return (
    <Slip w={W} h={260}>
      <div
        style={{
          position: "absolute",
          left: 22,
          top: 18,
          width: W - 44,
          display: "flex",
          flexDirection: "column",
          color: T.print,
          fontFamily: OG_FACE.mono,
          fontWeight: 500,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <LogoGlyph size={18} />
          <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: 20, letterSpacing: 3 }}>RECEIPTS</span>
        </div>
        <Rule double />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontFamily: OG_FACE.doto, fontWeight: 700, fontSize: 24 }}>{`${d.market}-PERP`}</span>
          <SideTag dir={d.dir} size={11} />
        </div>
        <Rule />
        <span style={{ fontSize: 11, letterSpacing: 1.8, color: T.ink3 }}>RETURN · FINAL</span>
        {/* The compact receipt's own pair (`receipt/Receipt.tsx`: PnL at 30, stamp at
            17). At 36 the numeral ran 137 px and the stamp 103 px in a 232 px row, so
            the stamp's rule sat on the `%`; at 30 the two clear each other by 15 px,
            and the row's gap keeps 10 px between them whatever the specimen prints. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 10 }}>
          <Num runs={pctRuns(d.returnPct, 30)} size={30} color={outcome(d.returnPct)} />
          {stamp ? <StampBox text={stamp.text} ink={stamp.ink} size={17} rotate={angleOf(d.id)} /> : null}
        </div>
      </div>
      <Overprint text="SPECIMEN" size={30} top={52} left={0} width={W} />
    </Slip>
  );
}

/** Not found: a torn blank receipt with NO SUCH RECEIPT stencilled across it. */
export function NotFoundCard() {
  const W = 520;
  const H = 470;
  const blank = (w: string) => (
    <div style={{ display: "flex", height: 10, width: w, background: T.paperLo }} />
  );
  return (
    <Frame>
      <div style={{ position: "absolute", left: 340, top: 46, display: "flex", transform: "rotate(-2deg)" }}>
        <Slip w={W} h={H} torn>
          <div
            style={{
              position: "absolute",
              left: 40,
              top: 40,
              width: W - 80,
              display: "flex",
              flexDirection: "column",
              fontFamily: OG_FACE.mono,
              fontWeight: 500,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, letterSpacing: 2, color: T.ink3 }}>
              <span>RECEIPTS · NO ENTRIES</span>
              <span>NO. ———</span>
            </div>
            <Rule double />
            <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 10 }}>
              {blank("62%")}
              {blank("38%")}
              {blank("84%")}
              {blank("54%")}
            </div>
            <Rule />
            <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 8 }}>
              {blank("46%")}
              {blank("70%")}
            </div>
          </div>
          <div style={{ position: "absolute", left: 0, top: 150, width: W, display: "flex", justifyContent: "center" }}>
            <StampBox text="NO SUCH RECEIPT" ink={T.void} size={64} rotate={-6} />
          </div>
        </Slip>
      </div>
    </Frame>
  );
}
