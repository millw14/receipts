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
 *   - LOCKED (T 24.6 → 37.2) is a `data-locked` attribute written from the frame. The frozen digits
 *     are a burn-settled clone of the live mark, taken when the lock engages; if it engages before
 *     the first poll has landed (a reload mid-beat) the clone waits for the first value instead of
 *     freezing the dashes. Neither path is a React setter (§3.6 forbids one in the frame phase);
 *   - the 400 ms slot interpolation pauses while the ladder is moving, and resumes at rest.
 * The 5 s poll does re-render — new digits are new content.
 *
 * THE SLOT'S TWO KINDS OF CHANGE. A poll is news: its changed digits roll as DotoNum's odometer
 * (§5.6 item 3). The 400 ms interpolation tick between polls is the counter running: it swaps the
 * ones digit in place with no roll (`data-tick="1"`). Rolling every tick left a digit mid-roll in
 * ~35 % of painted frames, so a still of the hero almost always printed a broken slot. After a
 * poll, ticks wait SLOT_SETTLE_MS so the roll (0.3 s) and a beat of rest finish before the next
 * value lands. The printed slot never runs backwards: an interpolation one slot ahead of the next
 * poll holds until the chain catches up.
 *
 * THE MARK IS `markOf(feed)` (ERRATA 2026-12-03 19:10), never `data.solMark`: the live figure under
 * LIVE, the last live figure in --r-ink-2 under the STALE chip (`copy.chip.cache`), and DotoNum's
 * absent dashes otherwise — before the first live answer, under any fallback, and under `?shot` —
 * beside a SYNC, FALLBACK or OFFLINE chip, never STALE: a dash is not a stale figure.
 * The crosshair's price band and the LOCKED clone hang off the same value, so neither can print a
 * figure the tape would not.
 *
 * THE FIGURE'S OWN TAG (ERRATA 2026-12-04 04:30, 03:57 (3)). A figure on the right tape is a read
 * of Phoenix's mark and always says which kind: LIVE, or STALE for the last live figure held under
 * a cache answer. Unlocked, the chip beside it carries that word. While the chip burns to LOCKED
 * the word would be lost, so the figure keeps its own tag (`.r-hud-tag`) for exactly that span: a
 * cache answer that lands during the lock still reads STALE, and the live mark is never untagged
 * beside the EXAMPLE call's entry on the cards. The dash carries no tag: it is not a figure.
 *
 * Every number is a `DotoNum`. The crosshair price is the one exception in form, not in source: it
 * changes every frame, so it is written imperatively with DotoNum's own `splitDotoNum` /
 * `joinDotoRuns`, which is exactly the string DotoNum prints below 18 px.
 */
import { useEffect, useRef, useState } from 'react';
import { DotoNum, joinDotoRuns, splitDotoNum } from '@/design/DotoNum';
import { CUT_CLOSE_P } from '@/stage/timeline/ladder';
import type { ChapterId, FrameState } from '@/stage/types';
import { useFrame } from './useDirector';
import { isExampleSlot } from './fx/exampleSlot';
import {
  type IntroFeed, type IntroPhase, markOf, startIntroFeed, useIntroFeedPassive,
} from './useIntroData';
import './intro.css';

/** §4.2: the chip burns to LOCKED at T 24.6 and stays locked through beat 5 (ends T 37.2). */
export const LOCK_T0 = 24.6;
export const LOCK_T1 = 37.2;
/** §4.2: the slot is interpolated at 400 ms per slot between 5 s polls. */
export const SLOT_MS = 400;
/** Polls land every 5 s plus the fetch (~6 s in all), which is ~15 slots of chain at 400 ms. */
const SLOT_MAX_STEPS = 15;
/** A poll's roll (0.3 s `pen`) plus 0.2 s of rest before the next interpolated value lands. */
export const SLOT_SETTLE_MS = 500;
/** A poll this far BELOW the printed slot is a different chain view, not an overshoot: adopt it. */
const SLOT_BACKSTEP_MAX = 64;

/** What the left tape prints: the slot, the poll it came from, and whether the last change was a tick. */
interface SlotShown {
  /** `data.slot` this state was derived from. */
  src: number;
  /** The printed slot, or null for the absent state. */
  v: number | null;
  /** Interpolation ticks since `src` landed. */
  n: number;
  /** The last change of `v` was an interpolation tick (no roll), not a poll. */
  tick: boolean;
}

