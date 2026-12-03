'use client';
/**
 * src/intro/Marginalia.tsx — the Auditor's pencil note and its ringed leader (DESIGN §4.4,
 * §6). Owner `domB`. Also the home of the small scrub kit every domB card shares
 * (`useChapterTrack`, the chapter order, the card context), because Marginalia is the leaf
 * every other card file already imports.
 *
 * THE NOTE. Nanum Pen Script in `--r-graphite`, 0.92 × `--r-fs-hand`, LH 1.10, +2°, no text
 * stroke (§6: "a pencil that skates"). It is written, not faded: each word is revealed by a
 * `clip-path: inset(0 100% 0 0)` → `inset(0 0 0 0)` wipe at 0.06 timeline-s per glyph on
 * `pen`, with a 3 px graphite tip riding the wipe edge. A real hand does not sit on a ruled
 * baseline, so every word gets a seeded drift (the line wanders by ≤ 0.05 em), a seeded tilt
 * of ≤ 1.1° and every glyph a seeded rise of ≤ 0.035 em; the ink is a graphite grain filter
 * (fractal-noise alpha, ≥ 0.55) so the stroke reads as pencil on thermal paper, not as type.
 *
 * THE LEADER. One continuous graphite stroke, 2u wide, drawn tip-last by `stroke-dashoffset`
 * (§6 marks). It leaves the note's side, runs ≤ 220u (the §4.4 cap, measured as arc length
 * and exposed on `data-tail-u`) and ends in a ballpoint ring around the target — an ellipse
 * of rx 0.6 × the target's projected width, 1.15 turns, never an arrowhead. The geometry is
 * re-solved inside the Director's `anchor()` callback, so it only runs when the target moves
 * by more than 0.5 px, and it hides (`opacity: 0`) whenever the anchor is off-hole.
 *
 * WHY THE LEADER DOES NOT ALWAYS REACH THE NOTE. §4.4 fixes the note at x 360u in the
 * 40-cell panel AND caps the leader at 220u. At 1440 × 900 the pad (K1), the Auditor (K2),
 * candle 31 (K4) and the phone (K5) all project 270–720 px from the panel edge, so no 220u
 * stroke can join note and target there. The cap is kept (it is the accept), the ring is
 * kept on the target (it is the point), and the leader runs from the ring TOWARD the note.
 * Only `audHead` at K3 (fx .82 of a `textR` hole) is within reach, and there it nearly
 * touches. Reported as a dispute, with the measured distances, in the domB report.
 *
 * `audHead` IS THE SKULL BASE. The ring goes around the head (centred between `auditor.head`
 * and `auditor.head.top`), and the leader lands on the ring point nearest the anchor — the
 * chin — so its tip is within a few px of `project('audHead')` (accept: ≤ 12 px).
 */
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { gsap } from 'gsap';
import * as THREE from 'three';
import { getDirector } from '@/intro/director';
import { peekStage } from '@/stage/Stage';
import { mulberry32 } from '@/stage/story';
import { CUT_CHAPTERS, CUT_CLOSE_P, CUT_OPEN_P, createLadder } from '@/stage/timeline/ladder';
import { ANCHOR_ALIASES } from '@/stage/types';
import type { AnchorPoint, ChapterId, Mode } from '@/stage/types';
import { inlineRuns } from './copy';
import { registerEases } from './eases';

registerEases();

// ===========================================================================
// The scrub kit (shared by every domB card)
// ===========================================================================

/** The fifteen chapters in ladder order. Reduced mode's eight are a subsequence of this. */
export const CHAPTER_ORDER: readonly ChapterId[] = createLadder('desktop').chapters.map((c) => c.id);

const LADDERS: Partial<Record<Mode, ReturnType<typeof createLadder>>> = {};
function ladderFor(mode: Mode) {
  const m: Mode = mode === 'mobile' ? 'mobile' : 'desktop';
  LADDERS[m] ??= createLadder(m);
  return LADDERS[m];
}

