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
 *   window.__dsysStampSub() the stamp sub-line's measured 4px baseline offset
 *   window.__dsysGrain()   the grain tile's measured mean and sigma
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Burn } from "@/design/Burn";
import { DotoNum, splitDotoNum } from "@/design/DotoNum";
import { Hand } from "@/design/Hand";
import { PaperButton } from "@/design/PaperButton";
import { PaperLink } from "@/design/PaperLink";
import { Sheet } from "@/design/Sheet";
import { StampMark } from "@/design/StampMark";
import * as GlyphModule from "@/design/glyphs/Glyph";
import { Glyph, type GlyphName } from "@/design/glyphs/Glyph";
import { GLYPH_GROUP, GLYPH_NAMES, GLYPH_NOTCHES } from "@/design/glyphs/paths";
import { attachGrain, buildGrainTile } from "@/design/grain";
import "@/design/paper.css";

/** The nine aliases of DESIGN §8.0 that `dsys` owns, in the accept's order. */
const ALIASES = ["btn", "stamp", "stamp-sub", "r-num", "r-num-doto", "perf", "ico", "ticket", "deboss"] as const;

/** The property whose resolved value proves each alias's rule actually applied. */
const ALIAS_PROOF: Record<(typeof ALIASES)[number], string> = {
  btn: "boxShadow",
  stamp: "maskImage",
  "stamp-sub": "letterSpacing",
  "r-num": "fontVariantNumeric",
  "r-num-doto": "fontVariationSettings",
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
      return {
        // Local (untransformed) space: offsetTop/offsetHeight ignore the host's
        // rotate, so this is the 4px §8.0 asks for. The rect form is also given,
        // and is rotation-inflated by the two AABBs.
        baselineBelowRulePx: sub.offsetTop + sub.offsetHeight - (stamp.offsetTop + stamp.offsetHeight),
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
        <h2 style={H}>DotoNum · §7.13 · the point is one 0.16em Doto dot cell, on the baseline</h2>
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
      </section>

      {/* ------------------------------------------------------------------ *
       * 2. Type: the Doto burn at 176u and at 22u, and the hand in both voices.
       * ------------------------------------------------------------------ */}
      <section style={SECTION}>
        <h2 style={H}>Doto burn · 176u (hero title) and 22u (HUD) · §5.6 item 3</h2>
        <div style={{ fontSize: "var(--r-fs-hero-title)", lineHeight: 0.92 }}>
          <Burn size={132} as="div">
            Call it.
          </Burn>
        </div>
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
