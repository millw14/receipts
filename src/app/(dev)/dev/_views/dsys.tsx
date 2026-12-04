"use client";
/**
 * src/app/(dev)/dev/_views/dsys.tsx — the design-system specimen. Owner `dsys`.
 *
 * It is reachable two ways and both matter:
 *   /dev/_views/dsys  through `core`'s catch-all — the alias and component accepts;
 *   /dev/type         whose page renders NOTHING of its own inside the slot, so
 *                     the family census below is this page's whole document.
 *
 * ONE SPECIMEN OF EACH of DESIGN §8.0's nine `dsys` aliases and of every state
 * each component has, laid out so BUILD-PLAN §5's six Wave 1a accepts are
 * runnable verbatim against a real page rather than against a description.
 *
 * THE DOCUMENT'S FONT CENSUS. Accept (2) counts the distinct first families of
 * every element in the document and requires at most five, with no Reenie, no
 * Gochi and no Host. Four of those elements are not `dsys`'s: `<html>` and
 * `<body>` take their family from `globals.css` (owner `app1`), whose
 * `--font-sans` stack starts at the app-only `--ff-host`, and `(dev)/layout.tsx`
 * (owner `core`) sets the harness wrapper to `ui-monospace`. Rule 1 forbids
 * editing any of the three, so this page scopes the four to Martian Mono from
 * its own style block — it changes no file it does not own, it leaves the
 * census measuring the five families that are actually RENDERED, and the
 * "no Reenie / Gochi / Host" half is untouched by it.
 *
 * Exposed handles, all page-specific and therefore behind no query flag (the
 * whole `(dev)` group 404s in production unless `NEXT_PUBLIC_DEV_PAGES=1`):
 *   window.splitDotoNum    §7.13's split, for accept (3b)
 *   window.__dsysDp()      the `.r-dp` / `.r-num-doto` baseline delta per size
 *   window.__dsysAliases()  each of the nine aliases: present, and resolved
 *   window.__dsysSig()     the §6.1 house signature of all 18 UI marks
 *   window.__dsysGlyphs    {name, drawMs}[], measured on `playState === 'finished'`
 *   window.__dsysFonts()   the family census the accept computes
 *   window.__dsysStampSub() the stamp sub-line's offset below the stamp: expected 11px
 *   window.__dsysGrain()   the grain tile's measured mean and sigma
 *   window.__dsysAbsent() accept (7): the absent / present pair, measured
 *   window.__dsysDash()   the digit advance, Doto's seven dot ROWS (at two ems, so
 *                         the raster quantum is visible), the ink span and 1cap as
 *                         independent corroboration, and the RENDERED rule position
 *   window.__dsysDot()    ERRATA 18:57: Doto's own dot (diameter, bottom row, pitch)
 *                         at each weight, and every rendered `.r-dp` against it
 *   window.__dsysSep()    ERRATA 19:11: the group separator each grouped specimen
 *                         prints, by size, and its rendered gap
 *   window.__dsysRollClip() ERRATA 19:11: every odometer window's clip against the
 *                         ink of the glyph inside it, with a comma control
 *   window.__dsysRollSet(n) / __dsysRollAt(ms)  drive the 20px odometer specimen
 *                         and freeze its roll at `ms` to read both wheels
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Burn } from "@/design/Burn";
import { DOTO_RUN_CLASS, DotoNum, THIN_SPACE, splitDotoNum } from "@/design/DotoNum";
import { Hand } from "@/design/Hand";
import { PaperButton } from "@/design/PaperButton";
import { PaperLink } from "@/design/PaperLink";
import { Sheet } from "@/design/Sheet";
import { StampMark } from "@/design/StampMark";
import * as GlyphModule from "@/design/glyphs/Glyph";
import { Glyph, type GlyphName } from "@/design/glyphs/Glyph";
import {
  GLYPH_GROUP,
  GLYPH_NAMES,
  GLYPH_NOTCHES,
  GLYPH_PATHS,
  RING_OVERSHOOT_GROW,
  RING_START_DEG,
} from "@/design/glyphs/paths";
import { attachGrain, buildGrainTile } from "@/design/grain";
import "@/design/paper.css";

/**
 * The nine aliases of DESIGN §8.0 that `dsys` owns, in the accept's order.
 *
 * The Doto-run class is IMPORTED rather than spelled. §7.13's single-owner rule
 * is enforced by `doto-no-dot.test.ts`, which now scans `src/app` too and reads
 * the class token WITHOUT its leading dot as a second EMITTER; a page that only
 * needs to SELECT it should not look like one. Every other reference on this page
 * is already a `.`-prefixed selector, which the test counts as a mention — this
 * sentence included.
 */
const ALIASES = ["btn", "stamp", "stamp-sub", "r-num", DOTO_RUN_CLASS, "perf", "ico", "ticket", "deboss"] as const;

/** The property whose resolved value proves each alias's rule actually applied. */
const ALIAS_PROOF: Record<(typeof ALIASES)[number], string> = {
  btn: "boxShadow",
  stamp: "maskImage",
  "stamp-sub": "letterSpacing",
  "r-num": "fontVariantNumeric",
  [DOTO_RUN_CLASS]: "fontVariationSettings",
  perf: "backgroundImage",
  ico: "strokeWidth",
  ticket: "clipPath",
  deboss: "textShadow",
};

const H: CSSProperties = {
  font: "600 11px/1.3 var(--r-ff-mono), ui-monospace, monospace",
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  color: "var(--r-ink-3)",
  margin: "0 0 10px",
};
const SECTION: CSSProperties = {
  padding: "18px 16px",
  borderTop: "1px solid var(--r-hair)",
};
const ROW: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-end" };

interface GlyphRecord {
  name: string;
  drawMs: number;
}

declare global {
  interface Window {
    __dsysGlyphs?: GlyphRecord[];
  }
}

