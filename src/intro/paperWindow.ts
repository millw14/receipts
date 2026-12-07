/**
 * src/intro/paperWindow.ts — the paper window ENGINE. Owner `domA`. DESIGN §3.1, §3.5, §4.0, §4.16.
 *
 * `PaperWindow.tsx` renders four fixed paper panels, the tear-teeth strip and the tractor strips;
 * this module decides where their edges are. It implements the frozen `PaperWindowApi`, so its
 * `insets()` and `hole()` ARE `FrameState.insets` and `FrameState.hole` (director.ts).
 *
 * ONE SOURCE FOR EVERY NUMBER.
 *   - Cell counts come from `HOLE_CELLS` (camera/keys.ts). Nothing here repeats 26, 7, 40, 4 or 2.
 *   - The cell itself is READ THROUGH CSS: a hidden probe with `width: var(--r-hole-cell)` is
 *     measured, so the token in `tokens.css` (and its ultrawide switch) is the only definition of
 *     a cell. A token fix lands here with no code change. The mobile cell is `16 * var(--r-um)`,
 *     read the same way.
 *   - The cut phases come from `ladder.ts` (`CUT_CLOSE_P`, `CUT_OPEN_P`) and the shutter's two
 *     halves from `eases.ts` (`SHUTTER`), which derives them from `DUR.shutter`.
 *
 * WHERE THE EDGES GO. Every write sets four px custom properties — `--r-win-t / -r / -b / -l` —
 * and `data-r-win="<state>"` on `<html>`. The panels' `clip-path: inset()`, the HUD tapes, the
 * hero layer and the strap all position from those four properties in CSS, so one write per
 * frame moves every piece of paper and nothing positions itself from a second number.
 *   The properties are written twice, with the same strings: on `<html>` (SkyDome reads them
 *   from `html.style`) and on the WIN_HOSTS, the only layers whose CSS reads them. intro.css pins
 *   `:root`'s copy with `!important`, so the `<html>` write never reaches the cascade: a custom
 *   property that changes on `<html>` is inherited by every one of the intro's ~2,700 elements,
 *   and Chrome restyled all of them on the frame's first layout read — 4-5 ms a frame idle and
 *   20-100 ms under load through every window scrub (ERRATA 2026-12-06 17:26, r17 profile). On
 *   the hosts it restyles ~270.
 *
 * THE TWO STATES §3.1 LEAVES TO `domA`.
 *   - `closed`  the loader's window (§4.1): a zero-HEIGHT hole lying on the slot bar's line, y 40 %
 *               of the height, centre ± 110u wide (the bar is 220u). The loader's exit widens it
 *               along that line and then opens it downward.
 *   - `covered` the plies' window (§4.13): a zero-height hole on the bottom edge, so a ply that
 *               rises over the intro leaves no world showing behind it.
 *
 * WHO OWNS THE WINDOW AT ANY INSTANT. Two kinds of caller drive it: the Director's scrub (every
 * frame, from the ladder) and a wall-clock animation (the loader's open, a shutter blink). While
 * a wall-clock animation is PLAYING it owns the edges, and `scrub()` only records what the ladder
 * wants (`wish`). That is what lets a blink jump the scroll on its closed frame and then open to
 * wherever the ladder now is: the open half reads the wish live, every frame.
 */
import { gsap } from 'gsap';
import { NAV } from '@/design/tokens';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { CUT_CLOSE_P, CUT_OPEN_P } from '@/stage/timeline/ladder';
import type {
  EaseName, HoleName, Insets, PaperWindowApi, WindowSpan, WindowState,
} from '@/stage/types';
import { SHUTTER, easeOf } from './eases';
import { RVH_MIN_DH } from './fx/scroll';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The four custom properties every panel, tape and layer positions from. */
export const WIN_VAR = { top: '--r-win-t', right: '--r-win-r', bottom: '--r-win-b', left: '--r-win-l' } as const;
/** P1's feed offset, written on the PaperWindow root only (its panels are the only readers). */
export const FEED_VAR = '--r-feed';
/** The state label, on `<html>`. The HUD hides in `closed` and `covered` from this attribute. */
export const WIN_ATTR = 'data-r-win';
/**
 * How open the hole is, 0 → 1, on `<html>`: 0 at the shut line, 1 once the hole is OPEN_RAMP_U
 * tall. The HUD tapes hang inside the hole, so they fade with it as a cut or blink closes the
 * window and return as it opens, instead of floating over shut paper.
 */
export const OPEN_VAR = '--r-win-open';
export const OPEN_RAMP_U = 72;

/**
 * The layers whose CSS reads the edges (`var(--r-win-*)`), each written with the live values (see
 * WHERE THE EDGES GO). `intro10.test.ts` holds every reader in src/ to one of these, so a new
 * reader that is not under a host fails there instead of silently reading `:root`'s default.
 */
