'use client';
/**
 * src/intro/Plies.tsx — the three carbon plies. Owner `domC`. DESIGN §4.13, §7.8.
 *
 * Three stacked carbon triplicate forms on one perforation line — white, canary, pink, the
 * real colours of a triplicate pad — each with a numbered ticket stub seated on its top edge.
 * The carbon tint is applied once per level below the first, so the copy gets fainter down
 * the stack: ply 1 ink `--r-ink` on `--r-ply-white`, ply 2 `--r-ink-2` on canary mixed once
 * with carbon, ply 3 `--r-ink-3` on pink mixed twice.
 *
 * IN FLOW, NOT IN V. Each ply owns exactly ONE ScrollTrigger (`ply-1` | `ply-2` | `ply-3`,
 * §4.13's documented exception): `start 'top 85%'`, `end 'top 45%'`, `scrub: true`, sliding
 * the form y 100 % → 0 on `feed(8)` with a 2° settle over the last 0.15. All three are killed
 * on unmount. Under reduced motion no trigger is made and each ply is at rest.
 *
 * DATA. The LEADERBOARD ply renders `IntroData.top5` handed in by the parent (`useIntroData`
 * is domA's); it never fetches. `winRate` and `avgReturn` are FRACTIONS, so every `DotoNum`
 * that prints one sets `pct`. `null` or `[]` renders the one empty row.
 *
 * COPY. Every string is a prop (`intro/copy.ts` is domB's). The PROOFS rows are a prop too, in
 * the order the parent passes — the same file order the spike's slips carry (§4.11).
 */
import { gsap } from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DotoNum, assertDotoText } from '@/design/DotoNum';
import { PaperButton } from '@/design/PaperButton';
import { PaperLink } from '@/design/PaperLink';
import { Sheet } from '@/design/Sheet';
import { Glyph } from '@/design/glyphs/Glyph';
import { Glyph as Identicon } from '@/components/ui/Glyph';
import { EXAMPLE_RULE, ExampleRule } from '@/components/ui/ExampleRule';
import { prefersReducedMotion } from '@/stage/quality';
import type { LeaderRow } from '@/stage/types';
import { feedEase } from './eases';
import { Faq, type FaqItem } from './Faq';
import { boardSay, useFillRead, useIntroBoard } from './useIntroData';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/** A Doto title run: words (a "." becomes `.r-dp`), a number (through `DotoNum`), or code. */
export type DotoTitleRun = string | { num: number } | { code: string };

export interface PliesCopy {
  leaderboard: {
    stub: string;
    /** "every call counts. losers too." */
    aside: string;
    /** Optional column heads, left to right: rank, caller, calls, win rate, avg return. */
    columns?: readonly string[];
    /** "No settled calls yet. Be the first." */
    empty: string;
    emptyHref: string;
    /** "Full leaderboard" */
    cta: string;
    ctaHref: string;
    /**
     * The example rule over the seeded rows (ERRATA 2026-12-04 22:20): the boxed word and its line.
     * Optional so a host that predates it still compiles; absent, the rule prints `EXAMPLE_RULE`.
     */
    example?: { word: string; line: string };
    /** The tag every seeded row carries, `DEMO`. Absent: `EXAMPLE_RULE.demo`. */
    demo?: string;
    /**
     * Read to screen readers while the board waits for /api/intro (its skeleton rows are hidden
     * from them; ERRATA 2026-12-05 09:15), once they have reached the ply. Absent: `BOARD_LOADING`.
     */
    loading?: string;
    /** The same live region's line when a wait the reader met ends. Absent: `BOARD_LOADED`. */
    loaded?: string;
  };
  proofs: {
    stub: string;
    title: readonly DotoTitleRun[];
    /** Theorem → plain English, in the spike's file order. */
    rows: ReadonlyArray<{ name: string; plain: string }>;
    /** `25 THEOREMS · 0 SORRY · LEAN'S 3 STANDARD AXIOMS` */
    foot: string;
    /** "Read the source" */
    source: string;
    /** Where "Read the source" goes with no JS: the Lean file. */
    sourceHref: string;
    /** The Sheet's accessible name. */
    sheetTitle: string;
  };
  questions: {
    stub: string;
    /** "still unsure?" */
    aside: string;
    faq: readonly FaqItem[];
  };
}

export interface PliesProps {
  leaderboard: LeaderRow[] | null;
  copy: PliesCopy;
  /** The existing `ProofExplorer`, rendered by the parent (its sources are read server-side). */
  proofExplorer?: ReactNode;
  /**
   * Where the Read-the-source Sheet mounts. Default `document.body`, so the Sheet's fixed
   * backdrop (z 60) stacks over the page and its nav. A host that stacks its own page above
   * the body — the `/dev` harness does — passes its wrapper instead.
   */
  sheetHost?: () => Element | null;
}

/** The ids §4.13 names; `__rcptLeak()` counts them. */
export const PLY_TRIGGER_IDS = ['ply-1', 'ply-2', 'ply-3'] as const;

// ---------------------------------------------------------------------------
// The stub tab: §7.8's explicit path on the 24-cell grid
// ---------------------------------------------------------------------------

/** 224u × 48u; both top corners 50° chamfers (run 40, rise 48); hole r 7u at (48, 24). */
export const STUB_PATH = 'M 0 48 L 40 0 L 184 0 L 224 48 Z';
export const STUB_HOLE = { cx: 48, cy: 24, r: 7 } as const;

/**
 * `fit` is the glyph count every stub's label is FITTED to: the longest of the three, so the
 * three labels share one size (a set of tabs from one pad), not three sizes fitted each to
 * its own word.
 */