/** A poll lands: adopt it, never printing the chain going backwards by a slot or two. */
export function adoptSlot(prev: SlotShown, slot: number): SlotShown {
  if (!(slot > 0)) return { src: slot, v: null, n: 0, tick: false };
  const v = prev.v !== null && slot <= prev.v && prev.v - slot < SLOT_BACKSTEP_MAX ? prev.v : slot;
  return { src: slot, v, n: 0, tick: v === prev.v ? prev.tick : false };
}

/** One 400 ms interpolation tick. */
export function tickSlot(prev: SlotShown): SlotShown {
  if (prev.v === null || prev.n >= SLOT_MAX_STEPS) return prev;
  const n = prev.n + 1;
  const next = prev.src + n;
  return next > prev.v ? { ...prev, n, v: next, tick: true } : { ...prev, n };
}
/** §4.2: the crosshair fades after 1.2 s of pointer idle; it spans now − 40 min → now and ±3 %. */
export const XHAIR_IDLE_MS = 1200;
export const XHAIR_SPAN_MS = 40 * 60 * 1000;
export const XHAIR_BAND = 0.03;
/** The time slot of the readout before the pointer has moved: never on screen, but never blank. */
const XHAIR_TIME_IDLE = '––:––:––';
/** The price slot's absent state: DotoNum's dashes, as the tape prints them. */
const XHAIR_PRICE_IDLE = joinDotoRuns(splitDotoNum(null, { frac: 2, absentWhole: 3 }));

/**
 * THE CROSSHAIR OVER THE EXAMPLE'S CHART (ERRATA 2026-12-06 17:00, REPIN Critic F6). The readout
 * labels the hole with the wall clock (now − 40 min → now) and the live mark ± 3 %. While the hole
 * shows the example's scorer chart — the real one-minute candles of a dated call
 * (src/stage/exampleCall.ts), with its own minutes on the ticks and its own prices on the slip —
 * that would put today's clock and today's price on candles that never had them. So from the cut
 * that opens on the chart (4c) through its hold (4b) and the next cut's close (5c until
 * `CUT_CLOSE_P`, the chart still in the closing hole), the readout prints nothing and hides; the
 * hairlines and the dot still follow the pointer, and the right tape's LIVE mark is untouched.
 */
export function xhairQuiet(chapter: ChapterId, p: number): boolean {
  return chapter === '4c' || chapter === '4b' || (chapter === '5c' && p < CUT_CLOSE_P);
}

/**
 * The readout's two slots for a pointer at (`fx`, `fy`) of the hole (0..1 each): the wall clock
 * `nowMs − span × (1 − fx)` and `mark × (1 ± band)`, or the idle dashes while `quiet`. `fmt` is the
 * clock's formatter (the page's locale, 24 h); a null `mark` prints the price's dashes.
 */
export function xhairText(
  quiet: boolean, fx: number, fy: number, mark: number | null, nowMs: number,
  fmt: { format(ms: number): string } | null,
): { t: string; p: string } {
  if (quiet) return { t: XHAIR_TIME_IDLE, p: XHAIR_PRICE_IDLE };
  const t = fmt ? fmt.format(nowMs - XHAIR_SPAN_MS * (1 - fx)) : '';
  const price = mark === null ? null : mark * (1 + XHAIR_BAND * (1 - 2 * fy));
  return { t, p: joinDotoRuns(splitDotoNum(price, { frac: 2, absentWhole: 3 })) };
}
/** The ladder counts as moving for this long after V last changed. */
const SCROLL_REST_MS = 250;

export interface HudTapeCopy {
  /** `SLOT` */
  slot: string;
  /** `SOL-PERP` */
  mark: string;
  /** Each tape's landmark name (default `slot` / `mark`): what a screen reader says the region is. */
  slotRegion?: string;
  markRegion?: string;
  /** Read aloud in place of the dashes, e.g. "Solana slot unavailable" (§7.13). */
  slotAbsent: string;
  markAbsent: string;
  /** The chip's label per feed phase: LIVE, SYNC, STALE (ERRATA 19:10's tag), FALLBACK, OFFLINE. */
  chip: Record<IntroPhase, string>;
  /** `LOCKED` */
  locked: string;
  /** The figure's own tag while the chip says LOCKED. Default `chip.live` / `chip.cache`. */
  liveTag?: string;
  staleTag?: string;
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
  const chip = useRef<HTMLSpanElement | null>(null);

  // ---- slot (left tape) ------------------------------------------------------
  const { data, phase } = feed;
  const [slotShown, setSlotShown] = useState<SlotShown>(() => adoptSlot({ src: 0, v: null, n: 0, tick: false }, data.slot));
  // A new poll is adopted during render (derived state), so its digits roll in the same commit.
  if (slotShown.src !== data.slot) setSlotShown(adoptSlot(slotShown, data.slot));
  const movedAt = useRef(0);
  const polledAt = useRef(0);
  useEffect(() => { polledAt.current = performance.now(); }, [data.slot]);