export const WIN_HOSTS = [
  '.r-pw', '.r-pw-hole', '.r-hud', '.r-xhair', '.r-slit', '.r-hero', '.r-hero-over', '.r-hero-strap',
  '.r-mf-col', '.r-spike-col', '.r-doc-cta', '.r-rd-aerial',
] as const;
/** The hand-off (`html[data-r-ho]`, Handoff.tsx) clips the card layers to the edges too. */
export const WIN_HOSTS_HANDOFF = ['.r-intro .r-bc', '.r-intro .r-spike', '.r-intro .r-mf'] as const;
export const WIN_HANDOFF_ATTR = 'data-r-ho';

/** §3.5 / §4.16: a cut or blink fires its callback on the first frame the hole is under this. */
export const HOLE_SHUT_PX = 2;
/** §3.5: a feed cut is 0.4 V. A cut timeline is this long, so `tl.progress(q)` maps V linearly. */
export const CUT_V = 0.4;
/** §4.1: the loader's slot bar sits at 40 % of the height and is 220u wide. */
export const CLOSED_Y = 0.4;
export const CLOSED_HALF_U = 110;
/** §3.1 `mobile`: top = 48 (nav) + 16 = 64 px. */
export const MOBILE_TOP_PX = NAV.hCompact + 16;
/** §3.1 `mobileHero`: top = 42 % of the viewport height. */
export const MOBILE_HERO_TOP = 0.42;
/**
 * A phone held sideways (gate.ts SHORT_LANDSCAPE_MQ: ≤ 500 px tall, < 1240 wide, ≥ 16 : 9) is served the stills
 * (ERRATA 2026-12-05 10:40). Its hero sets title and subline side by side, and 42 % of 360–430 px
 * leaves the band 103–133 px under the 48 px nav: the hole opens at 52 % instead (the stills'
 * hero ride, IntroDoc DOC_CSS, is the same `52% - 48px`).
 */
export const MOBILE_HERO_TOP_SHORT = 0.52;
/** The same test as SHORT_LANDSCAPE_MQ, on a measured size. Pure. */
export const shortLandscapeSize = (w: number, h: number): boolean => h <= 500 && w <= 1239.98 && w * 9 >= h * 16;
/** Before a `MobileBand` reports its height, the mobile hole's bottom sits at 40 % (the tile's `--hb`). */
export const MOBILE_BAND_DEFAULT = 0.4;
/** §4.0 P1: the dot grid and the hole row feed at half the scroll speed, period 16u. */
export const FEED_PITCH_U = 16;
export const FEED_RATE = 0.5;
/** §3.5 / §4.16: under reduced motion the shutter is 0.15 s of opacity only. */
export const REDUCED_SHUTTER_S = 0.15;
/**
 * A blink HOLDS its shut frame for this many animation frames before the open half starts.
 * §4.16 jumps the scroll "on the closed frame", so that frame has to be PAINTED: the close tween
 * ends inside a gsap tick, and if the open started in the same tick the screen would go straight
 * from a ~150 px slit (the last close frame on `toss`) to the first open frame and never show the
 * window shut. Two frames: the one that writes the shut edges (and fires `onClosed`, where the
 * caller jumps the scroll), and the next, on which the world re-renders at its new position behind
 * paper that is still shut.
 */
export const SHUT_HOLD_FRAMES = 2;
/** rAF stops in a hidden tab; the hold never strands the window shut for longer than this. */
const SHUT_HOLD_MAX_MS = 150;

const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

// ---------------------------------------------------------------------------
// Pure geometry (tested in paperWindow.test.ts)
// ---------------------------------------------------------------------------

/** Everything `insetsFor` needs from the viewport, measured once per resize. */
export interface WindowMetrics {
  /** CSS px of the fixed containing block (what `right:` / `bottom:` resolve against). */
  w: number;
  h: number;
  /** 1u = 100vw / 1920. */
  u: number;
  /** `var(--r-hole-cell)`, measured. */
  cell: number;
  /** One mobile cell, `16 * var(--r-um)`, measured. */
  mcell: number;
  /** The live `MobileBand` height, or null before one reports. */
  band: number | null;
  /**
   * The stills path's card (§9.2, no MobileBand there): the live card's top, as a bottom inset,
   * or null. Under `band`, over the 40 % default (ERRATA 2026-12-05 09:15, `stillsBand.ts`).
   */
  rest?: number | null;
}

const clamp01 = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : p);

/** What a resize is judged on: the layout width and height, and the window's `innerHeight`. */
export interface LayoutSize {
  /** `documentElement.clientWidth`. */
  w: number;
  /** `documentElement.clientHeight`: the held layout height (iOS keeps it at the SMALL viewport). */
  ch: number;
  /** `window.innerHeight`: follows the toolbar. */
  ih: number;
}