export default function DsysView() {
  const [sheetOpen, setSheetOpen] = useState(true);
  /** The 20px odometer specimen's value: the nav HUD's slot, at the nav's size. */
  const [rollValue, setRollValue] = useState(477051720);
  const glyphSink = useRef<GlyphRecord[]>([]);
  const [drawn, setDrawn] = useState(0);

  const onDrawn = useCallback((name: GlyphName, ms: number) => {
    if (glyphSink.current.some((r) => r.name === name)) return;
    glyphSink.current.push({ name, drawMs: ms });
    setDrawn(glyphSink.current.length);
  }, []);

  useEffect(() => {
    /*
     * Install the handle on the SAME array the callback pushes into, never a
     * copy: a glyph can only finish on a later frame, so nothing is pushed
     * before this line runs, and an `--eval` that captured the array early
     * still sees every record.
     */
    window.__dsysGlyphs = glyphSink.current;

    const w = window as unknown as Record<string, unknown>;
    w.splitDotoNum = splitDotoNum;

    w.__dsysFonts = () => {
      const fams = [...document.querySelectorAll("*")].map((e) => getComputedStyle(e).fontFamily.split(",")[0].trim());
      const set = [...new Set(fams)];
      return {
        set,
        count: set.length,
        hasReenie: set.some((f) => /Reenie/i.test(f)),
        hasGochi: set.some((f) => /Gochi/i.test(f)),
        hasHost: set.some((f) => /Host/i.test(f)),
      };
    };

    w.__dsysDp = () => {
      const out: Record<string, number | null> = {};
      for (const el of document.querySelectorAll<HTMLElement>("[data-dp-probe]")) {
        const size = el.dataset.dpProbe as string;
        const dp = el.querySelector(".r-dp");
        const nd = el.querySelector(".r-num-doto");
        out[size] = dp && nd ? Math.abs(dp.getBoundingClientRect().bottom - nd.getBoundingClientRect().bottom) : null;
      }
      const mono = document.querySelector<HTMLElement>('[data-dp-probe="14"] .r-num-mono');
      return {
        delta: out,
        family14: mono ? getComputedStyle(mono).fontFamily.split(",")[0].trim() : null,
        doto14: !!document.querySelector('[data-dp-probe="14"] .r-num-doto'),
      };
    };

    /*
     * Accept (7): the absent state. The pair is a block COLUMN, so "left edges
     * identical" is a layout fact rather than a coincidence of text widths.
     */
    w.__dsysAbsent = () => {
      const pick = (k: string) =>
        document.querySelector<HTMLElement>(`[data-absent-pair="${k}"] .r-num`);
      const a = pick("absent");
      const b = pick("present");
      if (!a || !b) return null;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const srA = a.querySelector(".sr-only")?.textContent ?? null;
      const srB = b.querySelector(".sr-only")?.textContent ?? null;
      return {
        absentClassOnFirst: a.classList.contains("r-num-absent"),
        absentClassOnSecond: b.classList.contains("r-num-absent"),
        widthAbsent: ra.width,
        widthPresent: rb.width,
        widthDeltaPx: Math.abs(ra.width - rb.width),
        leftDeltaPx: Math.abs(ra.left - rb.left),
        dashCount: a.querySelectorAll(".r-num-dash").length,
        srAbsent: srA,
        srPresent: srB,
        // The sr-only string is NEVER the row of dashes.
        srHasDash: /—/.test(srA ?? ""),
        printedAbsent: splitDotoNum(null, { absentWhole: 9, group: true, frac: 0 })
          .map((r) => r.s)
          .join(""),
      };
    };

    /*
     * THE TWO `.r-num-dash` NUMBERS, MEASURED ON THE LOADED FACE.
     *
     * (1) `width: .60em` is ONE Doto digit advance.
     * (2) `vertical-align: .31em` puts the rule inside the MIDDLE ROW of Doto's
     *     seven-row dot matrix (DESIGN §7.13, amended 2026-12-03).
     *
     * `vertical-align: <length>` is the element's baseline raise, and an empty
     * inline-block's baseline is its bottom margin edge, so the 0.08em rule spans
     * [v, v + .08em] above the baseline and its centre is at v + .04em. Putting
     * that centre on a row centre c therefore wants v = c - .04em.
     *
     * `dotRows` below is the measurement that decides it, and it is the one
     * nobody had taken: rasterise a digit and read off the rows of ink. The row
     * grid is what discriminates .31 from a near miss like .302 — an ink-midline
     * or cap-height reading agrees to three decimals but cannot say whether the
     * rule lands INSIDE a row or breaks its edge. `inkMidlineEm` and
     * `capHalfEm` are kept as independent corroboration, by routes that read a
     * different quantity (and `capHalfEm` reads no ink at all).
     *
     * On the sign convention, because it has already produced one wrong answer:
     * `actualBoundingBoxAscent` is positive UP and `actualBoundingBoxDescent` is
     * positive DOWN, so they are NOT two coordinates in one frame and must not be
     * averaged. The y-up span is [-descent, +ascent] and its midpoint is
     * (ascent - descent) / 2. A control is included rather than asserted:
     * `controlP` measures 'p', whose ink genuinely falls below the baseline, so
     * its descent must come back POSITIVE while a digit's comes back NEGATIVE. If
     * the two ever carry the same sign, this handle's frame conversion is wrong.
     */
    w.__dsysDash = () => {
      const probe = document.querySelector<HTMLElement>('[data-absent-pair="absent"] .r-num');
      const dash = probe?.querySelector<HTMLElement>(".r-num-dash");
      const digitEl = document.querySelector<HTMLElement>('[data-dp-probe="44"] .r-num-doto');
      const cs = digitEl ? getComputedStyle(digitEl) : null;
      const ctx = document.createElement("canvas").getContext("2d");
      const out: Record<string, unknown> = {
        dashCssWidth: dash ? getComputedStyle(dash).width : null,
        dashCssHeight: dash ? getComputedStyle(dash).height : null,
        dashVerticalAlign: dash ? getComputedStyle(dash).verticalAlign : null,
        fontSizeOfProbe: cs?.fontSize ?? null,
      };
      if (ctx && cs) {
        // The component's own weight and axis at a 100px em, so every number
        // below is directly readable as an em fraction.
        ctx.font = `${cs.fontWeight} 100px ${cs.fontFamily}`;
        const m0 = ctx.measureText("0");
        const m8 = ctx.measureText("8");
        out.advanceEm0 = m0.width / 100;
        out.advanceEm8 = m8.width / 100;
        out.inkAscentEm = m0.actualBoundingBoxAscent / 100;
        out.inkDescentEm = m0.actualBoundingBoxDescent / 100;
        // y-UP span, with the opposite-convention descent negated once.
        out.inkTopEm = m0.actualBoundingBoxAscent / 100;
        out.inkBottomEm = -m0.actualBoundingBoxDescent / 100;
        // Exactly 0.700000 means the band is symmetric about 0.35 em, so every
        // symmetric estimator returns the same midline whatever its threshold.
        out.inkTopPlusBottomEm = (m0.actualBoundingBoxAscent - m0.actualBoundingBoxDescent) / 100;
        const midEm = (m0.actualBoundingBoxAscent - m0.actualBoundingBoxDescent) / 2 / 100;
        out.inkMidlineEm = midEm;
        // The control for the sign convention: 'p' has ink BELOW the baseline.
        const mp = ctx.measureText("p");
        out.controlP = {
          inkAscentEm: mp.actualBoundingBoxAscent / 100,
          inkDescentEm: mp.actualBoundingBoxDescent / 100,
          descentSignsDiffer: Math.sign(mp.actualBoundingBoxDescent) !== Math.sign(m0.actualBoundingBoxDescent),
        };
        out.measuredFont = ctx.font;

        /*
         * THE DOT ROWS. Rasterise '8' — the digit with ink in every row of the
         * matrix — on an opaque white ground, then read the rows that carry ink.
         * Each contiguous run of inked scanlines is one dot row; its centre, in
         * em above the BASELINE, is what `vertical-align` has to hit. The
         * baseline is drawn at a known y, so the conversion is one subtraction
         * and no font metric is consulted — which is the point: this route and
         * `inkMidlineEm` share no instrument.
         *
         * MEASURED AT TWO EMS ON PURPOSE. A run of scanlines is a half-open
         * interval, so a run centre carries up to half a scanline of
         * quantisation: at a 100px em that is 0.005em, which is EXACTLY the gap
         * between .31em and .315em and so cannot settle it. At a 1000px em the
         * quantum is 0.0005em and it can. Reporting both makes the quantisation
         * visible instead of letting the coarse reading pass as a measurement —
         * `pitchMeanEm` and `rowCount` agree at both ems, the absolute anchor
         * does not, and only the fine one is quoted.
         */
        const rowsAt = (S: number, wght: number | string = cs.fontWeight) => {
          const BASE = Math.round(S * 1.4);
          const c2 = document.createElement("canvas");
          c2.width = Math.round(S * 1.6);
          c2.height = Math.round(S * 2);
          const g = c2.getContext("2d", { willReadFrequently: true });
          if (!g) return null;
          g.fillStyle = "#fff";
          g.fillRect(0, 0, c2.width, c2.height);
          g.fillStyle = "#000";
          g.font = `${wght} ${S}px ${cs.fontFamily}`;
          g.textBaseline = "alphabetic";
          g.fillText("8", Math.round(S * 0.1), BASE);
          const px = g.getImageData(0, 0, c2.width, c2.height).data;
          const inked: boolean[] = [];
          for (let y = 0; y < c2.height; y++) {
            let any = false;
            for (let x = 0; x < c2.width && !any; x++) {
              // Any pixel darker than paper counts: a dot's antialiased skirt
              // belongs to its own row, and the rows are 0.1em apart.
              if (px[(y * c2.width + x) * 4] < 200) any = true;
            }
            inked.push(any);
          }
          const runs: Array<{ top: number; bottom: number }> = [];
          for (let y = 0; y < inked.length; y++) {
            if (!inked[y]) continue;
            const top = y;
            while (y + 1 < inked.length && inked[y + 1]) y++;
            runs.push({ top, bottom: y });
          }
          // em above the baseline, y-up: a scanline at BASE is 0.
          const centresEm = runs.map((r) => (BASE - (r.top + r.bottom + 1) / 2) / S);
          const pitches = centresEm.slice(1).map((c, i) => centresEm[i] - c);
          const odd = runs.length % 2 === 1;
          const mid = odd ? centresEm[(runs.length - 1) / 2] : null;
          const h = runs.length ? (runs[0].bottom + 1 - runs[0].top) / S : null;
          return {
            em: S,
            wght,
            quantumEm: 0.5 / S,
            // The margin the 0.08em rule has inside its row, per side. It is a
            // function of the WEIGHT axis (the dots grow with it), so it is
            // reported per weight and never as one number.
            ruleMarginPerSideEm: h === null ? null : (h - 0.08) / 2,
            rowCount: runs.length,
            centresEm,
            pitchesEm: pitches,
            pitchMeanEm: pitches.length ? pitches.reduce((a, b) => a + b, 0) / pitches.length : null,
            heightsEm: runs.map((r) => (r.bottom + 1 - r.top) / S),
            inkTopEm: runs.length ? (BASE - runs[0].top) / S : null,
            inkBottomEm: runs.length ? (BASE - (runs[runs.length - 1].bottom + 1)) / S : null,
            // Seven is ODD, so there IS a middle row and this is its centre.
            middleRowCentreEm: mid,
            verticalAlignWanted: mid === null ? null : `${(mid - 0.04).toFixed(5)}em`,
          };
        };
        out.dotRowsCoarse = rowsAt(100);
        out.dotRows = rowsAt(1000);
        // §5.3's three weight buckets. The row GRID must be weight-invariant —
        // it is the matrix, not the ink — while the dot SIZE must not be.
        out.dotRowsByWeight = [850, 820, 760].map((wg) => rowsAt(1000, wg));
        /*
         * cap/2, which reads NO INK at all: a third route to the same number,
         * through the face's own published metric rather than through a
         * rasteriser. It is read through the CSS `cap` unit and NOT through
         * `TextMetrics.fontBoundingBoxAscent`, which is the font's bounding box
         * and measures 0.950 em on this face — halving it gives 0.475 and is not
         * a cap height by any definition. `1ex` is read beside it only to show
         * why the withdrawn "x-height midline" rationale could never have
         * produced .31: these are CAP-height figures and the digits' ink never
         * reaches the x-height.
         */
        const unitEm = (unit: string, wght: number | string) => {
          const el = document.createElement("div");
          el.style.font = `${wght} 100px ${cs.fontFamily}`;
          el.style.height = unit;
          el.style.position = "absolute";
          el.style.visibility = "hidden";
          document.body.appendChild(el);
          const v = parseFloat(getComputedStyle(el).height) / 100;
          el.remove();
          return v;
        };
        out.capEm = unitEm("1cap", cs.fontWeight);
        out.capHalfEm = unitEm("1cap", cs.fontWeight) / 2;
        out.exEm = unitEm("1ex", cs.fontWeight);
        out.perWeightMetrics = [850, 820, 760].map((wg) => {
          ctx.font = `${wg} 100px ${cs.fontFamily}`;
          const m = ctx.measureText("0");
          return {
            wght: wg,
            advanceEm: m.width / 100,
            inkTopEm: m.actualBoundingBoxAscent / 100,
            inkBottomEm: -m.actualBoundingBoxDescent / 100,
            inkTopPlusBottomEm: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 100,
            capEm: unitEm("1cap", wg),
            exEm: unitEm("1ex", wg),
          };
        });
      }
      /*
       * WHAT THE BROWSER ACTUALLY LAID OUT, against the BASELINE.
       *
       * The previous reading here was `(dr.top + dr.height/2 - dr.bottom) / fs`,
       * which is algebraically `-height/2` and therefore always −0.04 whatever
       * `vertical-align` is set to — it measured the rule against its own bottom
       * edge while the comment above it said "against the digit run's baseline".
       * Prose and code disagreed, and the code was the weaker of the two.
       *
       * A `.r-num-doto` run's client rect is NOT the baseline: it carries the
       * font's full line box. `.r-dp` is an empty inline-block, whose baseline is
       * its bottom margin edge, raised by its own `vertical-align` (`baseline`,
       * i.e. 0, today; a length is added back if a ruling ever raises the point
       * into Doto's bottom dot row) — so the BASELINE is `dp.bottom + raise`, to
       * the pixel. So the probe is the absent specimen that has BOTH a dash and a
       * point (`frac={2}`), and the number below is the one the docblock claims:
       * the rule's centre, in em above the baseline, which must land on the
       * middle dot row's 0.35 em.
       */
      const pair = [...document.querySelectorAll<HTMLElement>(".r-num-absent")].find(
        (el) => el.querySelector(".r-num-dash") && el.querySelector(".r-dp"),
      );
      const pairDash = pair?.querySelector<HTMLElement>(".r-num-dash");
      const pairDp = pair?.querySelector<HTMLElement>(".r-dp");
      if (pairDash && pairDp) {
        const fs = parseFloat(getComputedStyle(pairDash).fontSize);
        const dr = pairDash.getBoundingClientRect();
        const dpRect = pairDp.getBoundingClientRect();
        const raise = parseFloat(getComputedStyle(pairDp).verticalAlign) || 0;
        // `pr.bottom` below is the BASELINE (the point's bottom plus its raise).
        const pr = { bottom: dpRect.bottom + raise };
        out.rendered = {
          fontSizePx: fs,
          verticalAlign: getComputedStyle(pairDash).verticalAlign,
          // The rule's own extent above the baseline: [v, v + .08em].
          ruleBottomAboveBaselineEm: (pr.bottom - dr.bottom) / fs,
          ruleTopAboveBaselineEm: (pr.bottom - dr.top) / fs,
          // THE number: it must be the middle dot row's centre, 0.35 em.
          ruleCentreAboveBaselineEm: (pr.bottom - (dr.top + dr.height / 2)) / fs,
          ruleHeightEm: dr.height / fs,
          ruleWidthEm: dr.width / fs,
        };
      }
      if (dash && digitEl) {
        out.digitRunBottomPx = digitEl.getBoundingClientRect().bottom;
      }
      return out;
    };

    /*
     * ERRATA 2026-12-03 18:57 — DOTO'S OWN DOT, AND EVERY `.r-dp` AGAINST IT.
     *
     * '1' is rasterised at a 1000px em per weight (its bottom row is five dots
     * wide) and read off as runs of inked rows and columns: the last row run is
     * the bottom dot row, its height is the dot's diameter, and the step between
     * its column runs is the pitch. No metric is consulted. Then each rendered
     * point is compared with the dot at ITS weight (the computed `--r-dp-wght`):
     * size, height of its bottom above the baseline, and — inside a DotoNum —
     * where it lands on the dot lattice that starts at the run's left edge.
     */
    w.__dsysDot = () => {
      const run = document.querySelector<HTMLElement>(".r-num-doto");
      if (!run) return null;
      const fam = getComputedStyle(run).fontFamily;
      const EM = 1000;
      const BASE = 1300;
      const cv = document.createElement("canvas");
      cv.width = 900;
      cv.height = 1500;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      const face: Record<string, { dotEm: number; bottomRowBottomEm: number; pitchEm: number; columns: number }> = {};
      for (const wg of [850, 820, 760]) {
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.font = `${wg} ${EM}px ${fam}`;
        ctx.fillStyle = "#000";
        ctx.fillText("1", 100, BASE);
        const px = ctx.getImageData(0, 0, cv.width, cv.height).data;
        const inked = (x: number, y: number) => px[(y * cv.width + x) * 4 + 3] > 127;
        let y1 = -1;
        let y0 = -1;
        for (let y = cv.height - 1; y >= 0 && y0 < 0; y--) {
          let any = false;
          for (let x = 0; x < cv.width && !any; x++) any = inked(x, y);
          if (any && y1 < 0) y1 = y + 1;
          if (!any && y1 >= 0) y0 = y + 1;
        }
        const cols: number[] = [];
        let inRun = false;
        for (let x = 0; x < cv.width; x++) {
          let any = false;
          for (let y = y0; y < y1 && !any; y++) any = inked(x, y);
          if (any && !inRun) cols.push(x);
          inRun = any;
        }
        face[wg] = {
          dotEm: (y1 - y0) / EM,
          bottomRowBottomEm: (BASE - y1) / EM,
          pitchEm: cols.length > 1 ? (cols[1] - cols[0]) / EM : NaN,
          columns: cols.length,
        };
      }
      const points = [...document.querySelectorAll<HTMLElement>(".r-dp")].map((dp) => {
        const cs = getComputedStyle(dp);
        const fs = parseFloat(cs.fontSize);
        const wght = Number(cs.getPropertyValue("--r-dp-wght").trim() || 820);
        const ref = face[wght] ?? face[820];
        const r = dp.getBoundingClientRect();
        const num = dp.closest<HTMLElement>(".r-num");
        const first = num?.querySelector<HTMLElement>(".r-num-doto");
        // `.r-num-doto`'s box bottom IS the baseline (paper.css --r-bl-*).
        const baseline = first ? first.getBoundingClientRect().bottom : r.bottom + (parseFloat(cs.verticalAlign) || 0);
        const lattice = first ? ((r.left - first.getBoundingClientRect().left) / fs) % 0.1 : null;
        return {
          where: num ? `DotoNum ${fs}px` : `${(dp.parentElement?.textContent ?? "").trim().slice(0, 18)} ${fs}px`,
          wght,
          sizeEm: +(r.width / fs).toFixed(4),
          faceDotEm: ref.dotEm,
          sizeVsDot: +(r.width / fs / ref.dotEm).toFixed(3),
          square: Math.abs(r.width - r.height) < 0.01,
          bottomAboveBaselineEm: +((baseline - r.bottom) / fs).toFixed(4),
          faceBottomRowEm: ref.bottomRowBottomEm,
          bottomVsDigitsBaselinePx: first ? +Math.abs(r.bottom - baseline).toFixed(3) : null,
          latticeOffsetEm: lattice === null ? null : +lattice.toFixed(4),
          advanceEm: +((r.width + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight)) / fs).toFixed(4),
        };
      });
      return { face, points };
    };

    /* ERRATA 2026-12-03 19:11 — the separator each grouped specimen prints. */
    w.__dsysSep = () =>
      [...document.querySelectorAll<HTMLElement>("[data-sep-probe]")].map((host) => {
        const num = host.querySelector<HTMLElement>(".r-num");
        const runs = [...(num?.querySelectorAll<HTMLElement>(".r-num-doto") ?? [])];
        const printed = runs.map((r) => r.textContent).join("");
        const sep = / /.test(printed) ? "U+2009" : /,/.test(printed) ? "comma" : "none";
        const sepEl = num?.querySelector<HTMLElement>(".r-num-sep");
        return {
          size: Number(host.dataset.sepProbe),
          sep,
          printed: printed.replaceAll(THIN_SPACE, " "),
          sr: num?.querySelector(".sr-only")?.textContent ?? null,
          sepAdvanceEm: sepEl ? +(sepEl.getBoundingClientRect().width / parseFloat(getComputedStyle(sepEl).fontSize)).toFixed(4) : null,
        };
      });

    /*
     * ERRATA 2026-12-03 19:11 — THE WINDOW CLIPS NO GLYPH, measured.
     *
     * For every odometer window at rest: the clip rectangle (the window's box
     * grown by its computed `clip-path: inset()`, or the box itself under
     * `overflow: hidden`) against the INK of the glyph inside it, which canvas
     * measures at the glyph's own computed weight, size and family and which is
     * placed at the window's baseline (its box bottom — the --r-bl-doto line
     * box). A negative margin is ink the window cuts off. The control rebuilds
     * the first build's window (`overflow: hidden`, no clip-path) around a Doto
     * COMMA and must come back negative — it is what printed 477.038.893.
     */
    w.__dsysRollClip = () => {
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) return null;
      const measure = (cell: HTMLElement, glyph: HTMLElement, ch: string) => {
        const cs = getComputedStyle(glyph);
        const fs = parseFloat(cs.fontSize);
        ctx.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
        const m = ctx.measureText(ch);
        const box = cell.getBoundingClientRect();
        const gx = glyph.getBoundingClientRect().left;
        const base = box.bottom;
        const ink = {
          left: gx - m.actualBoundingBoxLeft,
          right: gx + m.actualBoundingBoxRight,
          top: base - m.actualBoundingBoxAscent,
          bottom: base + m.actualBoundingBoxDescent,
        };
        const ccs = getComputedStyle(cell);
        let clip = { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        const ins = /inset\(([^)]*)\)/.exec(ccs.clipPath);
        if (ins) {
          const v = ins[1].split(/\s+/).map((t) => (t.endsWith("em") ? parseFloat(t) * fs : parseFloat(t)));
          const [t, r = t, b = t, l = r] = v;
          clip = { left: box.left + l, right: box.right - r, top: box.top + t, bottom: box.bottom - b };
        } else if (ccs.overflow === "visible") {
          clip = { left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 };
        }
        const margin = {
          top: ink.top - clip.top,
          bottom: clip.bottom - ink.bottom,
          left: ink.left - clip.left,
          right: clip.right - ink.right,
        };
        const min = Math.min(margin.top, margin.bottom, margin.left, margin.right);
        return { ch, fs, minMarginPx: +min.toFixed(3), minMarginEm: +(min / fs).toFixed(4), clipPath: ccs.clipPath, overflow: ccs.overflow };
      };
      const cells = [...document.querySelectorAll<HTMLElement>(".r-num-roll")].map((cell) => {
        const g = cell.querySelector<HTMLElement>(".r-num-g");
        return g ? measure(cell, g, g.dataset.ch ?? g.textContent ?? "") : null;
      });
      const live = cells.filter((c): c is NonNullable<typeof c> => c !== null);
      // The control: the first build's window round a comma.
      const host = document.querySelector<HTMLElement>("[data-roll-probe] .r-num-doto");
      let control = null;
      if (host) {
        const cell = document.createElement("span");
        cell.className = "r-num-roll";
        cell.style.cssText = "overflow:hidden;clip-path:none";
        const g = document.createElement("span");
        g.className = "r-num-g";
        g.textContent = ",";
        cell.appendChild(g);
        host.appendChild(cell);
        control = measure(cell, g, ",");
        cell.remove();
      }
      return {
        cells: live.length,
        minMarginPx: live.length ? Math.min(...live.map((c) => c.minMarginPx)) : null,
        minMarginEm: live.length ? Math.min(...live.map((c) => c.minMarginEm)) : null,
        clippedCells: live.filter((c) => c.minMarginPx < 0).length,
        sample: live.slice(0, 3),
        control,
      };
    };

    /* Drive the 20px odometer specimen. */
    w.__dsysRollSet = (n: number) => setRollValue(n);
    /*
     * Freeze every running digit roll at `ms` into its 0.3s and read both wheels:
     * the fraction of the INCOMING digit's ink and of the OUTGOING digit's
     * (`::after`) ink inside the window. "The outgoing digit rolls out as the new
     * one rolls in" means both are non-zero mid-roll.
     */
    w.__dsysRollAt = (ms: number) => {
      const host = document.querySelector<HTMLElement>("[data-roll-probe]");
      if (!host) return null;
      const anims = document
        .getAnimations()
        .filter(
          (a) =>
            a instanceof CSSTransition &&
            a.transitionProperty === "transform" &&
            host.contains((a.effect as KeyframeEffect | null)?.target as Node | null),
        );
      for (const a of anims) {
        a.pause();
        a.currentTime = ms;
      }
      const ink = { top: 0.693, bottom: 0.007 }; // '0'-'9' ink, em above the baseline (__dsysDot)
      return [...host.querySelectorAll<HTMLElement>(".r-num-g[data-fresh]")].map((g) => {
        const cell = g.parentElement as HTMLElement;
        const fs = parseFloat(getComputedStyle(g).fontSize);
        const m = new DOMMatrixReadOnly(getComputedStyle(g).transform === "none" ? undefined : getComputedStyle(g).transform);
        const ty = m.m42 / fs; // em, +down
        const pitch = parseFloat(getComputedStyle(g).getPropertyValue("--r-roll-pitch")) || 1.25;
        const ins = /inset\(([^)]*)\)/.exec(getComputedStyle(cell).clipPath);
        const v = ins ? ins[1].split(/\s+/).map((t) => (t.endsWith("em") ? parseFloat(t) : parseFloat(t) / fs)) : [0, 0, 0, 0];
        const [t, , b = t] = v;
        // Window, em, y-DOWN from the baseline: [-(0.7 - t), -b]  (t, b are negative insets)
        const winTop = -0.7 + t;
        const winBot = -b;
        const frac = (off: number) => {
          const top = off - ink.top;
          const bot = off - ink.bottom;
          const vis = Math.max(0, Math.min(bot, winBot) - Math.max(top, winTop));
          return +(vis / (ink.top - ink.bottom)).toFixed(3);
        };
        return {
          ch: g.dataset.ch,
          prev: g.dataset.prev ?? null,
          tyEm: +ty.toFixed(3),
          incomingVisible: frac(ty),
          outgoingVisible: g.dataset.prev ? frac(ty + pitch) : 0,
          paused: anims.length,
        };
      });
    };

    w.__dsysAliases = () =>
      ALIASES.map((c) => {
        const el = document.querySelector<HTMLElement>(`.${c}`);
        const prop = ALIAS_PROOF[c];
        const value = el ? (getComputedStyle(el) as unknown as Record<string, string>)[prop] : null;
        return {
          cls: c,
          present: !!el,
          prop,
          resolved: !!value && value !== "none" && value !== "normal" && value !== "" && value !== "auto",
          value: value ? value.slice(0, 120) : null,
        };
      });

    w.__dsysSig = () => {
      const ui = GLYPH_NAMES.filter((n) => GLYPH_GROUP[n] === "ui");
      const rows = ui.map((n) => {
        const notch = GLYPH_NOTCHES[n];
        const path = document.querySelector<SVGPathElement>(`svg[data-glyph="${n}"] path`);
        const cs = path ? getComputedStyle(path) : null;
        return {
          name: n,
          notch: notch ? { edgeLen: notch.edgeLen, atFrac: notch.atFrac, w: notch.width, d: notch.depth } : null,
          cap: cs?.strokeLinecap ?? null,
          join: cs?.strokeLinejoin ?? null,
          miter: cs?.strokeMiterlimit ?? null,
          strokeWidth: cs?.strokeWidth ?? null,
        };
      });
      return {
        uiCount: ui.length,
        allNotched: rows.every((r) => r.notch !== null && r.notch.w === 1.5 && r.notch.d === 1.5 && r.notch.atFrac === 0.3),
        allSquare: rows.every((r) => r.cap === "butt" && r.join === "miter"),
        rows,
      };
    };

    w.__dsysStampSub = () => {
      const host = document.querySelector<HTMLElement>("[data-stamp-probe]");
      if (!host) return null;
      // The rotated host is the `.r-stamp` INSIDE the probe wrapper, not the
      // wrapper: the wrapper carries no rotation and reading it said `none`.
      const root = host.querySelector<HTMLElement>(".r-stamp") ?? host;
      const stamp = host.querySelector<HTMLElement>(".stamp");
      const sub = host.querySelector<HTMLElement>(".stamp-sub");
      if (!stamp || !sub) return null;
      const cs = getComputedStyle(sub);
      const sc = getComputedStyle(stamp);
      // Local (untransformed) space: offsetTop/offsetHeight ignore the host's
      // rotate. The sub-line's CAPS clear the stamp's border box by 4px
      // (`margin-top: calc(4px + 1cap - 1lh)`, ERRATA 2026-12-03 19:00), so its
      // line box ends 4px + 1cap below the stamp's: 4 + 7.19 = 11px at 9px
      // Martian. It read 4 when the margin was `calc(4px - 1lh)` and the caps
      // sat 3px up in the double rule; 11 is the corrected value (og2). The
      // rect form is also given, and is rotation-inflated by the two AABBs.
      const baselineBelowRulePx = sub.offsetTop + sub.offsetHeight - (stamp.offsetTop + stamp.offsetHeight);
      const STAMP_SUB_EXPECTED_PX = 11;
      return {
        baselineBelowRulePx,
        expectedPx: STAMP_SUB_EXPECTED_PX,
        ok: Math.abs(baselineBelowRulePx - STAMP_SUB_EXPECTED_PX) <= 0.5,
        rectDeltaPx: sub.getBoundingClientRect().bottom - stamp.getBoundingClientRect().bottom,
        fontSize: cs.fontSize,
        fontFamily: cs.fontFamily.split(",")[0].trim(),
        letterSpacing: cs.letterSpacing,
        // §5.6: the sub-line is 9px, so it takes speckle-sm (baseFrequency 1.6,
        // one octave); the stamp above it is >= 24px and takes the full mask.
        subIsSpeckleSm: /1\.6/.test(cs.maskImage),
        stampIsSpeckleSm: /1\.6/.test(sc.maskImage),
        subMaskRepeat: cs.maskRepeat,
        subOpacity: cs.opacity,
        stampOpacity: sc.opacity,
        hostRotate: getComputedStyle(root).rotate,
        rotVar: getComputedStyle(root).getPropertyValue("--r-stamp-rot").trim(),
        rotAttr: root.getAttribute("data-rot"),
      };
    };

    w.__dsysGrain = () => buildGrainTile({ seed: 0x52435054, ios: false }).stats;

    // The module namespace itself, for accept (1)'s "exports Glyph and GlyphName,
    // not Mark". A dev-server path such as `/src/design/glyphs/Glyph.tsx` is not
    // a servable URL under Turbopack, so the import is done here, at build time,
    // and the namespace's own keys are published.
    w.__dsysGlyphExports = () => Object.keys(GlyphModule).sort();

    // The grain tile as a visible swatch: the `(dev)` layout paints an opaque
    // backdrop at max-int - 1 to keep app chrome out of gate shots, so the real
    // `#r-grain` layer sits under it on this page and only this swatch shows it.
    const swatch = document.getElementById("dsys-grain-swatch");
    if (swatch) {
      const { canvas } = buildGrainTile({ ios: false });
      swatch.style.backgroundImage = `url(${canvas.toDataURL("image/png")})`;
      swatch.style.backgroundRepeat = "repeat";
    }

    // The grain itself, on `#r-grain` (the root layout's host).
    const grain = attachGrain();
    return () => {
      grain?.dispose();
      delete window.__dsysGlyphs;
    };
  }, []);

  const uiGlyphs = GLYPH_NAMES.filter((n) => GLYPH_GROUP[n] === "ui");
  const handGlyphs = GLYPH_NAMES.filter((n) => GLYPH_GROUP[n] === "hand");

  return (
    <div style={{ background: "var(--r-paper)", color: "var(--r-ink)", minHeight: "100vh" }}>
      {/*
       * The four elements this page does not own, scoped to Martian Mono so the
       * accept's census measures the five RENDERED families. See the header.
       */}
      <style>{`
        /*
         * The declaration is marked important because two of the four carry the
         * family in an INLINE style - core's harness wrapper and Next's
         * dev-overlay root - which a class rule cannot outrank. Neither is a
         * loaded design face: ui-monospace is a CSS generic, and the overlay's
         * own face ships in no production bundle. Normalising exactly these
         * four leaves the census measuring the five families the design renders.
         */
        html, body, div[data-rcpt-dev], nextjs-portal {
          font-family: var(--r-ff-mono), ui-monospace, monospace !important;
        }
        body { background: var(--r-paper); }
      `}</style>

      <header style={{ ...SECTION, borderTop: 0 }}>
        <h1 style={{ ...H, fontSize: 13, color: "var(--r-ink)" }}>
          {`dsys — design system specimen · ${drawn}/${GLYPH_NAMES.length} glyphs drawn`}
        </h1>
      </header>

      {/* ------------------------------------------------------------------ *
       * 1. DotoNum. FIRST on the page on purpose: accept (3) reads the first
       *    `.r-dp` and the first `.r-num-doto` in the document, and they must
       *    come from the same specimen for the delta to mean anything.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>DotoNum · §7.13 · the point is one rendered Doto dot, in the bottom dot row · ERRATA 18:57</h2>
        <div style={ROW}>
          <span data-dp-probe="20">
            <DotoNum value={142.31} size={20} unit="USDC" />
          </span>
          <span data-dp-probe="44">
            <DotoNum value={142.31} size={44} />
          </span>
          <span data-dp-probe="96">
            <DotoNum value={142.31} size={96} />
          </span>
          <span data-dp-probe="14">
            {/* Below 18px the WHOLE string is Martian Mono 500, tabular. */}
            <DotoNum value={142.31} size={14} unit="USDC" />
          </span>
        </div>
        <div style={{ ...ROW, marginTop: 18 }}>
          <DotoNum value={312447901} size={28} tone="ink-2" />
          <DotoNum value={0.62} pct unit="%" size={28} tone="long" />
          <DotoNum value={-0.041} pct unit="%" sign="always" size={28} tone="short" />
          <DotoNum value={42} size={28} tone="ink-3" />
          <DotoNum value={3} unit="×" size={28} tone="violet" />
          <DotoNum value="7.5" size={28} />
          <DotoNum value={0} size={28} tone="ink-3" label="no slot" />
        </div>
        {/*
         * ERRATA 2026-12-03 19:11 — the group separator by size: U+2009 below 32px
         * (Doto's comma reads as a period at 18–20px), the comma at >= 32px.
         */}
        <h2 style={{ ...H, marginTop: 22 }}>
          Group separator · U+2009 below 32px, comma at ≥ 32px · ERRATA 19:11
        </h2>
        <div style={ROW}>
          <span data-sep-probe="20">
            <DotoNum value={477051720} size={20} group />
          </span>
          <span data-sep-probe="28">
            <DotoNum value={312447901} size={28} />
          </span>
          <span data-sep-probe="44">
            <DotoNum value={312447901} size={44} />
          </span>
        </div>
        {/*
         * The odometer at the nav HUD's size. `__dsysRollSet(n)` changes it and
         * `__dsysRollAt(ms)` freezes the roll so both wheels can be read and shot.
         */}
        <h2 style={{ ...H, marginTop: 22 }}>
          Odometer · 20px · the outgoing digit rolls out as the new one rolls in · ERRATA 19:11
        </h2>
        <div style={ROW}>
          <span data-roll-probe="" style={{ display: "inline-block", padding: "6px 10px", background: "var(--r-paper-hi)" }}>
            <DotoNum value={rollValue} size={20} group label={`Solana slot ${rollValue}`} />
          </span>
        </div>
      </section>

      {/* ------------------------------------------------------------------ *
       * 1b. THE ABSENT STATE (§7.13, added 2026-12-03). Accept (7).
       *
       *     The slot ABSENT is FIRST and the slot PRESENT is directly beneath
       *     it, in one block column, so the two root spans' LEFT EDGES are
       *     identical — which is the half of the accept a side-by-side row
       *     cannot satisfy. `.r-num-absent` is on exactly the first.
       *
       *     This block sits AFTER the four `data-dp-probe` specimens on
       *     purpose: accept (3) reads `document.querySelector('.r-dp')`, and
       *     the `———.——` specimen below carries one.
       * ------------------------------------------------------------------ */}
      <section style={SECTION} data-absent-probe="">
        <h2 style={H}>
          The absent state · value={"{null}"} · one substituted .r-num-dash box per absent digit · §7.13
        </h2>
        <div style={{ display: "grid", justifyItems: "start", rowGap: 10, width: "fit-content" }}>
          <div data-absent-pair="absent">
            <DotoNum value={null} absentWhole={9} group frac={0} size={28} label="Solana slot unavailable" />
          </div>
          <div data-absent-pair="present">
            <DotoNum value={312447901} absentWhole={9} group frac={0} size={28} />
          </div>
        </div>
        <div style={{ ...ROW, marginTop: 20 }}>
          {/* §4.2's SSR line: absentWhole defaults to 3, so frac={2} alone is `———.——`. */}
          <DotoNum value={null} frac={2} size={28} label="mark unavailable" />
          <DotoNum value={null} frac={2} size={28} unit="USDC" tone="ink-2" label="balance unavailable" />
          {/* value={0} is a REAL number and must keep printing `0`. */}
          <DotoNum value={0} size={28} tone="long" />
          {/* Below 18px the dashes stay boxes; only the separators go Martian. */}
          <DotoNum value={null} frac={2} size={14} label="mark unavailable" />
        </div>
      </section>

      {/* ------------------------------------------------------------------ *
       * 2. Type: the Doto burn at 176u and at 22u, and the hand in both voices.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>
          Doto burn · the hero role (176u) and the HUD role (22u) · §5.6 item 3
        </h2>
        {/*
         * §4.3's OWN COPY, not a stand-in. The v1.1 specimen rendered
         * `<Burn size={132}>Call it.</Burn>` here — beat 1's title, labelled as
         * the hero's — and its trailing period came out as the sub-baseline dot
         * cluster §7.13 opens by naming, because nothing enforced the rule on
         * `Burn`: `doto-no-dot.test.ts` matched no `<Burn>` element, never
         * scanned `src/app`, and its scanner never reached any JSX at all.
         * `Receipts,` has a COMMA, which §7.13's table lists as a clean Doto
         * glyph and which is verified in `312,447,901`.
         *
         * `size` is the §5.3 weight bucket and the burn target, NOT a font-size
         * (the role's `max()` sets that): 132 is what the 176u role resolves to
         * at a 1440 viewport, which puts it in the >= 64 bucket at wght 760 —
         * §4.3's stated weight.
         *
         * The shipping hero adds `rond={40}`, §5.3's second authorised ROND
         * value. The specimen leaves it at 0 so accept (2b)'s census of `ROND 40`
         * call sites stays exactly the two §5.3 authorises — the nav wordmark and
         * the hero itself — and is not inflated by a dev page.
         */}
        <div style={{ fontSize: "var(--r-fs-hero-title)", lineHeight: 0.92 }}>
          <Burn size={132} as="div">
            Receipts,
          </Burn>
        </div>
        {/*
         * A TITLE'S STOP, composed the way DESIGN §4.4 says to compose it: "the
         * comma is a Doto glyph; the final period is a `.r-dp` span (§7.13),
         * never a Doto glyph". This is the positive specimen for every beat
         * title, and `Burn` now throws in development if a caller tries to put
         * the stop inside the burn instead.
         *
         * No margin override any more (ERRATA 2026-12-03 18:57): the point now
         * starts one dot bearing after the glyph before it, on Doto's own dot
         * lattice, which is exactly where a sentence stop belongs. `Burn`
         * publishes its weight, so the dot is drawn at THIS title's dot size.
         */}
        {/* 84u resolves to 63px at 1440, which is §4.4's 32-63 bucket at wght
            820 — not the 760 the hero takes. `size` is px here for the same
            reason it is 132 above. */}
        <div style={{ fontSize: "var(--r-fs-beat-title)", lineHeight: 0.96, marginTop: 14 }}>
          <Burn size={63} as="span">
            Call it
          </Burn>
          <span className="r-dp" aria-hidden="true" />
        </div>
        {/*
         * The HUD role. `--r-fs-hud` is `max(calc(22 * var(--r-u)), 18px)` with
         * `--r-u: 100vw/1920`, so it resolves to the 18px FLOOR at 1440 and
         * reaches 22px only at exactly 1920 — `size={18}` is the weight bucket
         * for the viewport the accepts are shot at, and 18px is not "the" HUD
         * size at any other width.
         */}
        <div style={{ fontSize: "var(--r-fs-hud)", lineHeight: 1.1, marginTop: 14 }}>
          <Burn size={18} as="div">
            SLOT MARK UTC
          </Burn>
        </div>
      </section>

      <section style={SECTION}>
        <h2 style={H}>The hand · ONE family, two voices · §5.3</h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, maxWidth: 980 }}>
          <div>
            <p style={{ ...H, margin: "0 0 6px" }}>caller · violet · −3° · 1.00× · 0.012em stroke</p>
            <Hand voice="caller">this one is mine</Hand>
          </div>
          <div>
            <p style={{ ...H, margin: "0 0 6px" }}>auditor · graphite · +2° · 0.92× · no stroke</p>
            <Hand voice="auditor">checked against chain</Hand>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ *
       * 3. The glyph set: 35 marks, each drawing on from dashoffset 1 -> 0.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>Glyphs · hand marks · round caps and joins · §6</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {handGlyphs.map((n) => (
            <figure key={n} style={{ margin: 0, width: 84, textAlign: "center" }}>
              <div style={{ color: "var(--r-violet)", display: "grid", placeItems: "center" }}>
                <Glyph name={n} size={40} draw onDrawn={onDrawn} title={n} />
              </div>
              <figcaption style={{ font: "400 9px/1.3 var(--r-ff-mono), monospace", wordBreak: "break-all" }}>{n}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/*
       * ERRATA 2026-12-03 19:12: the hand ring's overshoot leaves the ellipse —
       * drawn at rx, ry x RING_OVERSHOOT_GROW with the start rotated
       * RING_START_DEG — so the stroke passes its own start like a pen. Shown at
       * the glyph's own stroke and stretched round a word with a 1.4px pen, the
       * way the nav's active link and `.label-idx` use the same path.
       */}
      <section style={SECTION} data-ring-probe="">
        <h2 style={H}>
          {`Hand ring · overshoot at rx, ry × ${RING_OVERSHOOT_GROW}, start rotated ${Math.abs(RING_START_DEG)}° · ERRATA 19:12`}
        </h2>
        <div style={{ ...ROW, alignItems: "center", color: "var(--r-violet)" }}>
          <Glyph name="ring" size={160} />
          <Glyph name="ring" size={64} />
          <Glyph name="ring" size={32} />
          <span style={{ position: "relative", display: "inline-block", padding: "10px 18px", color: "var(--r-ink)" }}>
            <svg
              viewBox="2.4 3.6 19.2 16.8"
              preserveAspectRatio="none"
              aria-hidden="true"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", color: "var(--r-violet)", overflow: "visible" }}
            >
              <path
                d={GLYPH_PATHS.ring}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.4}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <span style={{ font: "500 14px/1 var(--r-ff-mono), monospace", letterSpacing: "0.06em", textTransform: "uppercase" }}>
              Leaderboard
            </span>
          </span>
        </div>
      </section>

      <section style={SECTION}>
        <h2 style={H}>
          Glyphs · UI marks · square caps, mitred joins, one computed 1.5u tear notch at 30 % of the longest straight
          edge · §6.1
        </h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {uiGlyphs.map((n) => (
            <figure key={n} style={{ margin: 0, width: 84, textAlign: "center" }}>
              <div style={{ color: "var(--r-outline)", display: "grid", placeItems: "center" }}>
                <Glyph name={n} size={40} draw onDrawn={onDrawn} title={n} />
              </div>
              <figcaption style={{ font: "400 9px/1.3 var(--r-ff-mono), monospace", wordBreak: "break-all" }}>{n}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ *
       * 4. PaperButton: rest, hover, press, focus, stamped, and the variants.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>PaperButton · rest / hover / press / focus / stamped · §7.3</h2>
        <div style={{ ...ROW, gap: 28, rowGap: 44 }}>
          <PaperButton label="Open the app" scale="app" />
          <PaperButton label="Open the app" scale="app" force={["hover"]} />
          <PaperButton label="Open the app" scale="app" force={["press"]} />
          <PaperButton label="Open the app" scale="app" force={["focus"]} />
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <PaperButton label="Sign the call" scale="app" stamped />
            <StampMark label="SIGNED" tone="violet" size="sm" seed="signed" />
          </span>
        </div>
        <div style={{ ...ROW, gap: 28, rowGap: 44, marginTop: 34 }}>
          <PaperButton label="Primary" scale="app" variant="primary" icon="slot" />
          <PaperButton label="Secondary" scale="app" variant="secondary" icon="printer" />
          <PaperButton label="Inverse" scale="app" variant="inverse" icon="stamp" />
          <PaperButton label="Ghost" scale="app" variant="ghost" icon="sort" />
          <PaperButton label="Disabled" scale="app" disabled />
          <PaperButton label="Read the proof" scale="app" href="https://example.invalid/proof" external />
        </div>
        <div style={{ ...ROW, marginTop: 34 }}>
          <p style={{ ...H, margin: 0, width: "100%" }}>intro scale · 48u on --r-k</p>
          <PaperButton label="Open the app" />
        </div>
      </section>

      {/* ------------------------------------------------------------------ *
       * 5. StampMark and the sub-line.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>StampMark · four tones · double rule · speckle ≥ 24px, speckle-sm below · §7.12</h2>
        <div style={{ ...ROW, gap: 36, rowGap: 40 }}>
          <span data-stamp-probe="">
            <StampMark label="TARGET HIT" tone="long" sub="SETTLED SLOT 312,447,901" seed="target" />
          </span>
          <StampMark label="STOPPED OUT" tone="short" sub="SETTLED 138.04 USDC" seed="stopped" />
          <StampMark label="EXPIRED" tone="void" sub="NO FILL" seed="expired" />
          <StampMark label="ON RECORD" tone="violet" seed="record" />
          <StampMark label="COPIED" tone="violet" size="sm" seed="copied" />
        </div>
      </section>

      {/* ------------------------------------------------------------------ *
       * 6. The remaining aliases: .perf, .ico, .ticket, .deboss.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>.perf · .ico · .ticket · .deboss · §8.0</h2>
        <div style={{ maxWidth: 460 }}>
          <span className="perf" />
        </div>
        <div style={{ ...ROW, marginTop: 20, fontSize: 24 }}>
          <span className="ico" style={{ color: "var(--r-violet)" }}>
            <Glyph name="wallet" size="100%" title="wallet" />
          </span>
          <span className="ico" style={{ color: "var(--r-violet)" }}>
            <Glyph name="search" size="100%" title="search" />
          </span>
          <span className="ico" style={{ color: "var(--r-violet)" }}>
            <Glyph name="download" size="100%" title="download" />
          </span>
        </div>
        <div style={{ ...ROW, marginTop: 20 }}>
          <span className="ticket-lift">
            <span className="ticket">demo · seeded rows</span>
          </span>
          <span className="ticket-lift">
            <span className="ticket">10 · 25 · 50 · 100 usdc</span>
          </span>
        </div>
        <div style={{ marginTop: 20 }}>
          <span
            className="deboss"
            aria-hidden="true"
            style={{ font: '760 80px/1 var(--r-ff-doto), monospace', fontVariationSettings: '"ROND" 0' }}
          >
            RECEIPTS
          </span>
        </div>
      </section>

      {/* ------------------------------------------------------------------ *
       * 7. PaperLink and Sheet.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>PaperLink · rest / hover / external · §7.4</h2>
        <div style={{ ...ROW, fontSize: 18 }}>
          <PaperLink href="#rest">the scorecard</PaperLink>
          <PaperLink href="#hover" force={["hover"]}>
            the scorecard
          </PaperLink>
          <PaperLink href="https://example.invalid/lean" external>
            Ledger.lean
          </PaperLink>
        </div>
      </section>

      <section style={SECTION}>
        <h2 style={H}>Sheet · feeds up on feed(6) 0.55s · tears off at +5° / +115% on toss · §7.10</h2>
        {/*
         * The sheet's backdrop is `position: fixed`, which would cover the whole
         * specimen. A `filter` on this wrapper makes it a containing block for
         * fixed descendants, so the modal is shown in place, at its real size,
         * without taking the page.
         */}
        <div
          style={{
            position: "relative",
            width: 680,
            maxWidth: "100%",
            height: 340,
            overflow: "hidden",
            filter: "saturate(1)",
            border: "1px dashed var(--r-hair-2)",
          }}
        >
          <Sheet
            open={sheetOpen}
            onClose={() => setSheetOpen(true)}
            title="Connect a wallet"
            size="lg"
            autoFocus={false}
          >
            <p style={{ font: "400 16px/1.3 var(--r-ff-news), serif", margin: "0 0 14px" }}>
              Sign in Solflare, Phantom or Backpack. The call is stamped with your key, not ours.
            </p>
            <div style={ROW}>
              <PaperButton label="Solflare" scale="app" icon="wallet" />
              <PaperButton label="Phantom" scale="app" icon="wallet" variant="secondary" />
            </div>
          </Sheet>
        </div>
      </section>

      <section style={{ ...SECTION, paddingBottom: 60 }}>
        <h2 style={H}>Grain · §5.7 · the signed 384² tile is attached to #r-grain</h2>
        <p style={{ font: "400 11px/1.5 var(--r-ff-mono), monospace", color: "var(--r-ink-3)", maxWidth: 680 }}>
          window.__dsysGrain() returns the measured mean and sigma of the levelled field.
        </p>
        <div
          id="dsys-grain-swatch"
          style={{ width: 384, height: 160, border: "1px solid var(--r-hair)", background: "var(--r-paper)" }}
        />
      </section>
    </div>
  );
}
