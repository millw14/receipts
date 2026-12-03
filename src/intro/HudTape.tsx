'use client';
/**
 * src/intro/HudTape.tsx — the two HUD receipt strips. Owner `domA`. DESIGN §4.2, §7.2.
 *
 * Left tape: `SLOT` + the Solana slot. Right tape: `SOL-PERP` + the mark + the status chip. Both
 * hang INSIDE the hole at ht + 14u and ride the window's top edge (intro.css reads `--r-win-t`),
 * 48u in from the hole's corners. The left tape also owns the crosshair readout.
 *
 * NO PER-FRAME REACT STATE (§3.6). Three things change while the reader scrolls, and none of them
 * commits:
 *   - the crosshair (hairlines, dot, T · P tag) is written from `useFrame` straight to the DOM;
 *   - LOCKED (T 24.6 → 37.2) is a `data-locked` attribute set from the frame, and the digits are
 *     frozen by cloning the printed number into an empty sibling and hiding the live one;
 *   - the 400 ms slot interpolation pauses while the ladder is moving, and resumes at rest.
 * The 5 s poll does re-render — new digits are new content — and the odometer roll on the changed
 * digits is DotoNum's own (§5.6 item 3).
 *
 * Every number is a `DotoNum`. The crosshair price is the one exception in form, not in source: it
 * changes every frame, so it is written imperatively with DotoNum's own `splitDotoNum` /
 * `joinDotoRuns`, which is exactly the string DotoNum prints below 18 px.
 */
import { useEffect, useRef, useState } from 'react';
import { DotoNum, joinDotoRuns, splitDotoNum } from '@/design/DotoNum';
import type { FrameState } from '@/stage/types';
import { useFrame } from './useDirector';
import {
  type IntroFeed, type IntroPhase, startIntroFeed, useIntroFeedPassive,
} from './useIntroData';
import './intro.css';

/** §4.2: the chip burns to LOCKED at T 24.6 and stays locked through beat 5 (ends T 37.2). */
export const LOCK_T0 = 24.6;
export const LOCK_T1 = 37.2;
/** §4.2: the slot is interpolated at 400 ms per slot between 5 s polls. */
export const SLOT_MS = 400;
const SLOT_MAX_STEPS = 12;
/** §4.2: the crosshair fades after 1.2 s of pointer idle; it spans now − 40 min → now and ±3 %. */
export const XHAIR_IDLE_MS = 1200;
export const XHAIR_SPAN_MS = 40 * 60 * 1000;
export const XHAIR_BAND = 0.03;
/** The time slot of the readout before the pointer has moved: never on screen, but never blank. */
const XHAIR_TIME_IDLE = '––:––:––';
/** The ladder counts as moving for this long after V last changed. */
const SCROLL_REST_MS = 250;

export interface HudTapeCopy {
  /** `SLOT` */
  slot: string;
  /** `SOL-PERP` */
  mark: string;
  /** Read aloud in place of the dashes, e.g. "Solana slot unavailable" (§7.13). */
  slotAbsent: string;
  markAbsent: string;
  /** The chip's label per feed phase: LIVE, SYNC, CACHED, FALLBACK, OFFLINE. */
  chip: Record<IntroPhase, string>;
  /** `LOCKED` */
  locked: string;
  /** The crosshair's two keys, `T` and `P`. */
  time: string;
  price: string;
}

export interface HudTapeProps {
  side: 'L' | 'R';
  copy: HudTapeCopy;
  /**
   * Render this feed instead of the live store (the dev state matrix). When given, the tape
   * starts no poll.
   */
  feed?: IntroFeed;
  /** Crosshair readout on the left tape. Defaults on, except under `?shot` and coarse pointers. */
  crosshair?: boolean;
  /** Pin the chip to LOCKED regardless of T (the dev state matrix). */
  locked?: boolean;
  /** Static positioning for a specimen: the tape renders in flow instead of hanging in the hole. */
  inline?: boolean;
}

const timeFmt = typeof Intl !== 'undefined'
  ? new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  : null;

function isShot(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shot');
}