  useEffect(() => {
    if (side !== 'L' || phase !== 'live' || hasPinned || isShot()) return undefined;
    const id = window.setInterval(() => {
      const now = performance.now();
      if (now - movedAt.current < SCROLL_REST_MS || now - polledAt.current < SLOT_SETTLE_MS) return;
      setSlotShown(tickSlot);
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
  const xh = useRef({ x: Number.NaN, y: Number.NaN, at: 0, on: false, read: false, quiet: false, t: '', p: '' });
  const xRoot = useRef<HTMLDivElement | null>(null);
  const xV = useRef<HTMLDivElement | null>(null);
  const xH = useRef<HTMLDivElement | null>(null);
  const xDot = useRef<HTMLDivElement | null>(null);
  const xT = useRef<HTMLSpanElement | null>(null);
  const xP = useRef<HTMLSpanElement | null>(null);
  const markRef = useRef<number | null>(null);
  const live = useRef<HTMLSpanElement | null>(null);
  const frozen = useRef<HTMLSpanElement | null>(null);
  /** The lock is on but there was no value to freeze yet. */
  const freezeDue = useRef(false);
  const crossOn = side === 'L' && crosshair !== false && !inline;

  /**
   * Print what the tape shows into the frozen slot, burn settled. False when that was the dash, not
   * a value: the lock stays due and freezes on the first live figure. The dash is still cloned, so a
   * lock with no mark shows the dash beside LOCKED rather than an empty gap (fallback and `?shot`
   * print the dash since ERRATA 19:10, so this is a state a still can reach).
   */
  const freeze = (): boolean => {
    const from = live.current;
    const to = frozen.current;
    if (!from || !to) return false;
    const clone = from.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-burn]').forEach((n) => n.setAttribute('data-burn', 'on'));
    to.replaceChildren(...Array.from(clone.childNodes));
    return markRef.current !== null;
  };

  const setLock = (on: boolean) => {
    const el = root.current;
    if (!el || lockOn.current === on) return;
    lockOn.current = on;
    if (on) {
      freezeDue.current = !freeze();
    } else {
      freezeDue.current = false;
      frozen.current?.replaceChildren();
    }
    el.dataset.locked = on ? '1' : '0';
  };

  const drawCrosshair = (s: FrameState) => {
    const st = xh.current;
    const p = s.pointer;
    const now = performance.now();
    const hole = s.hole;
    const usable = !p.coarse && p.overHole && hole.width > 8 && hole.height > 8;
    const quiet = xhairQuiet(s.chapter, s.p);
    const moved = usable && (p.x !== st.x || p.y !== st.y);
    if (moved) {
      st.x = p.x;
      st.y = p.y;
      st.at = now;
      const lx = p.x - hole.x;
      const ly = p.y - hole.y;
      if (xV.current) xV.current.style.transform = `translate3d(${lx.toFixed(1)}px,0,0)`;
      if (xH.current) xH.current.style.transform = `translate3d(0,${ly.toFixed(1)}px,0)`;
      if (xDot.current) xDot.current.style.transform = `translate3d(${lx.toFixed(1)}px,${ly.toFixed(1)}px,0)`;
    }
    // The text follows a move, and a change of `quiet` with the pointer still (scrolling onto or
    // off the example's chart): it is blanked the frame the chart takes the hole, so not even the
    // readout's fade-out carries a live clock or price over it.
    if ((moved || quiet !== st.quiet) && Number.isFinite(st.x) && hole.width > 8 && hole.height > 8) {
      const fx = Math.min(Math.max((st.x - hole.x) / hole.width, 0), 1);
      const fy = Math.min(Math.max((st.y - hole.y) / hole.height, 0), 1);
      const { t, p: ptxt } = xhairText(quiet, fx, fy, markRef.current, Date.now(), timeFmt);
      if (t !== st.t && xT.current) { xT.current.textContent = t; st.t = t; }
      if (ptxt !== st.p && xP.current) { xP.current.textContent = ptxt; st.p = ptxt; }
    }
    st.quiet = quiet;
    const on = usable && now - st.at < XHAIR_IDLE_MS;
    if (on !== st.on) {
      st.on = on;
      if (xRoot.current) xRoot.current.dataset.on = on ? '1' : '0';
    }
    const read = on && !quiet;
    if (read !== st.read) {
      st.read = read;
      if (root.current) root.current.dataset.xhair = read ? '1' : '0';
    }
  };

  // At rest no HUD figure rolls (ERRATA 2026-12-06 01:55 (b)): a poll landing while the page is
  // still (an autoplay pause, a reader on a card, a stills frame) swaps its digits in place, as a
  // tick does, so no still frame holds an odometer mid-roll; a roll already running when the page
  // stops lands on that frame. Both tapes: the slot on the left and the mark on the right (a 667 ×
  // 375 stills frame caught the mark at '59.1⁄', introR checker r1). Written on change only, from
  // the frame (no React state).
  const atRest = useRef<boolean | null>(null);
  useFrame((s: FrameState) => {
    const rest = s.V === lastV.current;
    if (!rest) {
      lastV.current = s.V;
      movedAt.current = performance.now();
    }
    if (rest !== atRest.current && root.current) {
      atRest.current = rest;
      root.current.dataset.rest = rest ? '1' : '0';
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

  // ---- values ------------------------------------------------------------
  const read = markOf(feed);
  const mark = read.value;
  // The chip pairs with what is printed: a figure with LIVE or STALE, the dash with SYNC, FALLBACK
  // or OFFLINE. A cache answer on a page that has no live mark to hold prints the dash, so its chip
  // says FALLBACK rather than calling nothing stale.
  const chipPhase: IntroPhase = phase === 'cache' && read.state === 'absent' ? 'fallback' : phase;
  // The printed figure's own tag (shown by intro.css while the chip is LOCKED): never for a dash.
  const markTag = read.state === 'live' ? (copy.liveTag ?? copy.chip.live)
    : read.state === 'stale' ? (copy.staleTag ?? copy.chip.cache)
      : null;
  useEffect(() => {
    markRef.current = mark;
    // A lock that engaged before any value had landed freezes on the first one that does.
    if (freezeDue.current && lockOn.current) freezeDue.current = !freeze();
  });

  // A pinned specimen shows LOCKED by prop, frozen on its own (possibly changing) mark.
  useEffect(() => {
    if (locked === undefined) return;
    setLock(locked);
    if (locked) freezeDue.current = !freeze();
  });
  // SLOTS ON ONE FRAME (ERRATA 2026-12-06 01:55: only the HUD reads the live slot). The example's
  // slot standing in for a poll that was asked and never answered (`?autoplay=1` with /api/intro
  // unreachable, useIntroData `standInFeed`) is not a chain read: the tape prints DotoNum's absent
  // dashes for it, as the mark beside it does and as `/` does in the same outage. The example's
  // slot prints where it is the example's, under EXAMPLE (the loader's SLOT line, the 2b card).
  // The test is `standInFeed`'s own: asked (`polls` > 0) and never answered (`okAt` null). `?shot`,
  // which asks nothing (`polls` 0), keeps the digits: ERRATA 2026-12-03 03:40's acceptance stills
  // print the pinned nine, dimmed beside FALLBACK.
  const standIn = feed.okAt === null && feed.polls > 0 && isExampleSlot(slotShown.v);
  const slot = standIn ? null : slotShown.v;

  const style = inline ? { position: 'relative' as const, top: 'auto', left: 'auto', right: 'auto', justifySelf: 'start' as const } : undefined;

  // The hairlines are a SIBLING of the tape, not a child: `.r-hud` carries a `filter`, and a
  // filtered ancestor becomes the containing block of every fixed descendant.
  return (
    <>
      <div
        ref={root}
        className="r-hud"
        role="complementary"
        aria-label={side === 'L' ? (copy.slotRegion ?? copy.slot) : (copy.markRegion ?? copy.mark)}
        data-side={side}
        data-phase={phase}
        data-mark={side === 'R' ? read.state : undefined}
        data-locked="0"
        data-xhair="0"
        style={style}
      >
        <div className="r-hud-tape">
          {side === 'L' ? (
            <>
              <span className="r-hud-k">{copy.slot}</span>
              <span className="r-hud-v" data-tick={slotShown.tick ? '1' : '0'}>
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
              {markTag ? <span className="r-hud-tag" data-state={read.state}>{markTag}</span> : null}
              <span ref={chip} className="r-hud-chip" data-phase={chipPhase} role="status">
                <i className="r-hud-dot" aria-hidden="true" />
                <span className="r-hud-chip-live">{copy.chip[chipPhase]}</span>
                <span className="r-hud-chip-lock">{copy.locked}</span>
              </span>
            </>
          )}
        </div>
        {crossOn ? (
          <div className="r-xhair-read" aria-hidden="true">
            {copy.time} <span ref={xT}>{XHAIR_TIME_IDLE}</span>
            <span className="r-xhair-sep">·</span>
            {copy.price} <span ref={xP}>{XHAIR_PRICE_IDLE}</span>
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