/**
 * THE TOOLBAR IS NOT A RESIZE (r19, intro19). On iOS the toolbar collapsing grows `innerHeight`
 * (390 × 664 → 390 × 746) while the layout (`clientWidth`, `clientHeight`) holds. The window was
 * measured again anyway, and the mobile cell (`16 * var(--r-um)`, read through a CSS probe) and so
 * the hole's sides moved with it: the hole re-measured [13, 64, 365, 351] → [14, 64, 362, 302] at
 * 1b–5b (iOS pin, r18). A change of `innerHeight` alone, under `RVH_MIN_DH` from the height the
 * window was measured in, keeps that measure: the hole is laid out in the held layout, like
 * the stage's frame (viewport.ts `frameHeight`) and the ladder (`--r-vh`). Pure.
 */
export function toolbarOnly(held: LayoutSize | null, next: LayoutSize): boolean {
  if (!held) return false;
  return next.w === held.w && next.ch === held.ch && next.ih !== held.ih && Math.abs(next.ih - held.ih) < RVH_MIN_DH;
}


/** Keep a hole non-negative: top + bottom never exceeds the height, left + right the width. */
function fit(i: Insets, m: WindowMetrics): Insets {
  const top = Math.min(Math.max(0, i.top), m.h);
  const left = Math.min(Math.max(0, i.left), m.w);
  return {
    top,
    right: Math.min(Math.max(0, i.right), m.w - left),
    bottom: Math.min(Math.max(0, i.bottom), m.h - top),
    left,
  };
}

/** A state's insets in CSS px. Pure: same metrics, same answer. */
export function insetsFor(s: WindowState, m: WindowMetrics): Insets {
  switch (s) {
    case 'closed': {
      const y = m.h * CLOSED_Y;
      const side = Math.max(0, m.w / 2 - CLOSED_HALF_U * m.u);
      return fit({ top: y, right: side, bottom: m.h - y, left: side }, m);
    }
    case 'covered': {
      const c = HOLE_CELLS.slot;
      return fit({ top: m.h, right: c.right * m.cell, bottom: 0, left: c.left * m.cell }, m);
    }
    case 'slot': {
      // §3.1: "both horizontal edges converge on 50 % of the height".
      const c = HOLE_CELLS.slot;
      return fit({ top: m.h / 2, right: c.right * m.cell, bottom: m.h / 2, left: c.left * m.cell }, m);
    }
    case 'mobile': {
      const c = HOLE_CELLS.mobile;
      const bottom = m.band ?? m.rest ?? m.h * MOBILE_BAND_DEFAULT;
      return fit({ top: MOBILE_TOP_PX, right: c.right * m.mcell, bottom, left: c.left * m.mcell }, m);
    }
    case 'mobileHero': {
      const c = HOLE_CELLS.mobileHero;
      return fit({
        top: m.h * (shortLandscapeSize(m.w, m.h) ? MOBILE_HERO_TOP_SHORT : MOBILE_HERO_TOP),
        right: c.right * m.mcell,
        bottom: (c.bottom ?? 1) * m.mcell,
        left: c.left * m.mcell,
      }, m);
    }
    default: {
      const c = HOLE_CELLS[s as HoleName];
      return fit({
        top: (c.top ?? 0) * m.cell,
        right: c.right * m.cell,
        bottom: (c.bottom ?? 0) * m.cell,
        left: c.left * m.cell,
      }, m);
    }
  }
}

export function lerpInsets(a: Insets, b: Insets, p: number): Insets {
  const q = clamp01(p);
  return {
    top: a.top + (b.top - a.top) * q,
    right: a.right + (b.right - a.right) * q,
    bottom: a.bottom + (b.bottom - a.bottom) * q,
    left: a.left + (b.left - a.left) * q,
  };
}

export function holeHeight(i: Insets, m: Pick<WindowMetrics, 'h'>): number {
  return Math.max(0, m.h - i.top - i.bottom);
}

/**
 * P1, written so it never jumps. §4.0 writes the offset as `−(scrollY mod 16u) × 0.5`, which
 * wraps from −8u back to 0 every 16u of scroll — a half-period jump of the dot grid, visible as a
 * stutter every 12 px at 1440. Taking the modulus AFTER halving keeps the offset continuous
 * modulo the pattern's own 16u period, which is the half-speed feed the sentence describes.
 */
export function feedOffset(scrollY: number, u: number): number {
  const pitch = FEED_PITCH_U * u;
  if (!(pitch > 0)) return 0;
  const off = (scrollY * FEED_RATE) % pitch;
  return off === 0 ? 0 : -off;
}