export const chapterIndex = (ch: ChapterId): number => CHAPTER_ORDER.indexOf(ch);

export function nextChapter(ch: ChapterId): ChapterId {
  const i = chapterIndex(ch);
  return CHAPTER_ORDER[Math.min(i + 1, CHAPTER_ORDER.length - 1)];
}

/** Length of a chapter in V on the current artboard's ladder. */
export function chapterLen(ch: ChapterId, mode: Mode = 'desktop'): number {
  const c = ladderFor(mode).chapters.find((x) => x.id === ch);
  return c ? c.v1 - c.v0 : 1;
}

export const isCut = (ch: ChapterId): boolean => CUT_CHAPTERS.includes(ch);

/**
 * §4.4 "Over the last 0.5 V of the approach". A feed cut has no approach of its own — the
 * window is shut to the slot line until `CUT_OPEN_P` — so a card dealt in on a cut feeds
 * while the window reopens, `[CUT_OPEN_P, 1]`.
 */
export function inRangeOf(ch: ChapterId, mode: Mode = 'desktop'): [number, number] {
  if (isCut(ch)) return [CUT_OPEN_P, 1];
  return [Math.max(0, 1 - 0.5 / chapterLen(ch, mode)), 1];
}

/**
 * §4.4 "Over the first 0.4 V of the next approach". On a feed cut the card must be gone
 * before the window shuts, so it tears over the close, `[0, CUT_CLOSE_P]` (0.18 V).
 */
export function outRangeOf(ch: ChapterId, mode: Mode = 'desktop'): [number, number] {
  if (isCut(ch)) return [0, CUT_CLOSE_P];
  return [0, Math.min(1, 0.4 / chapterLen(ch, mode))];
}

/**
 * Register one paused timeline with the Director on chapter `ch` over `range` — the same
 * contract as `useIntroTrack` (§3.6) — plus the one thing `track()` alone does not give a
 * card: a defined state when its chapter is NEVER entered. The Director parks a timeline only
 * when it leaves a chapter it was inside, so a fast scroll that skips a chapter, a reload
 * mid-ladder, or a chapter-index jump would leave a card frozen half-fed. `sync` runs on
 * mount and on every chapter change (`onChapter`, outside the frame phase): a chapter before
 * `ch` pins the timeline at 0, a chapter after it at 1. No React state is touched.
 *
 * `key` rebuilds the timeline (fonts settling, a resize, a portal mounting); the old one is
 * returned to 0 before it is killed, so the rebuild starts from the authored rest state.
 */
export function useChapterTrack<E extends Element>(
  ch: ChapterId | null,
  range: readonly [number, number] | null,
  build: (el: E) => gsap.core.Timeline | null,
  key = '',
): RefObject<E | null> {
  const ref = useRef<E | null>(null);
  const buildRef = useRef(build);
  useEffect(() => { buildRef.current = build; }, [build]);
  const r0 = range?.[0];
  const r1 = range?.[1];

  useEffect(() => {
    const el = ref.current;
    if (!el || !ch || r0 === undefined || r1 === undefined) return undefined;
    const tl = buildRef.current(el);
    if (!tl) return undefined;
    const dir = getDirector();
    const at = chapterIndex(ch);
    const sync = (cur: ChapterId) => {
      const d = chapterIndex(cur) - at;
      if (d < 0) tl.progress(0);
      else if (d > 0) tl.progress(1);
    };
    sync(dir.state.chapter);
    const unTrack = dir.track(ch, tl, { range: [r0, r1] });
    const unChapter = dir.onChapter((cur) => sync(cur));
    return () => {
      unTrack();
      unChapter();
      tl.progress(0);
      tl.kill();
    };
  }, [ch, r0, r1, key]);

  return ref;
}

