"use client";

import { useCallback, useEffect, useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CHART_KEYSHORTCUTS, chartKeyStep } from "@/components/ui/chartKeys";
import { DotoNum, groupsFrom1000 } from "@/design/DotoNum";
import { directionalPct, fmtPrice, priceDecimals } from "@/lib/client/format";
import { closedFlat, fmtRet, retSign } from "@/lib/flat";
import type { Bar, BarTimeframe, CallView } from "@/lib/types";
import { candleWords, tfStepMs } from "./entryCheck";
import { axisRoom, railRoom } from "./chartRoom";
import { NumText, Price } from "./NumText";
import { s } from "./styles";

// Mark price since the call was stamped, on paper (DESIGN §8.2 `call/CallChart`):
// one-minute candles bucketed to the width, filled in the stamp inks (first-touch
// scoring uses wicks, so wicks are shown), a dotted grid, post-exit candles at
// 35 %. ENTRY is a dashed violet rail labelled in place; TARGET and STOP are
// dashed in long / short with right-edge labels; EXPIRY is a dashed ink-3 rule.
// At settlement a ballpoint ring circles the settling candle and the return is
// written beside it. Crosshair + tooltip on hover and arrow keys. Every label is
// an HTML overlay so its numerals go through DotoNum.

const PLOT_H = 300;
const AXIS_H = 28;

type Bucket = { t: number; o: number; h: number; l: number; c: number };

function bucketize(bars: Bar[], n: number): Bucket[] {
  if (bars.length <= n) return bars.map((b) => ({ ...b }));
  const size = Math.ceil(bars.length / n);
  const out: Bucket[] = [];
  for (let i = 0; i < bars.length; i += size) {
    const chunk = bars.slice(i, i + size);
    out.push({
      t: chunk[0].t,
      o: chunk[0].o,
      h: Math.max(...chunk.map((b) => b.h)),
      l: Math.min(...chunk.map((b) => b.l)),
      c: chunk[chunk.length - 1].c,
    });
  }
  return out;
}

function niceStep(range: number, target = 5) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
function timeLabel(ms: number, spanMs: number) {
  const d = new Date(ms);
  const hm = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  if (spanMs > 36 * 3600_000) return `${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${hm}`;
  return hm;
}

type Box = { l: number; r: number; t: number; b: number };
export type RetSide = "above" | "right" | "left" | "below";
const overlaps = (a: Box, c: Box, gap = 4) => a.l < c.r + gap && c.l < a.r + gap && a.t < c.b + gap && c.t < a.b + gap;

/**
 * Where the no-candles note ("Reading Phoenix's one-minute candles…", one 16 px label line) prints:
 * mid-plot, but not on the ENTRY tag or its rail. With no candles the y range is the levels alone,
 * so the entry rail often runs through the middle and the note printed on the tag (r19: an open
 * receipt now paints before its candles land, so this is its first frame). When the middle is
 * taken (8 px clear each side), the note sits mid-way in the larger space above or below the tag.
 */
export function noteTopFor(o: { top: number; height: number; entryY: number | null; tag: Box | null }): number {
  const mid = o.top + o.height / 2 - 8;
  if (o.entryY == null) return mid;
  const lo = Math.min(o.tag?.t ?? o.entryY, o.entryY - 2);
  const hi = Math.max(o.tag?.b ?? o.entryY, o.entryY + 2);
  if (mid >= hi + 8 || mid + 16 <= lo - 8) return mid;
  const up = lo - o.top;
  const down = o.top + o.height - hi;
  return up >= down ? o.top + up / 2 - 8 : hi + down / 2 - 8;
}

/** The ENTRY tag's box, from its text: 11 px mono at +.06em measures ~8.4 px a glyph plus 11 px of padding. */
export function entryTagBox(x: number, entryY: number, below: boolean, chars: number): Box {
  const w = chars * 8.4 + 12;
  const t = below ? entryY + 4 : entryY - 22;
  return { l: x, r: x + w, t, b: t + 17 };
}

/**
 * Which side of its rail the ENTRY tag prints on. Above by default; below when there is no room
 * above (within 30 px of the plot's top), or when a TARGET or STOP rail would run within 6 px of
 * the tag above and below is clear of both and inside the plot (r18, ART18-16). Neither clear: the
 * side whose nearest rail is farther off, above on a tie. It kept above, so a STOP running THROUGH
 * the tag beat a TARGET 6 px under it (3gvLANgB4Sc8 at every width; r18 appF polish).
 */