function Stub({ n, label, left, fit, id }: { n: number; label: string; left: string; fit: number; id: string }) {
  return (
    <div className="r-ply-stub" style={{ left } as CSSProperties} data-ply-stub={n}>
      <svg className="r-ply-stub-svg" viewBox="0 0 224 48" preserveAspectRatio="none" aria-hidden="true">
        <path className="r-ply-stub-body" d={STUB_PATH} />
        <path className="r-ply-stub-edge" d="M 0 48 L 40 0 L 184 0 L 224 48" />
      </svg>
      {/* The punched hole is a true circle at any stub width (the 31 % clamp squeezes the
          SVG on mobile; a hole drawn inside it would turn into an ellipse). */}
      <span className="r-ply-stub-hole" aria-hidden="true" />
      {/* The ply's heading (A18-15): its section is labelled by it, so a screen reader's heading
          list carries LEADERBOARD · PROOFS · QUESTIONS between the story and the footer. */}
      <h2 className="r-ply-stub-text r-gcut" id={id}>
        <span className="r-ply-stub-num" aria-hidden="true"><DotoNum value={n} size={20} burn={false} /></span>
        <span className="r-ply-stub-label" style={{ '--n': fit } as CSSProperties}>{label}</span>
      </h2>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function DotoTitle({ runs, className }: { runs: readonly DotoTitleRun[]; className: string }) {
  const text = runs.map((r) => (typeof r === 'string' ? r : 'num' in r ? String(r.num) : r.code)).join('');
  const words = (r: string, key: string): ReactNode[] => {
    const out: ReactNode[] = [];
    r.split(/(\.)/).forEach((seg, j) => {
      if (seg === '.') out.push(<span key={`${key}-${j}`} className="r-dp" />);
      else if (seg) {
        assertDotoText(seg, 'Plies title');
        out.push(<span key={`${key}-${j}`}>{seg}</span>);
      }
    });
    return out;
  };
  const parts: ReactNode[] = [];
  runs.forEach((r, i) => {
    const next = runs[i + 1];
    const chip = next !== undefined && typeof next !== 'string' && 'code' in next ? next.code : null;
    if (typeof r === 'string') {
      // A code chip never stands alone on a line: the word before it ("Zero sorry") is kept
      // with it in one unbreakable run.
      const m = chip === null ? null : /^([\s\S]*?)(\S+\s+)$/.exec(r);
      if (m && chip !== null) {
        assertDotoText(chip, 'Plies title code');
        parts.push(...words(m[1], `${i}a`));
        parts.push(
          <span key={`${i}-keep`} className="r-ply-title-keep">
            {words(m[2], `${i}b`)}
            <span className="r-ply-title-code">{chip}</span>
          </span>,
        );
      } else parts.push(...words(r, String(i)));
    } else if ('num' in r) {
      parts.push(<DotoNum key={i} value={r.num} frac={0} size={64} className="r-ply-title-num" />);
    } else {
      const prev = runs[i - 1];
      if (typeof prev === 'string' && /\S\s+$/.test(prev)) return; // already kept with its word
      assertDotoText(r.code, 'Plies title code');
      parts.push(<span key={i} className="r-ply-title-code">{r.code}</span>);
    }
  });
  return (
    <h3 className={className} aria-label={text}>
      <span aria-hidden="true">{parts}</span>
    </h3>
  );
}

/** Bind every " · " separator to the item before it, so a wrapped line never opens on "·". */
export function bindSeparators(line: string): string {
  return line.replace(/ · /g, '\u00a0· ');
}

/**
 * The wallet as the board prints it: four and four (`D7mh…nh5i`). The head's last glyph and the
 * tail's first are their own spans, which a who cell too narrow for them drops (the container
 * queries on `.r-ply-c1`: four and three, then three and three), so a narrow phone prints ONE
 * ellipsis — never text-overflow's second one cutting the tail (r17, 360 × 640). Pure.
 */
export function shortWallet(w: string): { head: string; dropHead: string; dropTail: string; tail: string } | string {
  return w.length > 12 ? { head: w.slice(0, 3), dropHead: w.slice(3, 4), dropTail: w.slice(-4, -3), tail: w.slice(-3) } : w;
}

function WalletShort({ w }: { w: string }): ReactNode {
  const s = shortWallet(w);
  if (typeof s === 'string') return s;
  return <>{s.head}<span className="r-ply-addr-d2">{s.dropHead}</span>…<span className="r-ply-addr-d1">{s.dropTail}</span>{s.tail}</>;
}

/**
 * AVG / CALL at one decimal (integrator, r12 seed2 recheck): an average that rounds to 0.0 % is
 * neither a win nor a loss, so it prints "0.0%" in plain ink with no sign, as /leaderboard prints
 * "0.00%" for the same caller. Green and red stay for outcome (DESIGN: the one-ink rule).
 * `avgReturn` is a fraction; 0.0005 is half of the 0.1 % the cell can show.
 */
export function avgFlat(avg: number): boolean {
  return Math.abs(avg) < 0.0005;
}
export function avgShown(avg: number): number {
  return avgFlat(avg) ? 0 : avg;
}
export function avgSign(avg: number): 'always' | 'auto' {
  return avgFlat(avg) ? 'auto' : 'always';
}
export function avgTone(avg: number): 'ink' | 'long' | 'short' {
  if (avgFlat(avg)) return 'ink';
  return avg > 0 ? 'long' : 'short';
}

function MiniStamp({ r }: { r: 'W' | 'L' }) {
  return (
    <span className="r-ply-mini" data-r={r}>
      <Glyph name={r === 'W' ? 'check' : 'cross'} size="100%" />
    </span>
  );
}

/** The board's screen-reader line while it waits (PliesCopy.leaderboard.loading's default). */
export const BOARD_LOADING = 'Loading the leaderboard';
/** The same live region once the rows (or the empty line) print (PliesCopy.leaderboard.loaded's default). */
export const BOARD_LOADED = 'Leaderboard loaded';
/** Skeleton rows: the five the board holds, so the ply keeps its height when they land. */
const SKELETON_ROWS = 5;

/**
 * The LEADERBOARD ply. NEVER AN EMPTY FIRST IMPRESSION (ERRATA 2026-12-04 22:20): while the live
 * tape is thin, /api/intro fills the board with the seeded demo callers AFTER every live one. Each
 * such row arrives flagged (`WireLeaderRow` in src/app/api/intro/route.ts, riding on the frozen
 * `LeaderRow`): `demo` prints the DEMO tag beside the wallet, as the app's board does, and
 * `example` marks the segment, so the example rule (`ui/ExampleRule`, the app's own) is drawn
 * once above its first row. Only the live rows are ranked: an example prints the absent dash.
 */
function Leaderboard({ rows, copy }: { rows: LeaderRow[] | null; copy: PliesCopy['leaderboard'] }) {
  const has = !!rows && rows.length > 0;
  // ERRATA 2026-12-05 09:15: the empty line is the server's word only (a 0-row answer with fill
  // off); while /api/intro is slow, failing or unconfirmed the board holds skeleton rows.
  const board = useIntroBoard();
  const view = has ? 'rows' : board === 'empty' ? 'empty' : 'skeleton';
  // A default read may print its rows under the example rule: the skeleton keeps the rule's place.
  const fillRead = useFillRead();
  // The live region speaks to a reader who has reached the board, never at the hero (`boardSay`).
  const box = useRef<HTMLDivElement | null>(null);
  const [reached, setReached] = useState(false);
  const [metWait, setMetWait] = useState(false);
  if (reached && view === 'skeleton' && !metWait) setMetWait(true);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      setReached(true);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const say = boardSay(view, reached, metWait);
  const flags = (r: LeaderRow) => r as LeaderRow & { demo?: boolean; example?: boolean };
  const exAt = has ? rows.findIndex((r) => flags(r).example === true) : -1;
  const demoWord = copy.demo ?? EXAMPLE_RULE.demo;
  return (
    <div className="r-ply-lb" data-board={view} ref={box}>
      {/* The rule row, the DEMO tag and the skeleton; the ply's own sheet is domC's.
          THE SKELETON is DESIGN §8.4's wait at the ply's scale: the 6 px slot bar with its scanning
          print head (`ui/LoadingSlot`'s own classes, ui.css; the loader's one permitted wall-clock
          motion, §5.5, the head holding still under reduced motion) laid over the top of blank
          sheets that do not move: the ply's own row grid with blank bars where its figures print,
          a blank seal and three empty stamp frames, as many as a seeded caller's row prints. It
          takes the height the rows will: on a default read the first sheet is the example rule's
          own words set blank (`ExampleRule blank`, so it wraps as the rule does at every width),
          then four rows; below 1240 a row's stamp line keeps the DEMO tag's 20 px. From 1240, where
          the header row prints, the bar sits on the first sheet just under the header's rule, clear
          of the labels: hugging CALLS / WIN RATE on the entering sheet's 2° it read as a diagonal
          strike through the header (ERRATA 2026-12-06 01:55 (a)). And it shows only once the sheet
          is within 0.5° of square (`--ply-seat`, the feed's settle), so it never prints at a tilt. */}
      <style href="rcpt-ply-example" precedence="medium">{`
.r-ply-exr{display:block;padding:calc(22 * var(--p-u)) 0 calc(10 * var(--p-u));border-bottom:1px dashed var(--r-rule)}
.r-ply-exr>[role="cell"]{display:block}
.r-ply-demo{flex:none;display:inline-block;padding:3px 5px 1px;font-family:var(--r-ff-stencil),Impact,"Arial Narrow",sans-serif;
  font-weight:800;font-size:12px;line-height:1;letter-spacing:.08em;color:color-mix(in srgb,var(--r-violet) 80%,transparent);
  border:2px double currentColor;border-radius:2px;rotate:-4deg;mix-blend-mode:multiply;
  -webkit-mask-image:var(--r-speckle-sm);mask-image:var(--r-speckle-sm)}
.r-ply-c5>.r-ply-demo{display:none}
@media (max-width:1239.98px){.r-ply-c1>.r-ply-demo{display:none}.r-ply-c5>.r-ply-demo{display:inline-block;margin-left:10px}}
.r-ply-skbody{position:relative}
.r-ply-skslot{position:absolute;z-index:1;left:0;right:0;top:-6px;pointer-events:none;opacity:clamp(0,calc(var(--ply-seat,1) * 4 - 3),1)}
@media (min-width:1240px){.r-ply-skslot{top:max(calc(3 * var(--p-u)),2px)}}
.r-ply-skb{display:block;flex:none;height:8px;background:var(--r-paper-lo)}
.r-ply-skb[data-w="rank"]{width:max(calc(26 * var(--p-u)),14px);height:12px}
.r-ply-skb[data-w="addr"]{flex:0 1 auto;min-width:0;width:max(calc(132 * var(--p-u)),84px)}
.r-ply-skb[data-w="n"]{width:max(calc(18 * var(--p-u)),12px);height:12px}
.r-ply-skb[data-w="pct"]{width:max(calc(52 * var(--p-u)),34px);height:12px}
.r-ply-skb[data-w="avg"]{width:max(calc(64 * var(--p-u)),42px);height:12px}
.r-ply-sks{flex:none;width:32px;height:32px;background:var(--r-paper-lo);box-shadow:inset 0 0 0 1px var(--r-hair)}
.r-ply-skm{flex:none;display:inline-block;width:var(--mini);height:var(--mini);box-sizing:border-box;border:1px solid var(--r-rule);border-radius:2px}
/* Below 1240 EVERY row's stamp line keeps the DEMO tag's 20 px (r17: a live row's line was its
   minis' height alone, so 1 or 3 live callers left the rows short of the reserve's block). */
@media (max-width:1239.98px){.r-ply-row>.r-ply-c5{min-height:20px}}
.r-ply-tb{display:grid;grid-template-columns:minmax(0,1fr)}
.r-ply-tb>*{grid-area:1/1;min-width:0}
.r-ply-rsv{visibility:hidden;pointer-events:none}
.r-ply-rsvm{flex:none;display:inline-block;width:var(--mini);height:var(--mini)}
`}</style>
      <p className="r-ply-aside r-ply-aside-lb">{copy.aside}</p>
      {/* One live region for the board's whole life, mounted empty: it speaks once the reader is
          here, so the wait they meet, and its end, are announced (`boardSay`). */}
      <p className="sr-only" role="status">
        {say === 'wait' ? `${copy.loading ?? BOARD_LOADING}…` : say === 'done' ? `${copy.loaded ?? BOARD_LOADED}.` : ''}
      </p>
      <div className="r-ply-table" role="table" aria-label={copy.stub} aria-busy={view === 'skeleton' || undefined}>
        {copy.columns && view !== 'empty' ? (
          <div className="r-ply-row r-ply-head" role="row">
            {copy.columns.map((c, i) => <span key={c || i} role="columnheader" className={`r-ply-c r-ply-c${i}`}>{c}</span>)}
            <span role="columnheader" className="r-ply-c r-ply-c5"><span className="sr-only">last 10</span></span>
          </div>
        ) : null}
        <div className="r-ply-tb">
        {view !== 'empty' ? <BoardReserve fill={fillRead} copy={copy} /> : null}
        <div className="r-ply-tbin">
        {has ? rows.map((row, i) => (
          <Fragment key={row.wallet}>
            {i === exAt ? (
              <div className="r-ply-exr" role="row">
                <span role="cell"><ExampleRule word={copy.example?.word} line={copy.example?.line} /></span>
              </div>
            ) : null}
            <div className="r-ply-row" role="row" data-demo={flags(row).demo ? '' : undefined}>
              <span role="cell" className="r-ply-c r-ply-c0">
                {/* An example is never ranked: its number would read as a place in the live order. */}
                {flags(row).example
                  ? <DotoNum value={null} absentWhole={1} frac={0} size={28} tone="ink-3" className="r-ply-rank" label="Example, not ranked" />
                  : <DotoNum value={row.rank} frac={0} size={28} className="r-ply-rank" />}
              </span>
              <span role="cell" className="r-ply-c r-ply-c1">
                <span className="r-ply-seal" aria-hidden="true"><Identicon seed={row.wallet} size={28} /></span>
                <span className="r-ply-addr" title={row.wallet}><WalletShort w={row.wallet} /></span>
                {flags(row).demo ? <span className="r-ply-demo" title="Seeded demo wallet. Not a real caller.">{demoWord}</span> : null}
              </span>
              <span role="cell" className="r-ply-c r-ply-c2"><DotoNum value={row.calls} frac={0} size={20} /></span>
              <span role="cell" className="r-ply-c r-ply-c3"><DotoNum value={row.winRate} pct unit="%" frac={0} size={20} /></span>
              <span role="cell" className="r-ply-c r-ply-c4">
                <DotoNum value={avgShown(row.avgReturn)} pct sign={avgSign(row.avgReturn)} unit="%" frac={1} size={20} tone={avgTone(row.avgReturn)} />
              </span>
              <span role="cell" className="r-ply-c r-ply-c5" aria-label={row.last10.join(' ')}>
                {row.last10.map((r, j) => <MiniStamp key={j} r={r} />)}
                {/* Below 1240 the wallet's track is too narrow for the tag: it moves to this row. */}
                {flags(row).demo ? <span className="r-ply-demo" aria-hidden="true">{demoWord}</span> : null}
              </span>
            </div>
          </Fragment>
        )) : view === 'skeleton' ? (
          <div className="r-ply-skbody" data-skel="" aria-hidden="true">
            <div className="r-ply-skslot">
              <div className="r-load-slot"><span className="r-load-head" /></div>
              <div className="r-load-lip" />
            </div>
            {fillRead ? (
              <div className="r-ply-exr r-ply-skx">
                <ExampleRule blank word={copy.example?.word} line={copy.example?.line} />
              </div>
            ) : null}
            {Array.from({ length: SKELETON_ROWS }, (_, i) => (
              <div key={i} className="r-ply-row r-ply-sk">
                <span className="r-ply-c r-ply-c0"><span className="r-ply-skb" data-w="rank" /></span>
                <span className="r-ply-c r-ply-c1">
                  <span className="r-ply-sks" />
                  <span className="r-ply-skb" data-w="addr" />
                </span>
                <span className="r-ply-c r-ply-c2"><span className="r-ply-skb" data-w="n" /></span>
                <span className="r-ply-c r-ply-c3"><span className="r-ply-skb" data-w="pct" /></span>
                <span className="r-ply-c r-ply-c4"><span className="r-ply-skb" data-w="avg" /></span>
                <span className="r-ply-c r-ply-c5">
                  {Array.from({ length: 3 }, (_, j) => <span key={j} className="r-ply-skm" />)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="r-ply-row r-ply-empty" role="row">
            <span role="cell"><PaperLink href={copy.emptyHref}>{copy.empty}</PaperLink></span>
          </div>
        )}
        </div>
        </div>
      </div>
      <div className="r-ply-cta">
        <PaperButton variant="secondary" label={copy.cta} href={copy.ctaHref} />
      </div>
    </div>
  );
}

/**
 * THE BOARD'S RESERVE (ERRATA 2026-12-05 15:40, "Which board the judges see"). The board prints
 * at most five callers: the live ones, then on a default read the example rule and the seeded
 * callers after them. So its block is never taller than the rule and five rows, and is that tall
 * whenever a live caller and the examples share it (1 live + 4 examples, 3 + 2). The reserve is
 * that block, set blank and hidden, in the same grid cell as the board's own rows: the cell is
 * as tall as the taller of the two, so the skeleton, an all-example board (the seed's four), any
 * live-and-example mix and five live rows (no rule) all leave the CTA where it stands. Its rows
 * are the skeleton's own sheets (the heights the rows were matched to), without the slot bar.
 * Outside a default read there is no rule: five rows. The empty line (the server's word that
 * there is nothing to show) keeps no reserve.
 */
function BoardReserve({ fill, copy }: { fill: boolean; copy: PliesCopy['leaderboard'] }) {
  return (
    <div className="r-ply-rsv" aria-hidden="true">
      {fill ? (
        <div className="r-ply-exr">
          <ExampleRule blank word={copy.example?.word} line={copy.example?.line} />
        </div>
      ) : null}
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <div key={i} className="r-ply-row r-ply-rsvr">
          <span className="r-ply-c r-ply-c0"><span className="r-ply-skb" data-w="rank" /></span>
          <span className="r-ply-c r-ply-c1">
            <span className="r-ply-sks" />
            <span className="r-ply-skb" data-w="addr" />
          </span>
          <span className="r-ply-c r-ply-c2"><span className="r-ply-skb" data-w="n" /></span>
          <span className="r-ply-c r-ply-c3"><span className="r-ply-skb" data-w="pct" /></span>
          <span className="r-ply-c r-ply-c4"><span className="r-ply-skb" data-w="avg" /></span>
          <span className="r-ply-c r-ply-c5">
            {Array.from({ length: 3 }, (_, j) => <span key={j} className="r-ply-rsvm" />)}
          </span>
        </div>
      ))}
    </div>
  );
}

function Proofs({ copy, explorer, host }: { copy: PliesCopy['proofs']; explorer?: ReactNode; host?: () => Element | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="r-ply-pf">
      <DotoTitle runs={copy.title} className="r-ply-title" />
      <ol className="r-ply-proofs">
        {copy.rows.map((r) => (
          <li key={r.name} className="r-ply-proof">
            <code className="r-ply-thm">{r.name}</code>
            <span className="r-ply-lead" aria-hidden="true" />
            <span className="r-ply-plain">{r.plain}</span>
          </li>
        ))}
      </ol>
      <p className="r-ply-foot">{bindSeparators(copy.foot)}</p>
      <p className="r-ply-src">
        <PaperLink
          href={copy.sourceHref}
          onClick={explorer ? (e) => { e.preventDefault(); setOpen(true); } : undefined}
        >
          {copy.source}
        </PaperLink>
      </p>
      {/* Portalled to <body>: the ply's form carries a transform (its entry) and the ply a
          clip-path, and either would make the fixed backdrop a box inside this ply. */}
      {explorer && open ? createPortal(
        <Sheet open onClose={() => setOpen(false)} title={copy.sheetTitle} size="lg">
          {/* The Sheet has no height limit of its own and its backdrop does not scroll, so a
              25-theorem explorer would run off the bottom of the screen. It scrolls in here. */}
          <div className="r-ply-sheet-body" tabIndex={-1}>{explorer}</div>
        </Sheet>,
        host?.() ?? document.body,
      ) : null}
    </div>
  );
}

/** Re-measure every ScrollTrigger, debounced 100 ms, whenever `el` changes size after mount. */
function refreshOnResize(el: HTMLElement): () => void {
  let timer: number | null = null;
  // The height the triggers were measured against. The observer's first report can already
  // differ from it (a font that swapped in between the effect and the next frame), so every
  // report is compared with this, the first one included.
  let measured = el.getBoundingClientRect().height;
  const ro = new ResizeObserver(() => {
    const h = el.getBoundingClientRect().height;
    if (Math.abs(h - measured) < 0.5) return;
    measured = h;
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => { timer = null; ScrollTrigger.refresh(); }, 100);
  });
  ro.observe(el);
  return () => {
    ro.disconnect();
    if (timer !== null) window.clearTimeout(timer);
  };
}

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export function Plies({ leaderboard, copy, proofExplorer, sheetHost }: PliesProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    gsap.registerPlugin(ScrollTrigger);
    const plies = Array.from(root.querySelectorAll<HTMLElement>('.r-ply'));
    const forms = plies.map((p) => p.querySelector<HTMLElement>('.r-ply-form'));

    if (prefersReducedMotion()) {
      for (const f of forms) if (f) gsap.set(f, { clearProps: 'transform' });
      return undefined;
    }

    const tls = plies.map((ply, i) => {
      const form = forms[i];
      if (!form) return null;
      // One timeline per ply, length 1, scrubbed by that ply's own trigger: the slide runs the
      // whole range on feed(8), the 2° settle the last 0.15 of it.
      const tl = gsap.timeline({
        scrollTrigger: {
          id: PLY_TRIGGER_IDS[i],
          trigger: ply,
          start: 'top 85%',
          end: 'top 45%',
          scrub: true,
        },
      });
      tl.fromTo(form, { yPercent: 100 }, { yPercent: 0, duration: 1, ease: feedEase(8), immediateRender: true }, 0)
        // `--ply-seat` (0 → 1 with the settle): the LEADERBOARD skeleton's slot bar shows only
        // once the sheet is all but square, so it never prints diagonally (ERRATA 2026-12-06 01:55 (a)).
        .fromTo(form, { rotation: 2, '--ply-seat': 0 }, { rotation: 0, '--ply-seat': 1, duration: 0.15, ease: 'none', immediateRender: true }, 0.85);
      return tl;
    });

    // The triggers measure document offsets once. When this block's height changes after that
    // (a web font swapping in, the leaderboard arriving, an accordion row opening), everything
    // below it — the next plies and the footer — has moved, so re-measure, debounced.
    const remeasure = refreshOnResize(root);

    return () => {
      remeasure();
      for (const tl of tls) {
        tl?.scrollTrigger?.kill();
        tl?.kill();
      }
      for (const f of forms) if (f) gsap.set(f, { clearProps: 'transform' });
    };
  }, []);

  const stubs = [copy.leaderboard.stub, copy.proofs.stub, copy.questions.stub];
  const lefts = ['5%', '35%', '65%'];
  const fit = Math.max(...stubs.map((s) => s.length));
  const uid = useId();

  return (
    <div className="r-plies" ref={rootRef}>
      <style href="rcpt-domc-plies" precedence="rcpt-intro">{CSS}</style>
      {[0, 1, 2].map((i) => (
        <section className="r-ply" data-ply={i + 1} key={i} aria-labelledby={`${uid}-stub-${i + 1}`}>
          <div className="r-ply-form">
            <Stub n={i + 1} label={stubs[i]} left={lefts[i]} fit={fit} id={`${uid}-stub-${i + 1}`} />
            <div className="r-ply-perf" aria-hidden="true" />
            <div className="r-ply-field">
              <div className="r-ply-col r-gcut">
                {i === 0 ? <Leaderboard rows={leaderboard} copy={copy.leaderboard} /> : null}
                {i === 1 ? <Proofs copy={copy.proofs} explorer={proofExplorer} host={sheetHost} /> : null}
                {i === 2 ? (
                  <div className="r-ply-qs">
                    <p className="r-ply-aside r-ply-aside-qs">{copy.questions.aside}</p>
                    <Faq items={copy.questions.faq} />
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------

const CSS = `
.r-plies {
  --p-u: var(--r-u);
  --r-content-w: calc(1280 * var(--p-u));
  position: relative;
  isolation: isolate;
  /* A form waiting below its ply (y 100 %) is clipped from view by the ply's clip-path, but
     clip-path does not remove it from the document's scrollable overflow: ply 3's form would
     lengthen the page past the footer until it settled, and every trigger measured meanwhile
     (the footer's clamped end first) would be measured against that longer page. Clip the
     block's own bottom; flow-root keeps ply 1's top margin, where stub 1 stands, inside it. */
  display: flow-root;
  /* Both axes: a form mid-settle (2° about its top centre) also pokes its corners past the
     page's sides, and that overflow would scroll the page sideways (1441 at 1440, 392 at 390). */
  overflow: clip;
}
@media (max-width: 1239.98px) { .r-plies { --p-u: var(--r-um); --r-content-w: calc(358 * var(--r-um)); } }

/* Each ply clips its own rising form, but never the stub that stands above its top edge. */
.r-ply {
  position: relative;
  clip-path: inset(calc(-60 * var(--p-u)) 0 0 0);
  margin-top: calc(48 * var(--p-u));
}
.r-ply[data-ply="1"] { z-index: 1; --ply-field: var(--r-ply-white); --ply-ink: var(--r-ink); }
.r-ply[data-ply="2"] { z-index: 2; --ply-field: color-mix(in srgb, var(--r-canary) 90%, var(--r-carbon) 10%); --ply-ink: var(--r-ink-2); }
.r-ply[data-ply="3"] {
  z-index: 3;
  --ply-field: color-mix(in srgb, color-mix(in srgb, var(--r-pink) 90%, var(--r-carbon) 10%) 90%, var(--r-carbon) 10%);
  --ply-ink: var(--r-ink-3);
}
.r-ply-form { position: relative; transform-origin: 50% 0%; will-change: transform; color: var(--ply-ink); }
/* A form holding keyboard focus stands settled. The browser scrolls a focused element into view
   by its rect as painted, so a link in a form still waiting below its ply (y 100 %, 2°) was
   centred by that low rect, then rose with the feed as the scroll landed, up into the nav
   gutter's fade (or under the nav strip at 360 x 640). Settled, the rect it scrolls by is the
   one it keeps. Keyboard only: a pointer press on a feeding form must not move its target. */
.r-ply-form:has(:focus-visible) { transform: none !important; }

/* §7.8 stub: 224u x 48u, path M0 48 L40 0 L184 0 L224 48 Z, hole r 7u at (48, 24). */
.r-ply-stub {
  position: absolute;
  bottom: 100%;
  width: min(calc(224 * var(--p-u)), 31%);
  height: calc(48 * var(--p-u));
  filter: drop-shadow(4px 5px 0 rgb(34 29 43 / .10));
  /* The shadow falls right and down; below the stub's foot it would lay a grey band over the
     perforation, so it is cut at the foot (a clip-path applies after the filter). */
  clip-path: inset(-12px -12px 0 -12px);
  color: var(--ply-ink);
  container-type: inline-size;
}
.r-ply-stub-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.r-ply-stub-body { fill: var(--ply-field); }
.r-ply-stub-hole {
  position: absolute;
  left: calc(${STUB_HOLE.cx} / 224 * 100% - ${STUB_HOLE.r} * var(--p-u));
  top: calc((${STUB_HOLE.cy} - ${STUB_HOLE.r}) * var(--p-u));
  width: calc(${2 * STUB_HOLE.r} * var(--p-u));
  height: calc(${2 * STUB_HOLE.r} * var(--p-u));
  border-radius: 50%;
  background: var(--r-paper-lo);
  box-shadow: 0 0 0 max(calc(1 * var(--p-u)), 1px) var(--r-hair), inset 0 max(calc(1 * var(--p-u)), 1px) 0 rgb(34 29 43 / .16);
}
.r-ply-stub-edge { fill: none; stroke: var(--r-hair); stroke-width: 1; vector-effect: non-scaling-stroke; }
/*
 * Numeral and label share one row, centred in the stub's free paper: from 7u past the hole's
 * ring (the ring ends at 55u; the hole keeps r 7u however the stub is squeezed) to 192u, where
 * the label's cap line clears the right chamfer (x = 184 + 40 * 18/48 = 199u at the caps' top)
 * by 7u. Numeral, 8u, label.
 *
 * The label is set in Martian wdth 87.5 (§5's range for machine labels) and FITTED to the room
 * the numeral leaves: never larger than --r-fs-label. All three stubs fit the LONGEST label
 * (--n, "LEADERBOARD"), so the three tabs share one size. DISCLOSED: the fit steps below
 * §5.9's 11 px label floor wherever the stub is narrower than ~205 px — 10.1 px at 1440, 9.4
 * at 1366, 8.8 at 1280 and 8 px on mobile (floor of the fit) — because an 11-glyph label, a
 * numeral and a 7u-ringed hole cannot share 224u of chamfered paper at those widths at 11 px.
 * Below a 140 px stub (the mobile artboard, where §4.13's 31 % clamp makes it 121 px at 390)
 * the numeral yields to the label and the row starts 9u past the ring instead.
 */
.r-ply-stub-text {
  --left: calc(${STUB_HOLE.cx} / 224 * 100cqw + 16 * var(--p-u));
  --right: calc(32 / 224 * 100cqw);
  --num-w: 0px;
  --gap: 0px;
  position: absolute;
  top: 0;
  bottom: 0;
  /* ERRATA 2026-12-05 15:40 (".EADERBOARD"): the box is the row's room plus 4 px of padding each
     side. The label is fitted with an 8 px floor, so on a 121 px mobile stub it is 1-2 px wider
     than the room and overflows it, centred; .r-gcut's mask paints nothing past the box's BORDER
     edge (intro.css), and it cut the L's stem off at 360 and 390. The padding carries the overhang
     inside the border box; the content box, the centring and --span are unchanged. */
  left: calc(var(--left) - 4px);
  right: calc(var(--right) - 4px);
  padding-inline: 4px;
  margin: 0;
  font: inherit;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap);
}
.r-ply-stub-num { display: none; flex: none; line-height: 1; translate: 0 4%; }
.r-ply-stub-num .r-num { font-size: var(--r-fs-rule-dots); }
.r-ply-stub-label {
  --span: calc(100cqw - var(--left) - var(--right) - var(--num-w) - var(--gap));
  --em: 0.71;                        /* Martian wdth 87.5, +.06em: one glyph's advance */
  flex: none;
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 87.5;
  font-size: clamp(8px, var(--span) / (var(--n, 11) * var(--em)), var(--r-fs-label));
  line-height: 1;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
}
@container (min-width: 140px) {
  .r-ply-stub-text {
    --left: calc(${STUB_HOLE.cx} / 224 * 100cqw + 14 * var(--p-u));
    /* Doto's digit cell, ~0.6em of the numeral's size. */
    --num-w: calc(0.6 * var(--r-fs-rule-dots));
    --gap: calc(8 * var(--p-u));
  }
  .r-ply-stub-num { display: block; }
  /* Full +.08em tracking with the numeral. */
  .r-ply-stub-label { --em: 0.73; letter-spacing: 0.08em; }
}

/* §7.8 perforation: 1u dashed --r-rule (3u/3u), punched holes at 6u pitch. ERRATA 19:19: the
   hole's radius is max(1.5u, 1.5px) (was 0.6u, under half a pixel at 1440, so it never read as
   a punch). The punched area is the full radius; its hair edge is 0.5 px outside it (was 1 px),
   so neighbouring holes keep a gap at the 4.5 px pitch of 1440. The strip is tall enough for
   the hole and still adds a net 2u to the flow, as the authored 4u strip with its -2u margin
   did. */
.r-ply-perf {
  --perf-r: max(calc(1.5 * var(--p-u)), 1.5px);
  --perf-h: max(calc(4 * var(--p-u)), calc(2 * var(--perf-r) + 2px));
  position: relative;
  z-index: 1;
  height: var(--perf-h);
  margin-bottom: calc(2 * var(--p-u) - var(--perf-h));
  translate: 0 calc(-0.5 * var(--perf-h));
  background-repeat: repeat-x, repeat-x;
  background-position: 0 50%, 0 50%;
  background-size: calc(6 * var(--p-u)) var(--perf-h), calc(6 * var(--p-u)) max(calc(1 * var(--p-u)), 1px);
  /* The holes are the top layer, so they punch through the rule; the 3u dash is centred
     between two holes (on the tile's edge) and its 3u gap on the hole. */
  background-image:
    radial-gradient(circle at calc(3 * var(--p-u)) 50%, var(--r-paper-lo) 0 var(--perf-r), var(--r-hair) var(--perf-r) calc(var(--perf-r) + 0.5px), transparent calc(var(--perf-r) + 0.5px)),
    linear-gradient(to right, var(--r-rule) 0 calc(1.5 * var(--p-u)), transparent calc(1.5 * var(--p-u)) calc(4.5 * var(--p-u)), var(--r-rule) calc(4.5 * var(--p-u)));
}

.r-ply-field {
  background: var(--ply-field);
  padding: calc(72 * var(--p-u)) 0 calc(96 * var(--p-u));
  box-shadow: 0 calc(-1 * var(--p-u)) 0 var(--r-hair);
}
/* The column is the nav gutter's masked block (.r-gcut), and Chrome paints a masked block no
   further than its border box: the 8 px of padding on the sides and foot are the room a focus
   ring (2 px at 2 px) needs past a row that spans the column (the FAQ questions lost both sides,
   the last one its foot too). The content box, and everything after it, stay where they were. */
.r-ply-col {
  width: calc(min(var(--r-content-w), 100% - 32 * var(--p-u)) + 16px);
  margin: 0 auto -8px;
  padding: 0 8px 8px;
}

.r-ply-aside {
  margin: 0 0 calc(28 * var(--p-u));
  font-family: var(--r-ff-hand), cursive;
  font-size: var(--r-fs-hand);
  line-height: 1.05;
  color: var(--r-violet);
  -webkit-text-stroke: 0.012em currentColor;
  width: max-content;
  max-width: 100%;
}
.r-ply-aside-lb { rotate: -2.5deg; }
.r-ply-aside-qs { rotate: -3deg; }

/* ---- LEADERBOARD ------------------------------------------------------------------------- */
/* Every row is its own grid, so no column may size to its content: an 'auto' track would be
   ten stamps wide in a data row and empty in the header, and the headers would drift right of
   their numbers. The last-ten column is its exact stamp run instead. */
.r-ply-table {
  --mini: max(calc(18 * var(--p-u)), 14px);
  --mini-gap: calc(4 * var(--p-u));
  border-top: 1px dashed var(--r-rule);
}
.r-ply-row {
  display: grid;
  grid-template-columns: calc(72 * var(--p-u)) minmax(0, 1.5fr) minmax(0, .7fr) minmax(0, .8fr) minmax(0, .9fr) calc(10 * var(--mini) + 9 * var(--mini-gap));
  align-items: center;
  column-gap: calc(16 * var(--p-u));
  min-height: 40px;                  /* §4.13 / §8 .r-row: a 40 px ledger row */
  border-bottom: 1px dashed var(--r-rule);
}
.r-ply-head {
  min-height: 32px;
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-size: var(--r-fs-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--r-ink-3);
}
.r-ply-c { display: flex; align-items: center; min-width: 0; }
.r-ply-c2, .r-ply-c3, .r-ply-c4 { justify-content: flex-end; }
.r-ply-c5 { justify-content: flex-end; gap: var(--mini-gap); }
.r-ply-rank .r-num, .r-ply-c0 .r-num { font-size: var(--r-fs-caption); }
.r-ply-c2 .r-num, .r-ply-c3 .r-num, .r-ply-c4 .r-num { font-size: var(--r-fs-rule-dots); }
.r-ply-c1 { gap: calc(12 * var(--p-u)); container-type: inline-size; }
.r-ply-seal { display: inline-flex; flex: 0 0 auto; padding: 2px; background: var(--r-paper-lo); box-shadow: inset 0 0 0 1px var(--r-hair); }
/* §7: the identicon keeps its dots — --r-violet on --r-paper-lo, accent --r-hi. Scoped here only. */
.r-ply-seal svg { background: var(--r-paper-lo) !important; display: block; }
.r-ply-seal svg circle[fill="var(--color-bone-2)"] { fill: var(--r-violet); }
.r-ply-seal svg circle[fill="var(--color-hi)"] { fill: var(--r-hi); }
.r-ply-addr {
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: var(--r-fs-label);
  letter-spacing: 0.04em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* The who cell holds the seal (32 px), the gap (12u, at most 12 px on a phone) and the address,
   8.14 px a glyph at the phone's 11 px label (r17 addr.mjs, a Range, not the rounded scrollWidth):
   four and four need 117.3 px of cell, four and three 109.2. Below those the address sheds a
   glyph rather than overflow (360 × 640's cell is 113.8: it lost 0.6 px and printed "…BX…");
   text-overflow stays the last resort. */
@container (max-width: 117.5px) { .r-ply-addr-d1 { display: none; } }
@container (max-width: 109.5px) { .r-ply-addr-d2 { display: none; } }
.r-ply-mini {
  display: inline-block;
  width: var(--mini);
  height: var(--mini);
  padding: 2px;
  box-sizing: border-box;
  border: 1.5px solid currentColor;
  border-radius: 2px;
  -webkit-mask-image: var(--r-speckle-sm);
  mask-image: var(--r-speckle-sm);
  -webkit-mask-size: 90px 90px;
  mask-size: 90px 90px;
}
.r-ply-mini svg { display: block; width: 100%; height: 100%; }
.r-ply-mini[data-r="W"] { color: var(--r-stamp-long, var(--r-long)); rotate: -4deg; }
.r-ply-mini[data-r="L"] { color: var(--r-stamp-short, var(--r-short)); rotate: 3deg; }
.r-ply-empty { grid-template-columns: 1fr; font-family: var(--r-ff-news), Georgia, serif; font-size: var(--r-fs-body); }
/* PaperButton's geometry is on --r-k, which is --r-u (vw/1920) unless set: 10 px tall at 390.
   Here it follows the ply's own unit (--r-um on mobile) with the 40 px floor of §4.14's CTA. */
.r-ply-cta { margin-top: calc(40 * var(--p-u)); --r-k: max(var(--p-u), 40px / 48); }

/* ---- PROOFS ------------------------------------------------------------------------------ */
.r-ply-title {
  margin: 0 0 calc(40 * var(--p-u));
  font-family: var(--r-ff-doto), ui-monospace, monospace;
  font-variation-settings: "ROND" 0;
  font-weight: 760;
  font-size: var(--r-fs-card-title);
  line-height: 0.96;
  color: var(--ply-ink);
  text-wrap: balance;
}
.r-ply-title-keep { white-space: nowrap; }
.r-ply-title .r-num { font-size: inherit; color: inherit; }
.r-ply-title-code { padding: 0 0.08em; background: rgb(255 255 255 / .45); box-shadow: inset 0 -0.06em 0 var(--r-hair); }
@media (max-width: 1239.98px) { .r-ply-title { font-weight: 820; } }

/*
 * §4.13: dashed rows of theorem -> plain English, ALL in Martian at the receipt role, joined by
 * dotted leaders (1.5u dots at 4u pitch, --r-rule). One row is one line on desktop — the way a
 * receipt sets an item against its price — so the list is one column, capped at 1040u, where
 * the longest name plus the longest line still leaves a leader. On mobile the plain line drops
 * under its name, right-aligned, and the leader runs from the name to the edge.
 */
.r-ply-proofs {
  margin: 0;
  padding: 0;
  list-style: none;
  max-width: calc(1040 * var(--p-u));
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: var(--r-fs-receipt);
  line-height: 1.71;
  color: var(--ply-ink);
}
.r-ply-proof {
  display: flex;
  align-items: baseline;
  border-bottom: 1px dashed var(--r-rule);
  padding: calc(4 * var(--p-u)) 0;
}
.r-ply-thm { font: inherit; font-weight: 500; color: inherit; flex: none; }
.r-ply-lead {
  --dot: max(calc(1.5 * var(--p-u)), 1.5px);
  --pitch: max(calc(4 * var(--p-u)), 4px);
  flex: 1 1 0;
  min-width: calc(24 * var(--p-u));
  height: var(--dot);
  margin: 0 0.7em;
  align-self: baseline;          /* an empty item's baseline is its bottom edge: dots sit on the line */
  background: radial-gradient(circle closest-side, var(--r-rule) 96%, #0000) 0 0 / var(--pitch) var(--dot) repeat-x;
}
.r-ply-plain { flex: none; text-align: right; }
/* Below 1240 a row cannot hold name, leader and line on one line, and a wrapped leader runs
   into nothing: the name stacks over its plain line, both flush left, and the leader goes. */
@media (max-width: 1239.98px) {
  .r-ply-proof { flex-direction: column; align-items: flex-start; padding: 6px 0; }
  .r-ply-lead { display: none; }
  .r-ply-plain { text-align: left; line-height: 1.45; text-wrap: pretty; }
}
.r-ply-foot {
  margin: calc(32 * var(--p-u)) 0 0;
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-size: var(--r-fs-label);
  letter-spacing: 0.08em;
  color: var(--r-ink-3);
  text-wrap: balance;
}
/* PaperLink's dotted underline is drawn in --r-k, which is --r-u (0.2 px at 390) unless set:
   it follows the ply's own unit here, with the 40 px / 48 floor the CTAs use. The link's
   unused ::after is its 44 px hit area (§9.4), centred on the line. */
.r-ply-src {
  --r-k: max(var(--p-u), 40px / 48);
  margin: calc(16 * var(--p-u)) 0 0;
  font-family: var(--r-ff-news), Georgia, serif;
  font-size: var(--r-fs-body);
}
.r-ply-src .r-link::after {
  content: '';
  position: absolute;
  left: -8px;
  right: -8px;
  top: 50%;
  height: 44px;
  translate: 0 -50%;
}

.r-ply-sheet-body {
  max-height: calc(100dvh - 120px);
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  outline: none;
  /*
   * INTERIM PAPER SKIN for app3's ProofExplorer, scoped to this Sheet. The explorer is app3's
   * and still wears the retired dark theme (bg-ink-2 panels, text-hi #e8ff47, bone text), and
   * its font-mono resolves --ff-martian at :root, where --r-ff-mono is not yet declared, so it
   * falls back to ui-monospace. Its utilities all read the legacy --color-* / --ff-* custom
   * properties, so re-pointing them HERE re-skins it to paper without touching its file — the
   * same mapping as §8.0's alias flip. Filed for app3 in REQUESTS.md; delete this block once
   * the explorer is re-skinned at its source.
   */
  --color-ink: var(--r-paper-hi);
  --color-ink-2: var(--r-paper-lo);
  --color-ink-3: var(--r-paper-lo);
  --color-ink-4: var(--r-rule);
  --color-bone: var(--r-ink);
  --color-bone-2: var(--r-ink-2);
  --color-bone-3: var(--r-ink-2);
  --color-bone-4: var(--r-ink-3);
  --color-hair: var(--r-hair);
  --color-hair-2: var(--r-hair-2);
  --color-hi: var(--r-violet);
  --color-hi-ink: var(--r-paper-hi);
  --ff-martian: var(--r-ff-mono);
  --font-mono: var(--r-ff-mono), ui-monospace, monospace;
  font-family: var(--r-ff-news), Georgia, serif;
  color: var(--r-ink);
}

/* ---- QUESTIONS --------------------------------------------------------------------------- */
.r-ply-qs { max-width: calc(1040 * var(--p-u)); }

@media (max-width: 1239.98px) {
  .r-ply-row {
    grid-template-columns: calc(40 * var(--p-u)) minmax(0, 1fr) calc(52 * var(--p-u)) calc(68 * var(--p-u));
    grid-template-areas: "rank who win avg" "rank last last last";
    row-gap: 6px;
    padding: 6px 0;
  }
  .r-ply-c0 { grid-area: rank; }
  .r-ply-c1 { grid-area: who; }
  .r-ply-c2 { display: none; }
  .r-ply-c3 { grid-area: win; }
  .r-ply-c4 { grid-area: avg; }
  .r-ply-c5 { grid-area: last; justify-content: flex-start; }
  .r-ply-head { display: none; }
  /* The empty board is one line across the whole row, not a word per line in the rank track
     (45 px at 390): the live feed answers top5 [] until a call settles. */
  .r-ply-empty { grid-template-columns: minmax(0, 1fr); grid-template-areas: none; }
  .r-ply-empty > [role="cell"] { grid-column: 1 / -1; min-width: 0; }
  .r-ply-empty a { width: auto; }
}
`;