/** Bumps once when the webfonts settle and on a width change, so measured layouts rebuild. */
export function useLayoutKey(): string {
  const [k, setK] = useState(0);
  useEffect(() => {
    let live = true;
    let w = window.innerWidth;
    let h = window.innerHeight;
    let t: ReturnType<typeof setTimeout> | null = null;
    void document.fonts?.ready.then(() => { if (live) setK((x) => x + 1); });
    const onResize = () => {
      if (window.innerWidth === w && Math.abs(window.innerHeight - h) < 120) return;
      w = window.innerWidth;
      h = window.innerHeight;
      if (t) clearTimeout(t);
      t = setTimeout(() => { if (live) setK((x) => x + 1); }, 150);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      live = false;
      if (t) clearTimeout(t);
      window.removeEventListener('resize', onResize);
    };
  }, []);
  return String(k);
}

/** What a beat card tells the leaf components it renders. */
export interface CardCtx {
  n: number;
  side: 'L' | 'R';
  hold: ChapterId;
  out: ChapterId;
  /** A fixed, untransformed layer for viewport-space marks (the leader). */
  overlay: HTMLElement | null;
  layoutKey: string;
}
export const CardContext = createContext<CardCtx | null>(null);
export const useCard = () => useContext(CardContext);

const noop = () => () => {};
/** True after hydration, without a state update in an effect. */
export const useIsClient = (): boolean => useSyncExternalStore(noop, () => true, () => false);

/** `u` in px right now (`--r-u` = 100vw / 1920). */
export const uPx = (): number => window.innerWidth / 1920;

/** A deterministic [-1, 1) sequence for one string, so a note wobbles the same every load. */
export function wobble(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const r = mulberry32(h >>> 0);
  return () => r() * 2 - 1;
}

// ===========================================================================
// Docking (composer, slip, ticket, aerial caption)
// ===========================================================================

export interface DockCtx {
  /** The live hole, viewport px. */
  hole: DOMRect;
  /** The anchor's last projected point, or null before the first resolve / without a stage. */
  a: AnchorPoint | null;
  /** The element's own layout box (untransformed), px. */
  w: number;
  h: number;
  /** `u` in px: the desktop `--r-u` (100vw / 1920), or `--r-um` (100vw / 390) below 1240. */
  u: number;
  /** The mobile artboard (< 1240 CSS px, DESIGN §9.1). */
  mobile: boolean;
}

/**
 * Dock an element in the hole through `Director.anchor(name)` (§3.6 rule 3): the anchor
 * callback caches the projected point, and a frame callback places the element from that
 * point and the live hole, writing the CSS `translate` property only when it moved by more
 * than 0.25 px. `translate` composes with the `transform` the card's own timelines own, so
 * docking and the scrubbed print/tear never write the same property. No React state.
 */
export function useDock<E extends HTMLElement>(
  name: string | null,
  place: (c: DockCtx) => { x: number; y: number } | null,
): RefObject<E | null> {
  const ref = useRef<E | null>(null);
  const placeRef = useRef(place);
  useEffect(() => { placeRef.current = place; }, [place]);
  useEffect(() => {
    const dir = getDirector();
    let a: AnchorPoint | null = null;
    let size: [number, number] | null = null;
    let lx = Number.NaN;
    let ly = Number.NaN;
    const onResize = () => { size = null; };
    window.addEventListener('resize', onResize, { passive: true });
    const unA = name ? dir.anchor(name, (p) => { a = p; }) : () => {};
    const unF = dir.onFrame((s) => {
      const el = ref.current;
      if (!el) return;
      if (!size) size = [el.offsetWidth, el.offsetHeight];
      const vw = window.innerWidth;
      const mobile = vw < 1240;
      const at = placeRef.current({ hole: s.hole, a, w: size[0], h: size[1], u: vw / (mobile ? 390 : 1920), mobile });
      if (!at) return;
      if (Math.abs(at.x - lx) < 0.25 && Math.abs(at.y - ly) < 0.25) return;
      lx = at.x;
      ly = at.y;
      el.style.translate = `${at.x.toFixed(2)}px ${at.y.toFixed(2)}px`;
      el.dataset.dockX = at.x.toFixed(1);
      el.dataset.dockY = at.y.toFixed(1);
    });
    return () => {
      unA();
      unF();
      window.removeEventListener('resize', onResize);
    };
  }, [name]);
  return ref;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * A fixed layer clipped to the live hole, written per frame. Cards docked IN the hole (the
 * composer, the slip, the ticket, the aerial caption) render inside it, so when a feed cut
 * shuts the window to the slot line they disappear under the paper exactly as the world
 * does, instead of floating over the closed window.
 */
export function HoleLayer({ children, z = 5 }: { children: ReactNode; z?: number }): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let last = '';
    return getDirector().onFrame((s) => {
      const el = ref.current;
      if (!el) return;
      const r = s.hole;
      const W = window.innerWidth;
      const H = window.innerHeight;
      const v = `inset(${Math.max(0, r.top).toFixed(1)}px ${Math.max(0, W - r.right).toFixed(1)}px ${Math.max(0, H - r.bottom).toFixed(1)}px ${Math.max(0, r.left).toFixed(1)}px)`;
      if (v === last) return;
      last = v;
      el.style.clipPath = v;
    });
  }, []);
  return (
    <div ref={ref} className="r-hole-layer" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: z, clipPath: 'inset(50%)' }}>
      {children}
    </div>
  );
}