export function entryTagSide(o: {
  entryY: number;
  top: number;
  bottom: number;
  rails: readonly number[];
  box: (below: boolean) => Box;
}): "above" | "below" {
  if (o.entryY - o.top < 30) return "below";
  const clear = (b: Box) => o.rails.every((ry) => ry < b.t - 6 || ry > b.b + 6);
  const above = o.box(false);
  if (clear(above)) return "above";
  const under = o.box(true);
  if (under.b > o.bottom - 2) return "above";
  if (clear(under)) return "below";
  const room = (b: Box) => Math.min(...o.rails.map((ry) => (ry < b.t ? b.t - ry : ry > b.b ? ry - b.b : 0)));
  return room(under) > room(above) ? "below" : "above";
}

/** The ENTRY tag's fallback print, the word alone: `ENTRY` (r19). */
export const ENTRY_TAG_SHORT_CHARS = 5;

/**
 * Where the ENTRY tag prints: its side (entryTagSide, by the rails) and its left edge. It starts
 * 8 px into the plot, where a call settled in its first candles has its ballpoint ring: the side
 * went by the rails alone, so the tag (paper-backed) printed over the ring (57WrnSjtrUKe at 1440,
 * 3R9t9afiDoNe, 65GWEMELfW4F; r18 appF polish). Over the ring, the tag takes the other side if that
 * one is clear of the rails and the ring, else it slides right past the ring on its side (the
 * rails run the plot's width, so they are as clear there). Where the whole tag fits nowhere clear
 * of the ring (a phone's plot: 2rdjTHZA6J5K and 3k5SjiRkDPmc at 390 and 360, 2CuKa3zdwjes and
 * 3gvLANgB4Sc8 at 360; r19), it drops the price and prints the word alone (`short`), placed by the
 * same steps: the price is the figures' ENTRY above the chart, and the rail still says where it
 * is. Only a ring the word alone cannot clear either leaves the tag where the rails put it.
 */
export function entryTagPlace(o: {
  entryY: number;
  top: number;
  bottom: number;
  rails: readonly number[];
  x: number;
  right: number;
  chars: number;
  ring: Box | null;
}): { below: boolean; x: number; short?: true } {
  const ring = o.ring;
  const place = (chars: number): { below: boolean; x: number } | null => {
    const at = (x: number) =>
      entryTagSide({ entryY: o.entryY, top: o.top, bottom: o.bottom, rails: o.rails, box: (b) => entryTagBox(x, o.entryY, b, chars) }) ===
      "below";
    const below = at(o.x);
    if (!ring || !overlaps(entryTagBox(o.x, o.entryY, below, chars), ring, 2)) return { below, x: o.x };
    const other = entryTagBox(o.x, o.entryY, !below, chars);
    const otherOk =
      (below ? o.entryY - o.top >= 30 : other.b <= o.bottom - 2) &&
      o.rails.every((ry) => ry < other.t - 6 || ry > other.b + 6) &&
      !overlaps(other, ring, 2);
    if (otherOk) return { below: !below, x: o.x };
    // entryTagBox's 8.4 px a glyph is the wide end of what prints (7.9-8.3 measured at 1440 and 360),
    // so the room past the ring is judged with 6 px of that slack: 3gvLANgB4Sc8 at 360 has 5 px
    // more than the model says, and the tag then stayed on the ring
    const past = ring.r + 6;
    const box = entryTagBox(past, o.entryY, below, chars);
    if (box.r <= o.right + 6) return { below: at(past), x: past };
    return null;
  };
  const whole = place(o.chars);
  if (whole) return whole;
  const word = o.chars > ENTRY_TAG_SHORT_CHARS ? place(ENTRY_TAG_SHORT_CHARS) : null;
  if (word) return { ...word, short: true };
  const side = entryTagSide({ entryY: o.entryY, top: o.top, bottom: o.bottom, rails: o.rails, box: (b) => entryTagBox(o.x, o.entryY, b, o.chars) });
  return { below: side === "below", x: o.x };
}

/** The box a ballpoint ring is drawn in: ringPath's second pass runs 7 % wide of rx / ry. */
export function ringBox(ring: { x: number; y: number; rx: number; ry: number }): Box {
  return { l: ring.x - ring.rx * 1.07, r: ring.x + ring.rx * 1.07, t: ring.y - ring.ry * 1.07, b: ring.y + ring.ry * 1.07 };
}

