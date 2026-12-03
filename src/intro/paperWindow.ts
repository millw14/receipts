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
 * WHERE THE EDGES GO. Every write sets four px custom properties on `<html>` —
 * `--r-win-t / -r / -b / -l` — and `data-r-win="<state>"`. The panels' `clip-path: inset()`, the
 * HUD tapes, the hero layer and the strap all position from those four properties in CSS, so one
 * write per frame moves every piece of paper and nothing positions itself from a second number.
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
/** Before a `MobileBand` reports its height, the mobile hole's bottom sits at 40 % (the tile's `--hb`). */
export const MOBILE_BAND_DEFAULT = 0.4;
/** §4.0 P1: the dot grid and the hole row feed at half the scroll speed, period 16u. */
export const FEED_PITCH_U = 16;
export const FEED_RATE = 0.5;
/** §3.5 / §4.16: under reduced motion the shutter is 0.15 s of opacity only. */
export const REDUCED_SHUTTER_S = 0.15;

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
}

const clamp01 = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : p);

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
      const bottom = m.band ?? m.h * MOBILE_BAND_DEFAULT;
      return fit({ top: MOBILE_TOP_PX, right: c.right * m.mcell, bottom, left: c.left * m.mcell }, m);
    }
    case 'mobileHero': {
      const c = HOLE_CELLS.mobileHero;
      return fit({
        top: m.h * MOBILE_HERO_TOP,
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

  private m: WindowMetrics = { w: 0, h: 0, u: 0, cell: 0, mcell: 0, band: null };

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
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onScroll);
    for (const p of this.probes) p.remove();
    this.probes = [];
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

  private measure(): void {
    const html = document.documentElement;
    const [cellProbe, mobileProbe] = this.probes;
    this.m = {
      w: html.clientWidth || window.innerWidth,
      h: html.clientHeight || window.innerHeight,
      u: window.innerWidth / 1920,
      cell: cellProbe ? cellProbe.getBoundingClientRect().width : window.innerWidth / 120,
      mcell: mobileProbe ? mobileProbe.getBoundingClientRect().width : (16 * window.innerWidth) / 390,
      band: this.m.band,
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
    if (open !== this.writtenOpen) {
      html.style.setProperty(OPEN_VAR, open);
      this.writtenOpen = open;
    }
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

  private veilFade(tl: gsap.core.Timeline, onShut: () => void): void {
    const half = REDUCED_SHUTTER_S / 2;
    const v = this.veil;
    if (v) tl.fromTo(v, { opacity: 0 }, { opacity: 1, duration: half, ease: 'none' });
    else tl.to({}, { duration: half });
    tl.call(onShut);
    if (v) tl.to(v, { opacity: 0, duration: half, ease: 'none' });
    else tl.to({}, { duration: half });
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
   * `onClosed(dir)` fires on the first frame the hole is under 2 px, in EITHER scrub direction
   * (`dir` +1 forward, −1 backward), so the camera key is swapped behind a shut window both ways.
   * A scrub that jumps clean across the shut band in one frame still fires it — once — before the
   * new edges are written, because a missed key swap would show the wrong world for a whole hold.
   *
   * `from` is the hold state the cut closes from. Omitted, it is the window's state on the first
   * frame the cut moves.
   */
  cut(to: WindowState, onClosed: (dir?: 1 | -1) => void, from?: WindowState): gsap.core.Timeline {
    const st = { p: 0 };
    let src: WindowState | null = from ?? null;
    let zone: 0 | 1 | 2 = 0;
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
      // The shut frame is WRITTEN before the callback runs, so whatever the caller swaps (the
      // camera key, the chapter's DOM) is swapped behind paper that is already shut.
      this.spec = { k: 'raw', i, label };
      this.apply(i, label);
      if (z !== zone) {
        if (z === 1 || Math.abs(z - zone) === 2) onClosed(z > zone ? 1 : -1);
        zone = z;
      }
    };
    const tl = gsap.timeline({ paused: true });
    tl.to(st, { p: 1, duration: CUT_V, ease: 'none', onUpdate: update, immediateRender: false });
    return tl;
  }

  /**
   * The SHUTTER BLINK (§4.16), PLAYING: 0.175 s `toss` closed, `onClosed` on the shut frame (the
   * caller jumps the scroll there), 0.175 s `ink` open — 0.35 s in all. It opens to `to` when
   * given, else to wherever the ladder asked to be while it was shut.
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
      tl.call(() => {
        this.apply(this.insetsOf('slot'), 'slot');
        onClosed();
      });
      tl.to(b, {
        p: 1,
        duration: SHUTTER.open.dur,
        ease: easeOf(SHUTTER.open.ease),
        onUpdate: () => {
          const w = to ? { i: this.insetsOf(to), label: to } : this.wishInsets(fallback);
          this.spec = { k: 'raw', i: w.i, label: w.label };
          this.apply(lerpInsets(this.insetsOf('slot'), w.i, b.p), w.label);
        },
      });
    }
    this.playing = tl;
    return tl;
  }
}

/** The engine is the only `PaperWindowApi` in the intro; this narrows a contract value to it. */
export function isEngine(api: PaperWindowApi | null | undefined): api is PaperWindowEngine {
  return api instanceof PaperWindowEngine;
}