// ===========================================================================
// Target geometry
// ===========================================================================

/**
 * The world box each ring goes around, as half-extents in metres about a centre. Sizes are
 * DESIGN's: pad 0.21 × 0.30 (§1.3 desk), phone 0.072 × 0.150, candle body 1.0 m (kit
 * BODY_W) around candle 31's high, and the Auditor's head between `auditor.head` (the skull
 * base the alias resolves to) and `auditor.head.top`.
 */
const TARGET_BOX: Record<string, { half: [number, number, number]; top?: string }> = {
  pad: { half: [0.105, 0.01, 0.15] },
  phone: { half: [0.045, 0.085, 0.045] },
  c31top: { half: [0.55, 0.55, 0.55] },
  audHead: { half: [0.1, 0, 0.1], top: 'auditor.head.top' },
  callerHead: { half: [0.1, 0, 0.1], top: 'caller.head.top' },
};

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

interface Box2 { cx: number; cy: number; w: number; h: number }

/** Project the target's world box; null when the stage or the anchor is not there. */
function projectTarget(name: string): Box2 | null {
  const stage = peekStage();
  const world = stage?.active;
  if (!world) return null;
  const full = (ANCHOR_ALIASES as Record<string, string>)[name] ?? name;
  const obj = world.anchors.get(name) ?? world.anchors.get(full);
  const spec = TARGET_BOX[name];
  if (!obj || !spec) return null;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const cam = world.camera;
  obj.getWorldPosition(_a);
  let hy: number;
  if (spec.top) {
    const top = world.anchors.get(spec.top);
    if (top) top.getWorldPosition(_b); else _b.copy(_a).setY(_a.y + 0.24);
    hy = Math.max(_b.distanceTo(_a) / 2, 0.05);
    _a.add(_b).multiplyScalar(0.5);
  } else {
    hy = spec.half[1];
  }
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  for (let i = 0; i < 8; i += 1) {
    _v.set(
      _a.x + (i & 1 ? 1 : -1) * spec.half[0],
      _a.y + (i & 2 ? 1 : -1) * hy,
      _a.z + (i & 4 ? 1 : -1) * spec.half[2],
    ).project(cam);
    const x = (_v.x * 0.5 + 0.5) * W;
    const y = (-_v.y * 0.5 + 0.5) * H;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  _v.copy(_a).project(cam);
  return { cx: (_v.x * 0.5 + 0.5) * W, cy: (-_v.y * 0.5 + 0.5) * H, w: x1 - x0, h: y1 - y0 };
}

export interface LeaderGeom {
  d: string;
  /** Tail arc length in u (the §4.4 cap is 220). */
  tailU: number;
  ringU: number;
  tip: { x: number; y: number };
  ring: { cx: number; cy: number; rx: number; ry: number };
}

type Pt = [number, number];

/** §4.4's cap on the leader's length, u. */
export const TAIL_CAP_U = 220;
/** Leave 4u of the cap as margin so float noise can never round a pass into a miss. */
const TAIL_MAX_U = 216;
/** A head's leader must meet the ring within this many px of the projected anchor (accept: 12). */
const HEAD_ENTRY_PX = 10;

/**
 * Solve the leader for one target point. `toward` is the note's nearest corner in viewport
 * px. Pure: geometry in, path out, so a harness can call it with numbers.
 */
export function solveLeader(name: string, a: AnchorPoint, toward: Pt, seed: string): LeaderGeom {
  const u = uPx();
  const rnd = wobble(seed);
  const box = projectTarget(name);
  const minRx = 20 * u;
  const minRy = 13 * u;
  // Ring: rx 0.6 × the projected width (§4.4), legible minimum, never wider than 120u.
  const cx = box ? box.cx : a.x;
  const cy = box ? box.cy : a.y;
  const rx = Math.min(Math.max(0.6 * (box?.w ?? 0), minRx), 120 * u);
  const ry = Math.min(Math.max(0.6 * (box?.h ?? 0), minRy, rx * 0.55), 140 * u);
  const tilt = (-7 + 2 * rnd()) * (Math.PI / 180);
  const ell = (t: number, k = 1): Pt => {
    const ex = rx * k * Math.cos(t);
    const ey = ry * k * Math.sin(t);
    return [cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt)];
  };
  // Where the leader meets the ring. For a head: of the ring points within HEAD_ENTRY_PX of
  // the projected anchor (the skull base, so the chin side of the ring), the one nearest the
  // note — the tail then leaves the head toward its note and still ends at the anchor. Else
  // the ring point facing the note.
  const isHead = name === 'audHead' || name === 'callerHead';
  let tE = 0;
  let best = Infinity;
  let tNear = 0;
  let near = Infinity;
  for (let k = 0; k < 360; k += 1) {
    const t = (k / 360) * Math.PI * 2;
    const p = ell(t);
    if (isHead) {
      const da = Math.hypot(p[0] - a.x, p[1] - a.y);
      if (da < near) { near = da; tNear = t; }
      if (da > HEAD_ENTRY_PX) continue;
      const dn = Math.hypot(p[0] - toward[0], p[1] - toward[1]);
      if (dn < best) { best = dn; tE = t; }
    } else {
      const dd = -((p[0] - cx) * (toward[0] - cx) + (p[1] - cy) * (toward[1] - cy)) / Math.hypot(toward[0] - cx, toward[1] - cy);
      if (dd < best) { best = dd; tE = t; }
    }
  }
  if (isHead && best === Infinity) tE = tNear;
  const E = ell(tE);
  // Tail: from S (toward the note) to E, a pencil flick bowed to one side.
  const dx = toward[0] - E[0];
  const dy = toward[1] - E[1];
  const dist = Math.hypot(dx, dy);
  const ux = dist > 0 ? dx / dist : -1;
  const uy = dist > 0 ? dy / dist : 0;
  const bowSign = ux >= 0 ? -1 : 1;
  let L = Math.min(Math.max(dist - 10 * u, 40 * u), TAIL_MAX_U * u);
  const tailPts = (len: number): Pt[] => {
    const S: Pt = [E[0] + ux * len, E[1] + uy * len];
    const C: Pt = [(S[0] + E[0]) / 2 - uy * len * 0.2 * bowSign, (S[1] + E[1]) / 2 + ux * len * 0.2 * bowSign];
    const pts: Pt[] = [];
    for (let i = 0; i <= 24; i += 1) {
      const t = i / 24;
      const m = 1 - t;
      pts.push([m * m * S[0] + 2 * m * t * C[0] + t * t * E[0], m * m * S[1] + 2 * m * t * C[1] + t * t * E[1]]);
    }
    return pts;
  };
  const arc = (pts: Pt[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  let tail = tailPts(L);
  for (let g = 0; g < 6 && arc(tail) > TAIL_MAX_U * u; g += 1) {
    L *= (TAIL_MAX_U * u) / arc(tail);
    tail = tailPts(L);
  }
  // Ring: 1.15 turns from E, turning the way the tail arrives, opening 7 % as it overshoots.
  const prev = tail[tail.length - 2];
  const tang = ell(tE + 0.05);
  const cross = (E[0] - prev[0]) * (tang[1] - E[1]) - (E[1] - prev[1]) * (tang[0] - E[0]);
  const dir = cross >= 0 ? 1 : -1;
  const ring: Pt[] = [];
  const steps = 64;
  for (let i = 1; i <= steps; i += 1) {
    const f = i / steps;
    const t = tE + dir * f * 1.15 * Math.PI * 2;
    ring.push(ell(t, 1 + 0.07 * f + 0.025 * Math.sin(f * 9 + rnd())));
  }
  const all = tail.concat(ring);
  let d = `M${all[0][0].toFixed(1)} ${all[0][1].toFixed(1)}`;
  for (let i = 1; i < all.length; i += 1) d += `L${all[i][0].toFixed(1)} ${all[i][1].toFixed(1)}`;
  return {
    d,
    tailU: arc(tail) / u,
    ringU: arc([E, ...ring]) / u,
    tip: { x: E[0], y: E[1] },
    ring: { cx, cy, rx, ry },
  };
}

// ===========================================================================
// Marginalia
// ===========================================================================

const CSS = `
.r-mg{position:relative;display:block;margin:0;padding:0;
  font-family:var(--r-ff-hand),cursive;font-weight:400;
  font-size:calc(0.92 * var(--r-fs-hand));line-height:1.10;
  color:var(--r-graphite);-webkit-text-stroke:0;
  rotate:2deg;transform-origin:0 50%;
  text-wrap:pretty;}
.r-mg[data-voice="caller"]{color:var(--r-violet);font-size:var(--r-fs-hand);rotate:-3deg;-webkit-text-stroke:0.012em currentColor}
.r-mg-ink{display:inline}
.r-mg-w{display:inline-block;white-space:nowrap;clip-path:inset(-20% 100% -30% -4%);will-change:clip-path}
.r-mg-w[data-em]{font-style:normal;skew:-11deg;padding-right:.04em}
.r-mg-g{display:inline-block}
.r-mg-tip{position:absolute;left:0;top:0;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;
  background:currentColor;opacity:0;pointer-events:none}
.r-mg-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.r-mg-arrow{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;opacity:0}
.r-mg-arrow path{fill:none;stroke:var(--r-graphite);stroke-width:max(calc(2 * var(--r-u)),1.5px);
  stroke-linecap:round;stroke-linejoin:round}
.r-mg-arrow[data-voice="caller"] path{stroke:var(--r-violet)}
@media (prefers-reduced-motion: reduce){.r-mg-w{clip-path:none}}
`;

export interface MarginaliaOwnProps {
  text: string;
  anchor: string;
  side: 'L' | 'R';
  writeP: [number, number];
  voice: 'caller' | 'auditor';
}

/** Split the note into words, keeping DESIGN's `*em*` mark as a per-word flag. */
function wordsOf(text: string): Array<{ s: string; em: boolean }> {
  const out: Array<{ s: string; em: boolean }> = [];
  for (const r of inlineRuns(text)) {
    const parts = r.s.split(/(\s+)/).filter((x) => x.length > 0);
    for (const p of parts) {
      if (/^\s+$/.test(p)) continue;
      // A word glued to the previous run (`*say*` then ` that.`) stays its own word.
      out.push({ s: p, em: r.t === 'em' });
    }
  }
  return out;
}

/** A word's seeded hand: a drifting baseline (≤ .05em), a word tilt and per-glyph jitter. */
function shapeWords(words: Array<{ s: string; em: boolean }>, seed: string) {
  const r = wobble(seed);
  const out: Array<{ s: string; em: boolean; drift: number; tilt: number; glyphs: Array<{ y: number; rot: number }> }> = [];
  let drift = 0;
  for (const w of words) {
    drift += r() * 0.018;
    const tilt = r() * 1.1;
    const glyphs = [...w.s].map(() => ({ y: r() * 0.035, rot: r() * 1.6 }));
    out.push({ ...w, drift: Math.max(-0.05, Math.min(0.05, drift)), tilt, glyphs });
  }
  return out;
}

const GLYPH_S = 0.06;
const WORD_GAP_S = 0.05;
const MARK_S = 0.55;

export function Marginalia({ text, anchor, side, writeP, voice }: MarginaliaOwnProps): ReactNode {
  const card = useCard();
  const fid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const words = useMemo(() => wordsOf(text), [text]);
  const arrowRef = useRef<SVGSVGElement | null>(null);
  const pathRef = useRef<SVGPathElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const noteRect = useRef<DOMRect | null>(null);
  const client = useIsClient();
  const host = card?.overlay ?? (client ? document.body : null);

  // The per-glyph baseline: seeded, so a still is deterministic and a note keeps its hand.
  const shapes = useMemo(() => shapeWords(words, `${anchor}:${text}`), [words, anchor, text]);

  const hold = card?.hold ?? null;
  const key = `${card?.layoutKey ?? ''}:${host ? 1 : 0}`;
  const noteRef = useChapterTrack<HTMLParagraphElement>(hold, writeP, (el) => {
    const ws = Array.from(el.querySelectorAll<HTMLElement>('.r-mg-w'));
    const tip = tipRef.current;
    const path = pathRef.current;
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    let t = 0;
    for (const w of ws) {
      const n = Math.max(1, (w.textContent ?? '').length);
      const dur = n * GLYPH_S;
      tl.fromTo(w, { clipPath: 'inset(-20% 100% -30% -4%)' }, { clipPath: 'inset(-20% -4% -30% -4%)', duration: dur, ease: 'pen' }, t);
      if (tip) {
        const x0 = w.offsetLeft;
        const x1 = w.offsetLeft + w.offsetWidth;
        const y = w.offsetTop + w.offsetHeight * 0.62;
        tl.fromTo(tip, { x: x0, y, opacity: 1 }, { x: x1, y, opacity: 1, duration: dur, ease: 'pen' }, t);
      }
      t += dur + WORD_GAP_S;
    }
    if (tip) tl.fromTo(tip, { opacity: 1 }, { opacity: 0, duration: 0.2, ease: 'none' }, t);
    if (path) {
      tl.fromTo(path, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: MARK_S, ease: 'pen' }, t);
      t += MARK_S;
    }
    // Hold the finished state to the end of the range.
    tl.set({}, {}, Math.max(t, 0.01));
    return tl;
  }, key);

  // The leader fades with the tape when the card tears (first 15 % of its out range).
  const out = card?.out ?? null;
  const outRange = useMemo<[number, number] | null>(() => {
    if (!out) return null;
    const [a, b] = outRangeOf(out);
    return [a, a + (b - a) * 0.15];
  }, [out]);
  const outRef = useChapterTrack<SVGSVGElement>(out, outRange, (svg) => gsap.timeline({ paused: true, defaults: { immediateRender: false } })
    .fromTo(svg, { '--r-mg-out': 1 }, { '--r-mg-out': 0, duration: 1, ease: 'none' }), key);

  // The leader is solved from the last anchor point and the note's box. The anchor fires
  // only when the target MOVES, and a static key (K4) never moves it after the cut, so the
  // solve also re-runs on every chapter change — after the Director has parked the in
  // timeline at 1, so the note's box is the fed, final one (onChapter runs after parking).
  useEffect(() => {
    const svg = arrowRef.current;
    const path = pathRef.current;
    if (!svg || !path) return undefined;
    let last: AnchorPoint | null = null;
    const solve = () => {
      const a = last;
      if (!a) return;
      if (!a.visible) {
        svg.style.opacity = '0';
        svg.dataset.visible = '0';
        return;
      }
      const note = noteRef.current;
      if (!noteRect.current && note) noteRect.current = note.getBoundingClientRect();
      const r = noteRect.current;
      const toward: Pt = r
        ? [side === 'L' ? r.right : r.left, r.top + r.height * 0.5]
        : [side === 'L' ? 0 : window.innerWidth, a.y];
      const g = solveLeader(anchor, a, toward, `${anchor}:${text}`);
      path.setAttribute('d', g.d);
      svg.dataset.tailU = g.tailU.toFixed(2);
      svg.dataset.ringU = g.ringU.toFixed(2);
      svg.dataset.tipX = g.tip.x.toFixed(2);
      svg.dataset.tipY = g.tip.y.toFixed(2);
      svg.dataset.ring = `${g.ring.cx.toFixed(1)},${g.ring.cy.toFixed(1)},${g.ring.rx.toFixed(1)},${g.ring.ry.toFixed(1)}`;
      svg.dataset.visible = '1';
      svg.style.opacity = 'var(--r-mg-out, 1)';
    };
    const dir = getDirector();
    noteRect.current = null;
    const unA = dir.anchor(anchor, (a) => { last = a; solve(); });
    const unC = dir.onChapter(() => { noteRect.current = null; solve(); });
    return () => { unA(); unC(); };
  }, [anchor, side, text, noteRef, host, key]);

  const style = { '--r-mg-filter': `url(#${fid}-g)` } as CSSProperties;
  const plain = words.map((w) => w.s).join(' ');

  const arrow = (
    <svg ref={(el) => { arrowRef.current = el; outRef.current = el; }} className="r-mg-arrow" data-voice={voice} data-anchor={anchor} aria-hidden="true">
      <defs>
        <filter id={`${fid}-l`} x="-2%" y="-2%" width="104%" height="104%">
          <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="4" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.45" result="a" />
          <feComposite in="SourceGraphic" in2="a" operator="in" />
        </filter>
      </defs>
      <path ref={pathRef} d="M0 0" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1} filter={`url(#${fid}-l)`} />
    </svg>
  );

  return (
    <>
      <style href="rcpt-domb-marginalia" precedence="medium">{CSS}</style>
      <p ref={noteRef} className="r-mg" data-voice={voice} data-anchor={anchor} data-side={side} style={style}>
        <span className="r-mg-sr">{plain}</span>
        <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
          <filter id={`${fid}-g`} x="-4%" y="-12%" width="108%" height="124%">
            <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed="11" result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.35 1.3" result="a" />
            <feComposite in="SourceGraphic" in2="a" operator="in" result="g" />
            <feDisplacementMap in="g" in2="n" scale="0.7" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
        <span className="r-mg-ink" aria-hidden="true" style={{ filter: `url(#${fid}-g)` }}>
          {shapes.map((w, i) => (
            <span key={i}>
              <span
                className="r-mg-w"
                data-em={w.em ? '' : undefined}
                style={{ translate: `0 ${w.drift.toFixed(3)}em`, rotate: `${w.tilt.toFixed(2)}deg` }}
              >
                {[...w.s].map((c, j) => (
                  <span
                    key={j}
                    className="r-mg-g"
                    style={{ translate: `0 ${w.glyphs[j].y.toFixed(3)}em`, rotate: `${w.glyphs[j].rot.toFixed(2)}deg` }}
                  >
                    {c}
                  </span>
                ))}
              </span>
              {i < shapes.length - 1 ? ' ' : null}
            </span>
          ))}
        </span>
        <span ref={tipRef} className="r-mg-tip" aria-hidden="true" />
      </p>
      {host ? createPortal(arrow, host) : null}
    </>
  );
}

export default Marginalia;