/**
 * Where the settled return is written: above the settling candle (the default), else beside the
 * ring (right, then left), else under it; the first place that stays inside the plot and clears
 * the ENTRY tag. A settle in the first minutes sits under the tag, and the return printed over
 * it (+2.00 % on 'ENTRY 49 754.00', 8 of 12 settled demo charts at 1440 / 1024 / 390 / 360).
 * Near the right edge the left side comes first, as before (the TARGET / STOP labels are there).
 *
 * Given the chart's `rails` (the y of ENTRY, TARGET and STOP) and its candles (`marks`), the chit
 * also stays off them: a settled call's ring sits ON the rail it hit, so the chit beside it lay
 * across that rail and its paper hid the faded candles that follow (12 of 24 settled demo charts
 * at 1440 and 390 crossed a rail; 71 candles under chits). Among the places that clear the plot
 * and the tag it takes the one across no rail that covers the least ink (a printed candle costs
 * 3, a faded one 1), the order above breaking ties; beside the ring it may also sit just above or
 * just below a rail that runs through the ring. No place clear of every rail: the least covered.
 */
export function placeReturn(o: {
  ring: { x: number; y: number; rx: number; ry: number };
  highY: number;
  plot: Box;
  tag: Box | null;
  w: number;
  h?: number;
  rails?: readonly number[];
  marks?: readonly { box: Box; cost: number }[];
}): { side: RetSide; left: number; top: number } {
  const { ring, plot, tag, w } = o;
  const h = o.h ?? 28;
  const cx = Math.min(Math.max(ring.x, plot.l + w / 2), plot.r - w / 2);
  const T = Math.max(o.highY - 10, plot.t + 34);
  const below = ring.y + ring.ry + 6;
  const R = ring.x + ring.rx + 6;
  const L = ring.x - ring.rx - 6;
  const beside = (side: "right" | "left", cy: number) => ({
    side,
    left: side === "right" ? R : L,
    top: cy,
    box: side === "right" ? { l: R, r: R + w, t: cy - h / 2, b: cy + h / 2 } : { l: L - w, r: L, t: cy - h / 2, b: cy + h / 2 },
  });
  const at: Record<RetSide, { side: RetSide; left: number; top: number; box: Box }> = {
    above: { side: "above", left: cx, top: T, box: { l: cx - w / 2, r: cx + w / 2, t: T - 10 - h, b: T - 10 } },
    right: beside("right", ring.y),
    left: beside("left", ring.y),
    below: { side: "below", left: cx, top: below, box: { l: cx - w / 2, r: cx + w / 2, t: below, b: below + h } },
  };
  const order: RetSide[] = ring.x > plot.r - 80 ? ["left", "above", "below"] : ["above", "right", "left", "below"];
  const inside = (b: Box) => b.l >= plot.l && b.r <= plot.r && b.t >= plot.t - 4 && b.b <= plot.b;
  const clear = (b: Box) => inside(b) && !(tag && overlaps(b, tag));
  const rails = o.rails ?? [];
  const marks = o.marks ?? [];
  if (!rails.length && !marks.length) {
    const pick = order.find((k) => clear(at[k].box)) ?? order[0];
    return { side: pick, left: at[pick].left, top: at[pick].top };
  }
  const cands = order.map((k) => at[k]);
  for (const side of ["right", "left"] as const) {
    if (!order.includes(side)) continue;
    for (const y of rails) {
      if (Math.abs(y - ring.y) > ring.ry) continue;
      cands.push(beside(side, y - h / 2 - 5), beside(side, y + h / 2 + 5));
    }
  }
  const crosses = (b: Box) => rails.filter((y) => y >= b.t - 2 && y <= b.b + 2).length;
  const ink = (b: Box) => marks.reduce((n, m) => n + (overlaps(b, m.box, 0) ? m.cost : 0), 0);
  let best: (typeof cands)[number] | null = null;
  let bestScore = Infinity;
  cands.forEach((c, i) => {
    if (!clear(c.box)) return;
    const score = crosses(c.box) * 1000 + ink(c.box) + i * 0.01;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  });
  if (!best && tag) {
    // Nothing in the usual places clears the tag (a 164 px plot at 360, the ring under the tag's
    // rail): the chit printed across the ENTRY tag (2rdjTHZA6J5K at 360; r18 appF polish). It goes
    // just over or just under the tag, at the ring's x, where that is inside the plot.
    const over = { side: "above" as RetSide, left: cx, top: tag.t + 6, box: { l: cx - w / 2, r: cx + w / 2, t: tag.t - 4 - h, b: tag.t - 4 } };
    const under = { side: "below" as RetSide, left: cx, top: tag.b + 4, box: { l: cx - w / 2, r: cx + w / 2, t: tag.b + 4, b: tag.b + 4 + h } };
    let near = Infinity;
    for (const [i, c] of [over, under].entries()) {
      if (!clear(c.box)) continue;
      const score = crosses(c.box) * 1000 + ink(c.box) + i * 0.01;
      if (score < near) {
        near = score;
        best = c;
      }
    }
  }
  const pick: { side: RetSide; left: number; top: number } = best ?? at[order[0]];
  return { side: pick.side, left: pick.left, top: pick.top };
}