/** The span of a chapter's window rows that contains `V`, with its ease applied to `p`. */
export function windowAt(spans: readonly WindowSpan[], V: number): { a: WindowState; b: WindowState; p: number } | null {
  if (spans.length === 0) return null;
  let last: WindowSpan | null = null;
  for (const s of spans) {
    if (V < s.v0) break;
    last = s;
    if (V <= s.v1) {
      if (s.from === s.to) return { a: s.from, b: s.to, p: 0 };
      const t = s.v1 > s.v0 ? (V - s.v0) / (s.v1 - s.v0) : 1;
      return { a: s.from, b: s.to, p: s.ease === 'shutter' ? (t < 0.5 ? 0 : 1) : easeAt(s.ease, t) };
    }
  }
  // Between two spans (a cut's 0.45–0.55 gap) the window holds the previous span's end.
  if (last) return { a: last.to, b: last.to, p: 0 };
  const first = spans[0];
  return { a: first.from, b: first.from, p: 0 };
}

const easeFns = new Map<string, (t: number) => number>();
function easeAt(name: EaseName, t: number): number {
  let fn = easeFns.get(name);
  if (!fn) {
    const parsed = gsap.parseEase(easeOf(name));
    fn = typeof parsed === 'function' ? parsed : (x: number) => x;
    easeFns.set(name, fn);
  }
  return fn(clamp01(t));
}

/**
 * Drive the window from a chapter's ladder rows. `road`'s IntroRoot calls this from its ladder
 * subscriber; it is `scrub()` with the span's own ease applied, because the contract's
 * `scrub(a, b, p)` interpolates linearly in `p`.
 */