export function HudTape({ side, copy, feed: pinned, crosshair, locked, inline }: HudTapeProps) {
  const store = useIntroFeedPassive();
  const feed = pinned ?? store;
  const hasPinned = pinned !== undefined;

  // The one poll for the page, unless this tape is a specimen with its own feed.
  useEffect(() => (hasPinned ? undefined : startIntroFeed()), [hasPinned]);

  const root = useRef<HTMLDivElement | null>(null);
  const live = useRef<HTMLSpanElement | null>(null);
  const frozen = useRef<HTMLSpanElement | null>(null);
  const chip = useRef<HTMLSpanElement | null>(null);

  // ---- slot interpolation (left tape) -----------------------------------
  const { data, phase } = feed;
  const [ticks, setTicks] = useState<{ base: number; n: number }>({ base: 0, n: 0 });
  const steps = ticks.base === data.slot ? ticks.n : 0;
  const movedAt = useRef(0);
  const slotNow = useRef(data.slot);
  useEffect(() => { slotNow.current = data.slot; }, [data.slot]);

  useEffect(() => {
    if (side !== 'L' || phase !== 'live' || hasPinned || isShot()) return undefined;
    const id = window.setInterval(() => {
      if (performance.now() - movedAt.current < SCROLL_REST_MS) return;
      const base = slotNow.current;
      setTicks((t) => (t.base === base ? { base, n: Math.min(t.n + 1, SLOT_MAX_STEPS) } : { base, n: 1 }));
    }, SLOT_MS);
    return () => window.clearInterval(id);
  }, [side, phase, hasPinned]);

  // ---- LIVE ping on every good poll (right tape) ------------------------
  useEffect(() => {
    const el = chip.current;
    if (!el || side !== 'R' || phase !== 'live' || feed.okAt === null) return;
    el.dataset.ping = el.dataset.ping === 'a' ? 'b' : 'a';
  }, [side, phase, feed.okAt]);

  // ---- per-frame: lock, crosshair, motion --------------------------------
  const lastV = useRef(Number.NaN);
  const lockOn = useRef(false);
  const xh = useRef({ x: Number.NaN, y: Number.NaN, at: 0, on: false, t: '', p: '' });
  const xRoot = useRef<HTMLDivElement | null>(null);
  const xV = useRef<HTMLDivElement | null>(null);
  const xH = useRef<HTMLDivElement | null>(null);
  const xDot = useRef<HTMLDivElement | null>(null);
  const xT = useRef<HTMLSpanElement | null>(null);
  const xP = useRef<HTMLSpanElement | null>(null);
  const markRef = useRef<number | null>(null);
  const crossOn = side === 'L' && crosshair !== false && !inline;

  const setLock = (on: boolean) => {
    const el = root.current;
    if (!el || lockOn.current === on) return;
    lockOn.current = on;
    if (on && live.current && frozen.current) {
      // Freeze the digits as printed: a clone of the live number, burn settled.
      const clone = live.current.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[data-burn]').forEach((n) => n.setAttribute('data-burn', 'on'));
      frozen.current.replaceChildren(...Array.from(clone.childNodes));
    } else if (frozen.current) {
      frozen.current.replaceChildren();
    }
    el.dataset.locked = on ? '1' : '0';
  };

  const drawCrosshair = (s: FrameState) => {
    const st = xh.current;
    const p = s.pointer;
    const now = performance.now();
    const hole = s.hole;
    const usable = !p.coarse && p.overHole && hole.width > 8 && hole.height > 8;
    if (usable && (p.x !== st.x || p.y !== st.y)) {
      st.x = p.x;
      st.y = p.y;
      st.at = now;
      const lx = p.x - hole.x;
      const ly = p.y - hole.y;
      if (xV.current) xV.current.style.transform = `translate3d(${lx.toFixed(1)}px,0,0)`;
      if (xH.current) xH.current.style.transform = `translate3d(0,${ly.toFixed(1)}px,0)`;
      if (xDot.current) xDot.current.style.transform = `translate3d(${lx.toFixed(1)}px,${ly.toFixed(1)}px,0)`;
      const fx = Math.min(Math.max(lx / hole.width, 0), 1);
      const fy = Math.min(Math.max(ly / hole.height, 0), 1);
      const t = timeFmt ? timeFmt.format(Date.now() - XHAIR_SPAN_MS * (1 - fx)) : '';
      const mark = markRef.current;
      const price = mark === null ? null : mark * (1 + XHAIR_BAND * (1 - 2 * fy));
      const ptxt = joinDotoRuns(splitDotoNum(price, { frac: 2, absentWhole: 3 }));
      if (t !== st.t && xT.current) { xT.current.textContent = t; st.t = t; }
      if (ptxt !== st.p && xP.current) { xP.current.textContent = ptxt; st.p = ptxt; }
    }
    const on = usable && now - st.at < XHAIR_IDLE_MS;
    if (on !== st.on) {
      st.on = on;
      if (xRoot.current) xRoot.current.dataset.on = on ? '1' : '0';
      if (root.current) root.current.dataset.xhair = on ? '1' : '0';
    }
  };

  useFrame((s: FrameState) => {
    if (s.V !== lastV.current) {
      lastV.current = s.V;
      movedAt.current = performance.now();
    }
    if (side === 'R' && locked === undefined) setLock(s.T >= LOCK_T0 && s.T < LOCK_T1);
    if (crossOn) drawCrosshair(s);
  });

  // Crosshair off under ?shot and on touch: decided once on mount, written to the DOM.
  useEffect(() => {
    if (!crossOn) return;
    const off = isShot() || window.matchMedia('(pointer: coarse)').matches;
    if (off && xRoot.current) xRoot.current.style.display = 'none';
  }, [crossOn]);

  // A pinned specimen shows LOCKED by prop.
  useEffect(() => {
    if (locked !== undefined) setLock(locked);
  });

  // ---- values ------------------------------------------------------------
  const markAbsent = phase === 'loading';
  const mark = markAbsent ? null : data.solMark;
  useEffect(() => { markRef.current = mark; }, [mark]);
  const slot = data.slot > 0 ? data.slot + steps : null;

  const style = inline ? { position: 'relative' as const, top: 'auto', left: 'auto', right: 'auto', justifySelf: 'start' as const } : undefined;

  // The hairlines are a SIBLING of the tape, not a child: `.r-hud` carries a `filter`, and a
  // filtered ancestor becomes the containing block of every fixed descendant.
  return (
    <>
      <div
        ref={root}
        className="r-hud"
        data-side={side}
        data-phase={phase}
        data-locked="0"
        data-xhair="0"
        style={style}
      >
        <div className="r-hud-tape">
          {side === 'L' ? (
            <>
              <span className="r-hud-k">{copy.slot}</span>
              <span className="r-hud-v">
                <DotoNum
                  value={slot}
                  group
                  absentWhole={9}
                  size={18}
                  tone="ink"
                  label={slot === null ? copy.slotAbsent : undefined}
                />
              </span>
            </>
          ) : (
            <>
              <span className="r-hud-k">{copy.mark}</span>
              <span className="r-hud-v">
                <span ref={live} className="r-hud-live">
                  <DotoNum
                    value={mark}
                    frac={2}
                    absentWhole={3}
                    size={18}
                    tone="ink"
                    label={mark === null ? copy.markAbsent : undefined}
                  />
                </span>
                <span ref={frozen} className="r-hud-frozen" />
              </span>
              <span ref={chip} className="r-hud-chip" data-phase={phase} role="status">
                <i className="r-hud-dot" aria-hidden="true" />
                <span className="r-hud-chip-live">{copy.chip[phase]}</span>
                <span className="r-hud-chip-lock">{copy.locked}</span>
              </span>
            </>
          )}
        </div>
        {crossOn ? (
          <div className="r-xhair-read" aria-hidden="true">
            {copy.time} <span ref={xT}>{XHAIR_TIME_IDLE}</span>
            <span className="r-xhair-sep">·</span>
            {copy.price} <span ref={xP}>{joinDotoRuns(splitDotoNum(null, { frac: 2, absentWhole: 3 }))}</span>
          </div>
        ) : null}
      </div>
      {crossOn ? (
        <div ref={xRoot} className="r-xhair" data-on="0" aria-hidden="true">
          <div ref={xV} className="r-xhair-v" />
          <div ref={xH} className="r-xhair-h" />
          <div ref={xDot} className="r-xhair-dot" />
        </div>
      ) : null}
    </>
  );
}

export default HudTape;