/** A ballpoint ring: two slightly offset elliptical passes, like a pen circling a figure twice. */
function ringPath(cx: number, cy: number, rx: number, ry: number) {
  const pts: string[] = [];
  const turns = 1.18;
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI * 0.62 + (i / n) * turns * Math.PI * 2;
    const k = 1 + 0.07 * (i / n);
    pts.push(`${i ? "L" : "M"}${(cx + Math.cos(a) * rx * k).toFixed(1)} ${(cy + Math.sin(a) * ry * k).toFixed(1)}`);
  }
  return pts.join(" ");
}

export function CallChart({
  call,
  bars,
  now,
  timeframe,
  pending = false,
}: {
  call: CallView;
  bars: Bar[];
  now: number | null;
  /** The detail's bar width ("1m", "5m", …): the chart names its candles by it (app10, HON-03). */
  timeframe?: BarTimeframe;
  /** The bars are still streaming from the server (r18, PERF18-F3): the empty plot says it is reading. */
  pending?: boolean;
}) {
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  const hintId = useId();

  // measured as the wrapper attaches (in the commit), so the first paint is
  // already at the column's width and never a 720 px chart overflowing a phone
  const wrapRef = useCallback((el: HTMLDivElement | null) => {
    setWrap(el);
    if (el) setW(Math.max(300, Math.round(el.getBoundingClientRect().width)));
  }, []);
  useEffect(() => {
    if (!wrap) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e.contentRect.width))));
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [wrap]);

  const narrow = w < 560;
  const settled = call.status === "target" || call.status === "stopped" || call.status === "closed";
  const t0 = new Date(call.createdAt).getTime();
  const tExp = new Date(call.expiresAt).getTime();
  const sorted = useMemo(() => [...bars].filter((b) => b.t >= t0 - 60_000).sort((a, b) => a.t - b.t), [bars, t0]);

  // The price range and its ticks come first: the left margin is sized to the widest tick label
  // (ART18-05). Bucketing keeps every high and low, so the raw bars' range is the plotted one.
  const levels = [call.entry, call.tp, call.sl, call.markPrice, call.exitPrice].filter((x): x is number => x != null);
  const lo = Math.min(...sorted.map((d) => d.l), ...levels);
  const hi = Math.max(...sorted.map((d) => d.h), ...levels);
  const padY = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.1;
  const y0 = lo - padY;
  const y1 = hi + padY;
  const step = niceStep(y1 - y0);
  const ticks: number[] = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(+v.toPrecision(12));
  const dp = Math.min(priceDecimals(call.entry ?? hi), Math.max(0, -Math.floor(Math.log10(step)) + 1));

  const M = {
    l: axisRoom(
      ticks.map((v) => v.toFixed(dp)),
      narrow,
    ),
    r: railRoom([call.tp, call.sl], narrow),
    t: 16,
  };
  const plotW = w - M.l - M.r;
  const data = useMemo(() => bucketize(sorted, Math.max(24, Math.floor(plotW / 7))), [sorted, plotW]);

  const lastT = data.length ? data[data.length - 1].t + 60_000 : now ?? t0;
  const tExit = call.exitAt ? new Date(call.exitAt).getTime() : null;
  const t1 = settled
    ? Math.max(tExit ?? lastT, lastT)
    : Math.min(tExp, Math.max(lastT + Math.max((lastT - t0) * 0.35, 20 * 60_000), t0 + 30 * 60_000));
  const showExpiry = !settled && tExp <= t1 + 1;

  const x = (t: number) => M.l + ((t - t0) / Math.max(1, t1 - t0)) * plotW;
  const y = (v: number) => M.t + (1 - (v - y0) / (y1 - y0)) * PLOT_H;

  const span = t1 - t0;
  const nX = narrow ? 3 : 5;
  const xTicks: number[] = Array.from({ length: nX }, (_, i) => t0 + (span * i) / (nX - 1));

  // candle geometry: one bucket's width on the time axis
  const bucketMs = data.length > 1 ? data[1].t - data[0].t : 60_000;
  const pitch = Math.max(1, (bucketMs / Math.max(1, t1 - t0)) * plotW);
  const bodyW = Math.max(1.5, Math.min(9, pitch * 0.62));

  const last = data[data.length - 1];
  const endPrice = settled ? call.exitPrice : call.markPrice ?? last?.c ?? null;
  const endT = settled ? tExit ?? lastT : lastT;

  // the settling candle: the bucket that holds the exit minute. A call closed flat at entry
  // (lib/flat.ts) was settled by the entry rules at its stamp, not by a candle: no ring, and no
  // return beside one (its 0.00 % is in the figures row), so nothing on the chart says a candle,
  // the stamp's or a later one, decided it (r21 polish)
  const settleIdx =
    settled && !closedFlat(call) && tExit != null && data.length
      ? data.reduce((best, d, i) => (d.t <= tExit ? i : best), 0)
      : null;
  const settle = settleIdx != null ? data[settleIdx] : null;
  // the ballpoint ring's geometry, shared by the ring and the return printed beside it
  const ring = settle
    ? {
        x: x(settle.t) + pitch / 2,
        y: (y(settle.h) + y(settle.l)) / 2,
        rx: Math.max(10, bodyW * 1.6),
        ry: Math.max(16, (y(settle.l) - y(settle.h)) / 2 + 12),
      }
    : null;

  // right-edge rails: [value, label, ink]; ENTRY is labelled in place, on its rail
  const rails: [number, string, string][] = [];
  if (call.tp != null) rails.push([call.tp, "Target", "var(--r-long)"]);
  if (call.sl != null) rails.push([call.sl, "Stop", "var(--r-short)"]);
  rails.sort((a, b) => b[0] - a[0]);
  const labelY = rails.map((r) => y(r[0]));
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < labelY.length; i++) {
      if (labelY[i] - labelY[i - 1] < 34) labelY[i] = labelY[i - 1] + 34;
    }
  }

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    if (!data.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const t = t0 + (px / r.width) * (t1 - t0);
    let best = 0;
    let bd = Infinity;
    data.forEach((d, i) => {
      const dd = Math.abs(d.t + 30_000 - t);
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    setHover(best);
  };
  // The arrows walk the candles (Shift: ten), Home / End go to the ends, Escape lets go: the
  // returns strip on /u takes the same keys (ui/chartKeys).
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const next = chartKeyStep(e.key, hover, data.length, e.shiftKey ? 10 : 1);
    if (next === undefined) return;
    if (next !== null) e.preventDefault();
    setHover(next);
  };

  const hv = hover != null ? data[hover] : null;
  const hvRet = hv ? directionalPct(call.entry, hv.c, call.dir) : null;
  const tipLeft = hv ? Math.min(Math.max(x(hv.t + 30_000) + 14, M.l), w - M.r - 172) : 0;
  const cx = (d: Bucket) => x(d.t) + pitch / 2;
  const futureX = x(lastT);
  const entryY = call.entry != null ? y(call.entry) : null;
  const entryChars =
    6 +
    fmtPrice(call.entry).length +
    (narrow ? 0 : call.demo ? 9 : 15 + (call.entrySlot ? 8 + call.entrySlot.toLocaleString("en-US").length : 0));
  // keep the ENTRY tag inside the plot: above its rail, or below it near the top; off the TARGET
  // and STOP rails (ART18-16: a short call's STOP ran along the tag's top edge), and never over
  // the settle ring (entryTagPlace)
  const entryTag =
    entryY != null
      ? entryTagPlace({
          entryY,
          top: M.t,
          bottom: M.t + PLOT_H,
          rails: [call.tp, call.sl].filter((v): v is number => v != null).map(y),
          x: M.l + 8,
          right: M.l + plotW,
          chars: entryChars,
          ring: ring ? ringBox(ring) : null,
        })
      : null;
  const entryTagBelow = entryTag?.below ?? false;
  const entryTagX = entryTag?.x ?? M.l + 8;
  // the word alone where the whole tag would print over the ring (entryTagPlace, r19)
  const entryTagShort = entryTag?.short === true;
  const entryTagChars = entryTagShort ? ENTRY_TAG_SHORT_CHARS : entryChars;
  // the no-candles note, mid-plot but off the ENTRY tag (noteTopFor, r19)
  const noteTop = noteTopFor({
    top: M.t,
    height: PLOT_H,
    entryY,
    tag: entryY != null ? entryTagBox(entryTagX, entryY, entryTagBelow, entryTagChars) : null,
  });
  // the return, written where it clears the ENTRY tag (placeReturn)
  const ret =
    settle && ring && call.returnPct != null
      ? placeReturn({
          ring,
          highY: y(settle.h),
          plot: { l: M.l, r: M.l + plotW, t: M.t, b: M.t + PLOT_H },
          tag: entryY != null ? entryTagBox(entryTagX, entryY, entryTagBelow, entryTagChars) : null,
          w: fmtRet(call.returnPct).length * 13.2 + 2,
          rails: [entryY, call.tp != null ? y(call.tp) : null, call.sl != null ? y(call.sl) : null].filter(
            (v): v is number => v != null,
          ),
          marks: data.map((d) => {
            const half = Math.max(bodyW / 2, 1.5);
            return { box: { l: cx(d) - half, r: cx(d) + half, t: y(d.h), b: y(d.l) }, cost: tExit != null && d.t > tExit ? 1 : 3 };
          }),
        })
      : null;

  return (
    <div ref={wrapRef} className={s.chartWrap}>
      <svg
        width={w}
        height={PLOT_H + M.t + AXIS_H}
        // A control, so not an img (r18, A18-07): a chart group that says which keys step it.
        role="group"
        aria-roledescription="chart"
        aria-label={`Phoenix mark price for ${call.market} since the call. Entry ${fmtPrice(call.entry)}, ${
          settled ? `exit ${fmtPrice(call.exitPrice)}` : `now ${fmtPrice(call.markPrice)}`
        }.`}
        aria-describedby={data.length ? hintId : undefined}
        aria-keyshortcuts={data.length ? CHART_KEYSHORTCUTS : undefined}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        className="block outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-r-ink"
      >
        <defs>
          <pattern id={`hatch-${call.id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--r-rule)" strokeWidth="1" />
          </pattern>
        </defs>

        {/* future (not yet printed) region */}
        {!settled && futureX < M.l + plotW && (
          <rect x={futureX} y={M.t} width={M.l + plotW - futureX} height={PLOT_H} fill={`url(#hatch-${call.id})`} opacity={0.8} />
        )}

        {/* dotted grid */}
        {ticks.map((v) => (
          <line
            key={v}
            x1={M.l}
            x2={M.l + plotW}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--r-dot)"
            strokeWidth={1}
            strokeDasharray="1 4"
          />
        ))}
        {xTicks.map((t, i) => (
          // keyed by place: with a zero span (a flat close before any bar) the times repeat
          <line key={`gx${i}`} x1={x(t)} x2={x(t)} y1={M.t} y2={M.t + PLOT_H} stroke="var(--r-dot)" strokeDasharray="1 4" />
        ))}
        <line x1={M.l} x2={M.l} y1={M.t} y2={M.t + PLOT_H} stroke="var(--r-ink)" strokeWidth={1} />
        <line x1={M.l} x2={M.l + plotW} y1={M.t + PLOT_H} y2={M.t + PLOT_H} stroke="var(--r-ink)" strokeWidth={1} />

        {/* rails */}
        {call.tp != null && (
          <line x1={M.l} x2={M.l + plotW} y1={y(call.tp)} y2={y(call.tp)} stroke="var(--r-long)" strokeWidth={1.25} strokeDasharray="5 4" />
        )}
        {call.sl != null && (
          <line x1={M.l} x2={M.l + plotW} y1={y(call.sl)} y2={y(call.sl)} stroke="var(--r-short)" strokeWidth={1.25} strokeDasharray="5 4" />
        )}
        {entryY != null && (
          <line x1={M.l} x2={M.l + plotW} y1={entryY} y2={entryY} stroke="var(--r-violet)" strokeWidth={1.5} strokeDasharray="7 4" />
        )}
        {showExpiry && (
          <line x1={x(tExp)} x2={x(tExp)} y1={M.t} y2={M.t + PLOT_H} stroke="var(--r-ink-3)" strokeWidth={1.25} strokeDasharray="3 4" />
        )}

        {/* candles, in the stamp inks; after the exit they print at 35 % */}
        {data.map((d) => {
          const up = d.c >= d.o;
          const ink = up ? "var(--r-long)" : "var(--r-short)";
          const top = y(Math.max(d.o, d.c));
          const bot = y(Math.min(d.o, d.c));
          const after = tExit != null && d.t > tExit;
          return (
            <g key={d.t} opacity={after ? 0.35 : 1}>
              <line x1={cx(d)} x2={cx(d)} y1={y(d.h)} y2={y(d.l)} stroke={ink} strokeWidth={1} />
              <rect x={cx(d) - bodyW / 2} y={top} width={bodyW} height={Math.max(1, bot - top)} fill={ink} />
            </g>
          );
        })}

        {/* settlement: a ballpoint ring around the settling candle */}
        {ring && (
          <path
            d={ringPath(ring.x, ring.y, ring.rx, ring.ry)}
            fill="none"
            stroke="var(--r-violet)"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* live end marker */}
        {!settled && endPrice != null && data.length > 0 && (
          <g>
            <circle cx={x(endT)} cy={y(endPrice)} r={9} fill="none" stroke="var(--r-violet)" strokeWidth={1.5}>
              <animate attributeName="r" values="5;13;5" dur="2s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.7;0;0.7" dur="2s" repeatCount="indefinite" />
            </circle>
            <circle cx={x(endT)} cy={y(endPrice)} r={5} fill="var(--r-hi)" stroke="var(--r-ink)" strokeWidth={1.5} />
          </g>
        )}

        {/* crosshair */}
        {hv && (
          <g pointerEvents="none">
            <line x1={cx(hv)} x2={cx(hv)} y1={M.t} y2={M.t + PLOT_H} stroke="var(--r-ink)" strokeWidth={1} strokeDasharray="2 3" />
            <circle cx={cx(hv)} cy={y(hv.c)} r={4} fill="var(--r-paper-hi)" stroke="var(--r-ink)" strokeWidth={1.5} />
          </g>
        )}

        <rect
          x={M.l}
          y={M.t}
          width={plotW}
          height={PLOT_H}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          style={{ cursor: data.length ? "crosshair" : "default" }}
        />
      </svg>

      {/* y axis */}
      {ticks.map((v) => (
        <span key={`y${v}`} className={s.axisY} style={{ left: M.l, top: y(v) }} aria-hidden="true">
          <DotoNum value={v.toFixed(dp)} size={11} group={groupsFrom1000(v, dp)} burn={false} tone="ink-3" />
        </span>
      ))}
      {/* x axis */}
      {xTicks.map((t, i, a) => (
        <span
          key={`x${i}`}
          className={s.axisX}
          data-edge={i === 0 ? "start" : i === a.length - 1 ? "end" : undefined}
          style={{ left: x(t), top: M.t + PLOT_H + 10 }}
          aria-hidden="true"
        >
          <NumText text={timeLabel(t, span)} size={11} />
        </span>
      ))}

      {/* ENTRY, labelled on its rail */}
      {entryY != null && (
        <span
          className={s.entryLab}
          style={{ left: entryTagX, top: entryTagBelow ? entryY + 26 : entryY }}
          aria-hidden="true"
        >
          ENTRY
          {!entryTagShort && (
            <>
              {" "}
              <Price v={call.entry} size={11} tone="violet" />
            </>
          )}
          {/* A seeded demo entry was chosen by the seed (inside the real candle of its minute),
              never stamped at a Phoenix slot: it is never paired with the word PHOENIX (18:15). */}
          {!narrow && !entryTagShort && call.demo && " · SEEDED"}
          {!narrow && !entryTagShort && !call.demo && (
            <>
              {" "}
              · PHOENIX MARK
              {call.entrySlot ? (
                <>
                  {" "}
                  · SLOT <DotoNum value={call.entrySlot} group size={11} tone="violet" burn={false} />
                </>
              ) : null}
            </>
          )}
        </span>
      )}

      {/* TARGET / STOP at the right edge */}
      {rails.map(([v, label, ink], i) => (
        <span
          key={label}
          className={s.railLab}
          style={{ left: M.l + plotW + 4, top: labelY[i], ["--rail" as string]: ink }}
          aria-hidden="true"
        >
          <span className={s.railKey}>{label}</span>
          <Price v={v} size={11} tone="ink" />
        </span>
      ))}

      {showExpiry && (
        <span className={s.expLab} style={{ left: x(tExp), top: M.t + 6 }} aria-hidden="true">
          EXPIRY
        </span>
      )}

      {/* the return, printed beside the ballpoint ring (numbers stay in DotoNum) */}
      {ret && call.returnPct != null && (
        <span
          className={s.retLab}
          data-side={ret.side === "above" ? undefined : ret.side}
          style={{ left: ret.left, top: ret.top }}
        >
          <DotoNum
            value={call.returnPct}
            frac={2}
            sign={retSign(call.returnPct)}
            unit="%"
            size={22}
            tone="violet"
            burn={false}
            label={fmtRet(call.returnPct)}
          />
        </span>
      )}

      {data.length === 0 && (
        <p
          className="label pointer-events-none absolute"
          style={{ left: M.l, width: plotW, top: noteTop, textAlign: "center" }}
        >
          {/* No bars two candles after the stamp is no longer "waiting": the detail's bar read
              failed (Phoenix unreachable), and the chart says so (app10, HON-06). */}
          {pending
            ? `Reading Phoenix’s ${candleWords(tfStepMs(timeframe))} candles…`
            : now != null && now - new Date(call.createdAt).getTime() > 2 * tfStepMs(timeframe) + 60_000
            ? "Phoenix candles unavailable right now"
            : `Waiting for the first ${candleWords(tfStepMs(timeframe))} candle…`}
        </p>
      )}

      <span id={hintId} className="sr-only">
        Left and right arrows step through the candles, Shift for ten at a time, Home and End go to the
        first and the last, Escape lets go; each one is read out below.
      </span>
      {/* the readout, mounted from the first frame and changed in place, so the first step is
          announced too; a plain sentence, without the dot-matrix digits' layers */}
      <span className="sr-only" role="status">
        {hv
          ? `${timeLabel(hv.t, span)} UTC: close ${fmtPrice(hv.c)}, high ${fmtPrice(hv.h)}, low ${fmtPrice(hv.l)}${
              hvRet != null ? `, ${fmtRet(hvRet)} from entry` : ""
            }`
          : ""}
      </span>
      {hv && (
        <div className={s.tip} style={{ left: tipLeft }} aria-hidden="true">
          <Price v={hv.c} size={20} burn={false} />
          <p className="mt-1.5">
            H <Price v={hv.h} size={11} tone="ink-2" burn={false} /> · L <Price v={hv.l} size={11} tone="ink-2" burn={false} />
          </p>
          <div className={s.tipFoot}>
            <span className="label">
              <NumText text={`${timeLabel(hv.t, span)} UTC`} size={11} />
            </span>
            <DotoNum
              value={hvRet ?? null}
              frac={2}
              sign={retSign(hvRet)}
              unit="%"
              size={11}
              burn={false}
              tone={hvRet == null || hvRet === 0 ? "ink" : hvRet > 0 ? "long" : "short"}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Table twin of the chart (accessibility + skimmability). */
export function CallChartTable({ call, bars, timeframe }: { call: CallView; bars: Bar[]; timeframe?: BarTimeframe }) {
  const t0 = new Date(call.createdAt).getTime();
  const rows = bars.filter((b) => b.t >= t0 - 60_000).sort((a, b) => a.t - b.t);
  if (!rows.length) return null;
  const hi = Math.max(...rows.map((b) => b.h));
  const lo = Math.min(...rows.map((b) => b.l));
  const every = Math.max(1, Math.ceil(rows.length / 24));
  const sample = rows.filter((_, i) => i % every === 0 || i === rows.length - 1);
  return (
    <details className={`${s.table} px-4 pb-3 pt-1`}>
      <summary className="label flex cursor-pointer list-none items-center gap-2 py-2 hover:text-r-ink">
        <span className={s.tableChev} aria-hidden="true">
          ›
        </span>
        <NumText text={`View as table · ${rows.length.toLocaleString("en-US")} ${candleWords(tfStepMs(timeframe))} candles`} size={11} />
      </summary>
      <div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-1 font-mono text-[12px] text-r-ink-2 sm:grid-cols-4">
        <span>High since entry</span>
        <span className="text-right">
          <Price v={hi} size={12} burn={false} />
        </span>
        <span>Low since entry</span>
        <span className="text-right">
          <Price v={lo} size={12} burn={false} />
        </span>
      </div>
      <div className="scroll-thin mt-3 max-h-64 overflow-y-auto">
        <table className="w-full font-mono text-[11.5px] text-r-ink-2">
          <thead>
            <tr className="text-left">
              {["Time (UTC)", "Open", "High", "Low", "Close", "vs entry"].map((h, i) => (
                <th key={h} className={`label py-1.5 font-normal ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sample.map((b) => {
              const vs = directionalPct(call.entry, b.c, call.dir);
              return (
                <tr key={b.t}>
                  <td className="py-1.5">
                    <NumText text={new Date(b.t).toISOString().slice(5, 16).replace("T", " ")} size={11.5} />
                  </td>
                  <td className="text-right">
                    <Price v={b.o} size={11.5} tone="ink-2" burn={false} />
                  </td>
                  <td className="text-right">
                    <Price v={b.h} size={11.5} tone="ink-2" burn={false} />
                  </td>
                  <td className="text-right">
                    <Price v={b.l} size={11.5} tone="ink-2" burn={false} />
                  </td>
                  <td className="text-right">
                    <Price v={b.c} size={11.5} burn={false} />
                  </td>
                  <td className="text-right">
                    <DotoNum value={vs ?? null} frac={2} sign={retSign(vs)} unit="%" size={11.5} tone="ink-2" burn={false} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