export function driveWindow(api: PaperWindowApi, spans: readonly WindowSpan[], V: number): void {
  const w = windowAt(spans, V);
  if (w) api.scrub(w.a, w.b, w.p);
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

type Spec =
  | { k: 'state'; s: WindowState }
  | { k: 'lerp'; a: WindowState; b: WindowState; p: number }
  | { k: 'raw'; i: Insets; label: WindowState };

export interface PaperWindowOptions {
  initial?: WindowState;
  /** Opacity-only shutter and cut, no feed (DESIGN §3.5, §4.16). Defaults to the media query. */
  reduced?: boolean;
}

export interface TweenOptions {
  dur?: number;
  ease?: EaseName;
  /** Fires every frame with the tween's own progress 0..1. The loader slaves the camera to it. */
  onProgress?: (p: number) => void;
}

function prefersReduced(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const HOST_KEYS = [WIN_VAR.top, WIN_VAR.right, WIN_VAR.bottom, WIN_VAR.left, OPEN_VAR] as const;

function makeProbe(width: string): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('data-r-pw-probe', '');
  el.style.cssText = `position:absolute;top:0;left:0;height:0;visibility:hidden;pointer-events:none;width:${width}`;
  document.body.appendChild(el);
  return el;
}

export class PaperWindowEngine implements PaperWindowApi {
  readonly reduced: boolean;

  private m: WindowMetrics = { w: 0, h: 0, u: 0, cell: 0, mcell: 0, band: null, rest: null };
  /** The layout the metrics were measured in (`toolbarOnly`). */
  private held: LayoutSize | null = null;

  private cur: Insets = ZERO;

  private label: WindowState;

  private spec: Spec;

  /** What `scrub()` asked for while a wall-clock animation owned the edges. */
  private wish: Spec | null = null;

  private playing: gsap.core.Timeline | null = null;

  private readonly fns = new Set<(i: Insets) => void>();

  private probes: HTMLDivElement[] = [];

  private root: HTMLElement | null = null;

  private veil: HTMLElement | null = null;

  private written: [string, string, string, string] = ['', '', '', ''];

  private writtenLabel = '';

  private writtenFeed = '';

  private writtenOpen = '';

  private attached = false;

  /** The WIN_HOSTS in the document, and what each was last written (t, r, b, l, open). */
  private hosts: HTMLElement[] = [];

  private hostsDirty = true;

  private readonly hostWritten = new WeakMap<HTMLElement, string[]>();

  private mo: MutationObserver | null = null;

  constructor(o: PaperWindowOptions = {}) {
    this.label = o.initial ?? 'closed';
    this.spec = { k: 'state', s: this.label };
    this.reduced = o.reduced ?? prefersReduced();
  }

  // ---- lifecycle --------------------------------------------------------

  /** Measure, write the initial edges and start listening. Idempotent. */
  attach(root?: HTMLElement | null, veil?: HTMLElement | null): this {
    this.root = root ?? null;
    this.veil = veil ?? null;
    if (this.attached) return this;
    this.attached = true;
    this.probes = [makeProbe('var(--r-hole-cell)'), makeProbe('calc(16 * var(--r-um))')];
    this.hostsDirty = true;
    if (typeof MutationObserver !== 'undefined') {
      this.mo = new MutationObserver(this.onMutate);
      this.mo.observe(document.body, { childList: true, subtree: true });
      this.mo.observe(document.documentElement, { attributes: true, attributeFilter: [WIN_HANDOFF_ATTR] });
    }
    this.measure();
    this.applySpec(this.spec);
    this.setFeed(window.scrollY);
    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('scroll', this.onScroll, { passive: true });
    return this;
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.killPlaying();
    this.held = null;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onScroll);
    for (const p of this.probes) p.remove();
    this.probes = [];
    this.mo?.disconnect();
    this.mo = null;
    for (const el of this.hosts) this.clearHost(el);
    this.hosts = [];
    const html = document.documentElement;
    for (const v of Object.values(WIN_VAR)) html.style.removeProperty(v);
    html.style.removeProperty(OPEN_VAR);
    html.removeAttribute(WIN_ATTR);
    this.written = ['', '', '', ''];
    this.writtenLabel = '';
    this.writtenFeed = '';
    this.writtenOpen = '';
  }

  private readonly onResize = () => {
    this.measure();
    if (!this.playing) this.applySpec(this.spec);
  };

  private readonly onScroll = () => { this.setFeed(window.scrollY); };

  /**
   * A host mounted (a chapter's layer, the hand-off's cards) or the hand-off attribute flipped:
   * the observer's microtask runs before the frame paints, so the new host is written with the
   * live edges on the frame it first shows and never paints `:root`'s defaults.
   */
  private readonly onMutate = (records: MutationRecord[]) => {
    if (!this.attached) return;
    const sel = this.hostSelector();
    let dirty = false;
    for (const r of records) {
      if (r.type === 'attributes') { dirty = true; break; }
      for (const n of r.addedNodes) {
        if (n.nodeType === 1 && ((n as Element).matches(sel) || (n as Element).querySelector(sel))) { dirty = true; break; }
      }
      if (dirty) break;
    }
    if (!dirty) return;
    this.hostsDirty = true;
    this.syncHosts();
  };

  private hostSelector(): string {
    const ho = document.documentElement.hasAttribute(WIN_HANDOFF_ATTR);
    return (ho ? [...WIN_HOSTS, ...WIN_HOSTS_HANDOFF] : WIN_HOSTS).join(', ');
  }

  /** Write the last written edges on every host that does not already carry them. */
  private syncHosts(): void {
    if (this.hostsDirty) {
      this.hostsDirty = false;
      const next = Array.from(document.querySelectorAll<HTMLElement>(this.hostSelector()));
      for (const el of this.hosts) if (!next.includes(el)) this.clearHost(el);
      this.hosts = next;
    }
    if (!this.writtenOpen) return;
    const vals = [...this.written, this.writtenOpen];
    for (const el of this.hosts) {
      const had = this.hostWritten.get(el);
      for (let k = 0; k < 5; k += 1) {
        if (had?.[k] !== vals[k]) el.style.setProperty(HOST_KEYS[k], vals[k]);
      }
      this.hostWritten.set(el, vals);
    }
  }

  private clearHost(el: HTMLElement): void {
    for (const k of HOST_KEYS) el.style.removeProperty(k);
    this.hostWritten.delete(el);
  }

  private measure(): void {
    const html = document.documentElement;
    const size: LayoutSize = {
      w: html.clientWidth || window.innerWidth,
      ch: html.clientHeight || window.innerHeight,
      ih: window.innerHeight,
    };
    // The toolbar (toolbarOnly above): the hole keeps the layout it was measured in.
    if (toolbarOnly(this.held, size)) return;
    this.held = size;
    const [cellProbe, mobileProbe] = this.probes;
    this.m = {
      w: size.w,
      h: size.ch,
      u: window.innerWidth / 1920,
      cell: cellProbe ? cellProbe.getBoundingClientRect().width : window.innerWidth / 120,
      mcell: mobileProbe ? mobileProbe.getBoundingClientRect().width : (16 * window.innerWidth) / 390,
      band: this.m.band,
      rest: this.m.rest ?? null,
    };
  }

  // ---- reads ------------------------------------------------------------

  /** The state the window is in, or heading to. */
  get state(): WindowState { return this.label; }

  metrics(): Readonly<WindowMetrics> { return this.m; }

  insetsOf(s: WindowState): Insets { return insetsFor(s, this.m); }

  insets(): Insets { return { ...this.cur }; }

  hole(): DOMRect {
    const i = this.cur;
    return new DOMRect(i.left, i.top, Math.max(0, this.m.w - i.left - i.right), Math.max(0, this.m.h - i.top - i.bottom));
  }

  onChange(fn: (i: Insets) => void): () => void {
    this.fns.add(fn);
    return () => { this.fns.delete(fn); };
  }

  /** True while a wall-clock animation (loader open, blink, tweenTo) owns the edges. */
  isPlaying(): boolean { return this.playing !== null; }

  // ---- writes -----------------------------------------------------------

  private resolve(spec: Spec): { i: Insets; label: WindowState } {
    switch (spec.k) {
      case 'state': return { i: this.insetsOf(spec.s), label: spec.s };
      case 'lerp': return {
        i: lerpInsets(this.insetsOf(spec.a), this.insetsOf(spec.b), spec.p),
        label: spec.p < 0.5 ? spec.a : spec.b,
      };
      default: return { i: spec.i, label: spec.label };
    }
  }

  private applySpec(spec: Spec): void {
    this.spec = spec;
    const r = this.resolve(spec);
    this.apply(r.i, r.label);
  }

  /** The one place an edge is written. Skips the DOM when nothing moved by 0.01 px. */
  private apply(i: Insets, label: WindowState): void {
    this.cur = i;
    this.label = label;
    if (!this.attached) return;
    const html = document.documentElement;
    const next: [string, string, string, string] = [
      `${i.top.toFixed(2)}px`, `${i.right.toFixed(2)}px`, `${i.bottom.toFixed(2)}px`, `${i.left.toFixed(2)}px`,
    ];
    const keys = [WIN_VAR.top, WIN_VAR.right, WIN_VAR.bottom, WIN_VAR.left];
    let moved = false;
    for (let k = 0; k < 4; k += 1) {
      if (next[k] !== this.written[k]) {
        html.style.setProperty(keys[k], next[k]);
        moved = true;
      }
    }
    this.written = next;
    if (label !== this.writtenLabel) {
      html.setAttribute(WIN_ATTR, label);
      this.writtenLabel = label;
    }
    const ramp = Math.max(OPEN_RAMP_U * this.m.u, 1);
    const open = Math.min(Math.max((holeHeight(i, this.m) - HOLE_SHUT_PX) / ramp, 0), 1).toFixed(3);
    let opened = false;
    if (open !== this.writtenOpen) {
      html.style.setProperty(OPEN_VAR, open);
      this.writtenOpen = open;
      opened = true;
    }
    if (moved || opened || this.hostsDirty) this.syncHosts();
    if (moved) for (const fn of [...this.fns]) fn(i);
  }

  /** P1. Reduced motion holds the paper still. */
  setFeed(scrollY: number): void {
    if (!this.root) return;
    const v = `${(this.reduced ? 0 : feedOffset(scrollY, this.m.u)).toFixed(2)}px`;
    if (v === this.writtenFeed) return;
    this.writtenFeed = v;
    this.root.style.setProperty(FEED_VAR, v);
  }

  /** The live `MobileBand` height (§3.1 `mobile`'s bottom edge), read each frame by its owner. */
  setBandHeight(px: number | null): void {
    if (this.m.band === px) return;
    this.m = { ...this.m, band: px };
    if (!this.playing && (this.label === 'mobile' || this.spec.k === 'lerp')) this.applySpec(this.spec);
  }

  /**
   * The stills path's resting card (`WindowMetrics.rest`): the mobile hole's foot follows the
   * live card's top, as it follows the band in full motion (ERRATA 2026-12-05 09:15).
   */
  setRestBand(px: number | null): void {
    if ((this.m.rest ?? null) === px) return;
    this.m = { ...this.m, rest: px };
    if (!this.playing && (this.label === 'mobile' || this.spec.k === 'lerp')) this.applySpec(this.spec);
  }

  private killPlaying(): void {
    const tl = this.playing;
    this.playing = null;
    if (tl) {
      tl.kill();
      if (this.veil) this.veil.style.opacity = '0';
    }
  }

  /** A wall-clock animation finished: hand the edges back to whatever the ladder last asked for. */
  private settle(fallback: Spec): void {
    this.playing = null;
    const w = this.wish;
    this.wish = null;
    this.applySpec(w ?? fallback);
    if (this.veil) this.veil.style.opacity = '0';
  }

  /** Where the ladder wants the window right now (its wish), else the state being opened to. */
  private wishInsets(fallback: WindowState): { i: Insets; label: WindowState } {
    return this.wish ? this.resolve(this.wish) : { i: this.insetsOf(fallback), label: fallback };
  }

  // ---- PaperWindowApi ---------------------------------------------------

  set(s: WindowState): void {
    this.killPlaying();
    this.wish = null;
    this.applySpec({ k: 'state', s });
  }

  /**
   * A PLAYING wall-clock tween to a state (the loader's open, a nav jump's reopen). It re-reads
   * the destination every frame, so a resize mid-tween lands on the right edges.
   */
  tweenTo(s: WindowState, o: TweenOptions = {}): gsap.core.Timeline {
    return this.tween(() => this.insetsOf(s), s, o, () => ({ k: 'state', s }));
  }

  /** `tweenTo` for a hole that is not a named state: the loader's widen along the slot line. */
  tweenInsets(target: () => Insets, label: WindowState, o: TweenOptions = {}): gsap.core.Timeline {
    return this.tween(target, label, o, () => ({ k: 'raw', i: target(), label }));
  }

  private tween(target: () => Insets, label: WindowState, o: TweenOptions, final: () => Spec): gsap.core.Timeline {
    this.killPlaying();
    const dur = o.dur ?? 0.7;
    const tl = gsap.timeline({
      onComplete: () => {
        this.settle(final());
        o.onProgress?.(1);
      },
    });
    if (this.reduced) {
      // Opacity only: veil up, swap the edges on the fully-faded frame, veil down.
      this.veilFade(tl, () => this.apply(target(), label));
      tl.call(() => o.onProgress?.(1));
    } else {
      const from = { ...this.cur };
      const st = { p: 0 };
      tl.to(st, {
        p: 1,
        duration: dur,
        ease: easeOf(o.ease ?? 'ink'),
        onUpdate: () => {
          this.spec = { k: 'raw', i: target(), label };
          this.apply(lerpInsets(from, target(), st.p), label);
          o.onProgress?.(st.p);
        },
      });
    }
    this.playing = tl;
    return tl;
  }

  /**
   * Pause `tl` at `at`, run `onShut` there, and resume only after SHUT_HOLD_FRAMES painted frames.
   * `addPause` seeks the playhead to exactly `at`, so the closing tween is rendered at its end
   * value (hole 0, veil 1) before the callback runs, and nothing after `at` renders in that tick.
   */
  private holdShutAt(tl: gsap.core.Timeline, at: number, onShut: () => void): void {
    tl.addPause(at, () => {
      onShut();
      let left = SHUT_HOLD_FRAMES;
      let done = false;
      let timer = 0;
      const go = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        if (this.playing === tl) tl.resume();
      };
      const step = () => {
        left -= 1;
        if (left <= 0) go(); else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      timer = window.setTimeout(go, SHUT_HOLD_MAX_MS);
    });
  }

  private veilFade(tl: gsap.core.Timeline, onShut: () => void): void {
    const half = REDUCED_SHUTTER_S / 2;
    const v = this.veil;
    if (v) tl.fromTo(v, { opacity: 0 }, { opacity: 1, duration: half, ease: 'none' });
    else tl.to({}, { duration: half });
    // The veil sits at opacity 1 for the held frames; the edges swap behind it.
    this.holdShutAt(tl, half, () => {
      if (v) v.style.opacity = '1';
      onShut();
    });
    if (v) tl.to(v, { opacity: 0, duration: half, ease: 'none' }, half);
    else tl.to({}, { duration: half }, half);
  }

  /**
   * Linear interpolation between two states (the contract's `scrub`). Apply a span's ease with
   * `driveWindow`. While a wall-clock animation plays, this records the ladder's wish instead.
   */
  scrub(a: WindowState, b: WindowState, p: number): void {
    const spec: Spec = a === b || p <= 0 ? { k: 'state', s: a } : p >= 1 ? { k: 'state', s: b } : { k: 'lerp', a, b, p };
    if (this.playing) {
      this.wish = spec;
      return;
    }
    this.applySpec(spec);
  }

  /**
   * The FEED CUT (§3.5) as a PAUSED 0.4-long timeline for `Director.track`: close on `toss` over
   * 0.00–0.45, shut, open on `ink` over 0.55–1.00 to `to`.
   *
   * `onClosed(side)` tells the caller WHICH SIDE OF THE CUT TO SHOW: +1 the `to` side, −1 the
   * `from` side. A caller keys from `side` alone and is always right:
   *   - entering the shut band (the first frame the hole is under 2 px) announces the side the
   *     scrub is travelling toward: +1 from before the band, −1 from after it;
   *   - LEAVING the band, or jumping across it in one frame, announces the side now being revealed
   *     whenever that differs from the last side announced. A scrub that enters the band and backs
   *     out (0 → 0.5 → 0.3) therefore restores the `from` key, and one that crosses it (0.3 → 0.7)
   *     announces +1 exactly once.
   * Every call is made AFTER that frame's edges are written, in the same frame. On entry the
   * written hole is already shut; on a return it is the first reopening frame, and the frame
   * painted before it was shut. A one-frame jump clean across the band paints no shut frame at
   * all — a scrub that fast cannot have one — so the swap lands on the first frame of the new
   * side, which is still the right key for every frame that side is shown.
   *
   * `from` is the hold state the cut closes from. Omitted, it is the window's state on the first
   * frame the cut moves.
   */
  cut(to: WindowState, onClosed: (dir?: 1 | -1) => void, from?: WindowState): gsap.core.Timeline {
    const st = { p: 0 };
    let src: WindowState | null = from ?? null;
    /** The band the last frame was in: 0 before the shut band, 1 inside it, 2 after it. */
    let zone: 0 | 1 | 2 = 0;
    /** The side last announced. A cut starts showing its `from` side. */
    let shown: 1 | -1 = -1;
    const toss = gsap.parseEase(easeOf('toss'));
    const ink = gsap.parseEase(easeOf('ink'));
    const update = () => {
      const p = st.p;
      if (src === null) src = this.label === to || this.label === 'slot' ? 'nav' : this.label;
      let i: Insets;
      let label: WindowState;
      let z: 0 | 1 | 2;
      if (this.reduced) {
        // §3.5: "0.15 s of opacity only, no transforms, with setKey on the fully-faded frame".
        const ramp = 0.1;
        const op = p < CUT_CLOSE_P - ramp ? 0 : p < CUT_CLOSE_P ? (p - (CUT_CLOSE_P - ramp)) / ramp
          : p <= CUT_OPEN_P ? 1 : p < CUT_OPEN_P + ramp ? 1 - (p - CUT_OPEN_P) / ramp : 0;
        if (this.veil) this.veil.style.opacity = op.toFixed(3);
        label = p < 0.5 ? src : to;
        i = this.insetsOf(label);
        z = op >= 1 ? 1 : p < 0.5 ? 0 : 2;
      } else {
        const shut = this.insetsOf('slot');
        if (p < CUT_CLOSE_P) {
          i = lerpInsets(this.insetsOf(src), shut, toss(p / CUT_CLOSE_P));
          label = src;
        } else if (p <= CUT_OPEN_P) {
          i = shut;
          label = 'slot';
        } else {
          i = lerpInsets(shut, this.insetsOf(to), ink((p - CUT_OPEN_P) / (1 - CUT_OPEN_P)));
          label = to;
        }
        z = holeHeight(i, this.m) < HOLE_SHUT_PX ? 1 : p < 0.5 ? 0 : 2;
      }
      // The frame is WRITTEN before the callback runs, so whatever the caller swaps (the camera
      // key, the chapter's DOM) lands on the same frame as these edges.
      this.spec = { k: 'raw', i, label };
      this.apply(i, label);
      if (z !== zone) {
        const want: 1 | -1 = z === 0 ? -1 : z === 2 ? 1 : zone === 0 ? 1 : -1;
        zone = z;
        if (want !== shown) {
          shown = want;
          onClosed(want);
        }
      }
    };
    const tl = gsap.timeline({ paused: true });
    tl.to(st, { p: 1, duration: CUT_V, ease: 'none', onUpdate: update, immediateRender: false });
    return tl;
  }

  /**
   * The SHUTTER BLINK (§4.16), PLAYING: 0.175 s `toss` closed, `onClosed` on the shut frame (the
   * caller jumps the scroll there), 0.175 s `ink` open — 0.35 s of animation. Between the halves
   * the shut frame is HELD for SHUT_HOLD_FRAMES painted frames (~33 ms at 60 Hz), so the jump is
   * made, and the world redrawn, behind a window that is actually on screen shut. It opens to `to`
   * when given, else to wherever the ladder asked to be while it was shut.
   */
  blink(onClosed: () => void, to?: WindowState): gsap.core.Timeline {
    this.killPlaying();
    const fallback: WindowState = to ?? this.label;
    const tl = gsap.timeline({
      onComplete: () => this.settle(to ? { k: 'state', s: to } : this.spec),
    });
    if (this.reduced) {
      this.veilFade(tl, () => {
        onClosed();
        const w = to ? { i: this.insetsOf(to), label: to } : this.wishInsets(fallback);
        this.apply(w.i, w.label);
      });
    } else {
      const from = { ...this.cur };
      const fromLabel = this.label;
      const a = { p: 0 };
      const b = { p: 0 };
      tl.to(a, {
        p: 1,
        duration: SHUTTER.close.dur,
        ease: easeOf(SHUTTER.close.ease),
        onUpdate: () => this.apply(lerpInsets(from, this.insetsOf('slot'), a.p), fromLabel),
      });
      this.holdShutAt(tl, SHUTTER.close.dur, () => {
        this.apply(this.insetsOf('slot'), 'slot');
        onClosed();
      });
      tl.to(b, {
        p: 1,
        duration: SHUTTER.open.dur,
        ease: easeOf(SHUTTER.open.ease),
        onUpdate: () => {
          // The open's first render can coincide with the pause; it must not repaint the label.
          if (b.p <= 0) return;
          const w = to ? { i: this.insetsOf(to), label: to } : this.wishInsets(fallback);
          this.spec = { k: 'raw', i: w.i, label: w.label };
          this.apply(lerpInsets(this.insetsOf('slot'), w.i, b.p), w.label);
        },
      }, SHUTTER.close.dur);
    }
    this.playing = tl;
    return tl;
  }
}

/** The engine is the only `PaperWindowApi` in the intro; this narrows a contract value to it. */
export function isEngine(api: PaperWindowApi | null | undefined): api is PaperWindowEngine {
  return api instanceof PaperWindowEngine;
}
